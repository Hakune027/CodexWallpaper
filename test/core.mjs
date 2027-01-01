import fs from 'node:fs';
import os from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';

import {pathToFileURL} from 'node:url';

const root=fs.mkdtempSync(join(os.tmpdir(),'cw-storage-'));
fs.mkdirSync(join(root,'src'));
for(const file of ['main.mjs','view.mjs','update.mjs'])fs.copyFileSync(new URL('../src/'+file,import.meta.url),join(root,'src',file));
fs.copyFileSync(new URL('../setup.mjs',import.meta.url),join(root,'setup.mjs'));

try{
  const {eligible,validate,service}=await import(pathToFileURL(join(root,'src','main.mjs')));
  const target={type:'page',id:'ABC',url:'app://-/index.html',webSocketDebuggerUrl:'ws://127.0.0.1:51111/devtools/page/ABC'};
  assert(eligible(target,51111));
  for(const patch of [{type:'iframe'},{id:'wrong'},{url:'https://example.org/'},{url:'app://fs/file'},{url:'app://-/application-network'},{webSocketDebuggerUrl:'ws://localhost:9999/devtools/page/ABC'}])
    assert(!eligible({...target,...patch},51111));
  const cfg={enabled:true,opacity:33,fit:'cover',position:'top left',blur:5,image:'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA'};
  assert.deepEqual(validate(cfg),{...cfg,composer:'frost',composerTransparency:null,composerBlur:null});
  cfg.composer='native';
  cfg.composerTransparency=63;
  cfg.composerBlur=27;
  assert.deepEqual(validate(cfg),cfg);
  for(const key of ['composerTransparency','composerBlur']){
    const max=key==='composerTransparency'?100:48;
    for(const bad of [-1,max+1,12.5,'18'])assert.throws(()=>validate({...cfg,[key]:bad}));
    for(const value of [0,max,null])assert.equal(validate({...cfg,[key]:value})[key],value);
  }
  assert.throws(()=>validate({...cfg,composer:'invalid'}));
  for(const patch of [{image:'file:///test'},{opacity:-1},{fit:'invalid'},{blur:90}])assert.throws(()=>validate({...cfg,...patch}));
  globalThis.fetch=async()=>({ok:true,json:async()=>[target]});
  let ack=false,seen=false,ticks=0;
  const mounts=[];
  globalThis.WebSocket=class {
    constructor(){queueMicrotask(()=>this.onopen())}
    send(data){
      const {id,method,params}=JSON.parse(data);
      const expr=params.expression||'';
      if(expr.includes('.ack(true)'))ack=true;
      if(expr.includes('function mount('))mounts.push(expr);
      // Save once, then simulate a destroyed page context during account switch.
      let value=true;
      if(expr.includes('?.tick()')){
        ticks++;
        value=ticks===1?{pending:cfg}:ticks===2?null:{editing:false};
      }
      let result={result:{value}};
      if(method==='Page.getFrameTree')result={frameTree:{frame:{id:'test',url:target.url}}};
      if(method==='Page.createIsolatedWorld')result={executionContextId:42};
      queueMicrotask(()=>this.onmessage({data:JSON.stringify({id,result})}));
    }
    close(){}
  };
  const dir=root;
  await new Promise((done,fail)=>{
    let polls=0;
    service(51111,()=>++polls<=3,()=>{
      if(!seen){
        const file=join(root,'src','view.mjs');
        fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('function mount(initial, initialUpdate = null) {','function mount(initial, initialUpdate = null) { /* updated view */'));
        seen=true;
      }
    },done,{autoUpdate:false}).catch(fail);
  });
  assert(ack&&seen);
  assert.equal(mounts.length,2);
  assert(!mounts[0].includes('updated view'));
  assert(mounts[1].includes('updated view') && mounts[1].includes(cfg.image));
  assert.deepEqual(JSON.parse(fs.readFileSync(join(dir,'data','settings.json'))),cfg);

  // Verify restartApp triggers exit code 42
  ticks=0;
  const origSend=globalThis.WebSocket.prototype.send;
  globalThis.WebSocket.prototype.send=function(data){
    const {id,method,params}=JSON.parse(data);
    const expr=params.expression||'';
    let value=true;
    if(expr.includes('?.tick()'))value={editing:false,restartApp:true};
    let result={result:{value}};
    if(method==='Page.getFrameTree')result={frameTree:{frame:{id:'test',url:target.url}}};
    if(method==='Page.createIsolatedWorld')result={executionContextId:42};
    queueMicrotask(()=>this.onmessage({data:JSON.stringify({id,result})}));
  };
  const exitCode=await new Promise((done,fail)=>service(51111,()=>true,()=>{},done,{autoUpdate:false,canRestart:true}).catch(fail));
  globalThis.WebSocket.prototype.send=origSend;
  assert.equal(exitCode,42);

  fs.copyFileSync(new URL('../src/Launcher.cs',import.meta.url),join(root,'src','Launcher.cs'));
  fs.writeFileSync(join(root,'data','update.json'),JSON.stringify({autoUpdate:true,checkedAt:1}));
  fs.writeFileSync(join(root,'photo.png'),'original');

  process.argv[2]='uninstall';
  await import(pathToFileURL(join(root,'setup.mjs')));
  assert(!fs.existsSync(join(dir,"data","settings.json")));assert(!fs.existsSync(join(dir,"data","update.json")));assert(fs.existsSync(join(root,'photo.png')));
  console.log('PASS: target isolation, validation, account-switch remount with updated view, persistence and sandboxed removal');
}finally{fs.rmSync(root,{recursive:true,force:true})}
