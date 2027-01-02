import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import {join} from 'node:path';
import {
  VERSION,
  checkLatestRelease,
  compareVersions,
  extractZipSafely,
  isAllowedUrl,
  loadUpdateState,
  parseVersion,
  readInstalledVersion,
  runUpdate,
  saveUpdateState
} from '../src/update.mjs';

function makeZip(entries, zipPath) {
  const ps = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = [
    'Add-Type -AssemblyName System.IO.Compression',
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    '$items = ConvertFrom-Json $env:CW_ENTRIES',
    'if(Test-Path -LiteralPath $env:CW_ZIP){Remove-Item -LiteralPath $env:CW_ZIP -Force}',
    '$zip = [IO.Compression.ZipFile]::Open($env:CW_ZIP, [IO.Compression.ZipArchiveMode]::Create)',
    'try {',
    '  foreach($item in $items){',
    '    $entry = $zip.CreateEntry($item.name)',
    '    $bytes = [Convert]::FromBase64String($item.b64)',
    '    $s = $entry.Open()',
    '    try { $s.Write($bytes, 0, $bytes.Length) } finally { $s.Close() }',
    '  }',
    '} finally { $zip.Dispose() }'
  ].join(';');
  const payload = entries.map(({name, content}) => ({
    name,
    b64: Buffer.from(content).toString('base64')
  }));
  execFileSync(ps, ['-NoProfile', '-NonInteractive', '-Command', "$ErrorActionPreference='Stop';" + script], {
    windowsHide: true,
    env: {...process.env, CW_ZIP: zipPath, CW_ENTRIES: JSON.stringify(payload)}
  });
}

function response(status, body = '', headers = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const map = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: {get: name => map.get(name.toLowerCase()) ?? null},
    async arrayBuffer() {
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    }
  };
}

// 1. Version parsing & comparison
assert.deepEqual(parseVersion('v1.2.3'), [1, 2, 3]);
assert.deepEqual(parseVersion('1.10.0'), [1, 10, 0]);
assert.equal(parseVersion('v1.2.3-beta.1'), null);
assert.equal(parseVersion('latest'), null);
assert.equal(compareVersions('v1.0.1', '1.0.0'), 1);
assert.equal(compareVersions('v1.10.0', 'v1.2.9'), 1);
assert.equal(compareVersions('1.0.0', 'v1.0.0'), 0);
assert.equal(compareVersions('0.9.9', '1.0.0'), -1);

// 2. Host & protocol allowlist
assert(isAllowedUrl('https://api.github.com/repos/Hakune027/CodexWallpaper/releases/latest'));
assert(isAllowedUrl('https://codeload.github.com/Hakune027/CodexWallpaper/legacy.zip/refs/tags/v1.1.0'));
assert(!isAllowedUrl('http://api.github.com/repos/Hakune027/CodexWallpaper/releases/latest'));
assert(!isAllowedUrl('https://evil.example.com/release.zip'));
assert(!isAllowedUrl('https://user:pass@api.github.com/repos/Hakune027/CodexWallpaper/releases/latest'));

// 3. Release API edge cases
{
  const none = await checkLatestRelease({
    currentVersion: '1.0.0',
    fetchImpl: async () => response(404, {message: 'Not Found'}),
    allowProxyFallback: false
  });
  assert.equal(none.status, 'none');
  assert.equal(none.hasUpdate, false);

  await assert.rejects(
    checkLatestRelease({
      currentVersion: '1.0.0',
      fetchImpl: async () => response(403, {message: 'rate limit'}),
      allowProxyFallback: false
    }),
    /频率受限/
  );

  const pre = await checkLatestRelease({
    currentVersion: '1.0.0',
    fetchImpl: async () => response(200, {tag_name: 'v1.1.0', prerelease: true, zipball_url: 'https://api.github.com/repos/Hakune027/CodexWallpaper/zipball/v1.1.0'}),
    allowProxyFallback: false
  });
  assert.equal(pre.status, 'none');

  const same = await checkLatestRelease({
    currentVersion: '1.0.0',
    fetchImpl: async () => response(200, {tag_name: 'v1.0.0', zipball_url: 'https://api.github.com/repos/Hakune027/CodexWallpaper/zipball/v1.0.0'}),
    allowProxyFallback: false
  });
  assert.equal(same.status, 'up-to-date');
  assert.equal(same.hasUpdate, false);

  const assetRel = await checkLatestRelease({
    currentVersion: '1.0.0',
    fetchImpl: async () =>
      response(200, {
        tag_name: 'v1.2.0',
        zipball_url: 'https://api.github.com/repos/Hakune027/CodexWallpaper/zipball/v1.2.0',
        assets: [
          {name: 'CodexWallpaper-v1.2.0.zip', browser_download_url: 'https://github.com/Hakune027/CodexWallpaper/releases/download/v1.2.0/CodexWallpaper-v1.2.0.zip'}
        ]
      }),
    allowProxyFallback: false
  });
  assert.equal(assetRel.hasUpdate, true);
  assert.equal(assetRel.zipUrl, 'https://github.com/Hakune027/CodexWallpaper/releases/download/v1.2.0/CodexWallpaper-v1.2.0.zip');

  await assert.rejects(
    checkLatestRelease({
      currentVersion: '1.0.0',
      fetchImpl: async () => response(302, '', {location: 'https://evil.example.com/fake.json'}),
      allowProxyFallback: false
    }),
    /不允许的下载地址/
  );
}

