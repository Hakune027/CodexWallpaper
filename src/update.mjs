import {execFile, execFileSync} from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const execFileAsync = promisify(execFile);

const DEFAULT_ROOT = fileURLToPath(new URL('../', import.meta.url));
const FALLBACK_VERSION = '1.0.3';

export const VERSION = readInstalledVersion(DEFAULT_ROOT, FALLBACK_VERSION);
export const REPO = 'Hakune027/CodexWallpaper';

const ALLOWED_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'codeload.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com'
]);

const MAX_JSON_BYTES = 1024 * 1024;
const MAX_ZIP_BYTES = 20 * 1024 * 1024;
const MAX_REDIRECTS = 5;

const ALLOWED_ROOT_FILES = new Set([
  'VERSION',
  'setup.mjs',
  'install.cmd',
  'uninstall.cmd',
  'update.cmd',
  'README.md',
  'logo.svg',
  '.gitignore',
  '.gitattributes'
]);

const REQUIRED_CORE_FILES = [
  'setup.mjs',
  'src/main.mjs',
  'src/run.mjs',
  'src/view.mjs',
  'src/update.mjs',
  'src/Launcher.cs'
];

export function parseVersion(tag) {
  if (typeof tag !== 'string') return null;
  const match = tag.trim().match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function formatVersion(parts) {
  return parts.join('.');
}

export function compareVersions(a, b) {
  const left = Array.isArray(a) ? a : parseVersion(a);
  const right = Array.isArray(b) ? b : parseVersion(b);
  if (!left || !right) throw Error('版本号格式无效');
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

export function isAllowedUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    ALLOWED_HOSTS.has(url.hostname.toLowerCase())
  );
}

export function readInstalledVersion(root = DEFAULT_ROOT, fallback = VERSION) {
  try {
    const file = join(root, 'VERSION');
    const parsed = parseVersion(readFileSync(file, 'utf8'));
    if (parsed) return formatVersion(parsed);
  } catch {}
  const stateVersion = loadUpdateState(root).installedVersion;
  if (stateVersion) return stateVersion;
  try {
    const file = join(root, 'src', 'update.mjs');
    const text = readFileSync(file, 'utf8');
    const match = text.match(/export\s+const\s+VERSION\s*=\s*['"]([^'"]+)['"]/);
    if (match && parseVersion(match[1])) return formatVersion(parseVersion(match[1]));
  } catch {}
  return fallback;
}

function writeInstalledVersion(root, version) {
  const parsed = parseVersion(version);
  if (!parsed) return;
  const normalized = formatVersion(parsed);
  const dest = join(root, 'VERSION');
  assertRegularPath(dest, false);
  try {
    const existing = parseVersion(readFileSync(dest, 'utf8'));
    if (existing && formatVersion(existing) === normalized) return;
  } catch {}
  const tmp = dest + '.' + process.pid + '.update.tmp';
  try {
    writeFileSync(tmp, normalized + '\n', 'utf8');
    renameSync(tmp, dest);
  } finally {
    if (existsSync(tmp)) {
      try {
        unlinkSync(tmp);
      } catch {}
    }
  }
}

function stateFile(root) {
  return join(root, 'data', 'update.json');
}

export function loadUpdateState(root = DEFAULT_ROOT) {
  const defaults = {
    autoUpdate: true,
    checkedAt: 0,
    installedVersion: null,
    pendingRestartVersion: null,
    lastStatus: 'idle',
    lastError: ''
  };
  try {
    const raw = JSON.parse(readFileSync(stateFile(root), 'utf8'));
    if (!raw || typeof raw !== 'object') return defaults;
    return {
      autoUpdate: typeof raw.autoUpdate === 'boolean' ? raw.autoUpdate : true,
      checkedAt: Number.isFinite(raw.checkedAt) && raw.checkedAt >= 0 ? raw.checkedAt : 0,
      installedVersion: parseVersion(raw.installedVersion) ? formatVersion(parseVersion(raw.installedVersion)) : null,
      pendingRestartVersion: parseVersion(raw.pendingRestartVersion)
        ? formatVersion(parseVersion(raw.pendingRestartVersion))
        : null,
      lastStatus: typeof raw.lastStatus === 'string' ? raw.lastStatus.slice(0, 64) : 'idle',
      lastError: typeof raw.lastError === 'string' ? raw.lastError.slice(0, 240) : ''
    };
  } catch {
    return defaults;
  }
}

