/* Batch panel owns a draft. Never edit the single-photo controls from here. */
const batchTerms={
 scope:{auto:'自动分区',all:'全部皮肤',dual:'脸身分开'},
 channel:{none:'标准皮肤',r:'红通道',g:'绿通道'},
 rangeMode:{auto:'自动比较',force:'优先用亮度范围',off:'仅皮肤蒙版'},
 castMode:{auto:'自动判断',keep:'保留环境色',off:'关闭'},
 format:{jpeg:'原尺寸 JPEG',png:'原尺寸 PNG',none:'不导出成片'}
};
const batchStartOutput=()=>({format:'jpeg',recipes:true,compare:false,cards:false,skin:false,auto:true});
let batchOutputLast=batchStartOutput(),batchPrintLast=null,lastBatch=null;
function batchOptions(){
 const o=settings();
 // Pinning nodes on one image also temporarily locks its scope. Unwind both.
 return {...o,scope:priorScope||o.scope,pins:{},castMode:$('castMode').value,lockL:$('lockL').checked,
  eyeOn:$('eyeOn').checked,eyeStrength:+$('eyeStrength').value}
}
function batchNormalize(raw,useRef){
 const o={...raw,pins:{},pairLips:raw.lipOn};
 if(useRef){o.castMode='off';o.lockL=false;o.eyeStrength=0;o.spatial=false}
 if(o.channel!=='none'||o.castMode==='off')o.spatial=false;
 if(!o.eyeOn||o.castMode==='off')o.eyeStrength=0;
 if(!useRef){o.faceLift=0;o.follow=0}
 if(o.scope==='all')o.faceLift=0;
 return o
}
function batchConfigText(meta,out){
 const {look,o,refName,useRef,channel}=meta;
 const percent=(ok,n)=>ok&&n?n+'%':'关闭';
 const rows=[useRef?'参考匹配 · '+refName:'单图优化 · 逐张计算',look+' · '+(o.detail?'精细':'快捷'),
  keys.map((k,i)=>labels[i]+' '+(k==='light'&&o.lockL?'停用':k==='power'?o[k]+'%':sign(o[k]))).join('　'),
  batchTerms.scope[o.scope]+' · '+batchTerms.rangeMode[o.rangeMode]+' · '+channel];
 if(useRef)rows.push(settingLabel(o));
 else rows.push('保留原图明暗 '+(o.lockL?'开启':'关闭')+' · 环境色保护 '+batchTerms.castMode[o.castMode]+(o.castMode==='off'?'':' · 保留 '+o.retain+'%'),
  '局部偏色 '+percent(o.spatial,o.spatialPower)+' · 自然肤色保护 '+(o.protect?'开启':'关闭')+' · 边缘修正 '+o.edgeStrength+'%');
 rows.push('眼白 '+percent(o.eyeStrength,o.eyeStrength)+' · 唇色 '+(o.lipOn?(o.castMode==='off'?o.lipStrength+'%':o.lipStrength+'%（环境色生效时随皮肤）'):'关闭')+' · 牙齿 '+percent(o.toothOn,o.toothStrength));
 if(out)rows.push('导出　'+batchProducts(out).join('、')+' · '+(out.auto?'自动下载':'手动下载'));
 return rows
}
function batchProducts(out){
 return [out.format!=='none'&&batchTerms.format[out.format],out.recipes&&'参数表与 TXT',out.compare&&'前后对比图',out.cards&&'操作对照卡',out.skin&&'全身皮肤蒙版'].filter(Boolean)
}
function batchFileList(total,page){
 const size=40;
 const max=Math.max(0,Math.ceil(total/size)-1);page=Tone.clip(page,0,max);
 return {page,max,start:page*size,end:Math.min(total,(page+1)*size)}
}
function usableRef(ref){return !!ref?.stats&&!ref.stats.mono&&ref.stats.set.some(g=>g.tr.length>=16)}
function batchDialog(preselected=[]){
 if(busy||solving||drag)return;
 const start=batchOptions(),initial=state.map(p=>({...start,...p})),originalRef=usableRef(B)?{stats:B.stats,thumb:B.thumb,name:B.name,sourceFile:B.sourceFile}:null;
 const files=[...preselected],out={...batchOutputLast},print={...(batchPrintLast||printPrefs)};
 let useRef=match,baseline=initial.map(v=>({...v})),ref=originalRef,idx=0,tab=0,working=false,closed=false,dirty=false;
 let preview=null,previewFile=null,version=0,edited=false,originalBitmap=null,page=0,ready=false;
 const policy=()=>baseline[+useRef],normal=()=>batchNormalize(policy(),useRef);
 const naturalHint=o=>{
  const active=o.style===0&&o.light===0&&o.rose===12&&o.warm===0&&o.channel==='none'&&o.castMode!=='off';
  const keep=o.lockL?'保留明暗时，提亮不生效。':'';
  return keep+(!o.protect?'已关闭自然肤色保护。':active?'遇到自然的肤色会尽量少调。':'自然肤色保护仅用于默认自然红润、标准皮肤且环境色保护开启时。')
 };
 const summary=()=>recipeContext(normal(),useRef?ref?.name||'未选择参考图':null);
 const chooseOptions=(obj,cur)=>Object.entries(obj).map(([k,v])=>'<option value="'+k+'"'+(String(cur)===k?' selected':'')+'>'+v+'</option>').join('');
 const slider=(k,title,min,max,step=1,unit='',disabled=false)=>{
  const v=policy()[k];
  return '<label class="btSlider'+(disabled?' muted':'')+'"><span>'+title+'</span><input id="bt-'+k+'" type="range" data-bk="'+k+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+v+'"'+(disabled?' disabled':'')+' aria-label="'+title+'"><output id="bval-'+k+'" for="bt-'+k+'">'+(disabled?'—':unit?v+unit:sign(v))+'</output></label>'
 };
 const select=(k,t)=>'<label class="btLine"><span>'+t+'</span><select id="bt-'+k+'" data-bk="'+k+'">'+chooseOptions(batchTerms[k],policy()[k])+'</select></label>';
 const check=(k,t,off=false)=>'<label class="btLine btToggle'+(off?' muted':'')+'"><span>'+t+'</span><span class="flip"><input type="checkbox" role="switch" data-bk="'+k+'" id="bt-'+k+'"'+(!off&&policy()[k]?' checked':'')+(off?' disabled':'')+'><span></span></span></label>';
 const chip=(k,t)=>'<label class="btExtra"><input type="checkbox" id="btOut-'+k+'" data-bout="'+k+'"'+(out[k]?' checked':'')+'>'+t+'</label>';
 const btn=(id,icon,title,compact=false)=>'<button type="button" id="'+id+'" class="plain" aria-label="'+title+'" title="'+title+'">'+ico(icon)+(compact?'':'<span>'+title+'</span>')+'</button>';
 const group=(n,items,active)=>'<div class="btGroup" role="group">'+items.map((v,k)=>'<button type="button" data-'+n+'="'+k+'" aria-pressed="'+(k===+active)+'">'+v+'</button>').join('')+'</div>';
 modal('批量导出','<div id="batchDesk">'+
  '<div id="btBody"><section id="btLeft">'+
  '<div class="btTop"><strong id="btCount"></strong><div>'+btn('btCurrent','plus','当前原图')+btn('btPick','image-plus','加照片')+'</div></div>'+
  '<div id="btViewer"><canvas id="btCanvas" aria-label="照片试调画面"></canvas><button id="btEmpty" type="button">'+ico('image-plus')+'<strong>选择待处理照片</strong><small>也可以把照片拖到这里</small></button><span id="btBadge" hidden></span><span id="btBusy" hidden></span></div>'+
  '<div id="btFilm"><div class="btTop" id="btNav">'+btn('btPrev','arrow-left','上一张',true)+'<button type="button" id="btNames" aria-expanded="false"><span></span>'+ico('chevrons-up-down')+'</button>'+btn('btNext','arrow-right','下一张',true)+btn('btRemove','x','移出列表',true)+'</div>'+
  '<div id="btList" hidden></div>'+
  '<div id="btActions"><button class="raised" id="btTry" type="button">'+ico('sliders-horizontal')+'<span>试调本张</span></button><button id="btCompare" class="plain" type="button" disabled>'+ico('columns-2')+'<span>看原图</span></button></div></div>'+
  '<div id="btInfo" role="status" aria-live="polite"></div><button id="asPair" class="plain" type="button" hidden>用第二张作参考，回到单张工作区</button></section>'+
  '<section id="btRight"><div class="btTop" id="btTopLine"><strong id="btOrigin">沿用工作区设置</strong>'+btn('btReset','rotate-ccw','恢复工作区设置')+'</div>'+
  '<div id="btMode"></div><div id="btRefLine" hidden><img id="btRefThumb" alt="" hidden><div><small>统一参考图</small><strong id="btRefTitle"></strong></div><button type="button" class="raised" id="btChooseRef">选择</button></div>'+
  '<div id="btTabs"></div><div id="btPanel"></div></section></div>'+
  '<div id="btBar"><div><button type="button" id="btOutputLink" class="plain"></button><small id="btExplain"></small></div><button class="primary" id="runBatch" type="button"></button></div>'+
  '<input type="file" id="btRefFile" accept="image/jpeg,image/png,image/webp" hidden></div>');
 const root=$('batchDesk'),panel=$('btPanel'),canvas=$('btCanvas'),ctx=canvas.getContext('2d');
 const active=()=>!closed&&root.isConnected&&$('modal').open;
 const note=(msg,warn=false)=>{if(active()){$('btInfo').textContent=msg;$('btInfo').classList.toggle('btWarning',warn)}};
 function housekeep(){
  ++version;cleanup(preview);preview=previewFile=null;originalBitmap?.close();originalBitmap=null;ready=edited=false
 }
 $('modal').addEventListener('close',()=>{closed=true;housekeep();if($('manyFiles').onchange===picked)$('manyFiles').onchange=null},{once:true});
 function syncBar(){
  const product=batchProducts(out),valid=product.length>0,need=useRef&&!ref;
  $('btOutputLink').textContent=valid?product.join(' · '):'尚未选择导出内容';
  $('btOutputLink').title=$('btOutputLink').textContent+'，点此更改';
  $('btExplain').textContent=!valid?'请至少选一项':need?'请先选择一张参考图':out.auto?'完成后自动下载 ZIP，原片不变':'完成后手动保存 ZIP，原片不变';
  $('runBatch').disabled=working||!valid||need||!files.length;
  $('runBatch').innerHTML=ico('download')+(files.length?'开始导出 '+files.length+' 张':'等待添加照片');
  $('btTry').disabled=working||need||!files.length;$('btCompare').disabled=working||!ready;
  $('btTry').querySelector('span').textContent=ready?'重新试调':'试调本张';
  $('btOrigin').textContent=dirty?'只改这一批':'沿用工作区设置';
  $('btReset').disabled=working||!dirty;
  if($('btLast'))show('btLast',!files.length&&!dirty)
 }
 function setWait(msg){
  working=!!msg;$('btBusy').textContent=msg;show('btBusy',working);
  for(const id of ['btRight','btTopLine','btFilm','btCurrent','btPick','btEmpty','asPair'])$(id).inert=working;
  $('dismiss').disabled=false;syncBar()
 }
 function paint(source,after=false){
  if(!source||!active())return;
  const k=Math.min(1,1250/Math.max(source.width,source.height));
  canvas.width=Math.max(1,Math.round(source.width*k));canvas.height=Math.max(1,Math.round(source.height*k));
  ctx.imageSmoothingQuality='high';ctx.drawImage(source,0,0,canvas.width,canvas.height);
  $('btBadge').textContent=after?'本批效果':'原图';show('btBadge',true);show('btCanvas',true);
  $('btCompare').querySelector('span').textContent=after?'看原图':'看效果';edited=after
 }
 function changed(){
  dirty=true;
  if(ready){ready=false;paint(preview.canvas);note('调色设置已更新，可重新试调。')}
  syncBar()
 }
 function list(){
  const el=$('btList');el.replaceChildren();if(el.hidden)return;
  const view=batchFileList(files.length,page);page=view.page;
  function add(label,fn,cls='plain'){
   const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.onclick=fn;el.append(b);return b
  }
  for(let i=view.start;i<view.end;i++){
   const b=add((i+1)+'　'+files[i].name,()=>{idx=i;openList(false);display()});
   b.title=files[i].name;b.setAttribute('aria-current',String(idx===i))
  }
  if(page)add('上一页',()=>{page--;list()});
  if(page<view.max)add('下一页',()=>{page++;list()});
  el.scrollTop=0
 }
 function openList(v){show('btList',v);$('btNames').setAttribute('aria-expanded',String(v));page=Math.floor(idx/40);list()}
 async function display(){
  const file=files[idx],n=files.length;housekeep();const current=version;openList(false);
  $('btCount').textContent=n?'待处理 '+n+' 张':'待处理照片';
  show('btEmpty',!n);show('btCanvas',false);show('btFilm',!!n);show('btBadge',false);
  show('btCurrent',!!A?.sourceFile&&!files.includes(A.sourceFile));
  show('asPair',n===2&&!useRef);$('btPrev').disabled=idx<=0;$('btNext').disabled=idx>=n-1;
  $('btNames').querySelector('span').textContent=file?(idx+1)+' / '+n+'　'+file.name:'';
  $('btNames').title=file?.name||'';syncBar();
  note(n?'每张重新识别皮肤并计算参数。手绘选区、固定亮度范围和单处微调只留在单张里。':'本机处理 JPEG、PNG、WebP。照片不上传。');
  if(!file)return;
  try{
   await PhotoInput.inspect(file);
   if(!active()||version!==current||preview)return;
   const bmp=await createImageBitmap(file,{imageOrientation:'from-image'});
   if(!active()||version!==current||preview){bmp.close();return}
   originalBitmap=bmp;
   try{paint(bmp)}finally{bmp.close();originalBitmap=null}
  }catch(err){if(current===version&&active())note('本张无法预览，可移出列表或继续处理其他照片。',true)}
 }
 function add(items){
  if(!active()||working||!items.length)return;
  const start=files.length;for(const f of items)if(!files.includes(f))files.push(f);
  idx=Math.min(start,Math.max(0,files.length-1));display()
 }
 function picked(e){add([...e.target.files]);e.target.value=''}
 $('manyFiles').onchange=picked;$('btPick').onclick=$('btEmpty').onclick=()=>$('manyFiles').click();
 $('btCurrent').onclick=()=>add([A.sourceFile]);
 $('btPrev').onclick=()=>{if(idx>0){idx--;display()}};
 $('btNext').onclick=()=>{if(idx<files.length-1){idx++;display()}};
 $('btRemove').onclick=()=>{files.splice(idx,1);idx=Math.max(0,Math.min(idx,files.length-1));display()};
 $('btNames').onclick=()=>openList($('btList').hidden);
 $('asPair').onclick=()=>{if(files.length===2){$('modal').close();chooseMode(true);load([...files])}};
 root.ondragover=e=>{e.preventDefault();e.stopPropagation();if(!working)root.classList.add('over')};
 root.ondragleave=e=>{if(!root.contains(e.relatedTarget))root.classList.remove('over')};
 root.ondrop=e=>{e.preventDefault();e.stopPropagation();root.classList.remove('over');add([...e.dataTransfer.files])};


 function refLine(){
  show('btRefLine',useRef);show('asPair',files.length===2&&!useRef);
  $('btRefTitle').textContent=ref?.name||'选择一张参考照片';
  $('btRefTitle').title=ref?.name||'';show('btRefThumb',!!ref?.thumb);
  if(ref?.thumb)$('btRefThumb').src=ref.thumb;
  $('btChooseRef').textContent=ref?'更换':'选择'
 }
 function toolbar(){
  $('btMode').innerHTML=group('mode',['单图优化','参考匹配'],useRef);
  $('btTabs').innerHTML=group('tab',['调色','选区与五官','导出内容'],tab);refLine()
 }
 function mainPanel(){
  const o=policy(),cast=o.castMode!=='off',area=cast&&o.channel==='none',locked=!useRef&&o.lockL;
  let html='';
  if(tab===0){
   html+=group('look',looks[+useRef].map(e=>e[0]),o.style);
   html+='<div class="btControls">'+keys.map((k,i)=>slider(k,labels[i],i===3?0:-50,i===3?120:50,1,i===3?'%':'',k==='light'&&locked)).join('')+'</div>';
   if(useRef){
    html+=slider('follow','参考明暗',0,100,5,'%')+slider('faceLift','脸部补光',0,6,.5,' L*',o.scope==='all');
    html+='<p class="btHint">'+(o.scope==='all'?'要单独补亮脸部，请在「选区与五官」改为自动分区或脸身分开。':'参考明暗为 0% 时，只借肤色，不跟随参考图的亮度。')+'</p>'
   }else{
    html+=check('lockL','尽量保留原图明暗')+select('castMode','环境色保护');
    if(cast)html+=slider('retain','保留程度',0,100,5,'%');
    html+=check('protect','自然肤色保护')+'<p class="btHint" id="btGuardHint">'+naturalHint(o)+'</p>'
   }
  }else if(tab===1){
   html+=select('scope','脸和身体')+select('rangeMode','亮度范围')+select('channel','蒙版类型');
   html+='<label class="btLine"><span>计算精度</span><select id="bt-detail" data-bk="detail">'+chooseOptions({fast:'快捷',fine:'精细'},o.detail?'fine':'fast')+'</select></label>';
   html+='<div class="btDivider"></div>';
   if(!useRef){
    html+=check('spatial','修正局部偏色',!area);
    if(area&&o.spatial)html+=slider('spatialPower','修正强度',0,100,5,'%');
    if(cast)html+=slider('edgeStrength','眉周与发际线',0,100,5,'%');
    if(!area)html+='<p class="btHint">局部偏色修正需要开启环境色保护，并选择标准皮肤。</p>'
   }
   for(const [key,label,cap] of [['eye','眼白',65],['lip','嘴唇',100],['tooth','牙齿',65]]){
    const isOff=key==='eye'&&(useRef||!cast);
    html+='<div class="btFeature">'+check(key+'On',label,isOff)+(isOff?'<span>保留原色</span>':o[key+'On']?slider(key+'Strength',label+'强度',0,cap,5,'%'):'<span>已关闭</span>')+'</div>'
   }
   html+='<p class="btHint">每张按实际情况判断是否需要调整。'+(useRef?'参考匹配不借用眼白颜色。':cast?'需要保留环境色时，嘴唇随皮肤一起调。':'关闭环境色保护后，眼白保持原色。')+'</p>'
  }else{
   html='<label class="btLine"><span>校准照片</span><select id="format">'+chooseOptions(batchTerms.format,out.format)+'</select></label>';
   html+='<p class="btHint">'+(out.format==='jpeg'?'JPEG 质量 96%。透明处填白，超过 4000 万像素时自动改为 PNG。':out.format==='png'?'保留透明度，文件较大。':'只保存下方选中的内容。')+(out.format==='none'?'':' 使用 8 位 sRGB，不含 EXIF。')+'</p>';
   html+='<div class="btExtras">'+chip('recipes','参数表与逐张 TXT')+chip('skin','全身皮肤蒙版')+chip('compare','前后对比图')+chip('cards','操作对照卡')+'</div>';
   if(out.compare){
    html+='<div class="btPrint">'+[['layout','对比图方向',{wide:'横版',tall:'竖版'}],['theme','底色',{paper:'米白',ink:'炭黑'}],['frame','取景',{face:'脸部',full:'全图'}],['format','对比图格式',{png:'PNG',jpg:'JPEG'}]].map(([k,t,choices])=>'<select data-print="'+k+'" aria-label="'+t+'">'+chooseOptions(choices,print[k])+'</select>').join('')+'</div><label class="btExtra"><input type="checkbox" id="btSamples"'+(print.samples?' checked':'')+'>显示肤色色样</label><p class="btHint">对比图包含人像，每张单独取景并生成说明。</p>'
   }
   if(out.skin)html+='<p class="btHint">全身皮肤蒙版是原尺寸黑白 PNG，包含调色时受保护的皮肤。</p>';
   html+='<div class="btDivider"></div>'+chip('auto','完成后自动下载 ZIP')+'<p class="btHint">每包约 256 MiB 或 5000 张，达到后可继续下一包。关闭网页后不保留结果。</p>'
  }
  panel.innerHTML=html;
  for(const el of panel.querySelectorAll('input[type=range]'))track(el);
  syncBar()
 }
 function track(el){
  const k=el.dataset.bk,v=Number(el.value),p=(v-el.min)/(el.max-el.min)*100;
  const spectrum={warm:'linear-gradient(90deg,#7697cc,#88878a,#e9ac74)',rose:'linear-gradient(90deg,#799e93,#8f7a7e,#f78a87)',light:'linear-gradient(90deg,#565a61,#eee4df)'};
  el.style.setProperty('--track',spectrum[k]||'linear-gradient(90deg,var(--accent) '+p+'%,#46474f '+p+'%)');
  $('bval-'+k).textContent=el.disabled?'—':k==='faceLift'?sign(v,1)+' L*':keys.slice(0,3).includes(k)?sign(v):v+'%'
 }
 function rerender(focus){
  toolbar();mainPanel();
  if(focus){const dest=root.querySelector(focus);if(dest&&!dest.disabled)dest.focus({preventScroll:true})}
 }
 function switchTab(v){tab=v;rerender('[data-tab="'+v+'"]')}
 $('btOutputLink').onclick=()=>{if(!working){switchTab(2);$('btTabs').scrollIntoView({block:'nearest'})}};
 $('btReset').onclick=()=>{
  baseline=initial.map(o=>({...o}));useRef=match;ref=originalRef;changed();dirty=false;rerender();note('已从工作区重新载入调色设置。照片列表和导出选项已保留。')
 };
 $('btRight').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||working)return;
  if(b.dataset.mode!==undefined){
   const v=!!+b.dataset.mode;if(v===useRef)return;
   useRef=v;changed();rerender('[data-mode="'+Number(v)+'"]')
  }else if(b.dataset.tab!==undefined)switchTab(+b.dataset.tab);
  else if(b.dataset.look!==undefined){
   const o=policy();o.style=+b.dataset.look;o.custom=false;o.faceLift=o.follow=0;
   keys.forEach((k,i)=>o[k]=looks[+useRef][o.style][i+1]);
   changed();rerender('[data-look="'+o.style+'"]')
  }
 });
 panel.oninput=e=>{
  const el=e.target,k=el.dataset.bk;if(!k||el.type!=='range'||working)return;
  policy()[k]=+el.value;if(keys.includes(k))policy().custom=true;
  track(el);if($('btGuardHint'))$('btGuardHint').textContent=naturalHint(policy());changed()
 };
 panel.onchange=e=>{
  if(working)return;const el=e.target,k=el.dataset.bk;
  if(el.type==='range')return;
  if(el.id==='btSamples'){print.samples=el.checked;return}
  if(el.id==='format')out.format=el.value;
  else if(el.dataset.bout)out[el.dataset.bout]=el.checked;
  else if(el.dataset.print){print[el.dataset.print]=el.value;return}
  else if(k){
   const o=policy();o[k]=k==='detail'?el.value==='fine':el.type==='checkbox'?el.checked:el.value;
   if(o.scope==='all')o.faceLift=0;
   changed()
  }else return;
  mainPanel();if(el.id)$(el.id)?.focus({preventScroll:true})
 };
 $('btChooseRef').onclick=()=>$('btRefFile').click();
 $('btRefFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||working)return;
  setWait('正在检查参考图…');let img;
  try{
   img=await decode(f,true);if(!active())return;
   if(!usableRef(img))throw Error('参考图里没有足够的皮肤样本，请重新选择。');
   ref={name:img.name,stats:img.stats,thumb:img.thumb,sourceFile:f};
   changed();refLine();note('这张参考图只用于本批，工作区保持不变。')
  }catch(err){note(err.message+' 原来的参考选择没有改变。',true)}
  finally{cleanup(img);if(active())setWait('')}
 };
 $('btTry').onclick=async()=>{
  const file=files[idx];if(!file||working||useRef&&!ref)return;
  const o=normal();setWait('正在分析肤色…');
  try{
   if(!preview||file!==previewFile){
    const pic=await decode(file,true);if(!active()){cleanup(pic);return}
    cleanup(preview);preview=pic;previewFile=file
   }
   const rs=await batchSolve(preview,o,useRef?ref.stats:null);
   if(!active())return;
   proofRenderBatch(preview,rs,o.channel);ready=true;paint(preview.fx,true);
   note('已按本批设置试调。导出时每张单独计算。')
  }catch(err){if(active()){ready=false;if(preview)paint(preview.canvas);note(err.message||'试调失败，请换一张照片。',true)}}
  finally{if(active())setWait('')}
 };
 $('btCompare').onclick=()=>{if(ready&&preview)paint(edited?preview.canvas:preview.fx,!edited)};
 $('runBatch').onclick=()=>{
  if(working||!files.length||useRef&&!ref||!batchProducts(out).length)return;
  const meta=summary(),plan={meta,ref:useRef?ref.stats:null,out:{...out},print:{...print},total:files.length,stamp:Date.now()};
  batchOutputLast={...out};if(out.compare)batchPrintLast={...print};
  const jobs=files.map((file,i)=>({file,num:i+1}));
  housekeep();$('modal').close();batchRun(jobs,plan)
 };
 if(lastBatch){
  const link=document.createElement('button');link.id='btLast';link.type='button';link.className='plain';
  link.textContent=lastBatch.rest.length?'上次结果 · 余 '+lastBatch.rest.length+' 张':'查看上次导出';
  link.onclick=()=>{if(!working){housekeep();$('modal').close();setTimeout(()=>showBatchResult(lastBatch),0)}};
  $('btLeft').append(link)
 }
 toolbar();mainPanel();display()
}