// 4. Zip Slip protection & full end-to-end release update
const root = fs.mkdtempSync(join(os.tmpdir(), 'cw-update-test-'));
try {
  // 4a. Zip Slip rejection
  const badZip = join(root, 'bad.zip');
  makeZip([{name: '../escaped.txt', content: 'nope'}], badZip);
  await assert.rejects(extractZipSafely(badZip, join(root, 'bad-extract')), /越界/);

  // 4b. Full release update (view-only release via standalone VERSION file, source version untouched)
  const project = join(root, 'app');
  fs.mkdirSync(join(project, 'src'), {recursive: true});
  fs.mkdirSync(join(project, 'data'), {recursive: true});
  for (const rel of ['setup.mjs', 'src/main.mjs', 'src/run.mjs', 'src/view.mjs', 'src/update.mjs', 'src/Launcher.cs']) {
    fs.copyFileSync(new URL('../' + rel, import.meta.url), join(project, ...rel.split('/')));
  }
  const userSettings = JSON.stringify({enabled: true, opacity: 20});
  fs.writeFileSync(join(project, 'data', 'settings.json'), userSettings);
  fs.writeFileSync(join(project, 'photo.png'), 'user-photo');

  const curParts = parseVersion(VERSION);
  const nextVersion = `${curParts[0]}.${curParts[1] + 1}.0`;
  const nextTag = 'v' + nextVersion;
  const releaseZip = join(root, `release-${nextTag}.zip`);
  const prefix = 'Hakune027-CodexWallpaper-abc1234/';
  const nextViewSrc = fs.readFileSync(join(project, 'src', 'view.mjs'), 'utf8') + `\n// release ${nextVersion}\n`;
  const lfSetup = fs.readFileSync(join(project, 'setup.mjs'), 'utf8').replace(/\r\n/g, '\n');
  fs.writeFileSync(join(project, 'setup.mjs'), lfSetup, 'utf8');
  const crlfSetup = lfSetup.replace(/\n/g, '\r\n');
  makeZip(
    [
      {name: prefix + 'VERSION', content: nextVersion + '\n'},
      {name: prefix + 'setup.mjs', content: crlfSetup},
      {name: prefix + 'src/main.mjs', content: fs.readFileSync(join(project, 'src', 'main.mjs'))},
      {name: prefix + 'src/run.mjs', content: fs.readFileSync(join(project, 'src', 'run.mjs'))},
      {name: prefix + 'src/view.mjs', content: nextViewSrc},
      {name: prefix + 'src/update.mjs', content: fs.readFileSync(join(project, 'src', 'update.mjs'))},
      {name: prefix + 'src/Launcher.cs', content: fs.readFileSync(join(project, 'src', 'Launcher.cs'))},
      {name: prefix + 'data/settings.json', content: '{"hacked":true}'}
    ],
    releaseZip
  );
  const zipBytes = fs.readFileSync(releaseZip);

  let activeTag = nextTag;
  let activeZipBytes = zipBytes;
  let calls = 0;
  const fetchImpl = async url => {
    calls++;
    if (url.endsWith('/releases/latest')) {
      return response(200, {
        tag_name: activeTag,
        draft: false,
        prerelease: false,
        html_url: `https://github.com/Hakune027/CodexWallpaper/releases/tag/${activeTag}`,
        zipball_url: `https://api.github.com/repos/Hakune027/CodexWallpaper/zipball/${activeTag}`
      });
    }
    if (url.includes(`/zipball/${activeTag}`)) {
      return response(302, '', {location: `https://codeload.github.com/Hakune027/CodexWallpaper/legacy.zip/refs/tags/${activeTag}`});
    }
    if (url.includes('codeload.github.com')) {
      return response(200, activeZipBytes);
    }
    throw Error('Unexpected URL: ' + url);
  };

  const phases = [];
  const res = await runUpdate({
    root: project,
    force: false,
    rebuild: 'auto',
    fetchImpl,
    allowProxyFallback: false,
    onProgress: p => phases.push(p.phase)
  });
  assert.equal(res.status, 'updated');
  assert.equal(res.latestVersion, nextVersion);
  assert.equal(res.viewChanged, true);
  assert.equal(res.coreChanged, false);
  assert.equal(res.launcherChanged, false);
  assert.equal(res.needsRestart, false);
  assert.equal(res.rebuilt, false);
  assert(res.updatedFiles.includes('VERSION'));
  assert(res.updatedFiles.includes('src/view.mjs'));
  assert(!res.updatedFiles.includes('src/update.mjs'));
  assert(!res.updatedFiles.includes('src/Launcher.cs'));
  assert(!res.updatedFiles.includes('setup.mjs'));
  assert(!fs.readFileSync(join(project, 'setup.mjs'), 'utf8').includes('\r\n'));
  assert.deepEqual(phases, ['checking', 'downloading', 'applying']);
  assert.equal(fs.readFileSync(join(project, 'VERSION'), 'utf8').trim(), nextVersion);
  assert.equal(readInstalledVersion(project), nextVersion);
  assert(fs.readFileSync(join(project, 'src', 'view.mjs'), 'utf8').includes(`// release ${nextVersion}`));
  assert.equal(fs.readFileSync(join(project, 'data', 'settings.json'), 'utf8'), userSettings);
  assert.equal(fs.readFileSync(join(project, 'photo.png'), 'utf8'), 'user-photo');
  assert.equal(loadUpdateState(project).installedVersion, nextVersion);
  assert.equal(loadUpdateState(project).pendingRestartVersion, null);

  // Second check after view-only update sees disk version is already nextVersion with no restart required
  const beforeCalls = calls;
  const upToDate = await runUpdate({root: project, force: false, fetchImpl, allowProxyFallback: false});
  assert.equal(upToDate.status, 'up-to-date');
  assert.equal(upToDate.needsRestart, false);
  assert.equal(calls, beforeCalls + 1); // only API check, no zipball download

  // 4c. Core update via source zipball (without VERSION file in zip) writes VERSION & sets needsRestart
  const coreVersion = `${curParts[0]}.${curParts[1] + 2}.0`;
  const coreTag = 'v' + coreVersion;
  const coreZip = join(root, `release-${coreTag}.zip`);
  const nextMainSrc = fs.readFileSync(join(project, 'src', 'main.mjs'), 'utf8') + `\n// core ${coreVersion}\n`;
  makeZip(
    [
      {name: prefix + 'setup.mjs', content: fs.readFileSync(join(project, 'setup.mjs'))},
      {name: prefix + 'src/main.mjs', content: nextMainSrc},
      {name: prefix + 'src/run.mjs', content: fs.readFileSync(join(project, 'src', 'run.mjs'))},
      {name: prefix + 'src/view.mjs', content: nextViewSrc},
      {name: prefix + 'src/update.mjs', content: fs.readFileSync(join(project, 'src', 'update.mjs'))},
      {name: prefix + 'src/Launcher.cs', content: fs.readFileSync(join(project, 'src', 'Launcher.cs'))}
    ],
    coreZip
  );
  activeTag = coreTag;
  activeZipBytes = fs.readFileSync(coreZip);

  const coreRes = await runUpdate({root: project, force: false, rebuild: 'auto', fetchImpl, allowProxyFallback: false});
  assert.equal(coreRes.status, 'updated');
  assert.equal(coreRes.coreChanged, true);
  assert.equal(coreRes.launcherChanged, false);
  assert.equal(coreRes.needsRestart, true);
  assert.equal(fs.readFileSync(join(project, 'VERSION'), 'utf8').trim(), coreVersion);
  assert.equal(readInstalledVersion(project), coreVersion);
  assert.equal(loadUpdateState(project).pendingRestartVersion, coreVersion);

  // Follow-up check before restarting still reports pending restart without re-downloading
  const beforeCoreRecheck = calls;
  const pendingRes = await runUpdate({root: project, force: false, fetchImpl, allowProxyFallback: false});
  assert.equal(pendingRes.status, 'updated');
  assert.equal(pendingRes.needsRestart, true);
  assert.equal(calls, beforeCoreRecheck + 1);

  // 4d. readInstalledVersion priority: VERSION file > data/update.json > fallback
  fs.unlinkSync(join(project, 'VERSION'));
  assert.equal(readInstalledVersion(project, '0.0.1'), coreVersion); // falls back to data/update.json installedVersion
  fs.unlinkSync(join(project, 'data', 'update.json'));
  assert.equal(readInstalledVersion(project, '0.0.1'), '0.0.1'); // falls back to fallback

  // Disabling autoUpdate prevents background checks
  saveUpdateState(project, {autoUpdate: false, checkedAt: 0});
  const beforeDisabled = calls;
  const disabled = await runUpdate({root: project, force: false, fetchImpl, allowProxyFallback: false});
  assert.equal(disabled.status, 'disabled');
  assert.equal(calls, beforeDisabled);

  console.log('PASS: release semver, host allowlist, Zip Slip guard, full update apply and data preservation');
} finally {
  fs.rmSync(root, {recursive: true, force: true});
}