export function saveUpdateState(root = DEFAULT_ROOT, patch = {}) {
  const next = {...loadUpdateState(root), ...patch};
  const dir = join(root, 'data');
  mkdirSync(dir, {recursive: true});
  const file = stateFile(root);
  const tmp = file + '.' + process.pid + '.tmp';
  writeFileSync(tmp, JSON.stringify(next), {mode: 0o600});
  renameSync(tmp, file);
  return next;
}

function powershellPath() {
  return join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

async function runPowerShell(script, env = {}, timeoutMs = 45000) {
  const {stdout} = await execFileAsync(
    powershellPath(),
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);" + script
    ],
    {
      windowsHide: true,
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
      env: {...process.env, ...env}
    }
  );
  return stdout;
}

// Fallback using .NET WebRequest so Windows System Proxy (WinINET) is honored when direct fetch fails.
async function downloadViaWindowsProxy(url, {accept, timeoutMs, maxBytes, outFile = ''}) {
  const hosts = [...ALLOWED_HOSTS].join(',');
  const script = [
    '[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12',
    '$allowed=@($env:CW_HOSTS.Split(","))',
    '$cur=$env:CW_URL',
    '$max=[int64]$env:CW_MAX_BYTES',
    '$timeout=[int]$env:CW_TIMEOUT',
    '$resp=$null',
    'for($i=0;$i -le 5;$i++){',
    '  $u=[Uri]$cur',
    '  if($u.Scheme -ne "https" -or $u.UserInfo -or ($allowed -notcontains $u.Host.ToLowerInvariant())){throw "不允许的下载地址"}',
    '  $req=[Net.HttpWebRequest]::Create($u)',
    '  $req.Method="GET"',
    '  $req.AllowAutoRedirect=$false',
    '  $req.Timeout=$timeout',
    '  $req.ReadWriteTimeout=$timeout',
    '  $req.UserAgent=$env:CW_UA',
    '  if($env:CW_ACCEPT){$req.Accept=$env:CW_ACCEPT}',
    '  try{$resp=$req.GetResponse()}catch [Net.WebException]{if($_.Exception.Response){$resp=$_.Exception.Response}else{throw}}',
    '  $code=[int]$resp.StatusCode',
    '  if($code -in 301,302,303,307,308){',
    '    $loc=$resp.Headers["Location"]',
    '    $resp.Close()',
    '    $resp=$null',
    '    if(!$loc){throw "重定向缺少目标地址"}',
    '    $cur=([Uri]::new($u,$loc)).AbsoluteUri',
    '    continue',
    '  }',
    '  break',
    '}',
    'if(!$resp){throw "重定向次数过多"}',
    'try{',
    '  $code=[int]$resp.StatusCode',
    '  $stream=$resp.GetResponseStream()',
    '  if($env:CW_OUT){',
    '    if($code -lt 200 -or $code -ge 300){throw "HTTP $code"}',
    '    $fs=[IO.File]::Create($env:CW_OUT)',
    '    try{',
    '      $buf=New-Object byte[] 65536',
    '      $total=[int64]0',
    '      while(($n=$stream.Read($buf,0,$buf.Length)) -gt 0){',
    '        $total+=$n',
    '        if($total -gt $max){throw "下载文件过大"}',
    '        $fs.Write($buf,0,$n)',
    '      }',
    '    }finally{$fs.Close()}',
    '    Write-Output "STATUS:$code"',
    '  }else{',
    '    $ms=New-Object IO.MemoryStream',
    '    $buf=New-Object byte[] 16384',
    '    $total=[int64]0',
    '    while(($n=$stream.Read($buf,0,$buf.Length)) -gt 0){',
    '      $total+=$n',
    '      if($total -gt $max){throw "响应体积过大"}',
    '      $ms.Write($buf,0,$n)',
    '    }',
    '    $b64=[Convert]::ToBase64String($ms.ToArray())',
    '    Write-Output "STATUS:$code"',
    '    Write-Output $b64',
    '  }',
    '}finally{$resp.Close()}'
  ].join(';');

  const out = await runPowerShell(
    script,
    {
      CW_URL: url,
      CW_HOSTS: hosts,
      CW_MAX_BYTES: String(maxBytes),
      CW_TIMEOUT: String(timeoutMs),
      CW_UA: 'CodexWallpaper/' + VERSION,
      CW_ACCEPT: accept || '',
      CW_OUT: outFile
    },
    timeoutMs + 10000
  );
  const lines = out.trim().split(/\r?\n/);
  const statusMatch = (lines[0] || '').match(/^STATUS:(\d+)$/);
  if (!statusMatch) throw Error('代理请求响应异常');
  const status = Number(statusMatch[1]);
  if (outFile) return {status, buffer: null};
  const body = Buffer.from(lines.slice(1).join(''), 'base64');
  return {status, buffer: body};
}

