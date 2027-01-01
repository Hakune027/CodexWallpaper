import {mount} from '../src/view.mjs';
import {mkdtempSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
async function check(){
 const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const q=s=>document.querySelector(s);
 const settings={enabled:true,image:'',opacity:16,blur:0,position:'center',fit:'cover'};
 mount(settings);
 const api=window.__codexWallpaper;
 const ui=q('.cdw-wallpaper-settings').shadowRoot;
 const item=s=>ui.querySelector(s);
 const open=()=>q('.cdw-wallpaper-button').shadowRoot.querySelector('button').click();
 const layer=()=>q('.cdw-wallpaper-layer');
 const css=(selector,pseudo)=>getComputedStyle(q(selector),pseudo);
 const backing=()=>css('[data-app-shell-surface-backing]','::before').backgroundColor;
 const menuGap=()=>q('.cdw-wallpaper-button').getBoundingClientRect().left-q('[role=menubar]').getBoundingClientRect().right;
 check(menuGap()>=0,'menu overlap');
 q('[role=menubar]').style.width='315px';
 api.tick();
 check(menuGap()>=0,'resized menu overlap');
 check(backing()==='rgb(34, 34, 34)','native backing');
 window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyB',ctrlKey:true,altKey:true}));
 check(!item('dialog').open&&!layer()&&!q('[data-cdw-clear]'),'unmodified without picture');
 open();
 check(item('dialog').open && !item('.preview img').hasAttribute('src'),'empty preview');
 const file=item('input[type=file]');
 const canvas=document.createElement('canvas');
 canvas.width=64;canvas.height=32;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#123456';ctx.fillRect(0,0,64,32);
 const blob=await new Promise(r=>canvas.toBlob(r));
 const transfer=new DataTransfer();
 transfer.items.add(new File([blob],'local.png',{type:'image/png'}));
 file.files=transfer.files;file.dispatchEvent(new Event('change'));
 for(let n=0;n<150&&item('.primary').disabled;n++)await new Promise(r=>setTimeout(r,15));
 check(layer()?.offsetWidth===innerWidth && q('[data-cdw-clear]'),'image selected '+layer()?.offsetWidth+' '+innerWidth+' '+item('.status').textContent);
 const clear='rgba(0, 0, 0, 0)';
 check(backing()===clear && css('main').backgroundColor===clear,'main backing');
 check(css('[data-app-shell-fade]').backgroundImage==='none','header fade');
 check(css('.footer','::after').backgroundColor===clear && css('.footer','::before').backgroundImage==='none','footer backing');
 const composer=()=>css('[data-composer-layout]');
 for(let i=0;i<60&&!composer().backgroundImage.includes('data:image/');i++)await new Promise(r=>setTimeout(r,15));
 check(composer().backgroundImage.includes('data:image/webp') && composer().backgroundColor==='rgb(24, 24, 24)','opaque frosted wallpaper');
 check(composer().filter==='none' && composer().backgroundAttachment.endsWith('fixed'),'sharp controls and fixed wallpaper');
 for(const key of ['[data-app-shell-titlebar]','[data-code-block]','[data-markdown-copy]','.bg-user-message']){
  const s=css(key);
  check(s.backgroundImage==='none' && s.backgroundColor.includes(' / 0.') && s.backdropFilter.includes('blur'),'glass '+key);
 }
 check(css('[data-markdown-copy]','::before').backgroundColor===clear,'code header backing');
 check(css('[role=dialog]').backgroundColor==='rgb(34, 34, 34)','dialog preserved');
 item('.toggle').click();
 check(composer().backgroundImage==='none' && composer().backgroundColor===clear,'restore composer');
 check(!layer() && backing()==='rgb(34, 34, 34)' && css('[data-app-shell-fade]').backgroundImage!=='none','toggle');
 item('.toggle').click();
 for(const [k,v] of [['opacity',33],['blur',7],['position','top right'],['fit','contain']]){
  const input=item('[name='+k+']');input.value=v;input.dispatchEvent(new Event(typeof v==='number'?'input':'change'));
 }
 check(composer().backgroundSize.endsWith('contain') && composer().backgroundPosition.endsWith('100% 0%'),'composer alignment');
 item('.primary').click();
 const state=api.tick().pending;
 check(state?.image.startsWith('data:image/webp;')&&state.opacity===33&&state.blur===7&&state.position==='top right'&&state.fit==='contain','save');
 api.ack(true);
 check(!item('dialog').open,'ack');
 open();
 item('.link').click();
 check(!layer(),'clear preview');
 item('footer button').click();
 check(layer(),'cancel');
 api.remove();
 check(!q('[data-cdw-clear], [data-cdw-root]'),'cleanup');
 mount(state);
 check(layer().firstChild.style.opacity==='0.33','restore');
 open();
 const next=q('.cdw-wallpaper-settings').shadowRoot;
 next.querySelector('.link').click();
 next.querySelector('.primary').click();
 const cleared=window.__codexWallpaper.tick().pending;
 check(!cleared.image&&!cleared.enabled&&!layer(),'remove');
 window.__codexWallpaper.remove();
 return 'pass';
}
const dir=mkdtempSync(join(tmpdir(),'cw-ui-'));
const page=`<!doctype html><html class="dark"><style>
 body{margin:0;overflow:hidden}#root{display:flex;height:100vh;background:#222;--color-surface:#181818}
 nav{width:220px}main{flex:1}main,nav{background:#333}
 [role=menubar]{position:fixed;top:4px;left:0;width:260px;height:28px}
 [data-app-shell-surface-backing]::before,[role=dialog],[data-markdown-copy]::before,.footer::after{content:"";background:#222}
 [data-app-shell-fade],.footer::before,[data-code-block],[data-markdown-copy]{content:"";background:linear-gradient(#222,#333)}
 </style><body><div id="root"><nav><div role="menubar"></div></nav>
 <div data-app-shell-surface-backing></div>
 <main data-app-shell-main-surface>
  <header data-app-shell-titlebar></header><div data-app-shell-fade></div>
  <div class="thread-scroll-container">
   <div class="bg-user-message"></div>
   <div data-code-block><div data-markdown-copy></div><div data-code-block-source></div></div>
   <div class="footer"><div data-thread-scroll-footer><div data-composer-layout data-composer-surface-variant></div></div></div>
  </div><div role="dialog"></div>
 </main></div><script>${mount.toString()};
 (${check.toString()})().catch(e=>e.message).then(x=>fetch('/result?'+encodeURIComponent(x)))</script>`;
// On Windows the Edge launcher can return before the headless child writes stdout.
const result=Promise.withResolvers();
const server=createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('Content-Type','text/html;charset=utf-8');res.end(page);return}
 if(req.url.startsWith('/result?'))result.resolve(decodeURIComponent(req.url.slice(8)));
 res.writeHead(204).end();
});
try{
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 const {stderr}=await promisify(execFile)(join(process.env['ProgramFiles(x86)'],'Microsoft','Edge','Application','msedge.exe'),
 ['--headless=new','--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+join(dir,'profile'),'--virtual-time-budget=5000','--dump-dom','http://127.0.0.1:'+server.address().port+'/'],
 {encoding:'utf8',windowsHide:true,timeout:25000,maxBuffer:8e6});
 const answer=await Promise.race([result.promise,delay(10000,'No UI result: '+stderr.slice(-400),{ref:false})]);
 assert.equal(answer,'pass');
 console.log('UI passed');
}finally{
 server.close();
 // Edge can still be flushing the isolated profile after its launcher exits.
 await delay(2500);
 await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:250});
}

