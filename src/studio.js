/* Studio · worker, subtractive recipes, range inspection and interactive retuning. */
let pins={},inspect='skin',lensZone=-1,lensMono=false,tab='range',seq=0,solving=false,calcWorker=null,waiting=null,activeJob=null,unsupported=false;
const pct=v=>Math.round(v*100)+'%';
function clearPins(){
 if(Object.keys(pins).length&&priorScope){$('scope').value=priorScope}
 priorScope=null;pins={}
}
let priorScope=null;
// Coalesce interactive slider changes. Settle every promise, even if a
// transferable fails or the worker exits without returning a message.
let workerDeadline=0;
function runInTab(job){
 try{job.resolve(Pro.choose(job.args))}
 catch(error){job.reject(error)}
}
function workerFault(owner){
 if(owner!==calcWorker)return;
 clearTimeout(workerDeadline);
 const current=activeJob,newest=waiting;
 activeJob=waiting=null;calcWorker=null;unsupported=true;
 owner?.terminate();
 if(newest){current?.resolve(null);runInTab(newest)}
 else if(current)runInTab(current)
}
function startJob(job){
 const owner=calcWorker;
 activeJob=job;
 workerDeadline=setTimeout(()=>{
  if(owner===calcWorker&&activeJob===job){
   // A long calculation should never lock the main thread on retry.
   const newest=waiting;
   activeJob=waiting=null;calcWorker=null;owner.terminate();
   job.reject(Error('计算超时，请重试。'));
   if(newest)workerCalc(newest.args).then(newest.resolve,newest.reject)
  }
 },90000);
 try{owner.postMessage(job.args)}catch{workerFault(owner)}
}
function workerCalc(args){
 if(!args)return Promise.resolve(null);
 return new Promise((resolve,reject)=>{
  const job={args,resolve,reject};
  if(typeof Worker==='undefined'||unsupported){runInTab(job);return}
  if(!calcWorker){
   let url;
   try{
    const blob=new Blob([$('mathCode').textContent,'\nself.onmessage=e=>{try{postMessage({result:Pro.choose(e.data)})}catch(err){postMessage({fail:true})}}'],{type:'text/javascript'});
    url=URL.createObjectURL(blob);
    const owner=calcWorker=new Worker(url);
    owner.onerror=e=>{e.preventDefault();workerFault(owner)};
    owner.onmessageerror=()=>workerFault(owner);
    owner.onmessage=e=>{
     if(owner!==calcWorker)return;
     if(!e.data||!Object.hasOwn(e.data,'result')){workerFault(owner);return}
     clearTimeout(workerDeadline);
     const current=activeJob;activeJob=null;
     current?.resolve(e.data.result);
     if(waiting){const next=waiting;waiting=null;startJob(next)}
    }
   }catch{unsupported=true;runInTab(job);return}
   finally{if(url)URL.revokeObjectURL(url)}
  }
  if(activeJob){waiting?.resolve(null);waiting=job}
  else startJob(job)
 })
}

