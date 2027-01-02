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
 const button=q('.cdw-wallpaper-button').shadowRoot.querySelector('button');
 const glyph=button.querySelector('svg');
 check(button.getBoundingClientRect().width===28 && glyph.getBoundingClientRect().width===15,'compact icon, full hit area');
 check(getComputedStyle(glyph).opacity==='0.5','muted menu icon');
 q('[role=menubar]').style.width='315px';
 api.tick();
 check(menuGap()>=0,'resized menu overlap');
 check(backing()==='rgb(34, 34, 34)','native backing');
 check(css('[data-radix-menubar-content]').backgroundColor==='rgb(34, 34, 34)' && css('[data-radix-menubar-content]').backdropFilter==='none','native menubar menu');
 window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyB',ctrlKey:true,altKey:true}));
 check(!item('dialog').open&&!layer()&&!q('[data-cdw-clear]'),'unmodified without picture');
 check(item('.restart-toast').hidden,'toast hidden by default');
 api.setUpdate({version:'1.1.0',latestVersion:'1.1.0',phase:'updated',autoUpdate:true,needsRestart:true,promptRestart:true,canRestart:true,message:'已更新至 v1.1.0，下次启动生效'});
 check(!item('.restart-toast').hidden && item('.toast-title').textContent.includes('1.1.0') && !item('.toast-restart').hidden,'restart toast shown');
 item('.toast-later').click();
 check(item('.restart-toast').hidden && api.tick().dismissRestart===true,'toast dismissed');
 api.setUpdate({promptRestart:true});
 check(!item('.restart-toast').hidden,'toast re-shown');
 item('.toast-restart').click();
 check(item('.toast-restart').textContent==='重启中…' && api.tick().restartApp===true,'restart emitted');
 api.setUpdate({version:'1.0.0',latestVersion:'1.0.0',phase:'idle',needsRestart:false,promptRestart:false,canRestart:true,message:''});
 open();
 check(item('dialog').open && !item('.preview img').hasAttribute('src'),'empty preview');
 check(!item('.update-toggle').disabled && !item('.update-check').disabled,'update controls enabled without picture');
 item('.update-toggle').click();
 item('.update-check').click();
 const updateTick=api.tick();
 check(updateTick.autoUpdate===false && updateTick.checkUpdate===true,'update actions emitted');
 const updateTick2=api.tick();
 check(updateTick2.autoUpdate===null && updateTick2.checkUpdate===false,'update actions cleared');
 api.setUpdate({version:'1.1.0',latestVersion:'1.1.0',phase:'updated',autoUpdate:true,needsRestart:true,promptRestart:true,canRestart:true,message:'已更新至 v1.1.0，下次启动生效'});
 check(item('.update-ver').textContent==='v1.1.0' && item('.update-status').textContent.includes('1.1.0') && item('.update-toggle').getAttribute('aria-checked')==='true' && !item('.update-restart').hidden && item('.restart-toast').hidden,'update status and panel restart rendered');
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
 const composer=()=>css('.input-wrap > [data-composer-layout]');
 const darkColor=composer().backgroundColor;
 const plate=()=>css('.input-wrap','::before');
 const homeRoot=()=>css('.home-wrap > [data-composer-layout]');
 const homeBody=()=>css('.home-wrap [data-composer-body]');
 const homePlate=()=>css('.home-wrap > [data-composer-layout]','::before');
 const inlineComposer=()=>css('.inline-wrap > [data-composer-layout]');
 check(darkColor.includes('0.48') && composer().backdropFilter==='blur(16px) saturate(1.28)','dark glass');
 check(composer().filter==='none' && plate().pointerEvents==='none','sharp controls and unobstructed input');
 check(plate().backgroundColor==='rgb(24, 24, 24)' && plate().backgroundImage.includes('data:image/webp') && plate().backgroundAttachment.includes('fixed'),'wallpaper between glass and transcript');
 check(homeRoot().backgroundColor===clear && homeRoot().backdropFilter==='none' && homeRoot().boxShadow==='none','home composer wrapper stays transparent without square corners');
 check(homeBody().backgroundColor.includes('0.48') && homeBody().backdropFilter==='blur(16px) saturate(1.28)' && homeBody().zIndex==='10','home composer body gets frosted glass');
 check(css('.home-wrap','::before').content==='none' && homePlate().backgroundColor==='rgb(24, 24, 24)' && homePlate().backgroundImage.includes('data:image/webp') && homePlate().zIndex==='1' && homePlate().borderRadius==='22px','home composer backing matches rounded body');
 check(inlineComposer().backgroundColor===clear && inlineComposer().backdropFilter==='none' && css('.inline-wrap','::before').content==='none','inline composer stays clear');
 document.documentElement.className='light';
 q('#root').style.setProperty('--color-surface','#fff');
 api.tick();
 check(composer().backgroundColor.includes('0.86') && composer().backdropFilter==='blur(22px) saturate(1.6)','light glass');
 check(homeBody().backgroundColor.includes('0.86') && homeBody().backdropFilter==='blur(22px) saturate(1.6)','light home glass');
 check(css('[data-radix-menubar-content]').backgroundColor.includes('0.78') && css('[data-radix-menubar-content]').backdropFilter==='blur(22px) saturate(1.5)','light glass menubar menu');
 document.documentElement.className='dark';
 q('#root').style.removeProperty('--color-surface');
 api.tick();
 const mode=item('[name=composer]');
 const transparency=item('[name=composerTransparency]'),blur=item('[name=composerBlur]');
 const adjust=(input,value)=>{input.value=value;input.dispatchEvent(new Event('input'))};
 check(transparency.value==='52' && blur.value==='16','theme defaults');
 check(mode.value==='frost' && mode.selectedOptions[0].textContent==='通透磨砂' && css('.footer','::before').backdropFilter==='none','glass without footer band');
 mode.value='native';mode.dispatchEvent(new Event('change'));
 check(plate().content==='none' && homePlate().content==='none' && composer().backgroundColor===clear && homeBody().backgroundColor===clear && backing()===clear && item('.glass-options').hidden,'native composer with wallpaper');
 mode.value='frost';mode.dispatchEvent(new Event('change'));
 check(composer().backgroundColor===darkColor && homeBody().backgroundColor===darkColor,'restore glass');
 for(const key of ['[data-app-shell-titlebar]','[data-code-block]','[data-markdown-copy]','.bg-user-message','[data-radix-menubar-content]','[data-radix-menu-content]','.menu-list']){
  const s=css(key);
  check(s.backgroundImage==='none' && s.backgroundColor.includes(' / 0.') && s.backdropFilter.includes('blur'),'glass '+key);
 }
 check(css('[data-radix-menubar-content]').backgroundColor.includes('0.68') && css('[data-radix-menubar-content]').backdropFilter==='blur(20px) saturate(1.4)' && css('[data-radix-menubar-content]').borderRadius==='8px','dark glass menubar menu');
 check(css('[data-radix-menubar-content] [role=separator]').backgroundColor.includes(' / 0.'),'glass menu separator');
 check(css('[data-markdown-copy]','::before').backgroundColor===clear,'code header backing');
 check(css('[role=dialog]').backgroundColor==='rgb(34, 34, 34)','dialog preserved');
 item('.toggle').click();
 check(composer().backgroundImage==='none' && composer().backgroundColor===clear,'restore composer');
 check(css('[data-radix-menubar-content]').backgroundColor==='rgb(34, 34, 34)' && css('[data-radix-menubar-content]').backdropFilter==='none','restore menubar menu');
 check(!layer() && backing()==='rgb(34, 34, 34)' && css('[data-app-shell-fade]').backgroundImage!=='none','toggle');
 item('.toggle').click();
 for(const [k,v] of [['opacity',33],['blur',7],['position','top right'],['fit','contain']]){
  const input=item('[name='+k+']');input.value=v;input.dispatchEvent(new Event(typeof v==='number'?'input':'change'));
 }
 check(plate().backgroundSize.endsWith('contain') && plate().backgroundPosition.endsWith('100% 0%') && composer().backdropFilter.startsWith('blur(16px)'),'wallpaper blur independent of composer');
 adjust(transparency,100);
 check(composer().backgroundColor.endsWith(', 0)') && composer().backdropFilter.startsWith('blur(16px)'),'transparent glass');
 adjust(blur,0);
 check(composer().backdropFilter.startsWith('blur(0px)'),'no glass blur');
 adjust(transparency,65);
 adjust(blur,28);
 check(composer().backgroundColor.includes('0.35') && composer().backdropFilter.startsWith('blur(28px)') && homeBody().backgroundColor.includes('0.35') && homeBody().backdropFilter.startsWith('blur(28px)') && !item('.glass-options').hidden,'preview custom glass');
 check(layer().firstChild.style.opacity==='0.33' && layer().firstChild.style.filter==='blur(7px)','unchanged wallpaper');
 item('.primary').click();
 const state=api.tick().pending;
 check(state.composerTransparency===65 && state.composerBlur===28,'save glass');
 check(state?.image.startsWith('data:image/webp;')&&state.opacity===33&&state.blur===7&&state.position==='top right'&&state.fit==='contain'&&state.composer==='frost','save');
 api.ack(true);
 check(!item('dialog').open,'ack');
 open();
 item('.defaults').click();
 check(transparency.value==='52' && blur.value==='16' && item('[name=blur]').value==='7','glass reset only');
 item('footer button').click();
 check(composer().backgroundColor.includes('0.35') && composer().backdropFilter.startsWith('blur(28px)'),'cancel reset');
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
 check(next.querySelector('[name=composerTransparency]').value==='65' && next.querySelector('[name=composerBlur]').value==='28','restore glass after remount');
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
 [data-app-shell-surface-backing]::before,[role=dialog],[data-markdown-copy]::before,.footer::after,.bg-codex-application-menu,[data-radix-menu-content],[data-radix-menubar-content] [role=separator]{content:"";background:#222}
 .menu-list{background:var(--menu-background-color,#222);backdrop-filter:var(--menu-backdrop-filter,none)}
 [data-app-shell-fade],.footer::before,[data-code-block],[data-markdown-copy]{content:"";background:linear-gradient(#222,#333)}
 </style><body><div id="root"><nav><div role="menubar"></div></nav>
 <div data-app-shell-surface-backing></div>
 <main data-app-shell-main-surface>
  <header data-app-shell-titlebar></header><div data-app-shell-fade></div>
  <div class="thread-scroll-container">
   <div class="bg-user-message"></div>
   <div data-code-block><div data-markdown-copy></div><div data-code-block-source></div></div>
   <div class="footer"><div data-thread-scroll-footer><div class="relative input-wrap"><div data-composer-layout="multiline" data-composer-surface-variant="default"><div data-composer-body></div></div></div></div></div>
   <div class="relative home-wrap"><div data-composer-layout="multiline" data-composer-surface-variant="default" style="--composer-border-radius:22px"><div data-composer-body data-composer-layout="multiline" style="border-radius:22px"></div></div></div>
   <div class="relative inline-wrap"><div data-composer-layout="multiline" data-composer-surface-variant="inline"><div data-composer-body></div></div></div>
  </div><div role="dialog"></div>
 </main></div><div data-radix-popper-content-wrapper><div role="menu" data-radix-menubar-content class="bg-codex-application-menu"><div role="separator"></div></div></div><div data-radix-popper-content-wrapper><div role="menu" data-radix-menu-content></div></div><div data-radix-popper-content-wrapper><div class="menu-list"></div></div><script>${mount.toString()};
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

