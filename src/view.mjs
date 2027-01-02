// This function is self-contained. It runs in an isolated world in the Codex main frame.
export function mount(initial, initialUpdate = null) {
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
    const scheme=getComputedStyle(node||D.documentElement).colorScheme;
    if(scheme==='dark'||scheme==='light')return scheme==='dark';
    for(const target of [layer,node,D.body,D.documentElement]){
      if(!target||!target.isConnected)continue;
      const bg=getComputedStyle(target).backgroundColor||'';
      if(!isOpaqueColor(bg))continue;
      const lab=bg.match(/^okl(?:ab|ch)\(\s*([\d.]+)(%?)/i);
      if(lab)return Number(lab[1])<(lab[2]?55:.55);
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
  const composerRoot='[data-composer-layout][data-composer-surface-variant]:not([data-composer-surface-variant="inline"])';
  const threadComposer=composerRoot+':not(:has([data-composer-body][data-composer-layout]))';
  const homeComposer=composerRoot+':has([data-composer-body][data-composer-layout])';
  const homeBody=composerRoot+' [data-composer-body][data-composer-layout]';
  const composer=`:is(.composer-surface-chrome,${threadComposer},${homeBody},[data-testid="composer"])`;
  const glass='body:has(> .cdw-wallpaper-layer[data-input="frost"]) #root';
  const threadBacking=`.relative:has(> ${composerRoot}):not(:has(> [data-composer-layout] [data-composer-body][data-composer-layout]))`;
  const backing=`${glass} :is(${threadBacking},${homeComposer})::before`;
  style.textContent=`
    body:has(> .cdw-wallpaper-layer){
      isolation:isolate;
      --cdw-base:var(--color-surface,Canvas);
      --cdw-edge:color-mix(in srgb,currentColor 13%,transparent);
      --cdw-menu-fallback:#181818;
      --cdw-menu-alpha:68%;
      --cdw-menu-blur:blur(20px) saturate(140%);
      --cdw-menu-shadow:inset 0 0 0 1px color-mix(in srgb,currentColor 12%,transparent),
        0 10px 32px rgb(0 0 0 / .36);
    }
    body:has(> .cdw-wallpaper-layer[data-tone="light"]){
      --cdw-menu-fallback:#fff;
      --cdw-menu-alpha:78%;
      --cdw-menu-blur:blur(22px) saturate(150%);
      --cdw-menu-shadow:inset 0 0 0 1px color-mix(in srgb,currentColor 10%,transparent),
        0 10px 28px rgb(15 23 42 / .14);
    }
    body:has(> .cdw-wallpaper-layer),
    body:has(> .cdw-wallpaper-layer) :is(#root,[data-theme]){
      --menu-background-color:color-mix(in srgb,var(--color-surface,var(--cdw-menu-fallback)) var(--cdw-menu-alpha),transparent);
      --menu-backdrop-filter:var(--cdw-menu-blur);
      --menu-box-shadow:var(--cdw-menu-shadow);
      --color-codex-application-menu:color-mix(in srgb,var(--color-surface,var(--cdw-menu-fallback)) var(--cdw-menu-alpha),transparent);
      --color-token-dropdown-background:color-mix(in srgb,var(--color-surface,var(--cdw-menu-fallback)) var(--cdw-menu-alpha),transparent);
      --model-picker-background:color-mix(in srgb,var(--color-surface,var(--cdw-menu-fallback)) var(--cdw-menu-alpha),transparent);
      --app-shell-sidebar-popover-background:color-mix(in srgb,var(--color-surface,var(--cdw-menu-fallback)) var(--cdw-menu-alpha),transparent);
    }
    /* Secondary & dropdown menus (Radix portals mount directly under body). */
    body:has(> .cdw-wallpaper-layer) :is(
      [data-radix-menubar-content],
      [data-radix-menu-content]:not([data-stacked]),
      .bg-codex-application-menu,
      [data-radix-popper-content-wrapper] > [role="menu"]:not([data-stacked])
    ){
      background:color-mix(in srgb,var(--color-surface,var(--cdw-menu-fallback)) var(--cdw-menu-alpha),transparent)!important;
      backdrop-filter:var(--cdw-menu-blur)!important;
      box-shadow:var(--cdw-menu-shadow)!important;
    }
    body:has(> .cdw-wallpaper-layer) [data-radix-menubar-content]{border-radius:8px!important}
    body:has(> .cdw-wallpaper-layer) [data-radix-menubar-content] [role="separator"]{background-color:var(--cdw-edge)!important}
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
        .sidebar-item[data-active="true"],.h-titlebar){
        background-color:var(--cdw-glass)!important;
        backdrop-filter:blur(15px) saturate(125%)
      }
      & .sidebar-item:hover{background-color:color-mix(in srgb,currentColor 9%,transparent)!important}
      & .bg-user-message {box-shadow:inset 0 0 0 1px var(--cdw-edge)}
      /* Keep the area outside the rounded input free of rectangular blur bands. */
      & .thread-scroll-container > :has(> [data-thread-scroll-footer])::before,
      & .thread-scroll-container > :has(> [data-thread-scroll-footer])::after {
        background:transparent!important;
        backdrop-filter:none!important;
        pointer-events:none;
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
    }
    /* Only wallpaper behind the glass. The opaque underlay hides the transcript
       even while it scrolls underneath the stationary composer. */
    ${backing}{
      content:"";position:absolute;inset:0;pointer-events:none;
      border-radius:var(--composer-border-radius,var(--composer-radius,22px));
      background-color:var(--cdw-base);
      background-repeat:no-repeat;
      background-attachment:fixed;
    }
    ${glass} ${threadBacking}:has(> [data-composer-radius-variant="large"])::before{
      border-radius:calc(var(--spacing,4px) * 7);
    }
    ${glass} ${threadBacking}:has(> [data-composer-radius-variant="compact"])::before{
      border-radius:var(--radius-lg,8px);
    }
    ${glass} ${homeComposer}::before{z-index:1}
    ${glass} ${homeBody}{z-index:10}
    ${glass} ${composer}{
      position:relative;
      background:rgb(15 17 24 / var(--cdw-alpha,.48))!important;
      backdrop-filter:blur(var(--cdw-blur,16px)) saturate(128%)!important;
      box-shadow:0 0 0 1px color-mix(in srgb,currentColor 6%,transparent),
        0 5px 20px rgb(0 0 0 / .17)!important;
    }
    body:has(> .cdw-wallpaper-layer[data-input="frost"][data-tone="light"]) #root ${composer}{
      background:rgb(255 255 255 / var(--cdw-alpha,.86))!important;
      backdrop-filter:blur(var(--cdw-blur,22px)) saturate(160%)!important;
      box-shadow:0 0 0 1px rgb(15 23 42 / .08),0 8px 28px rgb(15 23 42 / .08)!important;
    }`;
  // Keep the full-resolution source scoped to the backing, not the entire DOM.
  const sheet=style.sheet;
  const photo=sheet.cssRules[sheet.insertRule(backing+'{}')].style;
  const glassStyle=sheet.cssRules[sheet.insertRule(glass+' '+composer+'{}')].style;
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

  let saved={composer:'frost',...initial},draft={...saved},pending=null,working=false,gen=0;
  let updateState={version:'',phase:'idle',latestVersion:'',needsRestart:false,promptRestart:false,canRestart:false,autoUpdate:true,message:'',...(initialUpdate||{})};
  let checkRequested=false,pendingAutoUpdate=null,restartRequested=false,dismissRestartRequested=false;
  let last=Date.now(),src='',raf=0;
  const anchor=root('button'),popup=root('settings');
  D.body.append(popup);
  anchor.style.cssText='display:flex;flex:none;position:fixed;z-index:101;color:inherit;border-radius:9px;background:transparent;-webkit-app-region:no-drag';
  const toolbar=anchor.attachShadow({mode:'open'}),ui=popup.attachShadow({mode:'open'});
  const openButton=el('button',toolbar);
  openButton.title='背景图设置';
  openButton.setAttribute('aria-label','背景图设置');
  svg(openButton,landscape,15);
  el('style',toolbar).textContent=`
    button{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;
      background:none;color:inherit;border-radius:8px;cursor:pointer}
    svg{opacity:.5}
    button:is(:hover,:focus-visible,[aria-expanded=true]){background:color-mix(in srgb,currentColor 7%,transparent)}
    button:is(:hover,:focus-visible,[aria-expanded=true]) svg{opacity:.88}
    @media (prefers-reduced-motion:no-preference){svg{transition:opacity .12s ease}}
  `;
  const panel=el('dialog',ui);
  panel.setAttribute('aria-label','背景图设置');
  el('style',ui).textContent=`
  *{box-sizing:border-box;font:inherit;color:inherit}
  dialog,.restart-toast{--ink:#20222a;--dim:#656874;--line:#e1e3e9;--tint:#f2f4f8;--accent:#345bb8;--on:#fff;
    color:var(--ink);background:#fff;
    font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei UI",sans-serif;
    border:1px solid var(--line);-webkit-app-region:no-drag;color-scheme:light}
  dialog{width:min(348px,calc(100vw - 24px));padding:18px 20px;margin:0;position:fixed;inset:auto;
    max-height:calc(100dvh - 24px);overflow:auto;border-radius:18px;
    box-shadow:0 12px 55px #0003,0 1px 5px #0001}
  dialog.dark,.restart-toast.dark{--ink:#ebedf5;--dim:#acb0be;--line:#383b44;--tint:#2b2e37;--accent:#afc6ff;--on:#102649;background:#202229;color-scheme:dark}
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
  .composer{margin-top:16px;padding-top:14px;border-top:1px solid var(--line)}
  .composer>label{margin:0;font-weight:500}
  select[name=composer]{flex:none;margin-left:auto;font-weight:400}
  .glass-options label{margin-top:12px}
  .defaults{display:block;margin:10px 0 0 auto;color:var(--accent);font-size:12px;background:none;padding:0}
  .update{margin-top:16px;padding-top:14px;border-top:1px solid var(--line)}
  .update-head{font-weight:500}.update-ver{font-size:12px;font-weight:400;color:var(--dim)}
  .update-toggle{position:relative;border-radius:15px;width:35px;height:20px;padding:0;background:var(--dim);flex:none}
  .update-toggle:after{content:"";position:absolute;left:3px;top:3px;border-radius:50%;background:#fff;width:14px;height:14px}
  .update-toggle[aria-checked=true]{background:var(--accent)}.update-toggle[aria-checked=true]:after{left:18px;background:var(--on)}
  .update-meta{margin-top:8px;gap:10px}.update-status{font-size:12px;color:var(--dim);flex:1;overflow-wrap:anywhere}
  .update-check,.update-restart{background:none;padding:2px 0;color:var(--accent);font-size:12px;flex:none}
  .update-restart{font-weight:600}
  .restart-toast{position:fixed;top:44px;right:16px;z-index:102;width:min(312px,calc(100vw - 32px));padding:14px 16px;
    border-radius:14px;box-shadow:0 12px 40px #0003,0 1px 5px #0001}
  .restart-toast[hidden]{display:none}
  .toast-title{font-size:14px;font-weight:600;margin-bottom:4px}
  .toast-desc{font-size:12px;color:var(--dim)}
  .toast-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}
  .toast-actions button{padding:6px 13px;font-size:12px}
  .toast-restart{background:var(--accent);color:var(--on);font-weight:600}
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
  function range(name,title,max,unit,parent=panel){
    const row=el('label',parent);
    el('span',row,'',title);
    const n=el('input',row),value=el('output',row);
    n.type='range';n.min='0';n.max=max;n.name=name;
    controls[name]=()=>{n.value=draft[name]??glassDefaults[tone][name];value.value=n.value+unit};
    n.oninput=()=>{draft[name]=Number(n.value);paint()};
  }
  range('opacity','不透明度',100,'%');range('blur','模糊',32,' px');
  const fields=el('div',panel,'fields');
  function select(name,title,options,parent=fields){
    const row=el('label',parent,'',title),n=el('select',row);n.name=name;
    for(const [v,t] of Object.entries(options)) el('option',n,'',t).value=v;
    controls[name]=()=>{n.value=draft[name]};
    n.onchange=()=>{draft[name]=n.value;paint()};
  }
  select('fit','缩放',{cover:'铺满',contain:'适应',fill:'拉伸'});
  select('position','位置',{
    center:'居中',top:'顶部',bottom:'底部',left:'靠左',right:'靠右',
    'top left':'左上','top right':'右上','bottom left':'左下','bottom right':'右下'
  });
  const glassDefaults={
    dark:{composerTransparency:52,composerBlur:16},
    light:{composerTransparency:14,composerBlur:22}
  };
  let tone=isDarkTheme(D.getElementById('root'))?'dark':'light';
  const section=el('div',panel,'composer');
  select('composer','输入框',{frost:'通透磨砂',native:'原生'},section);
  const options=el('div',section,'glass-options');
  range('composerTransparency','透明度',100,'%',options);
  range('composerBlur','磨砂程度',48,' px',options);
  const defaultsButton=el('button',options,'defaults','恢复输入框默认值');
  defaultsButton.onclick=()=>{draft.composerTransparency=null;draft.composerBlur=null;paint()};
  function paintGlass(){
    options.hidden=draft.composer!=='frost';
    layer.dataset.input=draft.composer;
    layer.dataset.tone=tone;
    const transparency=draft.composerTransparency??glassDefaults[tone].composerTransparency;
    const blur=draft.composerBlur??glassDefaults[tone].composerBlur;
    glassStyle.setProperty('--cdw-alpha',String((100-transparency)/100));
    glassStyle.setProperty('--cdw-blur',blur+'px');
  }
  const updateSection=el('div',panel,'update');
  const updateRow=el('div',updateSection,'row');
  const updateTitle=el('div',updateRow,'row update-head');
  el('span',updateTitle,'','自动更新');
  const updateVer=el('span',updateTitle,'update-ver');
  const updateToggle=el('button',updateRow,'update-toggle');
  updateToggle.type='button';
  updateToggle.setAttribute('role','switch');
  updateToggle.setAttribute('aria-label','自动更新');
  const updateMeta=el('div',updateSection,'row update-meta');
  const updateStatus=el('span',updateMeta,'update-status');
  const updateCheck=el('button',updateMeta,'update-check','检查更新');
  updateCheck.type='button';
  const updateRestart=el('button',updateMeta,'update-restart','立即重启');
  updateRestart.type='button';
  updateRestart.hidden=true;
  const restartToast=el('div',ui,'restart-toast');
  restartToast.setAttribute('role','alertdialog');
  restartToast.setAttribute('aria-label','更新提示');
  restartToast.hidden=true;
  const toastTitle=el('div',restartToast,'toast-title');
  const toastDesc=el('div',restartToast,'toast-desc');
  const toastActions=el('div',restartToast,'toast-actions');
  const toastLater=el('button',toastActions,'toast-later','稍后');
  toastLater.type='button';
  const toastRestart=el('button',toastActions,'toast-restart','立即重启');
  toastRestart.type='button';
  const busyPhases=new Set(['checking','downloading','applying','rebuilding','restarting']);
  function triggerRestart(){
    if(restartRequested||updateState.phase==='restarting')return;
    restartRequested=true;
    updateState.phase='restarting';
    updateState.message='正在重启应用…';
    paintUpdate();
  }
  function paintUpdate(){
    updateVer.textContent=updateState.version?'v'+updateState.version:'';
    updateToggle.setAttribute('aria-checked',String(!!updateState.autoUpdate));
    const checking=checkRequested||busyPhases.has(updateState.phase);
    const restarting=restartRequested||updateState.phase==='restarting';
    const canRestartNow=Boolean(updateState.needsRestart&&updateState.canRestart);
    updateCheck.hidden=canRestartNow;
    updateCheck.disabled=checking;
    updateCheck.textContent=checking?'检查中…':'检查更新';
    updateRestart.hidden=!canRestartNow;
    updateRestart.disabled=restarting;
    updateRestart.textContent=restarting?'重启中…':'立即重启';
    updateStatus.textContent=updateState.message||(updateState.autoUpdate?'跟随 GitHub Release 自动更新':'自动更新已关闭');
    const showToast=Boolean((updateState.promptRestart||restarting)&&updateState.needsRestart&&!panel.open);
    restartToast.hidden=!showToast;
    if(showToast){
      restartToast.classList.toggle('dark',isDarkTheme(D.getElementById('root')));
      const ver=updateState.latestVersion||updateState.version;
      toastTitle.textContent=ver?'已更新至 v'+ver:'已更新至新版本';
      toastDesc.textContent=updateState.canRestart
        ?'新版本已安装完成，是否立即重启应用以生效？'
        :'新版本已安装完成，请重启应用以生效。';
      toastLater.textContent=updateState.canRestart?'稍后':'知道了';
      toastRestart.hidden=!updateState.canRestart;
      toastLater.disabled=restarting;
      toastRestart.disabled=restarting;
      toastRestart.textContent=restarting?'重启中…':'立即重启';
    }
  }
  updateToggle.onclick=()=>{
    updateState.autoUpdate=!updateState.autoUpdate;
    pendingAutoUpdate=updateState.autoUpdate;
    updateState.message=updateState.autoUpdate?'已开启自动更新':'已关闭自动更新';
    paintUpdate();
  };
  updateCheck.onclick=()=>{
    if(checkRequested||busyPhases.has(updateState.phase))return;
    checkRequested=true;
    updateState.phase='checking';
    updateState.message='正在检查更新…';
    paintUpdate();
  };
  updateRestart.onclick=triggerRestart;
  toastRestart.onclick=triggerRestart;
  toastLater.onclick=()=>{
    updateState.promptRestart=false;
    dismissRestartRequested=true;
    paintUpdate();
  };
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
      const nextTone=isDarkTheme(host)?'dark':'light';
      if(tone!==nextTone){
        tone=nextTone;paintGlass();
        controls.composerTransparency();controls.composerBlur();
      }
      if(performance.now()-measured>300||!marks.size){
        surfaces(host);measured=performance.now();
      }
    }else resetSurfaces();
    // The Windows menu spans the sidebar boundary, especially at high DPI.
    const menu=host?.querySelector('[role="menubar"]')?.getBoundingClientRect();
    const hasMenu=menu?.width>0 && menu.top>=0 && menu.top<40;
    const left=hasMenu?Math.ceil(menu.right):Math.min(208,innerWidth*.33);
    const fits=left+28<=innerWidth-144;
    anchor.style.left=(fits?left:innerWidth-44)+'px';
    anchor.style.top=(fits?(hasMenu?Math.round(menu.top+menu.height/2-14):5):80)+'px';

    if(!restartToast.hidden){
      restartToast.classList.toggle('dark',isDarkTheme(D.getElementById('root')));
    }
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
      photo.backgroundImage=next?'linear-gradient(var(--cdw-veil),var(--cdw-veil)),url("'+next+'")':'none';
      if(next){thumb.src=next;image.src=next}
      else {thumb.removeAttribute('src');image.removeAttribute('src')}
    }
    thumb.hidden=reset.hidden=!next;
    preview.classList.toggle('empty',!next);
    busy();
    image.style.opacity=draft.opacity/100;
    image.style.objectFit=thumb.style.objectFit=draft.fit;
    image.style.objectPosition=thumb.style.objectPosition=draft.position;
    paintGlass();
    photo.setProperty('--cdw-veil','color-mix(in srgb,var(--cdw-base) '+(100-draft.opacity)+'%,transparent)');
    photo.backgroundSize='100% 100%,'+(draft.fit==='fill'?'100% 100%':draft.fit);
    photo.backgroundPosition='center,'+draft.position;
    image.style.filter=draft.blur?'blur('+draft.blur+'px)':'none';
    image.style.transform=draft.blur?'scale('+(1+draft.blur*.003)+')':'none';
    if(!pending&&!working)status.textContent=hint();
    paintUpdate();
    layout();
  }
  function busy(){
    for(const n of panel.querySelectorAll('select,input,button'))n.disabled=!!pending;
    for(const n of panel.querySelectorAll('select,input[type=range],.toggle'))n.disabled=!!pending||!draft.image;
    defaultsButton.disabled=!!pending||!draft.image;
    save.disabled=!!pending||working;
    updateToggle.disabled=false;
    updateCheck.disabled=checkRequested||busyPhases.has(updateState.phase);
    updateRestart.disabled=restartRequested||updateState.phase==='restarting';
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
      const checkUpdate=checkRequested;
      const autoUpdate=pendingAutoUpdate;
      const restartApp=restartRequested;
      const dismissRestart=dismissRestartRequested;
      checkRequested=false;
      pendingAutoUpdate=null;
      restartRequested=false;
      dismissRestartRequested=false;
      return {pending,editing:panel.open,checkUpdate,autoUpdate,restartApp,dismissRestart};
    },
    ack(ok){
      if(!pending)return;
      if(ok)saved=pending;
      pending=null;busy();
      if(ok)hide();else status.textContent='未能保存，请重试';
    },
    restore(state){saved=state;if(!panel.open){draft={...state};paint()}},
    setUpdate(next){
      if(!next||typeof next!=='object')return;
      updateState={...updateState,...next};
      paintUpdate();
    },
    remove
  };
  paint();
  return true;
}