async function readResponseBuffer(res, maxBytes) {
  const len = Number(res.headers?.get?.('content-length') || 0);
  if (len > maxBytes) throw Error('下载文件超出大小限制');
  if (!res.body?.getReader) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw Error('下载文件超出大小限制');
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try {
        await reader.cancel();
      } catch {}
      throw Error('下载文件超出大小限制');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

async function fetchAllowed(url, {accept, timeoutMs, maxBytes, fetchImpl, allowProxyFallback = true, outFile = ''}) {
  const doFetch = fetchImpl || globalThis.fetch;
  const customFetch = Boolean(fetchImpl);
  let current = url;

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!isAllowedUrl(current)) throw Error('不允许的下载地址');
      const res = await doFetch(current, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'CodexWallpaper/' + VERSION,
          ...(accept ? {Accept: accept} : {})
        },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const location = res.headers?.get?.('location');
        if (!location) throw Error('重定向缺少目标地址');
        current = new URL(location, current).href;
        continue;
      }
      const buffer = res.status >= 200 && res.status < 300 ? await readResponseBuffer(res, maxBytes) : Buffer.alloc(0);
      if (outFile && res.status >= 200 && res.status < 300) {
        writeFileSync(outFile, buffer);
        return {status: res.status, buffer: null};
      }
      return {status: res.status, buffer};
    }
    throw Error('重定向次数过多');
  } catch (err) {
    if (!customFetch && allowProxyFallback && process.platform === 'win32' && err?.message !== '不允许的下载地址' && err?.message !== '下载文件超出大小限制' && err?.message !== '重定向次数过多') {
      return await downloadViaWindowsProxy(url, {accept, timeoutMs, maxBytes, outFile});
    }
    throw err;
  }
}

function pickReleaseZip(data) {
  if (Array.isArray(data.assets)) {
    const valid = a =>
      a &&
      typeof a.name === 'string' &&
      typeof a.browser_download_url === 'string' &&
      isAllowedUrl(a.browser_download_url);
    const preferred =
      data.assets.find(a => valid(a) && /^CodexWallpaper-.*\.zip$/i.test(a.name)) ||
      data.assets.find(a => valid(a) && /\.zip$/i.test(a.name));
    if (preferred) return preferred.browser_download_url;
  }
  return typeof data.zipball_url === 'string' && isAllowedUrl(data.zipball_url) ? data.zipball_url : '';
}

