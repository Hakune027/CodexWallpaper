import {execFileSync} from 'node:child_process';
import {existsSync,lstatSync,readdirSync,rmdirSync,unlinkSync,mkdtempSync,renameSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const project=dirname(fileURLToPath(import.meta.url));
const exe=join(project,'ChatGPT.exe');
const data=join(project,'data');
function checkPath(path,dir=false){
  const item=lstatSync(path,{throwIfNoEntry:false});
  if(item && (item.isSymbolicLink() || !(dir?item.isDirectory():item.isFile())))
    throw Error('路径异常，未修改 '+path);
}
// Only inspect file metadata. Never load the target executable as code.
function powershell(script,env={}){
  const ps=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  return execFileSync(ps,['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);"+script],
    {windowsHide:true,encoding:'utf8',env:{...process.env,...env}}).trim();
}
function checkLauncher(){
  checkPath(exe);
  if(!existsSync(exe))return;
  const product=powershell('[Diagnostics.FileVersionInfo]::GetVersionInfo($env:CW_FILE).ProductName',{CW_FILE:exe});
  if(product!=='CodexWallpaper')throw Error('项目目录中的 ChatGPT.exe 不属于本项目，已停止操作。');
}
function officialIcon(){
  const icon=powershell([
    "$pkg=Get-AppxPackage -Name OpenAI.Codex | Where-Object PackageFamilyName -eq 'OpenAI.Codex_2p2nqsd0c76g0' | Select-Object -First 1",
    "if(!$pkg){throw 'OpenAI.Codex is not installed'}",
    "$app=(Get-AppxPackageManifest $pkg).Package.Applications.Application | Where-Object Id -eq 'App'",
    "$file=Join-Path $pkg.InstallLocation $app.Executable",
    "$ico=Join-Path (Split-Path -Parent $file) 'resources/chatgpt-app-dark.ico'",
    "if(!(Test-Path -LiteralPath $ico -PathType Leaf)){throw 'The installed white app icon is missing'}",
    "$ico"
  ].join(';'));
  return icon;
}
function install(){
  const [major,minor]=process.versions.node.split('.').map(Number);
  if(major<22||major===22&&minor<13)throw Error('需要 Node.js 22.13 或更高版本。');
  const compiler=join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
  const icon=officialIcon();
  const stage=mkdtempSync(join(project,'.cw-build-'));
  const output=join(stage,'ChatGPT.exe');
  try{
    execFileSync(compiler,['/nologo','/codepage:65001','/target:winexe','/platform:x64','/optimize+',
      '/win32icon:'+icon,'/out:'+output,'/reference:System.Windows.Forms.dll',join(project,'src','Launcher.cs')],{stdio:'inherit'});
    checkLauncher();
    renameSync(output,exe);
  }finally{
    if(existsSync(output))unlinkSync(output);
    rmdirSync(stage);
  }
  console.log('已生成便携版 '+exe);
}
function uninstall(){
  checkPath(data,true);
  if(existsSync(exe))unlinkSync(exe);
  if(existsSync(data)){
    for(const name of readdirSync(data)){
      if(!/^settings\.json(?:\.\d+\.tmp)?$/.test(name))continue;
      const path=join(data,name);
      checkPath(path);
      unlinkSync(path);
    }
    if(!readdirSync(data).length)rmdirSync(data);
  }
  console.log('已清除便携版启动器和个人设置，源码保留。');
}
try{
  if(process.platform!=='win32')throw Error('仅支持 Windows');
  checkLauncher();
  if(process.argv[2]==='install')install();
  else if(process.argv[2]==='uninstall')uninstall();
  else throw Error('node setup.mjs install | uninstall');
}catch(e){console.error(e.message);process.exitCode=1}
