// This function is self-contained. It runs in an isolated world in the Codex main frame.
export function mount(initial) {
  const D = document, W = globalThis;
  W.__codexWallpaper?.remove();
  const ac = new AbortController();
  const listen=(el,type,fn,capture=false)=>el.addEventListener(type,fn,{signal:ac.signal,capture});
  function el(tag,parent,cls='',text=''){
    const n=D.createElement(tag);
    if(cls)n.className=cls;
    if(text)n.textContent=text;
    parent?.append(n);
    return n;
  }
  function root(tag){
    const n=el('div',null,'cdw-wallpaper-'+tag);
    n.dataset.cdwRoot=tag;
    return n;
  }
  function svg(parent,path,size=17){
    const icon=D.createElementNS('http://www.w3.org/2000/svg','svg');
    for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linejoin':'round','stroke-linecap':'round','aria-hidden':'true'})) icon.setAttribute(k,v);
    const line=D.createElementNS(icon.namespaceURI,'path');
    line.setAttribute('d',path);icon.append(line);parent.append(icon);
  }
  function isOpaqueColor(color){
    if(!color||color==='transparent'||color==='none')return false;
    const slash=color.match(/\/\s*([\d.]+)(%?)\s*\)$/);
    if(slash){
      const a=parseFloat(slash[1])/(slash[2]?100:1);
      return a>0.01;
    }
    const legacy=color.match(/^(?:rgba|hsla)\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\s*\)$/i);
    if(legacy)return parseFloat(legacy[1])>0.01;
    return /^(?:rgb|hsl|oklch|oklab|lab|lch|color)\(/i.test(color);
  }
  function isDarkTheme(node){
    if(D.querySelector('html.dark,body.dark,html[data-theme="dark"],body[data-theme="dark"],#root > .dark'))return true;
    if(D.querySelector('html.light,body.light,html[data-theme="light"],body[data-theme="light"],#root > .light'))return false;
    for(const target of [layer,node,D.body,D.documentElement]){
      if(!target||!target.isConnected)continue;
      const bg=getComputedStyle(target).backgroundColor||'';
      if(!isOpaqueColor(bg))continue;
      const rgb=bg.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
      if(rgb){
        const lum=0.2126*Number(rgb[1])+0.7152*Number(rgb[2])+0.0722*Number(rgb[3]);
        return lum<128;
      }
      const srgb=bg.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
      if(srgb){
        const lum=0.2126*Number(srgb[1])+0.7152*Number(srgb[2])+0.0722*Number(srgb[3]);
        return lum<0.5;
      }
    }
    return !!W.matchMedia?.('(prefers-color-scheme: dark)').matches;
  }

  const landscape='M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 17l5-5 4 4 5-6 4 5M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0';
  const layer=root('layer'), image=el('img',layer);
  layer.setAttribute('aria-hidden','true');
  layer.style.cssText='position:fixed;inset:0;overflow:hidden;z-index:-1;pointer-events:none;user-select:none;background:var(--color-surface,Canvas);';
  image.style.cssText='display:block;width:100%;height:100%;max-width:none;pointer-events:none;';
  image.alt=''; image.draggable=false;
  const style=el('style',D.head,'cdw-wallpaper-css');
  const composer=':is(.composer-surface-chrome,[data-composer-layout][data-composer-surface-variant])';
  style.textContent=`
    body:has(> .cdw-wallpaper-layer){isolation:isolate}
    [data-cdw-clear]{background-color:transparent!important}
    body:has(> .cdw-wallpaper-layer) #root {
      --cdw-base:var(--color-surface,Canvas);
      --cdw-glass:color-mix(in srgb,var(--cdw-base) 54%,transparent);
      --cdw-edge:color-mix(in srgb,currentColor 13%,transparent);

      /* The workspace backing is a separate, non-interactive sibling of main. */
      & :is([data-app-shell-main-surface],[data-app-shell-main-pane],
        [data-app-shell-surface-backing],[data-app-shell-fade]),
      & [data-app-shell-surface-backing]::before,
      & [data-app-shell-surface-backing]::after {
        background:transparent!important;
      }
      & [data-app-shell-titlebar] {
        background:color-mix(in srgb,var(--cdw-base) 22%,transparent)!important;
        backdrop-filter:blur(12px);
      }
      & :is(.bg-user-message,.sidebar-item[aria-current="page"],
        .sidebar-item[data-active="true"],.h-titlebar,[data-testid="composer"]){
        background-color:var(--cdw-glass)!important;
        backdrop-filter:blur(15px) saturate(125%)
      }
      & .sidebar-item:hover{background-color:color-mix(in srgb,currentColor 9%,transparent)!important}
      & .bg-user-message {box-shadow:inset 0 0 0 1px var(--cdw-edge)}
      & ${composer}{
        --cdw-tint:color-mix(in srgb,var(--cdw-base) var(--cdw-density,90%),transparent);
        background-color:var(--cdw-base)!important;
        background-image:linear-gradient(160deg,#ffffff16,#ffffff06),
          linear-gradient(var(--cdw-tint),var(--cdw-tint)),var(--cdw-frost,none)!important;
        background-attachment:scroll,scroll,fixed!important;
        background-size:cover,cover,var(--cdw-fit,cover)!important;
        background-position:center,center,var(--cdw-position,center)!important;
        background-repeat:no-repeat!important;
        backdrop-filter:none!important;
        box-shadow:inset 0 0 0 1px var(--cdw-edge),inset 0 1px #ffffff12,0 5px 16px #0001!important;
      }
      /* Keep the scroll text soft behind the floating input without covering the wallpaper. */
      & .thread-scroll-container > :has(> [data-thread-scroll-footer])::before,
      & .thread-scroll-container > :has(> [data-thread-scroll-footer])::after {
        background:transparent!important;
        backdrop-filter:blur(12px);
        pointer-events:none;
      }
      & .thread-scroll-container > :has(> [data-thread-scroll-footer])::before {
        mask-image:linear-gradient(transparent,black);
      }
      & :is(.thread-composer-gutters,.thread-composer-column) .pointer-events-none.absolute.bottom-0{background-image:none!important}
      & [data-code-block] {
        background:var(--cdw-glass)!important;
        border-color:var(--cdw-edge);
        backdrop-filter:blur(12px);
      }
      & [data-code-block] > [data-markdown-copy] {
        background:color-mix(in srgb,var(--cdw-base) 64%,transparent)!important;
        backdrop-filter:blur(16px);
        box-shadow:inset 0 -1px var(--cdw-edge);
      }
      & [data-code-block] > [data-markdown-copy]::before,
      & [data-code-block] > [data-code-block-source] {background:transparent!important}
    }`;
  // Blur only the wallpaper, once per image. An opaque base keeps scrolling
  // messages out of the input even when Chromium skips backdrop filtering.
  const sheet=style.sheet;
  const frost=sheet.cssRules[sheet.insertRule(
    'body:has(> .cdw-wallpaper-layer) #root '+composer+'{}'
  )].style;
  listen(image,'load',()=>{
    if(!src||!image.naturalWidth)return;
    const canvas=el('canvas');
    const scale=320/Math.max(image.naturalWidth,image.naturalHeight);
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const ctx=canvas.getContext('2d');
    if(!ctx)return;
    ctx.filter='blur(7px)';
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    frost.setProperty('--cdw-frost','url("'+canvas.toDataURL('image/webp',.82)+'")');
  });
  const marks=new Set();
  function resetSurfaces(){
    for(const n of marks)n.removeAttribute('data-cdw-clear');
    marks.clear();layer.remove();
  }
  function scan(host){
    const next=new Set();
    const protect='[role=dialog],[role=menu],[role=listbox],dialog,pre,code,iframe,[contenteditable=true],.monaco-editor,.xterm,.composer-surface-chrome,.bg-user-message,.sidebar-item,[data-testid=composer],[data-composer-layout],[data-code-block]';
    for(const x of [.04,.25,.52,.78,.95]){
      for(const y of [.3,.68]){
        for(const n of D.elementsFromPoint(innerWidth*x,innerHeight*y)){
          if(!host.contains(n)||next.has(n)||!n.matches('div,main,nav,aside,section,article')||n.closest(protect))continue;
          const b=n.getBoundingClientRect();
          if(b.height<innerHeight*.48||b.width<Math.min(152,innerWidth*.3))continue;
          const css=getComputedStyle(n);
          if(css.backgroundImage!=='none'||css.position==='sticky')continue;
          if(marks.has(n)||isOpaqueColor(css.backgroundColor))next.add(n);
        }
      }
    }
    return next;
  }
  let previewLayers;
  function surfaces(host){
    const next=previewLayers||scan(host);
    for(const n of marks)if(!next.has(n)){n.removeAttribute('data-cdw-clear');marks.delete(n)}
    for(const n of next)if(!marks.has(n)){n.setAttribute('data-cdw-clear','');marks.add(n)}
  }

  let saved=initial,draft={...initial},pending=null,working=false,gen=0;
  let last=Date.now(),src='',raf=0;
  const anchor=root('button'),popup=root('settings');
  D.body.append(popup);
  anchor.style.cssText='display:flex;flex:none;position:fixed;z-index:101;color:inherit;border-radius:9px;background:transparent;-webkit-app-region:no-drag';
  const toolbar=anchor.attachShadow({mode:'open'}),ui=popup.attachShadow({mode:'open'});
  const openButton=el('button',toolbar);
  openButton.title='背景图设置';
  openButton.setAttribute('aria-label','背景图设置');
  svg(openButton,landscape,18);
  el('style',toolbar).textContent=`button{display:grid;place-items:center;width:28px;height:28px;border:0;background:none;color:inherit;border-radius:7px;cursor:pointer;opacity:.86}button:hover,button[aria-expanded=true]{background:color-mix(in srgb,currentColor 10%,transparent);opacity:1}`;
  const panel=el('dialog',ui);
  panel.setAttribute('aria-label','背景图设置');
  el('style',ui).textContent=`
  *{box-sizing:border-box;font:inherit;color:inherit}
  dialog{--ink:#20222a;--dim:#656874;--line:#e1e3e9;--tint:#f2f4f8;--accent:#345bb8;--on:#fff;
    color:var(--ink);background:#fff;width:min(348px,calc(100vw - 24px));padding:18px 20px;
    font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei UI",sans-serif;margin:0;position:fixed;inset:auto;
    max-height:calc(100dvh - 24px);overflow:auto;border:1px solid var(--line);border-radius:18px;
    box-shadow:0 12px 55px #0003,0 1px 5px #0001;-webkit-app-region:no-drag;color-scheme:light}
  dialog.dark{--ink:#ebedf5;--dim:#acb0be;--line:#383b44;--tint:#2b2e37;--accent:#afc6ff;--on:#102649;background:#202229;color-scheme:dark}
  dialog::backdrop{background:transparent}
  button,select{border:none;border-radius:8px;background:var(--tint);padding:7px 12px;cursor:pointer}
  button:hover,select:hover{filter:brightness(.95)}.dark button:hover,.dark select:hover{filter:brightness(1.16)}
  button:disabled,select:disabled{opacity:.55;cursor:default}
  :focus-visible{outline:2px solid var(--accent);outline-offset:2px}
  .row,label{display:flex;align-items:center;gap:9px}.row{justify-content:space-between}
  .heading{font-size:16px;font-weight:600;letter-spacing:.03em;gap:8px;display:flex;align-items:center}
  .toggle{position:relative;border-radius:15px;width:35px;height:20px;padding:0;background:var(--dim)}
  .toggle:after{content:"";position:absolute;left:3px;top:3px;border-radius:50%;background:#fff;width:14px;height:14px}
  .toggle[aria-checked=true]{background:var(--accent)}.toggle[aria-checked=true]:after{left:18px;background:var(--on)}
  .preview{position:relative;width:100%;height:128px;border-radius:12px;overflow:hidden;background:var(--tint);margin:17px 0 9px;display:block}
  .preview img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .choose{display:flex;align-items:center;gap:6px;border-radius:20px;color:white;background:#101522ad;
    position:absolute;bottom:10px;right:10px;font-size:12px;padding:6px 12px;backdrop-filter:blur(10px)}
  .preview.empty{border:1px dashed var(--line);display:grid;place-items:center}
  .preview.empty .choose{position:static;background:transparent;color:var(--accent);font-size:14px}
  .preview:not(.empty):hover .choose{background:#101522e6}
  .note,.link{font-size:12px;color:var(--dim)}.link{background:none;padding:3px 0;color:var(--accent)}
  label{margin:16px 0 0}label>span{width:52px}input[type=range]{min-width:0;flex:1;margin:0;accent-color:var(--accent);cursor:pointer}
  output{font-variant-numeric:tabular-nums;width:46px;text-align:right;color:var(--dim)}
  .fields{display:grid;grid-template-columns:1fr 1fr;gap:15px;margin-top:2px}.fields label{gap:7px}select{flex:1;min-width:0;padding:6px}
  footer{margin-top:18px;padding-top:14px;border-top:1px solid var(--line);display:flex;gap:9px;align-items:center}
  .status{flex:1;color:var(--dim);font-size:12px;overflow-wrap:anywhere}.primary{background:var(--accent);color:var(--on);padding:7px 19px;font-weight:600}
  `;
  const head=el('div',panel,'row'),heading=el('div',head,'heading');
  svg(heading,landscape,19);el('span',heading,'','背景图');
  const toggle=el('button',head,'toggle');
  toggle.setAttribute('role','switch');toggle.setAttribute('aria-label','启用背景图');
  const file=el('input',panel);file.type='file';file.hidden=true;
  file.accept='image/png,image/jpeg,image/webp,image/avif,image/bmp,image/gif';
  const preview=el('button',panel,'preview'),thumb=el('img',preview);
  thumb.alt='';thumb.draggable=false;
  const choose=el('span',preview,'choose');svg(choose,'M12 4v16M4 12h16',14);el('span',choose,'','选择图片');
  const note=el('div',panel,'row');
  el('span',note,'note','本地图片 · 支持拖放');
  const reset=el('button',note,'link','移除图片');
  const controls={};
  function range(name,title,max,unit){
    const row=el('label',panel);
    el('span',row,'',title);
    const n=el('input',row),value=el('output',row);
    n.type='range';n.min='0';n.max=max;n.name=name;
    controls[name]=()=>{n.value=draft[name];value.value=draft[name]+unit};
    n.oninput=()=>{draft[name]=Number(n.value);paint()};
  }
  range('opacity','不透明度',100,'%');range('blur','模糊',32,' px');
  const fields=el('div',panel,'fields');
  function select(name,title,options){
    const row=el('label',fields,'',title),n=el('select',row);n.name=name;
    for(const [v,t] of Object.entries(options)) el('option',n,'',t).value=v;
    controls[name]=()=>{n.value=draft[name]};
    n.onchange=()=>{draft[name]=n.value;paint()};
  }
  select('fit','缩放',{cover:'铺满',contain:'适应',fill:'拉伸'});
  select('position','位置',{
    center:'居中',top:'顶部',bottom:'底部',left:'靠左',right:'靠右',
    'top left':'左上','top right':'右上','bottom left':'左下','bottom right':'右下'
  });
  const foot=el('footer',panel),status=el('div',foot,'status');
  status.setAttribute('role','status');
  const cancel=el('button',foot,'','取消'),save=el('button',foot,'primary','保存');
  const hint=()=>!draft.image?'使用原生外观':draft.enabled?'仅保存在本机':'背景已关闭';
  D.body.append(anchor);
  let measured=0;
  function layout(){
    const host=D.getElementById('root');
    if(host && draft.image && draft.enabled && draft.opacity>0){
      if(!layer.isConnected)D.body.prepend(layer);
      if(performance.now()-measured>300||!marks.size){
        surfaces(host);measured=performance.now();
      }
    }else resetSurfaces();
    // The Windows menu spans the sidebar boundary, especially at high DPI.
    const menu=host?.querySelector('[role="menubar"]')?.getBoundingClientRect();
    const hasMenu=menu?.width>0 && menu.top>=0 && menu.top<40;
    const left=hasMenu?Math.ceil(menu.right)+4:Math.min(208,innerWidth*.33);
    const fits=left+28<=innerWidth-144;
    anchor.style.left=(fits?left:innerWidth-44)+'px';
    anchor.style.top=(fits?(hasMenu?Math.round(menu.top+menu.height/2-14):5):80)+'px';

    if(panel.open){
      panel.classList.toggle('dark',isDarkTheme(D.getElementById("root")));
      const rect=anchor.getBoundingClientRect();
      const left=rect.width?rect.left:24;
      const top=rect.height?rect.bottom+10:48;
      panel.style.left=Math.max(12,Math.min(left,innerWidth-panel.offsetWidth-12))+'px';
      panel.style.top=Math.max(12,Math.min(top,innerHeight-panel.offsetHeight-12))+'px';
    }
  }
  function schedule(){
    if(!raf)raf=requestAnimationFrame(()=>{raf=0;layout()});
  }
  function paint(){
    for(const fn of Object.values(controls))fn();
    toggle.setAttribute('aria-checked',String(!!draft.image && draft.enabled));
    const next=draft.image;
    if(src!==next){
      src=next;
      frost.removeProperty('--cdw-frost');
      if(next){thumb.src=next;image.src=next}
      else {thumb.removeAttribute('src');image.removeAttribute('src')}
    }
    thumb.hidden=reset.hidden=!next;
    preview.classList.toggle('empty',!next);
    busy();
    image.style.opacity=draft.opacity/100;
    image.style.objectFit=thumb.style.objectFit=draft.fit;
    image.style.objectPosition=thumb.style.objectPosition=draft.position;
    frost.setProperty('--cdw-fit',draft.fit==='fill'?'100% 100%':draft.fit);
    frost.setProperty('--cdw-position',draft.position);
    frost.setProperty('--cdw-density',(100-draft.opacity*.42)+'%');
    image.style.filter=draft.blur?'blur('+draft.blur+'px)':'none';
    image.style.transform=draft.blur?'scale('+(1+draft.blur*.003)+')':'none';
    if(!pending&&!working)status.textContent=hint();
    layout();
  }
  function busy(){
    for(const n of panel.querySelectorAll('select,input,button'))n.disabled=!!pending;
    for(const n of panel.querySelectorAll('select,input[type=range],.toggle'))n.disabled=!!pending||!draft.image;
    save.disabled=!!pending||working;
  }
  function show(){
    if(panel.open)return;
    draft={...saved};
    panel.classList.toggle('dark',isDarkTheme(D.getElementById("root")));
    openButton.setAttribute('aria-expanded','true');
    // Modal dialogs make the underlying window inert. Capture its surfaces first.
    const host=D.getElementById('root');
    previewLayers=host?scan(host):null;
    panel.showModal();paint();
  }
  function hide(){
    if(pending)return;
    gen++;working=false;
    panel.close();
    previewLayers=null;
    openButton.setAttribute('aria-expanded','false');
    draft={...saved};paint();
  }
  async function pick(f){
    if(!f||pending)return;
    const token=++gen;
    working=true;busy();status.textContent='正在处理图片…';
    let bitmap;
    try{
      if(!file.accept.split(',').includes(f.type))throw Error('请选择常用图片格式');
      if(f.size>32*1024*1024)throw Error('请选择 32 MB 以内的图片');
      bitmap=await createImageBitmap(f);
      if(token!==gen)return;
      const scale=Math.min(1,3840/Math.max(bitmap.width,bitmap.height));
      const canvas=el('canvas');
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
      let url=canvas.toDataURL('image/webp',.89);
      if(url.length>12582912)url=canvas.toDataURL('image/webp',.72);
      if(!url.startsWith('data:image/webp;base64,')||url.length>12582912)throw Error('请使用尺寸更小的图片');
      draft.image=url;draft.enabled=true;
      if(!draft.opacity)draft.opacity=16;
      working=false;paint();
    }catch(e){
      if(token===gen)status.textContent=e instanceof DOMException?'无法读取这张图片':e.message;
    }finally{
      bitmap?.close();
      if(token===gen){working=false;busy()}
    }
  }
  preview.onclick=()=>file.click();
  file.onchange=()=>{pick(file.files[0]);file.value=''};
  for(const type of ['dragover','drop'])listen(W,type,e=>{
    if(!panel.open||!e.dataTransfer?.types.includes('Files'))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(type==='drop')pick(e.dataTransfer.files[0]);
  },true);
  reset.onclick=()=>{gen++;working=false;draft.image='';draft.enabled=false;paint()};
  toggle.onclick=()=>{draft.enabled=!draft.enabled;paint()};
  save.onclick=()=>{pending={...draft};busy();status.textContent='正在保存…'};
  cancel.onclick=hide;
  panel.oncancel=e=>{e.preventDefault();hide()};
  panel.onpointerdown=e=>{
    if(e.target!==panel)return;
    const b=panel.getBoundingClientRect();
    if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)hide();
  };
  openButton.onclick=show;
  listen(W,'resize',schedule);
  const mo=new MutationObserver(records=>{
    for(const rec of records){
      const t=rec.target;
      if(t?.dataset?.cdwRoot||t===layer||t===style)continue;
      if(rec.type==='attributes'&&rec.attributeName?.startsWith('data-cdw-'))continue;
      schedule();
      break;
    }
  });
  const obsRoot=D.body||D.getElementById('root');
  if(obsRoot)mo.observe(obsRoot,{childList:true,subtree:true,attributes:true,attributeFilter:['class','data-theme']});
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;
  ro?.observe(D.documentElement);
  const watchdog=setInterval(()=>{
    if(Date.now()-last>25000)remove();
  },5000);
  function remove(){
    clearInterval(watchdog);cancelAnimationFrame(raf);
    mo.disconnect();ro?.disconnect();
    ac.abort();gen++;
    resetSurfaces();
    panel.close();anchor.remove();popup.remove();style.remove();layer.remove();
    delete W.__codexWallpaper;
  }
  W.__codexWallpaper={
    tick(){
      last=Date.now();
      if(!pending && (!style.isConnected || !anchor.isConnected || !popup.isConnected))return null;
      layout();
      return {pending,editing:panel.open};
    },
    ack(ok){
      if(!pending)return;
      if(ok)saved=pending;
      pending=null;busy();
      if(ok)hide();else status.textContent='未能保存，请重试';
    },
    restore(state){saved=state;if(!panel.open){draft={...state};paint()}},
    remove
  };
  paint();
  return true;
}
