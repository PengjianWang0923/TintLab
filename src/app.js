(()=>{
'use strict';
const $=id=>document.getElementById(id);
const ico=n=>'<svg class="ico" aria-hidden="true"><use href="#s-'+n+'"></use></svg>';
document.querySelectorAll('i[data-i]').forEach(i=>{
 const t=document.createElement('template');t.innerHTML=ico(i.dataset.i);const el=t.content.firstChild;
 if(i.id)el.id=i.id;if(i.hidden)el.setAttribute('hidden','');i.replaceWith(el)
});
const show=(id,b)=>$(id).toggleAttribute('hidden',!b),on=(id,b)=>$(id).classList.toggle('on',!!b);
const sign=(x,n=0)=>(x>0?'+':'')+x.toFixed(n),rnd=x=>x.toFixed(1),ev=p=>sign(p[0]/100,2);
const trimName=s=>s.replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|]+/g,'-').slice(0,120)||'portrait';
const masks=['面部皮肤','身体皮肤'],names=['红色','黄色','中性色'],colors=['#ef746d','#f5ca63','#a6a7ad'];
let A=null,B=null,match=false,target=false,results=null,zone=0,mask=false,which='split',peek=false,tool='move',busy=false,askRef=false;
let zoom=1,dx=0,dy=0,cut=.50,drag=null,cursor=null,pending=0,toastTimeout;
const V=$('view'),ctx=V.getContext('2d',{alpha:false}),stamp=()=>new Promise(r=>setTimeout(r,48));
const act=()=>target&&match&&B?B:A;
const looks=[
 [['自然红润',0,12,0,100],['白里透红',24,26,-2,100],['原生质感',-8,0,0,58]],
 [['只借肤色',0,0,0,100],['轻柔借色',0,0,0,60],['明亮红润',17,15,0,92]]
];
const state=[{style:0},{style:0}],keys=['light','rose','warm','power'],labels=['提亮','红润','冷暖','强度'],opts=()=>state[+match];
function resetStyle(index){
 const o=opts();o.style=index;o.faceLift=0;o.follow=0;
 keys.forEach((k,i)=>{o[k]=looks[+match][index][i+1]});o.custom=false
}
resetStyle(0);match=true;resetStyle(0);match=false;
const desc=()=>looks[+match][opts().style][0]+(opts().custom?' · 自定义':'');
function toast(msg,ms=3200){
 clearTimeout(toastTimeout);$('toast').textContent=msg;show('toast',true);toastTimeout=setTimeout(()=>show('toast',false),ms)
}
function modal(title,html){
 $('modalTitle').textContent=title;$('content').innerHTML=html;$('modal').showModal();$('modal').scrollTop=0
}
$('modal').onclose=()=>{if(!$('modal').open)$('content').replaceChildren()};
$('dismiss').onclick=()=>$('modal').close();
$('modal').onclick=e=>{if(e.target===$('modal'))$('modal').close()};
/* UPDATES */
$('help').onclick=()=>{
 modal('TintLab 使用指南',$('guide').innerHTML);
 $('guideUpdate').onclick=()=>updateCenter(true);
 for(const jump of $('content').querySelectorAll('[data-page]'))jump.onclick=()=>{
  $('modal').close();goPane(jump.dataset.page,true);
 }
};
function status(txt,sub='运算只在本机进行'){
 $('status').textContent=txt;$('substatus').textContent=sub
}
async function task(msg,fn){
 if(busy)return;
 if(pending){clearTimeout(pending);pending=0;if(solving)compute()}busy=true;status(msg);show('wait',true);$('wait').setAttribute('aria-busy','true');
 await stamp();
 try{await fn()}catch(e){console.error(e);toast(e.message||'处理未完成，请检查照片格式和可用内存。',6000)}
 finally{busy=false;show('wait',false);$('wait').removeAttribute('aria-busy')}
}
function syncOptions(){
 syncReference();
 $('looks').innerHTML=looks[+match].map((l,i)=>'<button class="'+(i===opts().style?'on':'')+'" data-style="'+i+'">'+l[0]+'</button>').join('');
 $('looks').querySelectorAll('button').forEach(btn=>btn.onclick=()=>{const i=+btn.dataset.style;resetStyle(i);syncOptions();$('looks').children[i].focus({preventScroll:true});compute()});
 const tracks=['linear-gradient(to right,#51535b,#e3dcd3)','linear-gradient(to right,#65928c,#80797a,#f28689)','linear-gradient(to right,#7296d0,#898589,#e8b467)'];
 $('ranges').innerHTML=keys.map((k,i)=>'<label class="control">'+labels[i]+'<input type="range" id="'+k+'" min="'+(i===3?0:-50)+'" max="'+(i===3?120:50)+'" value="'+opts()[k]+'" step="1"><output class="mono" id="'+k+'Val"></output></label>').join('');
 keys.forEach((k,i)=>{
  const el=$(k);
  function update(){
   const v=+el.value,p=v/120*100;
   el.setAttribute('aria-label',labels[i]);
   $(k+'Val').textContent=i===3?v+'%':sign(v);
   el.style.setProperty('--track',i<3?tracks[i]:'linear-gradient(to right,#efad90 '+p+'%,#494a50 '+p+'%)')
  }
  update();
  el.oninput=()=>{opts()[k]=+el.value;opts().custom=true;update();clearTimeout(pending);++seq;setSolving(!!A);pending=setTimeout(compute,110)};
  el.onchange=()=>{clearTimeout(pending);compute()};
  el.ondblclick=()=>{el.value=looks[+match][opts().style][i+1];el.oninput()}
 })
}
function chooseMode(v){
 if(match===v||busy)return;
 clearPins();match=v;target=false;mask=false;zone=0;which=match&&B?'pair':'split';syncOptions();resetFrame();compute()
}
$('single').onclick=()=>chooseMode(false);$('match').onclick=()=>chooseMode(true);
$('defaults').onclick=()=>{edgeStrength=100;if(A)A.zoneStrength={};$('autoField').checked=$('stayNatural').checked=true;$('fieldPower').value=100;resetOral();if(!match)clearScene();clearPins();detail=false;on('fast',true);on('fine',false);$('scope').value='auto';$('rangeMode').value='auto';resetStyle(0);$('lockL').checked=false;$('channel').value='none';if(A)overlay(A);syncOptions();compute()};
$('scope').onchange=()=>{if(match&&$('scope').value==='all'){opts().faceLift=0;reflectSliders()}priorScope=null;clearPins();zone=0;compute()};
$('rangeMode').onchange=()=>{clearPins();compute()};
$('zones').querySelectorAll('button').forEach(b=>b.onclick=()=>{zone=+b.dataset.z;refresh()});
function cleanup(pic){if(pic){if(pic.eyeOnlyBase)pic.eyeOnlyBase.width=1;if(pic.oralBase)pic.oralBase.width=1;pic.bitmap?.close();pic.history=[];pic.canvas.width=pic.fx.width=pic.overlay.width=1}}
async function decode(file,batch=false){
 await PhotoInput.inspect(file);
 if(typeof createImageBitmap!=='function')throw Error('当前浏览器无法解码照片，请用新版 Chrome 或 Edge 打开。');
 let bitmap,canvas,img;
 try{bitmap=await createImageBitmap(file,{imageOrientation:'from-image'})}catch{throw Error('照片解码失败，请检查文件是否损坏或尺寸过大。')}
 try{
  const W=bitmap.width,H=bitmap.height;
  PhotoInput.bounds(W,H);
  const s=Math.min(1,1800/Math.max(W,H)),w=Math.max(1,Math.round(W*s)),h=Math.max(1,Math.round(H*s));
  canvas=Vision.canvas(w,h);
  const c=canvas.getContext('2d',{colorSpace:'srgb',willReadFrequently:true});
  if(!c)throw Error('可用内存不足，请关闭其他照片后重试。');
  c.imageSmoothingQuality='high';c.drawImage(bitmap,0,0,w,h);
  const thumb=Vision.shrink(canvas,110).toDataURL('image/jpeg',.88);
  img={sourceFile:batch?null:file,name:file.name||'粘贴的照片',bitmap,W,H,canvas,w,h,thumb,data:c.getImageData(0,0,w,h).data,fx:Vision.canvas(w,h),overlay:Vision.canvas(w,h),history:[]};
  if(!batch){status('正在检查皮肤和五官','复查脸部和身体，包括逆光和画面边缘');await stamp()}else await Output.tick();
  Object.assign(img,await Vision.detect(img,!batch));
  if(batch){measureSkin(img);return img}img.baseF=img.face.slice();img.baseB=img.body.slice();if(img.lip)img.baseLip=img.lip.slice();
  status('正在分析肤色分布','按面部和身体分区取样');await Output.tick();
  measureSkin(img);overlay(img);return img
 }catch(error){
  if(img)cleanup(img);
  else{bitmap.close();if(canvas)canvas.width=1}
  throw error
 }
}
function measureSkin(img){
 img.stats=Tone.collect(img);img.stats.recovered=SkinReview.profiles(img)
}
// Display is independent of the alpha used for export. A light and a
// dark stroke remain legible on dark hair and on a white curtain alike.
let checking=false,inspection='outline';
const checkModes={outline:'轮廓',alpha:'黑白蒙版',black:'黑底',white:'白底'};
function overlay(img,rect){
 const mode=checking?inspection:'zones',c=img.overlay.getContext('2d');
 const W=img.w,H=img.h,F=img.face,B=img.body;
 const R=mode==='outline'?Math.max(1,Math.min(5,Math.round(Math.max(W,H)/(zoom*535)))):0;
 if(img.overlayMode!==mode||img.overlayRadius!==R)rect=null;
 img.overlayMode=mode;img.overlayRadius=R;
 const x=rect?Math.max(0,rect.x-R):0,y=rect?Math.max(0,rect.y-R):0;
 const w=rect?Math.min(W,rect.x+rect.w+R)-x:W,h=rect?Math.min(H,rect.y+rect.h+R)-y:H;
 if(w<=0||h<=0)return;
 const out=c.createImageData(w,h),a=out.data;
 const inside=i=>F[i]+B[i]>=128;
 for(let row=0,j=0;row<h;row++){
  for(let i=(row+y)*W+x,end=i+w;i<end;i++,j+=4){
   const f=F[i],b=B[i],s=f+b;
   if(mode==='zones'){
    if(!s)continue;
    a[j]=(255*f+28*b)/s;a[j+1]=(77*f+210*b)/s;a[j+2]=(61*f+224*b)/s;a[j+3]=s*.59
   }else if(mode==='outline'){
    const u=i%W,v=row+y,on=s>=128;
    const boundary=(u>=R&&on!==inside(i-R))||(u+R<W&&on!==inside(i+R))||
      (v>=R&&on!==inside(i-W*R))||(v+R<H&&on!==inside(i+W*R));
    if(boundary){a[j]=on?102:6;a[j+1]=on?255:28;a[j+2]=on?215:25;a[j+3]=on?255:235}
    else if(s){a[j]=65;a[j+1]=249;a[j+2]=200;a[j+3]=Math.round(s*.106)}
   }else if(mode==='alpha'){
    a[j]=a[j+1]=a[j+2]=s;a[j+3]=255
   }else{
    const k=i*4,t=s*img.data[k+3]/65025,bg=mode==='white'?255*(1-t):0;
    a[j]=img.data[k]*t+bg;a[j+1]=img.data[k+1]*t+bg;a[j+2]=img.data[k+2]*t+bg;a[j+3]=255
   }
  }
 }
 c.putImageData(out,x,y)
}
function inspectButtons(){
 const el=$('notices');el.classList.toggle('edgePanel',mask&&checking);
 if(!mask||!checking)return;
 el.replaceChildren();
 for(const [key,title] of Object.entries(checkModes)){
  const b=document.createElement('button');
  b.type='button';b.textContent=title;b.className='plain'+(inspection===key?' on':'');
  b.dataset.check=key;b.setAttribute('aria-pressed',String(inspection===key));
  b.onclick=()=>{if(drag)return;inspection=key;overlay(act());syncPreview()};
  el.append(b)
 }
}
async function load(list,ref=false){
 const files=[...list];if(!files.length||busy)return;
 if(!A)ref=false;
 if(files.length>2||files.length===2&&!match){batchDialog(files);return}
 const pair=files.length===2&&!ref;
 if(pair&&!match)chooseMode(true);
 await task('正在读取照片',async()=>{
  let one,two;
  try{one=await decode(files[0]);if(pair)two=await decode(files[1])}catch(err){cleanup(one);throw err}
  ++seq;clearPins();refState().faceLift=0;refState().follow=0;syncReference();results=null;inspect='skin';lensZone=-1;lensMono=false;tab='range';
  if(ref){cleanup(B);B=one}
  else{cleanup(A);A=one;if(pair){cleanup(B);B=two}}
  checking=false;inspection='outline';if(A)overlay(A);if(B)overlay(B);target=false;mask=false;zone=0;tool='move';which=match&&B?'pair':'split';cut=.5;cursor=null;resetFrame();
  $('brushZone').value='-1';setSheet('normal');if(match&&B&&!B.stats.mono&&B.stats.n<16){target=true;mask=true;tool='paint'}
  if(!A.stats.mono&&A.stats.n<16){target=false;mask=true;tool='paint'}
  status('正在计算调色参数','比较蒙版、曝光、曲线和可选颜色');await stamp();await compute();
  if(one.manual||two?.manual)toast((one.manual?one:two).failedAt==='scan'?'皮肤识别中断，请重新打开照片，或用画笔补选。':'自动识别没能启动。请用电脑上的 Chrome 或 Edge 打开完整的离线文件。',6500);

 })
}
function pick(isRef=false){
 askRef=!!isRef&&!!A;$('upload').multiple=!askRef;$('upload').value='';$('upload').click()
}
$('upload').onchange=e=>{const list=[...e.target.files];const isRef=askRef;askRef=false;e.target.multiple=true;e.target.value='';load(list,isRef)};
$('open').onclick=()=>pick(false);$('dropzone').onclick=()=>pick();
$('dropzone').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick()}};
$('swapRef').onclick=()=>pick(true);
$('showRef').onclick=()=>{if(!B)pick(true);else{target=true;mask=false;resetFrame();refresh()}};
$('showSrc').onclick=()=>{target=false;mask=false;resetFrame();refresh()};
$('closePic').onclick=()=>{cleanup(A);cleanup(B);A=B=null;mask=target=false;zone=0;cursor=null;drag=null;compute()};
let leave;
window.addEventListener('dragover',e=>{
 e.preventDefault();if(busy||$('modal').open)return;
 const ref=match&&A&&(!B||$('showRef').contains(e.target));
 $('dropping').textContent=ref?'松开以导入参考图':'松开以导入照片';show('dropping',true);clearTimeout(leave);leave=setTimeout(()=>show('dropping',false),220)
});
window.addEventListener('drop',e=>{
 e.preventDefault();show('dropping',false);if($('modal').open)return;
 const files=e.dataTransfer.files;load(files,files.length===1&&match&&A&&(!B||$('showRef').contains(e.target)))
});
window.addEventListener('paste',e=>{if(!$('modal').open&&e.clipboardData.files.length)load(e.clipboardData.files,match&&A&&(!B||target))});
function renderPhoto(params){
   const t=A.fx.getContext('2d'),out=A.buf||(A.buf=t.createImageData(A.w,A.h));
   const sel=Joint.masks(Scene.base(A),results,params.channel);A.selF=sel.face;A.selB=sel.body;
   if(!A.viewMask)A.viewMask=Vision.canvas(A.w,A.h);
   Tone.render(A.data,A.selF,A.selB,results.map(r=>r.p),out.data);
   LocalColor.apply(A.localMap,out.data,A.selF,A.selB);
   if(A.eyePlan)Sclera.render(out.data,A.eye.mask,A.eyePlan.p);
   Mouth.apply(A,out.data);
   A.issues=SkinReview.report(A,results,params.channel);
   t.putImageData(out,0,0);A.after=out.data;A.levels=levelReport(A);maskStats()
}
let edgeStrength=100,redrawJob;
function adjustEdge(v){
 edgeStrength=Tone.clip(v,0,100);
 if(!A||!results||solving||busy)return;
 if(A.localMap?.active)A.localMap.edge=edgeStrength*.01;
 else if(!results[0].fringe)return;
 const last=results;
 if(last[0].fringe)last[0].blend=edgeStrength*.01*Math.min(1,opts().power*.01);
 cancelAnimationFrame(redrawJob);
 redrawJob=requestAnimationFrame(()=>{
  if(!A||results!==last||solving||busy)return;
  const params=settings();
  A.oralKey=A.eyeBaseKey=null;
  if(A.localMap?.active){LocalColor.finalize(A,results,params);Sclera.plan(A,results,params);Mouth.plan(A,results,params)}
  renderPhoto(params);refresh()
 })
}
// Preview, per-photo work and batch exports use the same colour pipeline.
function preparePhoto(pic,o,ref){
 const source=LocalColor.prepare(pic,Scene.prep(pic,o,!!ref),o,!!ref);
 return Pro.prepare(source,ref,o)
}
function finishPhoto(pic,rs,o){LocalColor.finalize(pic,rs,o);Sclera.plan(pic,rs,o);Mouth.plan(pic,rs,o)}
async function compute(){
 clearTimeout(pending);pending=0;
 const order=++seq,params=settings(),photo=A;
 if(!A||match&&!B){results=null;setSolving(false);refresh();return}
 setSolving(true);
 try{
  const prepared=preparePhoto(A,params,match?B.stats:null);
  const next=await workerCalc(prepared);
  if(order!==seq||photo!==A)return;
  results=next;
  if(results){
   if(zone>=results.length)zone=0;
   finishPhoto(A,results,params);
   renderPhoto(params)
  }
 }catch(e){
  if(order!==seq)return;
  results=null;console.error(e);toast('无法生成参数，请检查图像与选区。')
 }finally{
  if(order===seq){setSolving(false);refresh()}
 }
}
const zoneName=(i=zone)=>results?.length===2?masks[i]:'全部皮肤';
function graph(p){
 let d='';const cv=Tone.curve([0,...p.slice(1)]);
 for(let x=0;x<=255;x+=3)d+=(x===0?'M':'L')+(6+x/255*90).toFixed(2)+' '+(79-73*cv(x/255)).toFixed(2);
 return '<svg id="chart" viewBox="0 0 102 85" aria-label="RGB 总曲线"><path d="M6 6H96V79H6ZM6 24H96M6 42.5H96M6 61H96M28.5 6V79M51 6V79M73.5 6V79" fill="none" stroke="#313237"/><path d="M6 79L96 6" stroke="#797b83" stroke-dasharray="2 3"/><path d="'+d+'" stroke="'+(results?'#ffbd9a':'#7c7d80')+'" fill="none" stroke-width="1.6"/>'+Tone.nodes.map((x,i)=>'<circle cx="'+(6+x/255*90)+'" cy="'+(79-73*cv(x/255))+'" r="2.3" fill="'+(results?'#ffc7ac':'#7c7d80')+'"/>').join('')+'</svg>'
}
let detail=false;
const settings=()=>({...opts(),...oralSettings(),edgeStrength,spatial:$('autoField').checked,spatialPower:+$('fieldPower').value,protect:$('stayNatural').checked,detail,castMode:match?'off':$('castMode')?.value||'auto',retain:+($('retain')?.value??60),pairLips:$('lipOn')?.checked??true,eyeStrength:$('eyeOn').checked?+$('eyeStrength').value:0,rangeMode:$('rangeMode').value,pins:{...pins},scope:$('scope').value,channel:$('channel').value,lockL:!match&&$('lockL').checked});
const effective=img=>({...Scene.base(img),rangePlans:results,channel:$('channel').value});
const channelText=(key=$('channel').value)=>({none:'标准皮肤',r:'红通道 · 网页导出',g:'绿通道 · 网页导出'})[key];
function recipeContext(o=settings(),refName=match?B?.name:null){
 const useRef=refName!=null;
 return {o,refName,useRef,look:looks[+useRef][o.style][0]+(o.custom?' · 自定义':''),channel:channelText(o.channel)}
}
function explainMask(r){
 const mode=$('channel').value,manual=mode==='none',name=mode==='r'?'红':'绿';
 $('channelHelp').textContent=manual?'适合按「调色步骤」在像素蛋糕里填写参数。':
  '皮肤里'+name+'色分量越少的地方，调得越轻。建议直接导出照片。要在像素蛋糕里照填，请切回标准。';
 show('toStandard',!manual);show('lightHelp',!match);
 $('lightHelp').textContent=$('lockL').checked?'只调肤色，已停用提亮。关闭后可恢复。':
  r?.scene&&r.protectedLight?'已随环境色保留明暗。调高「提亮」可改变亮度。':
  '光影已经满意时打开，尽量只调颜色。'
}
function backToStandard(){
 $('channel').value='none';
 compute()
}
$('toStandard').onclick=backToStandard;
for(let key of ['channel','lockL'])$(key).onchange=()=>{if(A)overlay(A);compute()};
for(let key of ['fast','fine'])$(key).onclick=()=>{detail=key==='fine';on('fine',detail);on('fast',!detail);compute()};
function why(r){
 const mid=r.train.filter(s=>!s.lip&&s.k===r.valid[0]&&s.q>=.28&&s.q<=.72);
 const op=Tone.formula(r.p);
 const diffs=mid.map(s=>Tone.lab(...Pro.predicted(s,op)).map((q,i)=>q-s.v[i]));
 const [l,a,b]=[0,1,2].map(i=>Tone.median(diffs.map(v=>v[i])));
 const words=[];
 if(Math.abs(l)>.6)words.push(l>0?'提亮':'压暗');
 if(Math.abs(a)>.55&&Math.abs(b)>.55)words.push(a>0?(b>0?'补暖红':'添粉、减黄'):(b>0?'减红、补黄':'减轻橙红'));
 else if(Math.abs(a)>.55)words.push(a>0?'补一点血色':'减轻红感');
 else if(Math.abs(b)>.55)words.push(b>0?'补黄暖':'减轻黄感');
 return (r.valid.length>1?'以面部为主，':'')+'中间调'+(words.length?words.join('、'):'保持接近原色')
}
function fields(p){
 const h=(n,t)=>'<div class="tabTitle">'+ico(n)+t+'</div>';
 if(!p.some(Boolean))return '<div class="still">已接近目标，可保留原样。</div>';
 let html='';
 if(p[0])html+='<div class="metric">'+h('sun','曝光')+'<b class="mono">'+ev(p)+' EV</b></div>';
 if(p.slice(1,4).some(Boolean)){
  html+='<div class="row">'+h('chart-spline','RGB 总曲线')+'<small>输入 → 输出</small></div><div class="curveArea">'+graph(p)+'<div class="points">'+
   Tone.nodes.map((x,i)=>'<div><span>'+x+' → </span>'+(x+(i===0||i===4?0:p[i]))+'</div>').join('')+'<div style="background:none;color:#9b9ca3;font-size:11px">0–255</div></div></div>'
 }
 if(p.slice(4).some(Boolean)){
  html+='<div class="row">'+h('palette','可选颜色')+'<small>相对 · %</small></div><table class="table"><thead><tr><th>色组</th><th>青</th><th>洋红</th><th>黄</th><th>黑</th></tr></thead><tbody>'+
  names.map((n,i)=>{
   const row=p.slice(i*4+4,i*4+8);if(!row.some(Boolean))return '';
   return '<tr><td><span class="dot" style="background:'+colors[i]+'"></span>'+n+'</td>'+row.map(t=>'<td class="'+(t?'value':'off')+'">'+sign(t)+'</td>').join('')+'</tr>'
  }).join('')+'</tbody></table>'
 }
 return html
}
function recipe(){
 const r=results?.[zone];
 explainMask(r);
 const reason=!A?'导入已调色的照片':A.stats.mono?'请导入彩色底图':match&&B?.stats.mono?'请换一张彩色参考图':!A.stats.n?'请补选待调图中的皮肤':match&&!B?'添加参考图':match&&B&&B.stats.n<16?'请补选参考图中的皮肤':'有效肤色样本不足，请扩大选区';
 let html='';
 if(r){
  html=($('channel').value==='none'?'':'<div class="manualMode"><span>当前用了通道蒙版，直接抄数会有偏差。</span><button class="mini" id="standardRecipe">切回标准，重算手填参数</button></div>')+
  concise(r)+tintRecipe(r)+eyeRecipe(r.eye)+oralRecipe(r)+
  '<div class="note">'+(results.length===2?'脸、身各建一层，切换上方标签查看。':r.oral?.length?'按上面列出的选区分别建层。':r.eye?'眼白与皮肤分开建层。':'局部调色 → 全部皮肤。')+'未列项留零，数值为模拟。</div>'
 }else{
  const steps=[[reason,match?'第一张待调，第二张参考。':'自动定位面部和身体皮肤。'],['检查选区与五官','点部位可放大对比，漏选的皮肤可以补上。'],['调整肤色，查看参数','这里会列出像素蛋糕里需要填写的数值。']];
  html='<ol class="steps">'+steps.map(([a,b],i)=>'<li><i>0'+(i+1)+'</i><span>'+a+'<small>'+b+'</small></span></li>').join('')+'</ol>'
 }
 $('recipe').innerHTML=html;
 if($('standardRecipe'))$('standardRecipe').onclick=backToStandard;
 $('recipe').querySelectorAll('[data-oral]').forEach(b=>b.onclick=()=>openPart(b.dataset.oral,'fx'));
 if($('jumpField'))$('jumpField').onclick=()=>openField();
 if($('eyeZoomBtn'))$('eyeZoomBtn').onclick=()=>openPart('eye','fx');
 show('verify',!!r);$('verify').disabled=solving;
 $('light').disabled=!match&&$('lockL').checked;
 $('light').parentElement.style.opacity=!match&&$('lockL').checked ? .42 : 1;
 const warnings=[];
 if(A){
  if(A.incomplete)warnings.push('局部检查未完成，已保留全图选区。请点「编辑皮肤」检查。');
  if(A.stats.mono||match&&B?.stats.mono)warnings.push('检测到近乎黑白的照片，缺少可靠肤色信息。');
  if(A.manual||match&&B?.manual){
   const who=A.manual?A:B;
   warnings.push((who===A?'原图':'参考图')+(who.failedAt==='scan'?'皮肤识别中断，可用画笔补选。':'自动识别未启动，请在完整浏览器里重新打开网页。'))
  }
  if(A.count>1||match&&B?.count>1)warnings.push('多人皮肤会合并分析。');
  if(!A.manual&&!A.count&&!A.stats.mono&&A.stats.n)warnings.push(A.landmarkOK?'已选到皮肤，未定位五官。请检查眼睛和嘴唇。':'已选到皮肤，五官识别未运行成功。请检查眼睛和嘴唇。');
  if(!A.manual&&A.count&&!A.stats.mono&&A.stats.set[0].all.length<16)warnings.push('已定位人脸，面部肤色样本太少。请在「编辑皮肤」里补选面部。');
  if(A.stats.n&&A.stats.n<160)warnings.push('样本较少，建议检查选区。');
  if(results?.some(q=>q.partial||!q.test))warnings.push('部分区域未能独立验证，请检查效果。');
  if(A.stats.lit>.06)warnings.push('高光已有通道接近上限，请留意亮部。');
  if(r){
   if($('scope').value==='dual'&&results.length===1)warnings.push('分区样本不足，已合并为全部皮肤。');
   if(Joint.count(r.range)&&r.after>r.unmasked+.08)warnings.push('留出样本上整块皮肤的误差更低，可选「仅皮肤蒙版」对比。');
   if(r.locked)warnings.push('范围已固定。点击「微调范围」可恢复自动。');
   if(match&&r.limited)warnings.push('为保护原片明暗，已收小调色幅度。');
   if(match&&opts().follow&&!r.sharedOffset)warnings.push('两区明暗方向不一致或参考不足，未借用明暗。');
   if(match&&A.levels?.some((v,k)=>v&&!opts().follow&&!opts().light&&!(k===0&&opts().faceLift)&&(Math.abs(v.d)>.45||v.p95>1.2)))warnings.push('部分肤色明暗有变化，请对比原图和效果。');
   if(results.some(x=>x.fallback))warnings.push('参考图有一个区域样本不足，已借用另一部位。');
   if(!detail&&results.some(x=>x.after>3&&x.after<=4&&x.after<=x.before+.07))warnings.push('仍有可见色差，可切换精细模式比较。');
   if(results.some(x=>x.after>x.before+.07))warnings.push('部分验证色差增加，请检查参考图、分区或降低强度。');
   else if(results.some(x=>x.after>4))warnings.push(results.length===1?'仍有明显分区差异，可尝试「脸身分开」。':'部分差异超出当前参数能匹配的范围。');
  }
 }
 $('caution').textContent=warnings.join(' ');show('caution',warnings.length>0)
}
function triplet(rgb){return rgb.map(x=>Math.round(x*255)).join(',')}
function tones(){
 const el=$('dataStrip');show('dataStrip',!!results&&!target);
 if(!results||target)return;
 const r=results[zone],ops=Tone.formula(r.p),bins=r.train.filter(t=>t.k===r.valid[0]&&!t.lip);
 const rows=[.16,.5,.84].map(q=>bins[Math.round(q*(bins.length-1))]);
 el.innerHTML=rows.map((s,i)=>{
  const post=Pro.predicted(s,ops),v=Tone.lab(...post),label=['暗部','中间调','亮部'][i];
  return '<div class="tone" title="调整前 Lab '+s.v.map(rnd).join(' / ')+'"><div class="chip" style="background:linear-gradient(90deg,rgb('+triplet(s.rgb)+') 50%,rgb('+triplet(post)+') 50%)"></div><div><b>'+label+'</b><small>'+masks[s.k].slice(0,2)+' · 预测</small><div class="mono">'+v.map((x,i)=>'<em>'+'Lab'[i]+'</em>'+rnd(x)).join(' ')+'</div></div></div>'
 }).join('')+'<button class="plain" id="report">'+ico('chart-no-axes-column')+'分析详情</button>';$('report').onclick=report
}
function refresh(){
 const src=!!A;
 on('single',!match);on('match',match);
 $('intro').textContent=match?'先导入待调照片，也可一次拖入两张照片':'自动识别全身皮肤，计算局部调色参数';
 show('welcome',!src);show('view',src);show('film',src);show('toolbar',src);
 show('paired',match&&B);show('direction',match);show('showRef',match);show('refPlus',!B);show('swapRef',match&&B);
 show('refThumb',match&&B);
 if(B){if($('refThumb').src!==B.thumb)$('refThumb').src=B.thumb;$('refLabel').textContent='参考 · '+B.name;$('showRef').title=B.name}
 else{$('refThumb').removeAttribute('src');$('refLabel').textContent='添加参考图';$('showRef').title='导入参考图'}
 if(src){
  if($('srcThumb').src!==A.thumb)$('srcThumb').src=A.thumb;$('srcLabel').textContent=A.name;$('showSrc').title=A.name;
  $('resolution').textContent=act().W+' × '+act().H;
  $('showSrc').classList.toggle('selected',!target);$('showRef').classList.toggle('selected',target)
 }else{$('srcThumb').removeAttribute('src');$('srcLabel').textContent='';$('resolution').textContent=''}
 show('zones',results?.length===2);$('zones').querySelectorAll('button').forEach(b=>b.classList.toggle('on',+b.dataset.z===zone));
 $('copy').disabled=$('save').disabled=$('pin').disabled=solving||!results;followCard();
 recipe();tones();updateDeck();syncPreview()
}
function report(){
 if(!results)return;
 let html='<p>按 5 × 5 均色取样，使用 D50 Lab。调整前后与本次目标的误差以分档 ΔE00（CIEDE2000） 均方根表示，越低越接近目标。这里不衡量美感，也不代表像素蛋糕实测。</p>';
 html+='<p>待调图有效样本 <b>'+A.stats.n+'</b> 组，皮肤覆盖 '+rnd(A.stats.area*100)+'%。'+(match?'参考图有效样本 <b>'+B.stats.n+'</b> 组。':'单图模式按当前偏好生成目标。')+'</p>';
 if(!match&&results[0].scene&&A.levels){
   const cs=results[0].scene;
   html+='<h3>'+sceneName(results[0])+'</h3>'+levelTable()+'<p>明度读数来自原片与网页效果中的同一批皮肤样本。Δa* 为红绿色轴变化，Δb* 为黄蓝色轴变化。正数分别偏红、偏黄。统计不含唇面和眼白。</p>'+eyeReport();
   html+='<p>'+(cs.active?'检测到多个亮度区间的环境色方向与肤色偏移一致。':'手动保留环境色。')+(cs.lip?'唇部样本也参与了求解。':'保留了唇部原色。')+' 这是当前场景下的相对目标。不同模式之间的色差不宜直接比较。</p>';
  }
 if(match&&A.levels){
  html+='<h3>原图与效果 · 预览实测</h3>'+levelTable()+'<p>'+settingLabel(opts())+'。肤色亮度采用同一批皮肤取样的中位数。Δa* 与 Δb* 为每个位置变化量的中位数。</p>';
  html+='<p>'+A.levels.map((v,k)=>v?masks[k]+'的 95% 样本明度变化不超过 '+v.p95.toFixed(2)+' L*。':'').join(' ')+'</p>';
 }
 if(results[0].guard&&A.levels){
  const layers=results[0].tint||[];
  html='<h3>自然肤色保护</h3><p>'+(layers.length?'保留全脸明暗，仅在以下位置减轻偏色。':'整体肤色已保留，本次没有额外局部修正。')+'</p>'+
   layers.map(e=>'<p><b>'+e.zone+'</b>　相对偏'+e.label+' · '+e.level+'</p>').join('')+
   levelTable()+'<p>表中对照原片和当前效果的同一批皮肤样本。明度读数越接近，保留原片光影越多。</p>'+
   A.levels.map((v,k)=>v?'<p>'+masks[k]+'的 95% 样本明度变化不超过 '+v.p95.toFixed(2)+' L*。</p>':'').join('')+eyeReport()+oralReport();
  modal('肤色分析 · '+desc(),html);return
 }
 results.forEach((r,i)=>{
  html+='<h3>'+zoneName(i)+' · '+(r.partial?'部分区域留出':r.test?'空间留出':'样本内估计')+'</h3><p>误差 <b>'+r.before.toFixed(2)+' → '+r.after.toFixed(2)+'</b>　'+(r.after>r.before+.07?'请复核遮罩与目标':r.after<r.before-.07?'更接近目标':'变化很小')+'</p>';
  html+=reportExtra(r);
  for(let k of r.valid){
   const arr=r.train.filter(x=>x.k===k&&!x.lip),op=Tone.formula(r.p),txt=v=>v.map(rnd).join(' / ');
   html+='<p>'+masks[k]+' · '+A.stats.set[k].all.length+' 组</p><table class="table" style="table-layout:auto"><tr><th>Lab</th><th>原图</th><th>预测</th><th>目标</th></tr>'+
   [.16,.5,.84].map((q,j)=>{const s=arr[Math.round(q*(arr.length-1))];return '<tr><td>'+['暗部','中间调','亮部'][j]+'</td><td>'+txt(s.v)+'</td><td>'+txt(Tone.lab(...Pro.predicted(s,op)))+'</td><td>'+txt(s.t)+'</td></tr>'}).join('')+'</table>'
  }
 });
 html+='<p class="note">预测包含平均蒙版权重。各档按亮度分位统计，选用 '+channelText()+'。留出检查把部分空间小块排除在拟合之外，再用它们核对趋势。参考模式在相近亮度比较冷暖与浓淡，保留原片光影。仅在主动设置时调整明暗。</p>';
 html+=oralReport();
 modal('肤色分析 · '+desc(),html)
}
const fingers=new Map();
function abandonStroke(){fingers.clear();if(drag?.pen){SkinPen.cancel(drag.image,drag.pen);overlay(drag.image)}drag=null;cursor=null}
function resetFrame(){abandonStroke();zoom=1;dx=dy=0;drag=cursor=null;peek=false;if($('read'))$('read').textContent=''}
function syncPreview(){
 syncReadout();syncWorkspace();
 const s=act();show('lensBar',!!s&&!mask&&!!results&&!target&&which==='lum');if(!s){show('maskBar',false);show('notices',false);return}
 show('maskBar',mask);on('mask',mask);$('mask').innerHTML=mask?ico('check')+'完成选区':ico('scan')+'编辑皮肤';
 for(const k of ['paint','smartErase','plainPaint','erase','move']){on(k,tool===k);$(k).setAttribute('aria-pressed',String(tool===k))}
 $('paint').disabled=false;
 $('penRange').disabled=tool!=='paint'&&tool!=='smartErase';
 on('edgeCheck',checking);$('edgeCheck').setAttribute('aria-pressed',String(checking));
 if(mask&&s.overlayMode!==(checking?inspection:'zones'))overlay(s);
 syncHistory(s);$('brushZone').disabled=tool!=='paint'&&tool!=='plainPaint';$('brushSize').disabled=tool==='move';
 $('mask').setAttribute('aria-pressed',String(mask));
 $('views').querySelectorAll('button').forEach(b=>{b.classList.toggle('on',!mask&&!target&&(results?which:'before')===b.dataset.view);b.setAttribute('aria-pressed',String(b.classList.contains('on')));b.disabled=!results&&b.dataset.view!=='before'});
 let note=mask?({paint:'点漏选处，或沿皮肤涂抹',smartErase:'从多选处起笔，沿同色区域擦除',plainPaint:'直接选中涂过的位置',erase:'直接擦掉涂过的位置',move:'拖动画面，双指缩放'}[tool]):target?'参考图 · 点击上方待调照片返回对比':!results?(match&&!B?'请在上方添加参考图':'有效样本不足，请查看选区并补选皮肤'):'';
 if(mask&&s.stats.n<16&&tool==='move'&&!s.stats.mono)note='选「智能补选」点一下漏掉的皮肤';
 if(mask&&tool==='paint'&&!s.pen)note='识别数据不足，先点皮肤取色再涂';
 if(!mask&&(A?.stats.mono||match&&B?.stats.mono))note='请使用彩色照片进行肤色分析';
 if(which==='lum'&&!mask&&!target&&results){
  liveMask();$('maskFilter').value=String(lensZone);
  for(const [k,v] of Object.entries({showSkin:inspect==='skin',showKeep:inspect==='keep',showDrop:inspect==='drop',showBW:lensMono})){
   on(k,v);$(k).setAttribute('aria-pressed',String(v))
  }
  const where=['全身','面部','身体'][lensZone+1],ink=lensMono?'白色':inspect==='drop'?'橙色':'绿色';
  note=where+' · '+ink+({skin:'是选中的皮肤，保留原色的也会显示',keep:'是保留的调色范围',drop:'是调色时受到保护的部分'})[inspect];
  if(lensZone===1&&A.stats.stat[1]<20||lensZone===0&&A.stats.stat[0]<20)note=where+' · 未识别到明显皮肤，可点「编辑皮肤」补选';
 }
 $('notices').textContent=note;
 if(mask&&!checking&&s.stats.n>=16&&s.pen&&!s.manual){
  const legend=document.createElement('span');legend.className='penLegend';
  legend.innerHTML='<span>面部</span><span>身体</span>';$('notices').append(legend)
 }
 inspectButtons();show('notices',!!note||mask&&checking);
 $('read').textContent=mask?'M  退出选区':target?'参考图':'空格  原图';
 draw()
}
const pos=e=>{const r=V.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
function pairMode(){return which==='pair'&&!!results&&match&&B&&!target&&!mask}
function frame(){
 const side=pairMode(),s=act(),w=side?V.clientWidth/2:V.clientWidth,h=V.clientHeight;
 const top=mask?Math.min(h*.53,$('maskBar').offsetTop+$('maskBar').offsetHeight+7):0;
 const bottom=mask?Math.min(h*.21,Math.max(60,$('notices').offsetHeight+16)):0;
 const cy=(h+top-bottom)*.5,pad=mask?top+bottom:which==='lum'&&!target&&!mask&&!!results&&h>=185?Math.min(112,h*.34):24,scale=Math.max(.001,Math.min((w-38)/s.w,(h-pad)/s.h)*zoom);
 const W=s.w*scale,H=s.h*scale;
 dx=Tone.clip(dx,-Math.max(0,(W-w)/2+18),Math.max(0,(W-w)/2+18));dy=Tone.clip(dy,-Math.max(0,(H-h+top+bottom)/2+12),Math.max(0,(H-h+top+bottom)/2+12));
 const left=side?w:0;return {w:V.clientWidth,h,W,H,scale,cy,x:left+(w-W)*.5+dx,y:cy-H*.5+dy,line:w*cut,side}
}
function refFrame(){const w=V.clientWidth/2,h=V.clientHeight,scale=Math.max(.001,Math.min((w-38)/B.w,(h-24)/B.h)*zoom),W=B.w*scale,H=B.h*scale;return {scale,W,H,x:(w-W)*.5+dx,y:(h-H)*.5+dy}}
function drawsLabel(txt,x,y,align='left'){
 ctx.save();ctx.font='500 12px "Microsoft YaHei",sans-serif';
 const w=ctx.measureText(txt).width+22;
 if(align==='right')x-=w;
 ctx.fillStyle='#131417cc';ctx.beginPath();ctx.roundRect(x,y,w,25,6);ctx.fill();
 ctx.fillStyle='#fffdf9';ctx.textBaseline='middle';ctx.fillText(txt,x+11,y+12);ctx.restore()
}
function draw(){
 const s=act();if(!s||V.hidden||!V.clientWidth||!V.clientHeight)return;
 const {w,h,W,H,x,y,scale,line,side}=frame(),d=Math.min(window.devicePixelRatio||1,2);
 if(V.width!==Math.round(w*d)||V.height!==Math.round(h*d)){V.width=Math.round(w*d);V.height=Math.round(h*d)}
 ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle='#101113';ctx.fillRect(0,0,w,h);
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality=zoom>2?'low':'high';
 const pic=c=>ctx.drawImage(c,x,y,W,H);
 let split=which==='split'&&!peek&&!mask&&!target&&results;
 const orig=peek||target||mask||!results||which==='before';
 if(side){
  const g=refFrame();ctx.save();ctx.beginPath();ctx.rect(0,0,w/2,h);ctx.clip();ctx.drawImage(B.canvas,g.x,g.y,g.W,g.H);ctx.restore();
  ctx.save();ctx.beginPath();ctx.rect(w/2,0,w/2,h);ctx.clip();pic(peek?s.canvas:s.fx);ctx.restore();
  ctx.fillStyle='#424348';ctx.fillRect(w/2,0,1,h);drawsLabel('参考图',13,12);drawsLabel(peek?'原图':'效果',w-13,12,'right');
  $('zoom').textContent=Math.round(scale*s.w/s.W*100)+'%';V.style.cursor=drag?'grabbing':'grab';return
 }
 if(orig||split)pic(s.canvas);
 if(mask&&!peek){
  if(checking&&inspection==='outline'&&s.overlayRadius!==Math.max(1,Math.min(5,Math.round(Math.max(s.w,s.h)/(zoom*535)))))overlay(s);
  pic(s.overlay)
 }
 if(split){
  ctx.save();ctx.beginPath();ctx.rect(line,0,w-line,h);ctx.clip();
  ctx.fillStyle='#101113';ctx.fillRect(line,0,w-line,h);pic(s.fx);ctx.restore();
  const y1=Math.max(0,y),y2=Math.min(h,y+H);
  ctx.fillStyle='#ffffffe0';ctx.fillRect(line-1,y1,2,y2-y1);
  ctx.fillStyle='#f6f4f1';ctx.beginPath();ctx.arc(line,h*.5,15,0,2*Math.PI);ctx.fill();ctx.strokeStyle='#0003';ctx.stroke();
  ctx.beginPath();ctx.lineWidth=1.6;ctx.strokeStyle='#292a30';ctx.lineJoin='round';ctx.lineCap='round';
  for(let a of [-1,1]){ctx.moveTo(line+a*3,h/2-4);ctx.lineTo(line+a*7,h/2);ctx.lineTo(line+a*3,h/2+4)}ctx.stroke();
  drawsLabel('原图',15,15);drawsLabel('效果',w-15,15,'right')
 }else if(!orig&&which==='lum'){if(!lensMono)pic(s.canvas);pic(s.viewMask)}else if(!orig)pic(s.fx);
 if(peek)drawsLabel('原图',15,15);
 const pen=mask&&tool!=='move'&&!peek;
 if(cursor&&pen){
  ctx.beginPath();ctx.arc(...cursor,+$('brushSize').value/2,0,Math.PI*2);
  ctx.strokeStyle='#121212';ctx.lineWidth=3;ctx.stroke();ctx.strokeStyle=(drag?.pen?drag.pen.mode==='edgePaint':tool==='paint')?'#8af4d5':tool==='plainPaint'?'#fff':'#ffc2a8';ctx.lineWidth=1.5;ctx.stroke()
 }
 V.style.cursor=pen?'none':split&&cursor&&Math.abs(cursor[0]-line)<23?'ew-resize':drag?'grabbing':'grab';
 $('zoom').textContent=Math.round(scale*s.w/s.W*100)+'%'
}
function magnify(n,x,y){
 if(!act()||drag)return;const f=frame(),newZoom=Tone.clip(zoom*n,1,150);
 if(x===undefined){x=f.w/2;y=f.cy}
 if(f.side)x=f.w/2;
 dx=(dx+f.w/2-x)*newZoom/zoom+x-f.w/2;dy=(dy+f.cy-y)*newZoom/zoom+y-f.cy;zoom=newZoom;draw()
}
$('resetView').onclick=()=>{resetFrame();draw()};
$('zoom').onclick=()=>{if(zoom>1.001){resetFrame();draw()}else magnify(act().W/act().w/frame().scale)};
$('zoomIn').onclick=()=>magnify(1.35);$('zoomOut').onclick=()=>magnify(1/1.35);
V.onwheel=e=>{e.preventDefault();if(!drag)magnify(Math.exp(-e.deltaY*.0015),...pos(e))};
$('views').querySelectorAll('button').forEach(b=>b.onclick=()=>{
 if(drag)return;
 if(b.dataset.view==='lum'){inspect='skin';lensZone=-1;lensMono=false;resetFrame()}
 if(target||which==='pair'||b.dataset.view==='pair'){target=false;resetFrame()}mask=false;which=b.dataset.view;tones();updateDeck();syncPreview()
});
function choosePen(s){return s?'paint':'move'}
function toggleMask(){
 if(!A||drag)return;
 mask=!mask;
 if(mask){checking=false;$('brushZone').value=String(which==='lum'&&!target?lensZone:-1)}
 tool=mask?choosePen(act()):'move';cursor=null;syncPreview()
}
$('mask').onclick=toggleMask;
$('edgeCheck').onclick=()=>{if(!drag&&act()){checking=!checking;cursor=null;overlay(act());syncPreview()}};
for(const k of ['move','paint','smartErase','plainPaint','erase'])$(k).onclick=()=>{if(!drag){tool=k;syncPreview()}};
$('penRange').onchange=()=>{
 const kind=+$('penRange').value;
 toast(kind<1?'精细 · 适合修发丝、衣领边缘':kind>1?'宽松 · 适合逆光和明暗变化，注意检查边缘':'标准 · 只跟随落笔处附近相连的颜色',2000)
};
$('brushSize').oninput=()=>{$('brushNumber').textContent=$('brushSize').value;draw()};
function syncHistory(s){$('undo').disabled=!s.history.length;$('redo').disabled=!s.redo?.length}
function changed(s){
 syncHistory(s);
 s.mouthCache=null;s.ambient=null;s.eyeCache=null;s.oralKey=s.eyeBaseKey=null;
 overlay(s);measureSkin(s);compute()
}
function historyCommand(action){
 if(drag||!act()||!mask||busy)return;
 const s=act();
 if(action==='restore'?SkinPen.restore(s):SkinPen.step(s,action==='redo'))changed(s)
}
for(const k of ['undo','redo','restore'])$(k).onclick=()=>historyCommand(k);
function stroke(a,b,c,d){
 const {image,pen,affine:f}=drag;
 const dirty=SkinPen.line(image,pen,(a-f.x)/f.scale,(b-f.y)/f.scale,(c-f.x)/f.scale,(d-f.y)/f.scale);
 if(dirty)overlay(image,dirty)
}
function pinchFrame(){
 const [a,b]=[...fingers.values()];
 return {x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,span:Math.max(8,Math.hypot(a[0]-b[0],a[1]-b[1]))}
}
V.onpointerdown=e=>{
 if(busy||peek||!A||e.button>1)return;
 if(e.pointerType==='touch'&&mask){
  if(drag&&!fingers.size)return;
  fingers.set(e.pointerId,pos(e));V.setPointerCapture(e.pointerId);
  if(fingers.size>1){
   if(drag?.pen){SkinPen.cancel(drag.image,drag.pen);overlay(drag.image)}
   drag={type:'pinch',...pinchFrame()};cursor=null;draw();return
  }
 }
 if(drag)return;
 const [x,y]=pos(e),f=frame();
 V.setPointerCapture(e.pointerId);
 let type=mask&&tool!=='move'&&e.button===0?'brush':!mask&&!target&&which==='split'&&results&&Math.abs(x-f.line)<24?'cut':'pan';
 drag={x,y,type,id:e.pointerId};
 if(type==='brush'){
  const image=act();drag.image=image;drag.affine=f;
  let selected=tool==='paint'?'edgePaint':tool;
  if(e.altKey)selected=({edgePaint:'smartErase',smartErase:'edgePaint',plainPaint:'erase',erase:'plainPaint'})[selected]||selected;
  drag.pen=SkinPen.start(image,selected,+$('brushZone').value,+$('brushSize').value/(2*f.scale),+$('penRange').value);
  cursor=[x,y];stroke(x,y,x,y)
 }
 draw()
};
let lastDraw=0;
V.onpointermove=e=>{
 if(!A)return;
 const s=act(),[x,y]=pos(e),f=frame();cursor=[x,y];
 if(fingers.has(e.pointerId))fingers.set(e.pointerId,[x,y]);
 if(drag?.type==='pinch'){
  cursor=null;
  if(fingers.size>=2){
   const next=pinchFrame(),z=Tone.clip(zoom*next.span/drag.span,1,150),ratio=z/zoom;
   dx=(dx+f.w/2-drag.x)*ratio+next.x-f.w/2;
   dy=(dy+f.cy-drag.y)*ratio+next.y-f.cy;
   zoom=z;Object.assign(drag,next);cancelAnimationFrame(lastDraw);lastDraw=requestAnimationFrame(draw)
  }
  return
 }
 if(drag&&drag.id===e.pointerId){
  if(drag.type==='brush')stroke(drag.x,drag.y,x,y);
  else if(drag.type==='cut')cut=Tone.clip(x/f.w,.035,.965);
  else{dx+=x-drag.x;dy+=y-drag.y}
  drag.x=x;drag.y=y
 }else{
  const left=f.side&&x<f.w/2,src=left?B:s,g=left?refFrame():f;
  const u=Math.floor((x-g.x)/g.scale),v=Math.floor((y-g.y)/g.scale);
  if(u>=0&&u<src.w&&v>=0&&v<src.h){
   if(!left&&!target&&results&&tab==='range'){
    const j=4*(v*src.w+u);marker(Joint.luma(src.data[j],src.data[j+1],src.data[j+2])/255)
   }else show('cursorMark',false);
   const now=!left&&!mask&&!peek&&!target&&results&&(which==='pair'||which==='after'||which==='split'&&x>=f.line);
   const rgb=Tone.pixel({data:now?src.after:src.data,w:src.w,h:src.h},u,v);
   $('read').textContent=(now?'效果 ':target||left?'参考 ':'原图 ')+Tone.lab(...rgb).map((v,i)=>'Lab'[i]+rnd(v)).join(' ')
  }else{show('cursorMark',false);$('read').textContent='5×5 · Lab D50'}
 }
 if(drag||mask){cancelAnimationFrame(lastDraw);lastDraw=requestAnimationFrame(draw)}
 else V.style.cursor=!target&&which==='split'&&results&&Math.abs(x-f.line)<24?'ew-resize':'grab'
};
V.onpointerleave=()=>{show('cursorMark',false);cursor=null;if(mask)draw()};
function endStroke(e){
 if(fingers.delete(e.pointerId)&&drag?.type==='pinch'){
  if(fingers.size>=2)Object.assign(drag,pinchFrame());
  else if(fingers.size===1){
   const [[id,[x,y]]]=fingers;drag={id,x,y,type:'pan'}
  }else drag=null;
  cursor=null;draw();return
 }
 if(!drag||drag.id!==e.pointerId)return;
 const pen=drag.pen,s=drag.image;
 if(pen&&e.type==='pointerup'){
  const [x,y]=pos(e);if(x!==drag.x||y!==drag.y)stroke(drag.x,drag.y,x,y)
 }
 drag=null;
 if(e.pointerType==='touch')cursor=null;
 if(!pen){draw();return}
 if(e.type!=='pointerup'||act()!==s){
  SkinPen.cancel(s,pen);overlay(s);draw();return
 }
 if(SkinPen.commit(s,pen)){changed(s);return}
 if(!pen.seed&&['edgePaint','smartErase'].includes(pen.mode))toast('请在照片内起笔',1500);
 else if(pen.mode==='edgePaint'&&pen.hit)toast('这里已选中，可用「边缘检查」查看',1500);
 else if(pen.mode==='smartErase')toast('这里没有选区，试着从多选处起笔',1500);
 draw()
}
V.onpointerup=V.onpointercancel=V.onlostpointercapture=endStroke;
new ResizeObserver(draw).observe($('stage'));
window.addEventListener('keydown',e=>{
 if(!A||busy||$('modal').open||drag||e.target.tagName==='SELECT'||e.target.type==='number')return;
 const k=e.key.toLowerCase();
 if(e.code==='Space'&&!e.target.matches('button,input,select,summary')){e.preventDefault();if(!e.repeat){peek=true;draw()}}
 if((e.ctrlKey||e.metaKey)&&(k==='z'||k==='y')&&mask){e.preventDefault();historyCommand(k==='y'||e.shiftKey?'redo':'undo')}
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 if(mask&&tool!=='move'&&(e.code==='BracketLeft'||e.code==='BracketRight')){
  e.preventDefault();const el=$('brushSize');el.value=String(+el.value+(e.code==='BracketLeft'?-5:5));el.oninput()
 }
 if(k==='l'&&!e.repeat)toggleMode();if(k==='m'&&!e.repeat)toggleMask();if(k==='f')$('resetView').click();
 if(k==='escape'&&mask)toggleMask()
});
function release(){if(peek){peek=false;draw()}}
window.addEventListener('keyup',e=>{if(e.code==='Space')release()});window.addEventListener('blur',()=>{if(drag){abandonStroke();draw()}release()});
function paramLines(p){
 const lines=[];
 if(p[0])lines.push('曝光  '+ev(p)+' EV');
 if(p.slice(1,4).some(Boolean))lines.push('RGB 总曲线  '+Tone.nodes.map((x,i)=>x+'→'+(x+(i===0||i===4?0:p[i]))).join('  '));
 if(p.slice(4).some(Boolean))lines.push('可选颜色 · 相对（%）');
 names.forEach((n,i)=>{
  const row=p.slice(4+4*i,8+4*i);if(row.some(Boolean))lines.push(n+'    '+['青','洋红','黄','黑'].map((c,j)=>c+' '+sign(row[j])).join('    '))
 });
 return lines.length?lines:['无需调整']
}
function recipeText(pic=A,rs=results,meta=recipeContext()){
 const {o,useRef,refName,look,channel}=meta,lines=['TintLab Studio  ·  像素蛋糕局部调色','待调照片  '+pic.name,useRef?'参考照片  '+refName:'单图优化',look+'  '+keys.map((k,i)=>labels[i]+' '+(k==='light'&&o.lockL?'停用':o[k])).join('    '),
  channel+(rs[0].scene?' · '+sceneName(rs[0]):useRef?' · '+settingLabel(o):o.lockL?' · 保留明暗目标':'')+(o.detail?' · 精细':' · 快捷'),'','在相同底图上建立以下新蒙版。强度已计入。'];
 if(o.channel!=='none')lines.push('这组数用了通道蒙版，直接照填会有偏差。请在网页中点「切回标准，重算手填参数」，再复制新数值。');
 rs.forEach((r,j)=>r.guard?lines.push('','整体肤色受保护，无需新建全部皮肤蒙版。'):lines.push('',(j+1)+'. 所有人 → '+(rs.length===1?'全部皮肤':masks[j]),...masksText(r),...paramLines(r.p),'与目标的预测 ΔE00  '+r.before.toFixed(2)+' → '+r.after.toFixed(2)));
 if(rs[0]?.tint)lines.push(...tintLines(rs[0]));
 if(rs[0]?.eye)lines.push('',(rs.length+1)+'. 新建独立蒙版 → 人物 → 眼白',eyeCaption(rs[0].eye),...paramLines(rs[0].eye.p));
 (rs[0]?.oral||[]).forEach((e,i)=>lines.push('',(rs.length+1+(rs[0].eye?1:0)+i)+'. 新建独立蒙版 → 人物 → '+e.name,oralCaption(e),...paramLines(e.p)));
 if(pic.mouth&&!rs[0]?.oral?.some(e=>e.kind==='teeth'))lines.push('','牙齿 · 跳过（'+oralStatus(pic,'teeth',o)+'）');
 lines.push('','未列项为 0。分区时请勿再叠加全部皮肤。手绘部分请在软件中同步修正。','按 sRGB 底图模拟，需手填。插值、处理顺序和蒙版可能不同，请复核。');
 return lines.join('\r\n')
}
$('copy').onclick=async()=>{
 if(!results||solving)return;const t=recipeText();
 try{await navigator.clipboard.writeText(t);toast('已复制全部参数，可粘贴到记事本对照填写。')}
 catch{
  modal('复制调色参数','<textarea id="plainText" rows="13" readonly></textarea><p>按 Ctrl / ⌘ + C 复制已选中的内容。</p>');
  $('plainText').value=t;$('plainText').select()
 }
};
$('save').onclick=()=>{
 if(!results||solving)return;
 const dual=results.length===2,name=trimName(A.name)+'_TintLab',suffix=dual?'_'+(zone?'Body':'Face'):'_Skin';
 let html='';
 const add=(id,sym,title,detail)=>{html+='<button class="exportBtn" id="'+id+'">'+ico(sym)+'<span>'+title+'<small>'+detail+'</small></span>'+ico('chevron-right')+'</button>'};
 add('printFile','columns-2','前后对比图','并排看变化，附两句可编辑的说明');
 add('cardFile','clipboard-check','操作对照卡 · PNG','手机或副屏对照 · 含滑杆图和所有分区 · 不含照片');
 add('txtFile','file-text','像素蛋糕参数 · TXT',dual?'包含面部、身体两套数值和蒙版说明':'带蒙版位置、曲线坐标和可选颜色数值');
 if(A.W*A.H<=40000000)add('jpgFile','image','校准照片 · JPEG',A.W+' × '+A.H+'　原尺寸 · 质量 96% · 透明处填白');
 add('pngFile','image','校准照片 · PNG',A.W+' × '+A.H+'　原尺寸 · 8 位 sRGB · 不含 EXIF');
 add('grayFile','scan','全身皮肤选区 · PNG','完整的脸和身体，含手动补选，未减去亮度范围');
 add('greenFile','scan','绿色选区图 · PNG','在原图上标出全部皮肤 · '+A.w+' × '+A.h);
 add('rangeFile','scan',zoneName()+' · 筛选后蒙版 · PNG','按当前参数分区，含亮度范围和通道限制');
 if(A.mouth?.layers?.length)add('oralProof','columns-2','口周对比 · PNG','含人像局部 · 对比独立嘴唇与牙齿校色前后');
 for(const e of A.mouth?.layers||[])add(e.kind+'File','scan',e.name+'蒙版 · PNG','独立灰度选区 · 原尺寸');
 if(A.eyePlan)add('eyeProof','columns-2','眼白前后对比 · PNG','含人像局部 · 保持皮肤与唇色不变');
 if(A.eyePlan)add('eyeFile','eye','眼白蒙版 · PNG','仅含眼白 · 原尺寸灰度图');
 if(fieldList().length)add('fieldFile','scan','局部偏色蒙版 · PNG','越亮的区域，实际修正越多');
 add('lutFile','box',zoneName()+'调色 · CUBE','33³ · 仅含颜色变换，不包含蒙版');
 html+='<p class="note">LUT 只含本区皮肤参数，不含局部偏色、蒙版和独立五官层。若软件只支持全图滤镜，请使用手填参数。不要同时套用 LUT 和配方。'+(dual?'切换参数区标签后可导出另一分区的 LUT 与蒙版。':'')+'</p>';
 modal('导出结果',html);
 $('printFile').onclick=comparisonEditor;
 $('cardFile').onclick=()=>{$('modal').close();task('正在生成对照卡',async()=>Output.save(await makeCard(A.name,results),name+'_Card.png'))};
 $('txtFile').onclick=()=>{Output.text('\uFEFF'+recipeText(),name+'.txt');$('modal').close()};
 $('lutFile').onclick=()=>{Output.text(Tone.cube(results[zone].p),name+suffix+'.cube');$('modal').close()};
 function exportImage(only){
  $('modal').close();
  task('正在生成原尺寸 PNG',async()=>{
   const blob=await Output.png(only==='skin'?A:effective(A),results.map(r=>r.p),only==='skin'?4:only==='eye'?3:typeof only==='string'?only:only?zone+1:0,v=>status('正在生成 PNG　'+Math.round(v*100)+'%','原尺寸逐行处理，请保持页面开启'));
   Output.save(blob,name+(only==='skin'?'_Skin_all':only==='spatial'?'_Local_mask':only==='eye'?'_Sclera_mask':only==='lip'?'_Lip_mask':only==='teeth'?'_Teeth_mask':only?suffix+'_mask':'')+'.png');
   toast('PNG 已生成，已请求浏览器保存。')
  })
 }
 if($('jpgFile'))$('jpgFile').onclick=()=>{$('modal').close();task('正在生成 JPEG',async()=>{
  const file=await Output.jpeg(effective(A),results.map(r=>r.p),v=>status('正在生成 JPEG　'+Math.round(100*v)+'%'));Output.save(file,name+'.jpg')
 })};
 if($('oralProof'))$('oralProof').onclick=()=>{$('modal').close();task('正在生成口周对比图',async()=>Output.save(await oralComparison(),name+'_Mouth.png'))};
 for(const e of A.mouth?.layers||[])$(e.kind+'File').onclick=()=>exportImage(e.kind);
 if($('eyeProof'))$('eyeProof').onclick=()=>{$('modal').close();task('正在生成眼白对比图',async()=>Output.save(await eyeComparison(),name+'_Eyes.png'))};
 if($('fieldFile'))$('fieldFile').onclick=()=>exportImage('spatial');
 if($('eyeFile'))$('eyeFile').onclick=()=>exportImage('eye');
 $('greenFile').onclick=()=>{
  $('modal').close();
  task('正在标出全部皮肤',async()=>Output.save(await Output.green(A),name+'_Skin_view.png'))
 };
 $('pngFile').onclick=()=>exportImage(false);$('grayFile').onclick=()=>exportImage('skin');$('rangeFile').onclick=()=>exportImage(true)
};
/* REFERENCE */
/* CAST CONTROLS */
/* MOUTH CONTROLS */
/* STUDIO */
/* NUMBER CARD */
/* COMPARISON */
/* PRO WORKFLOWS */
/* LOCAL UI */
/* REGION BROWSER */
syncOptions();compute();
if('requestIdleCallback' in window)requestIdleCallback(()=>Vision.warmup(),{timeout:1450});
})();
