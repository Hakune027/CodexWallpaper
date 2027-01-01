import {readFile, writeFile, mkdir, rename, stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {
  VERSION,
  describeUpdateResult,
  loadUpdateState,
  readInstalledVersion,
  runUpdate,
  saveUpdateState
} from './update.mjs';

// A sign-in change can replace the renderer while the helper stays alive.
// Recheck the on-disk view at each mount instead of pinning it at startup.
async function currentView(){
  const url=new URL('./view.mjs',import.meta.url);
  const {mtimeNs,size}=await stat(url,{bigint:true});
  const stamp=mtimeNs+'-'+size;
  url.searchParams.set('version',stamp);
  const {mount}=await import(url.href);
  return {code:mount.toString(),stamp};
}

const projectRoot=fileURLToPath(new URL('../',import.meta.url));
const data=fileURLToPath(new URL('../data/',import.meta.url));
const settings = join(data, 'settings.json');
const maxLength = 12 * 1024 * 1024;
const world = 'cdw-wallpaper-v1';
const key = 'globalThis.__codexWallpaper';
const positions = ['center','top','bottom','left','right','top left','top right','bottom left','bottom right'];
const defaults = {enabled:false, image:'', opacity:16, blur:0, fit:'cover', position:'center',
  composer:'frost', composerTransparency:null, composerBlur:null};

export function validate(s) {
  if(s)s={composer:defaults.composer,composerTransparency:null,composerBlur:null,...s};
  if (!s || typeof s.enabled !== 'boolean' ||
      !Number.isInteger(s.opacity) || s.opacity<0 || s.opacity>100 ||
      !Number.isInteger(s.blur) || s.blur<0 || s.blur>32 ||
      !['frost','native'].includes(s.composer) ||
      !(s.composerTransparency===null || Number.isInteger(s.composerTransparency) && s.composerTransparency>=0 && s.composerTransparency<=100) ||
      !(s.composerBlur===null || Number.isInteger(s.composerBlur) && s.composerBlur>=0 && s.composerBlur<=48) ||
      !['cover','contain','fill'].includes(s.fit) ||
      !positions.includes(s.position) ||
      typeof s.image!=='string' || s.image.length>maxLength) throw Error('设置格式不正确');
  if (s.image) {
    const prefix='data:image/webp;base64,';
    if(!s.image.startsWith(prefix) || /[^A-Za-z0-9+/=]/.test(s.image.slice(prefix.length))) throw Error('图片类型不正确');
    const buf=Buffer.from(s.image.slice(prefix.length),'base64');
    if(buf.length<12 || buf.toString('ascii',0,4)!=='RIFF'||buf.toString('ascii',8,12)!=='WEBP'||
       buf.readUInt32LE(4)+8!==buf.length) throw Error('无效图片');
  }
  return Object.fromEntries(Object.keys(defaults).map(k=>[k,s[k]]));
}

async function load() {
  try {
    if ((await stat(settings)).size>maxLength+1024) throw Error();
    const raw = JSON.parse(await readFile(settings,'utf8'));
    return validate({...defaults, ...raw});
  } catch {
    return {...defaults};
  }
}

async function save(s) {
  await mkdir(data,{recursive:true});
  const tmp=settings+'.'+process.pid+'.tmp';
  await writeFile(tmp, JSON.stringify(s),{mode:0o600});
  await rename(tmp,settings);
}
export function isApp(value){
  const url=URL.parse(value);
  return !!url && url.protocol==='app:' && url.host==='-' && !url.username && !url.password &&
    (url.pathname==='/' || url.pathname==='/index.html' || /^\/(?:local|thread|new|project|settings|workspace|t)(?:\/|$)/.test(url.pathname));
}
export function eligible(t,port){
  return t.type==='page' && isApp(t.url) && /^[a-z0-9-]+$/i.test(t.id) &&
    t.webSocketDebuggerUrl==='ws://127.0.0.1:'+port+'/devtools/page/'+t.id;
}
export async function discover(port){
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('端口无效');
  const res=await fetch('http://127.0.0.1:'+port+'/json/list',{redirect:'error',signal:AbortSignal.timeout(2200)});
  if(!res.ok)throw Error('接口不可用');
  return (await res.json()).filter(t=>eligible(t,port));
}

export async function connect(t) {
  const ws=new WebSocket(t.webSocketDebuggerUrl);
  let seq=0, contextId;
  const requests=new Map();
  const close=()=>{
    for(const r of requests.values()) r.reject(Error('closed'));
    requests.clear();
    ws.close();
  };
  ws.onclose=close;
  ws.onmessage=({data})=>{
    const m=JSON.parse(data);
    const pending=requests.get(m.id);
    if(pending) m.error ? pending.reject(Error(m.error.message)) : pending.resolve(m.result);
  };
  async function call(method,params) {
    const n=++seq;
    let timer;
    try {
      return await new Promise((resolve,reject)=>{
        requests.set(n,{resolve,reject});
        timer=setTimeout(()=>reject(Error('timeout')),5000);
        ws.send(JSON.stringify({id:n,method,params}));
      });
    } finally {clearTimeout(timer); requests.delete(n)}
  }
  const origin=JSON.stringify(new URL(t.url).host);
  const run=async expr=>{
    const r=await call('Runtime.evaluate',{contextId,expression:'location.protocol==="app:"&&location.host==='+origin+'?('+expr+'):null',returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails) throw Error('视图已卸载');
    return r.result.value;
  };
  try {
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('timeout')),3500);
      ws.onopen=()=>{clearTimeout(timer);resolve()};
      ws.onerror=()=>{clearTimeout(timer);reject(Error('ws'))};
    });
    const tree=await call('Page.getFrameTree',{});
    const frame=tree.frameTree.frame;
    if(!isApp(frame.url)) throw Error('页面已变更');
    ({executionContextId:contextId}=await call('Page.createIsolatedWorld',{frameId:frame.id,worldName:world}));
    if(!await run('!!document.querySelector("#root > *") && innerWidth>360 && innerHeight>260')) throw Error("页面未就绪");
    return {run,close,rev:-1};
  } catch(e){close();throw e}
}