export async function checkLatestRelease({
  repo = REPO,
  currentVersion = VERSION,
  fetchImpl,
  allowProxyFallback = true
} = {}) {
  const current = parseVersion(currentVersion);
  if (!current) throw Error('当前版本号无效');
  const apiUrl = `https://api.github.com/repos/${repo}/releases/latest`;
  const {status, buffer} = await fetchAllowed(apiUrl, {
    accept: 'application/vnd.github+json',
    timeoutMs: 12000,
    maxBytes: MAX_JSON_BYTES,
    fetchImpl,
    allowProxyFallback
  });

  if (status === 404) {
    return {status: 'none', currentVersion: formatVersion(current), latestVersion: null, hasUpdate: false};
  }
  if (status === 403 || status === 429) {
    throw Error('GitHub 请求频率受限，请稍后再试');
  }
  if (status < 200 || status >= 300) {
    throw Error('检查更新失败 (HTTP ' + status + ')');
  }

  let data;
  try {
    data = JSON.parse(buffer.toString('utf8'));
  } catch {
    throw Error('更新接口返回格式异常');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.draft || data.prerelease) {
    return {status: 'none', currentVersion: formatVersion(current), latestVersion: null, hasUpdate: false};
  }

  const parsed = parseVersion(data.tag_name);
  if (!parsed) {
    return {status: 'none', currentVersion: formatVersion(current), latestVersion: null, hasUpdate: false};
  }
  const latestVersion = formatVersion(parsed);
  const zipUrl = pickReleaseZip(data);
  const hasUpdate = compareVersions(parsed, current) > 0;
  if (hasUpdate && !zipUrl) throw Error('Release 缺少可用的压缩包地址');

  return {
    status: hasUpdate ? 'available' : 'up-to-date',
    currentVersion: formatVersion(current),
    latestVersion,
    tag: data.tag_name,
    url: typeof data.html_url === 'string' ? data.html_url : '',
    zipUrl,
    hasUpdate
  };
}

export async function extractZipSafely(zipPath, destDir) {
  mkdirSync(destDir, {recursive: true});
  const script = [
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    '$dest=[IO.Path]::GetFullPath($env:CW_DEST)',
    'if(!$dest.EndsWith([IO.Path]::DirectorySeparatorChar)){$dest+=[IO.Path]::DirectorySeparatorChar}',
    '$zip=[IO.Compression.ZipFile]::OpenRead($env:CW_ZIP)',
    'try{',
    '  if($zip.Entries.Count -gt 200){throw "压缩包文件数量过多"}',
    '  $total=[int64]0',
    '  foreach($e in $zip.Entries){',
    '    $name=$e.FullName -replace "\\\\","/"',
    '    if($name.StartsWith("/") -or $name -match "^[A-Za-z]:"){throw "压缩包路径非法"}',
    '    $segs=$name.Split("/")',
    '    if($segs -contains ".."){throw "压缩包包含越界路径"}',
    '    $target=[IO.Path]::GetFullPath((Join-Path $dest $e.FullName))',
    '    if(!$target.StartsWith($dest,[StringComparison]::OrdinalIgnoreCase)){throw "压缩包路径越界"}',
    '    if($name.EndsWith("/")){',
    '      [void][IO.Directory]::CreateDirectory($target)',
    '      continue',
    '    }',
    '    $total+=$e.Length',
    '    if($total -gt 31457280){throw "解压体积超出限制"}',
    '    $parent=[IO.Path]::GetDirectoryName($target)',
    '    if($parent){[void][IO.Directory]::CreateDirectory($parent)}',
    '    $in=$e.Open()',
    '    try{',
    '      $out=[IO.File]::Create($target)',
    '      try{$in.CopyTo($out)}finally{$out.Close()}',
    '    }finally{$in.Close()}',
    '  }',
    '}finally{$zip.Dispose()}'
  ].join(';');

  await runPowerShell(script, {CW_ZIP: zipPath, CW_DEST: destDir}, 30000);

  if (existsSync(join(destDir, 'setup.mjs'))) return destDir;
  const entries = readdirSync(destDir, {withFileTypes: true}).filter(e => e.isDirectory());
  if (entries.length === 1) {
    const nested = join(destDir, entries[0].name);
    if (existsSync(join(nested, 'setup.mjs'))) return nested;
  }
  throw Error('Release 压缩包结构不符合要求');
}

function assertRegularPath(path, dir = false) {
  const item = lstatSync(path, {throwIfNoEntry: false});
  if (item && (item.isSymbolicLink() || !(dir ? item.isDirectory() : item.isFile()))) {
    throw Error('路径异常，已停止更新: ' + path);
  }
}

