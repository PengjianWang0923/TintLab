/* Local cast inspector. Only the appearance of the overlay is colour-coded.
 * The same offset map is sampled here and in the export strip renderer. */
function tintTip(e){
 const xy='中心在距左 '+e.xy[0]+'%、距顶 '+e.xy[1]+'%';
 return e.zone+' · 相对偏'+e.label+'，'+xy+'。'+(e.p?'软笔只选偏色处，边缘渐淡。':'色差小，建议直接导出。')
}
function tintLines(r){
 if(!r?.tint?.length)return [];
 const lines=['','局部偏色 · 各建一层软画笔蒙版','照着「查看修正范围」涂，避开五官和背景。下面是近似值，深浅随位置变化，以网页导出为准。'];
 for(const e of r.tint)lines.push(tintTip(e),...(e.p?paramLines(e.p):[]));
 return lines
}
function tintRecipe(r){
 if(!r?.tint?.length)return '';
 return '<section class="eyeRecipe"><div class="qstep"><strong>分区减轻偏色</strong><button id="jumpField" class="mini">看范围</button></div><p class="note">每处新建一层软画笔蒙版。数值为近似值，想保留渐变可直接导出照片。</p>'+
 r.tint.map(e=>'<p class="toneLine">'+tintTip(e)+'</p>'+(e.p?fields(e.p):'')).join('')+'</section>'
}
function hasEdge(){
 return !!(results?.[0]?.fringe||A?.localMap?.active&&A.localMap.groups.some(q=>q.z!==1&&(A.localMap.levels[q.id]??1)>0))
}
function inspectable(){
 const m=A?.localMap;
 if(!m?.active)return [];
 return m.groups.map(g=>fieldList().find(e=>e.id===g.id)||
  ((m.levels[g.id]??1)<1?{zone:g.zone,id:g.id,label:g.label,level:'保留'}:null)).filter(Boolean)
}
function fieldList(){
 return results?.[0]?.tint||[]
}
function swatch(g){
 const d=165,buf=new Uint8ClampedArray([d,d,d,255]);LocalColor.shift(buf,0,g.u*33,g.v*33);
 return 'rgb('+buf.slice(0,3).join(',')+')'
}
function syncField(live){
 show('naturalRow',!match);
 show('fieldPanel',live&&!match);
 if(!live||match)return;
 const m=A.localMap,rows=inspectable(),p=results[0],on=$('autoField').checked,channel=$('channel').value!=='none',off=$('castMode').value==='off';
 const blocked=channel||off||!m,found=!!m?.groups.length;
 $('autoField').disabled=blocked||solving;
 $('fieldSummary').textContent=channel?'切回标准皮肤蒙版，即可自动分析局部色光。':off?'环境色保护已关闭。切回自动判断后会检查局部偏色。':!m?'可用皮肤太少，未自动修正。':!on?'已关闭局部修正。':!found?(p.scene?'已保留现场光，没有需要单独修正的区域。':'未发现明显偏色，跳过局部修正。'):rows.length?(p.tint?.length?'下方标的是局部与基准肤色的差别。':'各区域均已手动保留。'):p.scene?.keep===1?'按你的设置保留全部环境色。':!m.gain?'修正强度为零。':'当前调色已经抵消了局部偏色。';
 $('naturalStatus').textContent=!$('stayNatural').checked?'按当前风格调整所有选中的皮肤。':p.guard?(rows.length?'仅处理偏色和需要联动的五官。':'当前皮肤无需整体调整，保留原样。'):'默认的自然红润风格会保护正常肤色。手动调颜色或换风格后，优先使用你的设置。';
 show('fieldSlide',on&&!blocked&&found);show('showField',!!rows.length);show('fieldLayers',!!rows.length);
 valueBar('fieldPower',+$('fieldPower').value,'%',100);
 const list=$('fieldLayers');list.replaceChildren();
 rows.forEach(e=>{
  const g=m.groups.find(g=>g.id===e.id),b=document.createElement('button');b.type='button';b.className='tintChip';b.onclick=()=>openField(e.id);
  b.innerHTML='<i style="background:'+swatch(g)+'"></i><strong>'+e.zone+'</strong><span>相对偏'+e.label+' · '+e.level+'</span>'+ico('chevron-right');
  list.append(b)
 });
 if($('fieldView'))drawField()
}
let inspectField=0,fieldView='mask',fieldJob=0;
function openField(id=0){
 if(!A||!inspectable().length||busy||solving)return;
 inspectField=id;fieldView='mask';
 modal('局部偏色','<div id="fieldView"><div class="fieldBar"><select aria-label="选择要看的区域" id="fieldSelect"><option value="0">整张照片</option>'+
 inspectable().map((e,i)=>'<option value="'+e.id+'">'+(i+1)+' · '+e.zone+' · 相对偏'+e.label+'</option>').join('')+
 '</select><button id="fieldNext" class="mini" aria-label="下一区域">'+ico('chevron-right')+'</button></div>'+
 '<div id="fieldFrame"><canvas id="fieldCanvas"></canvas></div><div class="group" id="fieldTabs"><button data-field="source">原图</button><button data-field="skin">全身选区</button><button data-field="mask">修正范围</button><button data-field="effect">效果</button></div>'+
 '<label class="control liftControl" id="patchSlider">此处强度<input id="patchPower" type="range" min="0" max="100" step="5"><output class="mono" id="patchPowerOut"></output></label><div id="fieldCaption" class="note"></div><button id="doneField" class="primary">完成</button></div>');
 const el=$('fieldSelect');el.value=String(id);
 el.onchange=()=>{inspectField=+el.value;drawField()};
 $('fieldNext').onclick=()=>{el.selectedIndex=(el.selectedIndex+1)%el.options.length;el.onchange()};
 for(const b of $('fieldTabs').children)b.onclick=()=>{fieldView=b.dataset.field;drawField()};
 $('patchPower').oninput=()=>{
  const n=+$('patchPower').value;valueBar('patchPower',n,'%',100);
  if(!A.localMap?.active||!inspectField||busy||solving)return;
  A.localMap.levels[inspectField]=n/100;
  const m=A.localMap;
  cancelAnimationFrame(fieldJob);fieldJob=requestAnimationFrame(()=>{
   if(A?.localMap!==m||!results||busy||solving)return;
   const o=settings();
   LocalColor.finalize(A,results,o);Sclera.plan(A,results,o);Mouth.plan(A,results,o);
   A.oralKey=A.eyeBaseKey=null;renderPhoto(o);refresh()
  })
 };
 $('patchPower').ondblclick=()=>{$('patchPower').value=100;$('patchPower').oninput()};
 $('doneField').onclick=()=>$('modal').close();drawField()
}
function drawField(){
 const cv=$('fieldCanvas');if(!cv)return;
 const m=A.localMap,g=m?.groups?.find(g=>g.id===inspectField),e=fieldList().find(e=>e.id===inspectField);
 const skin=fieldView==='skin';show('patchSlider',!!g&&!skin);
 $('fieldSelect').disabled=$('fieldNext').disabled=skin;
 $('fieldSelect').value=String(skin?0:inspectField);
 if(g)valueBar('patchPower',Math.round((m.levels[g.id]??1)*100),'%',100);
 const W=A.w,H=A.h;
 let w=W,h=H,x=0,y=0;
 if(g&&!skin){
  const side=Math.round(g.size);
  w=Math.min(side,W);h=Math.min(side,H);
  x=Tone.clip(Math.round((g.box[0]+g.box[2]-w)/2),0,W-w);
  y=Tone.clip(Math.round((g.box[1]+g.box[3]-h)/2),0,H-h)
 }
 const ratio=Math.min(1,1024/Math.max(w,h));
 cv.width=Math.round(w*ratio);cv.height=Math.round(h*ratio);
 const ctx=cv.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(fieldView==='effect'?A.fx:A.canvas,x,y,w,h,0,0,cv.width,cv.height);
 if(skin||fieldView==='mask'){
  const p=ctx.getImageData(0,0,cv.width,cv.height),v=p.data;
  for(let j=0,i=0;i<cv.width*cv.height;i++,j+=4){
   const tx=Math.floor(x+(i%cv.width+.5)*w/cv.width),ty=Math.floor(y+(Math.floor(i/cv.width)+.5)*h/cv.height),k=tx+ty*W;
   const [a,b]=skin?[0,0]:LocalColor.at(m,k),f=skin?(A.face[k]+A.body[k])/255:(g&&g.id!==m.region[k])?0:Tone.clip(Math.hypot(a,b)*(A.selF[k]+A.selB[k])/255/m.peak);
   const t=(v[j]*.25+v[j+1]*.67+v[j+2]*.08)*.60;
   v[j]=Tone.mix(t,81,.8*f);v[j+1]=Tone.mix(t,237,.9*f);v[j+2]=Tone.mix(t,193,.87*f)
  }
  ctx.putImageData(p,0,0)
 }
 for(const b of $('fieldTabs').children){
  const current=b.dataset.field===fieldView;b.classList.toggle('on',current);b.setAttribute('aria-pressed',String(current))
 }
 $('fieldCaption').textContent=skin?'绿色是所有已选皮肤。点「修正范围」只看有局部偏色的位置。':g&&m.levels[g.id]===0?'此处已保留原色。向右拖动可恢复局部修正。':fieldView==='mask'?'绿色只标出本次局部修正。点「全身选区」检查其他皮肤。':e?e.zone+'与基准肤色相比偏'+e.label+'，已做局部调整。':'原图和效果使用相同取景。'
}
$('showField').onclick=()=>openField();
$('autoField').onchange=()=>{clearPins();compute()};
$('stayNatural').onchange=()=>{clearPins();compute()};
$('fieldPower').oninput=()=>{
 const n=+$('fieldPower').value;valueBar('fieldPower',n,'%',100);
 if(!A||!results||busy)return;
 if(solving){sceneAction();return}
 cancelAnimationFrame(fieldJob);
 const photo=A,rs=results;
 fieldJob=requestAnimationFrame(()=>{
  if(photo!==A||rs!==results||busy||solving)return;
  const o=settings(),m=A.localMap;
  if(!m)return;
  m.gain=m.enabled?Tone.clip(o.power*.01)*n*.01*(rs[0].scene?Tone.clip((1-rs[0].scene.keep)/.5):1):0;
  m.active=!!(m.gain&&m.groups.length);
  LocalColor.finalize(A,rs,o);Sclera.plan(A,rs,o);Mouth.plan(A,rs,o);
  A.oralKey=A.eyeBaseKey=null;
  renderPhoto(o);refresh()
 })
};
$('fieldPower').ondblclick=()=>{$('fieldPower').value=100;$('fieldPower').oninput()};