export async function service(port,alive,ready,quit,options={}){
  let state=await load(), revision=0, stopped=false, timer;
  let updateRev=0, viewStamp='', updating=null, autoTriggered=false, promptedVersion='';
  const canRestart=options.canRestart ?? process.env.CW_RESTART_CAPABLE==='1';
  const savedUpdate=loadUpdateState(projectRoot);
  let updateInfo={
    version:readInstalledVersion(projectRoot,VERSION),
    phase:'idle',
    latestVersion:readInstalledVersion(projectRoot,VERSION),
    needsRestart:false,
    promptRestart:false,
    canRestart,
    autoUpdate:savedUpdate.autoUpdate,
    message:''
  };
  const clients=new Map();
  const drop=k=>{clients.get(k)?.close();clients.delete(k)};
  function setUpdateInfo(patch){
    updateInfo={...updateInfo,...patch};
    updateRev++;
  }
  function triggerUpdate(force=false){
    if(updating)return updating;
    updating=(async()=>{
      try{
        const res=await runUpdate({
          root:projectRoot,
          force,
          rebuild:'auto',
          onProgress:({phase,latestVersion})=>{
            const message=phase==='checking'?'正在检查更新…'
              :phase==='downloading'?`正在下载 v${latestVersion}…`
              :phase==='applying'?`正在安装 v${latestVersion}…`
              :phase==='rebuilding'?'正在重新编译启动器…':'';
            setUpdateInfo({phase,latestVersion:latestVersion||updateInfo.latestVersion,message});
          }
        });
        const nextVersion=res.status==='updated'?res.latestVersion:readInstalledVersion(projectRoot,VERSION);
        const showMessage=force || res.status==='updated';
        const needsRestart=Boolean(res.needsRestart);
        const shouldPrompt=res.status==='updated' && needsRestart && promptedVersion!==nextVersion;
        if(shouldPrompt)promptedVersion=nextVersion;
        setUpdateInfo({
          version:nextVersion,
          phase:res.status==='skipped'?'idle':res.status,
          latestVersion:res.latestVersion||nextVersion,
          needsRestart,
          promptRestart:shouldPrompt?true:updateInfo.promptRestart,
          message:showMessage?describeUpdateResult(res):''
        });
        if(res.status==='updated' && res.viewChanged){
          try{viewStamp=(await currentView()).stamp}catch{}
        }
      }catch(e){
        setUpdateInfo({
          phase:force?'error':'idle',
          message:force?(e?.message||'检查更新失败'):''
        });
      }finally{
        updating=null;
      }
    })();
    return updating;
  }
  async function sync(t) {
    const k=t.webSocketDebuggerUrl;
    try {
      let c=clients.get(k);
      if(!c){
        c=await connect(t);
        if(stopped){c.close();return}
        clients.set(k,c);
        const view=await currentView();
        viewStamp=view.stamp;
        if(!await c.run('('+view.code+')('+JSON.stringify(state)+','+JSON.stringify(updateInfo)+')')) throw Error();
        c.rev=revision;
        c.updateRev=updateRev;
        c.viewStamp=view.stamp;
      }
      const m=await c.run(key+'?.tick()');
      if(!m) throw Error();
      if(typeof m.autoUpdate==='boolean'){
        saveUpdateState(projectRoot,{autoUpdate:m.autoUpdate});
        setUpdateInfo({
          autoUpdate:m.autoUpdate,
          message:m.autoUpdate?'已开启自动更新':'已关闭自动更新'
        });
      }
      if(m.dismissRestart) setUpdateInfo({promptRestart:false});
      if(m.restartApp){
        setUpdateInfo({phase:'restarting',promptRestart:false,message:'正在重启应用…'});
        return stop(42);
      }
      if(m.checkUpdate) void triggerUpdate(true);
      if(m.pending) {
        let next;
        try {
          next=validate(m.pending);
          await save(next);
        } catch {
          await c.run(key+'.ack(false)');
          return;
        }
        state=next; c.rev=++revision;
        await c.run(key+'.ack(true)');
      } else if(viewStamp && c.viewStamp!==viewStamp && !m.editing) {
        const view=await currentView();
        viewStamp=view.stamp;
        if(!await c.run('('+view.code+')('+JSON.stringify(state)+','+JSON.stringify(updateInfo)+')')) throw Error();
        c.rev=revision;
        c.updateRev=updateRev;
        c.viewStamp=view.stamp;
      } else {
        if(c.rev!==revision && !m.editing) {
          await c.run(key+'.restore('+JSON.stringify(state)+')');
          c.rev=revision;
        }
        if(c.updateRev!==updateRev){
          await c.run(key+'?.setUpdate?.('+JSON.stringify(updateInfo)+')');
          c.updateRev=updateRev;
        }
      }
    } catch {drop(k)}
  }
  async function poll(){
    try{
      if(!alive())return stop();
      const targets=await discover(port);
      for(const k of clients.keys()) if(!targets.some(t=>t.webSocketDebuggerUrl===k))drop(k);
      for(const t of targets)if(!stopped)await sync(t);
      if(clients.size){
        ready();
        if(!autoTriggered && options.autoUpdate!==false){
          autoTriggered=true;
          void triggerUpdate(false);
        }
      }
    } catch { /* Codex may still be starting. Retry on the next poll. */ }
    if(!stopped) timer=setTimeout(poll, clients.size?1200:3000);
  }
  async function stop(code=0){
    stopped=true;clearTimeout(timer);
    await Promise.allSettled([...clients.values()].map(c=>c.run(key+'?.remove()').finally(c.close)));
    quit(code);
  }
  process.once('SIGTERM',()=>stop(0));process.once('SIGINT',()=>stop(0));
  await poll();
}