function collectAllowedFiles(sourceRoot) {
  const files = [];
  for (const name of readdirSync(sourceRoot)) {
    if (!ALLOWED_ROOT_FILES.has(name)) continue;
    const full = join(sourceRoot, name);
    assertRegularPath(full, false);
    files.push(name);
  }
  for (const [sub, pattern] of [
    ['src', /^[A-Za-z0-9._-]+\.(?:mjs|cs)$/],
    ['test', /^[A-Za-z0-9._-]+\.mjs$/]
  ]) {
    const dir = join(sourceRoot, sub);
    if (!existsSync(dir)) continue;
    assertRegularPath(dir, true);
    for (const name of readdirSync(dir)) {
      if (!pattern.test(name)) continue;
      const full = join(dir, name);
      assertRegularPath(full, false);
      files.push(sub + '/' + name);
    }
  }
  for (const req of REQUIRED_CORE_FILES) {
    if (!files.includes(req)) throw Error('Release 缺少必需文件: ' + req);
  }
  return files;
}

export function applyReleaseDir(sourceRoot, targetRoot) {
  const relFiles = collectAllowedFiles(sourceRoot);
  const updatedFiles = [];
  let launcherChanged = false;
  let coreChanged = false;
  let viewChanged = false;

  for (const rel of relFiles) {
    const src = join(sourceRoot, ...rel.split('/'));
    const dest = join(targetRoot, ...rel.split('/'));
    const destDir = dirname(dest);
    if (destDir !== targetRoot) {
      assertRegularPath(destDir, true);
      mkdirSync(destDir, {recursive: true});
    }
    assertRegularPath(dest, false);

    const nextBuf = readFileSync(src);
    let writeBuf = nextBuf;
    let changed = true;
    if (existsSync(dest)) {
      const curBuf = readFileSync(dest);
      if (curBuf.equals(nextBuf)) {
        changed = false;
      } else {
        const curText = curBuf.toString('utf8');
        const nextText = nextBuf.toString('utf8');
        const curNorm = curText.replace(/\r\n/g, '\n');
        const nextNorm = nextText.replace(/\r\n/g, '\n');
        if (curNorm === nextNorm) {
          changed = false;
        } else {
          const useCrlf = /\r\n/.test(curText);
          writeBuf = Buffer.from(useCrlf ? nextNorm.replace(/\n/g, '\r\n') : nextNorm, 'utf8');
        }
      }
    }
    if (!changed) continue;

    const tmp = dest + '.' + process.pid + '.update.tmp';
    try {
      writeFileSync(tmp, writeBuf);
      renameSync(tmp, dest);
    } finally {
      if (existsSync(tmp)) {
        try {
          unlinkSync(tmp);
        } catch {}
      }
    }
    updatedFiles.push(rel);
    if (rel === 'src/Launcher.cs') launcherChanged = true;
    else if (rel === 'src/view.mjs') viewChanged = true;
    else if (rel === 'setup.mjs' || rel.startsWith('src/')) coreChanged = true;
  }

  return {
    updatedFiles,
    launcherChanged,
    coreChanged,
    viewChanged,
    relativeCount: updatedFiles.length
  };
}

export function rebuildLauncher(targetRoot = DEFAULT_ROOT) {
  execFileSync(process.execPath, [join(targetRoot, 'setup.mjs'), 'install'], {
    cwd: targetRoot,
    windowsHide: true,
    encoding: 'utf8'
  });
}