function setSolving(on){
 document.querySelector('aside').setAttribute('aria-busy',String(on));
 $('matchStrip').classList.toggle('waiting',on);
 $('faceCheck').disabled=on||!A?.levels?.[0];
 solving=on;show('computing',on&&!!A);$('recipePanel').classList.toggle('updating',on);
 for(const k of ['copy','save','pin','verify','diagnose','editCut'])$(k).disabled=on||!results;
 $('batch').disabled=on;
 if(on)document.querySelectorAll('[data-part],.partSwitch input,#seeSkin').forEach(b=>b.disabled=true)
}
function liveMask(){
 if(!results||!A)return;
 const {face:f,body:b}=Scene.base(A),u=A.selF,v=A.selB,ctx=A.viewMask.getContext('2d');
 const buf=A.lbuf||(A.lbuf=ctx.createImageData(A.w,A.h)),pixels=buf.data;
 const drop=inspect==='drop',gray=lensMono,skin=inspect==='skin';
 const left=skin||drop?A.face:f,right=skin||drop?A.body:b;
 const allowF=lensZone!==1,allowB=lensZone!==0;
 for(let i=0,j=0;i<f.length;i++,j+=4){
  const raw=(allowF?left[i]:0)+(allowB?right[i]:0),kept=(allowF?u[i]:0)+(allowB?v[i]:0);
  const a=skin?raw:drop?Math.max(0,raw-kept):kept;
  if(gray){pixels[j]=pixels[j+1]=pixels[j+2]=a;pixels[j+3]=255}
  else{
   pixels[j]=drop?255:35;pixels[j+1]=drop?112:224;pixels[j+2]=drop?67:185;
   pixels[j+3]=.73*a
  }
 }
 ctx.putImageData(buf,0,0)
}
function maskStats(){
 const dual=results.length===2;
 const hist=Array.from({length:3},()=>({a:0,b:0,bins:new Float64Array(101)})),f=Scene.base(A).face,b=Scene.base(A).body,c=A.data;
 for(let i=0,j=0;i<f.length;i++,j+=4){
  if(!f[i]&&!b[i])continue;
  const y=Math.round(Joint.luma(c[j],c[j+1],c[j+2])/255);
  if(dual){
   hist[0].a+=f[i];hist[0].b+=A.selF[i];hist[0].bins[y]+=f[i];
   hist[1].a+=b[i];hist[1].b+=A.selB[i];hist[1].bins[y]+=b[i]
  }else{
   hist[0].a+=f[i]+b[i];hist[0].b+=A.selF[i]+A.selB[i];hist[0].bins[y]+=f[i]+b[i]
  }
 }
 A.distribution=hist;
 results.forEach((r,i)=>r.keep=hist[i].b/Math.max(1,hist[i].a))
}
function edgeTip(r){
 return r.blend?'减去暗部后，如眉周、鬓角仍泛青，用低流量软笔轻补选区，避开镜框。':''
}
function masksText(r){
 if(!r.p.some(Boolean))return [r.tint?.length?'保留整体肤色，只用后面的局部蒙版。':'无需新建调色层'];
 const rows=Joint.steps(r.range),prefix=[r.earTip,lipNote(r)].filter(Boolean);
 if(!rows.length)return prefix.concat('保留整块选区，不加亮度范围');
 return prefix.concat(rows.map(({range:q,name},i)=>(i+1)+') 减去 → 亮度范围（'+name+'）　左 '+q[0]+' / '+q[1]+'　右 '+q[2]+' / '+q[3]).concat('反相关闭。'+(rows.length===2?'同一皮肤组内分两次减去。':''),edgeTip(r)).filter(Boolean))
}
function rangeVisual(q,sub=false){
 const [a,b,c,d]=q;
 const path='M0 24 L'+a+' 24 L'+b+' 4 H'+c+' L'+d+' 24 H100';
 return '<div class="ruler '+(sub?'sub':'')+'"><svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><path d="'+path+' V28 H0 Z" fill="currentColor" opacity=".22"/><path vector-effect="non-scaling-stroke" d="'+path+'" stroke="currentColor" stroke-width="1.7" fill="none"/></svg>'+q.map((x,i)=>'<i style="left:'+x+'%;top:'+(i===1||i===2?'4px':'24px')+'"></i>').join('')+'</div>'
}
function recipeMask(r){
 const steps=Joint.steps(r.range);
 let html='<div class="qstep"><b>01</b><strong>所有人 · '+zoneName()+'</strong><button class="mini plain" id="seeRange">'+ico('eye')+'查蒙版</button></div>';
 if(!r.p.some(Boolean))return html+'<div class="note">与目标接近，可跳过这一区。</div>';
 if(r.earTip)html+='<p class="lipNote">'+r.earTip+'</p>';
 if(lipNote(r))html+='<p class="lipNote">'+lipNote(r)+'</p>';
 if(!steps.length){
  html+='<div class="skipRange">'+ico('check')+(lipNote(r)?' 以上选区无需减去亮度范围':' 直接用皮肤选区，无需减去亮度范围')+'</div>'
 }else{
  html+='<p class="guideLine">编辑蒙版 → <b>减去</b> → 亮度范围</p>';
  html+=steps.map(({range:q,name},i)=>'<div class="rangeCard"><div class="row"><span>减去'+name+'</span><span class="pairs"><small>左</small><b>'+q[0]+' / '+q[1]+'</b><small>右</small><b>'+q[2]+' / '+q[3]+'</b></span></div>'+rangeVisual(q,true)+'</div>').join('');
  html+='<div class="note maskFoot">'+(steps.length===2?'同一蒙版内减去两次。':'')+'反相关闭 · 橙色为要减去的部分</div>'
  if(edgeTip(r))html+='<p class="lipNote">'+edgeTip(r)+'</p>'
 }
 return html
}
function concise(r){
 if(r.guard&&!r.p.some(Boolean))return '<div class="brief"><b>'+(r.tint?.length?'保留整体明暗 · 分区校色':'保留自然肤色')+'</b><p>'+(r.tint?.length?'请按下方位置分别建立蒙版。':'无需给全部皮肤套用参数。')+'</p></div>';
 const tag=r.locked?'手动固定':Joint.count(r.range)?'亮度筛选':'整块皮肤';
 return '<div class="brief"><div class="row"><b>'+tag+' · '+r.count+' 项调色</b><span class="mono" title="越低越接近当前目标">ΔE00 '+r.before.toFixed(2)+' → '+r.after.toFixed(2)+'</span></div><p>'+why(r)+'</p></div>'+
 recipeMask(r)+(r.p.some(Boolean)?'<div class="qstep second"><b>02</b><strong>录入调色参数</strong><small>其余保持默认</small></div>'+fields(r.p):'')
}
function profileSvg(q,bins){
 const m=Math.max(1,...bins),bars=[],path=[];
 for(let i=0;i<=100;i++){
  const h=Math.sqrt(bins[i]/m)*48;
  bars.push('<rect x="'+(i*10-4.5)+'" y="'+(58-h).toFixed(2)+'" width="9" height="'+h.toFixed(2)+'" rx="1" fill="#81838f" opacity=".62"/>')
 }
 for(let x=0;x<=1000;x+=2)path.push((x?'L':'M')+x+' '+(58-50*Joint.weight(x*.1,q)).toFixed(2));
 return '<svg viewBox="0 0 1000 65" preserveAspectRatio="none" aria-label="原皮肤直方图与最终保留强度"><path d="M0 58H1000 M250 5V58 M500 5V58 M750 5V58" stroke="#41434b" fill="none"/>'+bars.join('')+'<path d="'+path.join('')+' L1000 58H0Z" fill="#60d7b0" opacity=".12"/><path vector-effect="non-scaling-stroke" d="'+path.join('')+'" fill="none" stroke="#74dbbe" stroke-width="2"/>'+[...new Set(q)].filter(v=>v>0&&v<100).map(v=>'<path d="M'+v*10+' 1V60" stroke="#ffbf9c" stroke-width="1.3" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>').join('')+'</svg>'
}
function updateDeck(){
 const live=!!results&&!target;
 show('deck',live);
 if($('seeRange'))$('seeRange').onclick=()=>{setSheet('normal');$('lumView').click();inspect='keep';lensZone=results.length===2?zone:-1;syncPreview()};
 if(!live)return;
 const r=results[zone],q=r.range;
 show('rangeView',tab==='range');show('dataStrip',tab==='lab');show('cursorMark',false);
 $('tabRange').classList.toggle('active',tab==='range');$('tabLab').classList.toggle('active',tab==='lab');
 $('keepRatio').textContent=zoneName()+'　有效权重 '+pct(r.keep);
 $('hist').innerHTML=profileSvg(q,A.distribution[zone].bins);
}
function reportExtra(r){
 const alt=r.alternative;
 return '<div class="proof"><div class="row"><span>同区普通皮肤方案</span><b>ΔE00 '+r.unmasked.toFixed(2)+'</b></div>'+
 (alt?'<div class="row"><span>'+(r.locked?'固定范围方案':'亮度范围候选')+'</span><b>ΔE00 '+alt.after.toFixed(2)+'</b></div>':'')+
 '<p>最终有效权重 '+pct(r.keep)+'。'+(r.locked?'已按指定范围重算。':r.trials>1?'共评估 '+r.trials+' 次范围与配方组合，含筛选和局部细调。':'')+'</p>'+
 masksText(r).map(t=>'<div>'+t+'</div>').join('')+'</div>'
}
function toggleMode(){
 if(!results)return;
 const next=which==='lum'?'after':'lum';
 $('views').querySelector('[data-view="'+next+'"]').click()
}
$('maskFilter').onchange=()=>{lensZone=+$('maskFilter').value;syncPreview()};
$('showBW').onclick=()=>{lensMono=!lensMono;syncPreview()};
for(const [k,v] of [['showSkin','skin'],['showKeep','keep'],['showDrop','drop']]){
 $(k).onclick=()=>{inspect=v;syncPreview()}
}
$('tabLab').onclick=()=>{tab='lab';updateDeck()};$('tabRange').onclick=()=>{tab='range';updateDeck()};
$('diagnose').onclick=()=>report();
$('rangeView').onpointermove=e=>{
 if(!results||!A)return;
 const el=$('rangeView'),rec=el.getBoundingClientRect(),x=Tone.clip((e.clientX-rec.left)/rec.width)*100;
 marker(x)
};
$('rangeView').onpointerleave=()=>show('cursorMark',false);
function marker(x){
 const el=$('cursorMark');show('cursorMark',true);
 el.style.left=Tone.clip(x,0,100)+'%';el.classList.toggle('flip',x>70);
 el.textContent='亮度 '+Math.round(x)+' · 保留 '+pct(Joint.weight(x,results[zone].range))
}
$('editCut').onclick=()=>{
 if(!results||solving)return;
 const r=results[zone],a=A.distribution[zone],q=r.range.slice();
 let shadow=Joint.dark(q),highlight=Joint.light(q);
 if(!shadow){q[0]=10;q[1]=24}
 if(!highlight){q[2]=71;q[3]=90}
 const row=(name,flag,i)=>'<div class="bound"><label class="check"><input type="checkbox" id="edge'+i+'" '+(flag?'checked':'')+'>减去'+name+'</label><div id="pair'+i+'">'+[i,i+1].map((j,k)=>'<label class="pointRow"><span>'+(i?'左':'右')+'侧第'+(k+1)+'个</span><input aria-label="滑条节点'+j+'" id="slide'+j+'" type="range" min="0" max="100" value="'+q[j]+'"><input id="point'+j+'" aria-label="明亮度节点'+j+'" type="number" min="0" max="100" step="1" value="'+q[j]+'"></label>').join('')+'</div></div>';
 modal(zoneName()+' · 微调范围','<p>固定一组明亮度节点，再联合求解曝光、曲线和可选颜色。只影响当前分区。</p><div class="previewGrid"><div class="livePic"><canvas id="rangePreview"></canvas><small>绿色为作用区域</small></div><div><div id="miniProfile"></div><div class="rangeAxis"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div><div id="labelProfile"></div></div></div>'+row('暗部',shadow,0)+row('亮部',highlight,2)+'<p class="note">绿色曲线是保留量。两个值离得越远，过渡越柔和。固定期间分区也将锁定。</p><div class="row editFoot"><button id="unpin" class="raised">恢复自动</button><button id="applyRange" class="primary">固定范围并重算</button></div>');
 const preview=$('rangePreview'),ratio=Math.min(1,318/Math.max(A.w,A.h));
 preview.width=Math.max(1,Math.round(A.w*ratio));preview.height=Math.max(1,Math.round(A.h*ratio));
 const pc=preview.getContext('2d',{willReadFrequently:true});pc.drawImage(A.canvas,0,0,preview.width,preview.height);
 const base=pc.getImageData(0,0,preview.width,preview.height),temp=pc.createImageData(preview.width,preview.height);
 const wt=new Float32Array(preview.width*preview.height),lv=new Float32Array(wt.length);
 const ch=$('channel').value==='none'?-1:$('channel').value==='g'?1:0;
 for(let y=0;y<preview.height;y++)for(let x=0;x<preview.width;x++){
  const i=y*preview.width+x,j=Math.floor((y+.5)*A.h/preview.height)*A.w+Math.floor((x+.5)*A.w/preview.width);
  wt[i]=(results.length===1?(A.sceneBase||A).face[j]+(A.sceneBase||A).body[j]:zone?(A.sceneBase||A).body[j]:(A.sceneBase||A).face[j])/255*(ch<0?1:A.data[j*4+ch]/255);
  lv[i]=Joint.luma(A.data[j*4],A.data[j*4+1],A.data[j*4+2])/255
 }
 function previewCut(z){
  temp.data.set(base.data);
  for(let i=0;i<wt.length;i++)if(wt[i]){
   const a=wt[i]*Joint.weight(lv[i],z)*.78;let j=i*4;
   temp.data[j]=Tone.mix(temp.data[j],28,a);temp.data[j+1]=Tone.mix(temp.data[j+1],224,a);temp.data[j+2]=Tone.mix(temp.data[j+2],182,a)
  }
  pc.putImageData(temp,0,0)
 }
 function edited(){
  return [$('edge0').checked?q[0]:0,$('edge0').checked?q[1]:0,$('edge2').checked?q[2]:100,$('edge2').checked?q[3]:100]
 }
 function refreshCut(){
  const z=edited();let works=Joint.checked(z)&&z[1]<=z[2]&&z[0]<z[3];
  if($('edge0').checked&&z[1]===0||$('edge2').checked&&z[2]===100)works=false;
  const avg=works?a.bins.reduce((sum,n,y)=>sum+Joint.weight(y,z)*n,0)/Math.max(1,a.a):0;
  previewCut(works?z:Joint.FULL);
  $('miniProfile').innerHTML=profileSvg(works?z:Joint.FULL,a.bins);
  $('applyRange').disabled=!works||avg<.045||[0,1,2,3].some(i=>{
   const v=$('point'+i).value;return $('edge'+(i<2?0:2)).checked&&(v===''||+v!==q[i])});
  $('labelProfile').textContent=works?(avg<.045?'剩余皮肤过少，请放宽范围':'亮度筛选后保留约 '+pct(avg)+' 的皮肤权重'):'请让四个数值从左到右递增，暗部和亮部范围不能重叠。';
  for(const i of [0,2])show('pair'+i,$('edge'+i).checked)
 }
 for(let i=0;i<4;i++){
  const n=$('point'+i),b=$('slide'+i);
  n.oninput=()=>{if(n.value!==''){q[i]=Math.round(Tone.clip(+n.value,0,100));b.value=q[i]}refreshCut();if(n.value===''||+n.value!==q[i])$('applyRange').disabled=true};
  n.onchange=()=>{n.value=q[i];refreshCut()};
  b.oninput=()=>{n.value=q[i]=+b.value;refreshCut()}
 }
 for(const i of [0,2])$('edge'+i).onchange=refreshCut;
 $('applyRange').onclick=()=>{
  if(!priorScope)priorScope=$('scope').value;
  pins[r.id]=edited();$('scope').value=results.length===2?'dual':'all';
  $('modal').close();tab='range';compute()
 };
 $('unpin').onclick=()=>{clearPins();$('scope').value='auto';$('rangeMode').value='auto';$('modal').close();compute()};
 refreshCut()
};