export async function runUpdate({
  root = DEFAULT_ROOT,
  force = false,
  checkOnly = false,
  rebuild = 'auto',
  repo = REPO,
  currentVersion,
  fetchImpl,
  allowProxyFallback = true,
  onProgress
} = {}) {
  const diskVersion = currentVersion || readInstalledVersion(root, VERSION);
  const state = loadUpdateState(root);

  if (!force && process.env.CW_NO_AUTO_UPDATE === '1') {
    return {status: 'disabled', currentVersion: diskVersion, latestVersion: diskVersion, needsRestart: false};
  }
  if (!force && !state.autoUpdate) {
    return {status: 'disabled', currentVersion: diskVersion, latestVersion: diskVersion, needsRestart: false};
  }

  onProgress?.({phase: 'checking', currentVersion: diskVersion});

  let release;
  try {
    release = await checkLatestRelease({
      repo,
      currentVersion: diskVersion,
      fetchImpl,
      allowProxyFallback
    });
  } catch (err) {
    saveUpdateState(root, {
      checkedAt: Date.now(),
      lastStatus: 'error',
      lastError: err.message
    });
    throw err;
  }

  if (!release.hasUpdate) {
    const pendingRestart = Boolean(
      state.pendingRestartVersion &&
        state.pendingRestartVersion === diskVersion &&
        diskVersion !== VERSION &&
        parseVersion(diskVersion) &&
        compareVersions(diskVersion, VERSION) > 0
    );
    saveUpdateState(root, {
      checkedAt: Date.now(),
      pendingRestartVersion: pendingRestart ? state.pendingRestartVersion : null,
      lastStatus: release.status,
      lastError: ''
    });
    return {
      status: pendingRestart ? 'updated' : release.status,
      currentVersion: diskVersion,
      latestVersion: release.latestVersion || diskVersion,
      needsRestart: pendingRestart
    };
  }

  if (checkOnly) {
    saveUpdateState(root, {checkedAt: Date.now(), lastStatus: 'available', lastError: ''});
    return {
      status: 'available',
      currentVersion: diskVersion,
      latestVersion: release.latestVersion,
      tag: release.tag,
      url: release.url,
      needsRestart: false
    };
  }

  onProgress?.({phase: 'downloading', currentVersion: diskVersion, latestVersion: release.latestVersion});

  const stage = mkdtempSync(join(root, '.cw-update-'));
  const zipPath = join(stage, 'release.zip');
  const extractDir = join(stage, 'extract');
  try {
    const dl = await fetchAllowed(release.zipUrl, {
      timeoutMs: 45000,
      maxBytes: MAX_ZIP_BYTES,
      fetchImpl,
      allowProxyFallback,
      outFile: zipPath
    });
    if (dl.status < 200 || dl.status >= 300) {
      throw Error('下载更新包失败 (HTTP ' + dl.status + ')');
    }

    onProgress?.({phase: 'applying', currentVersion: diskVersion, latestVersion: release.latestVersion});
    const extractedRoot = await extractZipSafely(zipPath, extractDir);
    const applied = applyReleaseDir(extractedRoot, root);
    writeInstalledVersion(root, release.latestVersion);

    let rebuilt = false;
    const hasExe = existsSync(join(root, 'ChatGPT.exe'));
    if (rebuild === 'always' || (rebuild === 'auto' && applied.launcherChanged && hasExe)) {
      onProgress?.({phase: 'rebuilding', currentVersion: diskVersion, latestVersion: release.latestVersion});
      rebuildLauncher(root);
      rebuilt = true;
    }

    const hadPendingRestart = Boolean(
      state.pendingRestartVersion &&
        compareVersions(state.pendingRestartVersion, VERSION) > 0
    );
    const needsRestart = applied.launcherChanged || applied.coreChanged || hadPendingRestart;
    saveUpdateState(root, {
      checkedAt: Date.now(),
      installedVersion: release.latestVersion,
      pendingRestartVersion: needsRestart ? release.latestVersion : null,
      lastStatus: 'updated',
      lastError: ''
    });

    return {
      status: 'updated',
      currentVersion: diskVersion,
      latestVersion: release.latestVersion,
      tag: release.tag,
      url: release.url,
      rebuilt,
      needsRestart,
      ...applied
    };
  } catch (err) {
    saveUpdateState(root, {
      checkedAt: Date.now(),
      lastStatus: 'error',
      lastError: err.message
    });
    throw err;
  } finally {
    rmSync(stage, {recursive: true, force: true});
  }
}

export function describeUpdateResult(res) {
  switch (res.status) {
    case 'disabled':
      return '自动更新已关闭';
    case 'none':
      return '暂无正式发布版本';
    case 'up-to-date':
    case 'skipped':
      return '已是最新版本';
    case 'available':
      return `发现新版本 v${res.latestVersion}`;
    case 'updated':
      return res.needsRestart ? `已更新至 v${res.latestVersion}，下次启动生效` : `已更新至 v${res.latestVersion}`;
    default:
      return '';
  }
}
