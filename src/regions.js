// One workspace for skin, edge checks and independent feature layers.
// The application still owns one set of values, shared by preview, card and exports.
const smallScreen=matchMedia('(max-width:740px)');
const tabs=[...document.querySelectorAll('.workTabs [role=tab]')];
const partKeys=['skin','brow','detail','eye','lip','teeth'];
const partTitles={skin:'皮肤',brow:'眉周',detail:'耳周',eye:'眼白',lip:'嘴唇',teeth:'牙齿'};
const switches={eye:'eyeOn',lip:'lipOn',teeth:'toothOn'};
const knobs={eye:'eyeStrength',lip:'lipStrength',teeth:'toothStrength'};
const defaultsByPart={eye:40,lip:75,teeth:35};
let pane='style',sheet='normal',lastImage=null,editWasOpen=false,preEditSheet='normal',loupe=null;
function setSheet(s){
 sheet=s;document.body.dataset.sheet=s;
 const msg=s==='large'?'缩小工具面板':s==='mini'?'显示工具面板':'展开工具面板';
 $('panelSize').setAttribute('aria-label',msg);$('panelSize').title=msg;
 $('panelSize').setAttribute('aria-expanded',String(s==='large'))
}
function goPane(id,focus=false,fromTap=false){
 const more=smallScreen.matches&&A;
 const low=more&&matchMedia('(max-height:550px)').matches;
 if(more&&fromTap&&pane===id&&sheet!=='mini'&&(!low||sheet==='large')){setSheet('mini');return}
 if(low)setSheet('large');else if(sheet==='mini')setSheet('normal');
 pane=id;
 for(const el of tabs){
  const k=el.dataset.pane,active=k===id;
  el.setAttribute('aria-selected',String(active));el.tabIndex=active?0:-1;
  show('pane-'+k,active);if(active&&focus)el.focus({preventScroll:true})
 }
 $('scroll').scrollTop=0;
 if(more)window.scrollTo(0,0);
 else if(smallScreen.matches&&(fromTap||focus))document.querySelector('aside').scrollIntoView({block:'start'})
}
for(const el of tabs){
 el.onclick=()=>goPane(el.dataset.pane,false,true);
 el.onkeydown=e=>{
  const d={ArrowLeft:-1,ArrowRight:1,Home:0,End:0}[e.key];
  if(d==null)return;
  e.preventDefault();
  goPane(tabs[d?(tabs.indexOf(el)+d+3)%3:e.key==='Home'?0:2].dataset.pane,true)
 }
}
for(const el of document.querySelectorAll('[data-link]'))el.onclick=()=>{
 goPane(el.dataset.link,true);
 if(el.id==='goParts')document.querySelector('.options').scrollIntoView({block:'nearest'})
};
$('panelSize').onclick=()=>setSheet(sheet==='large'?'normal':sheet==='mini'&&!matchMedia('(max-height:550px)').matches?'normal':'large');
function layoutDeck(){
 if(smallScreen.matches)$('mobileData').append($('deck'));
 else document.querySelector('.studio').append($('deck'));
 setSheet('normal');editWasOpen=false;
 if(A&&smallScreen.matches&&(mask||which==='lum'&&!target&&results)){preEditSheet='normal';setSheet('mini');editWasOpen=true}
}
smallScreen.addEventListener('change',layoutDeck);layoutDeck();goPane('style');
$('editSkin').onclick=()=>{if(A)toggleMask()};
$('seeSkin').onclick=()=>{setSheet('normal');toggleMode()};
for(const b of $('maskZones').children)b.onclick=()=>$('zones').children[+b.dataset.z].click();
for(const k of Object.keys(switches))$(switches[k]).onchange=()=>{
 if(k==='lip'&&results?.[0]?.scene)compute();
 else if(k==='eye')reEye();else updateOral()
};
$('faceCheck').onclick=()=>openPart('skin',match?'fx':'range',true);
document.querySelectorAll('[data-part]').forEach(b=>b.onclick=()=>openPart(b.dataset.part));
function focusPoints(pts,scale=1.8){
 if(!pts?.length)return null;
 const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
 return {x:(x0+x1)*.5,y:(y0+y1)*.5,size:Math.max(24,Math.max(x1-x0,y1-y0)*scale)}
}
function fullPhoto(im){return {x:im.w/2,y:im.h/2,size:Math.max(im.w,im.h)}}
function regionList(k){
 if(!A||!results)return [];
 if(k==='brow')return A.details?.boxes||[];
 if(k==='skin'){
  const face=faceFrame(A),all=[{...fullPhoto(A),name:'全身',k:1,full:true}];
  if(face)all.push({...face,name:A.count>1?'最大脸部':'脸部',k:0});
  for(const c of (A.spots||[]).filter(c=>c.k===1&&c.points&&c.name==='局部皮肤').slice(0,4)){
   const size=Math.min(Math.max(A.w,A.h),Math.max(c.size,.22*Math.min(A.w,A.h)));
   all.push({...c,size,name:(c.kind==='add'?'身体补选':'身体待检查')+' · '+(c.x<A.w*.5?'图左':'图右'),patch:true})
  }
  return all
 }
 if(k==='detail'){
  const weight=c=>c.name.includes('耳周')?0:c.name.includes('下颌')?1:2;
  const why=c=>A.issues?.find(i=>i.c===c)?.why;
  const priority=c=>why(c)?0:c.kind==='add'?1:2;
  return (A.spots||[]).slice().sort((a,b)=>weight(a)-weight(b)||priority(a)-priority(b)||a.x-b.x).map(c=>{
   const d=Math.min(Math.min(A.w,A.h),Math.max(c.size,Math.min(A.w,A.h)*.115));
   return {...c,x:Tone.clip(c.x,d/2,A.w-d/2),y:Tone.clip(c.y,d/2,A.h-d/2),size:d,why:why(c)}
  })
 }
 if(k==='eye'){
  return (A.eyeContours||[]).map((e,i)=>{
   const slot=A.eye?.sides.indexOf(i)??-1;
   return {...(A.eye?.boxes[slot]||focusPoints(e.edge)),slot}
  }).sort((a,b)=>a.x-b.x).map((o,i)=>({...o,name:i?'画面右侧':'画面左侧'}))
 }
 const m=A.mouth;
 const box=m?{...m.box,size:m.span*(k==='teeth'?1.50:1.94)}:focusPoints(A.mouthGeo?.outer,1.86);
 return box?[{...box,name:partTitles[k]}]:[]
}
function featureInfo(k){
 const help={skin:'查看脸部和全身的皮肤选区',brow:'保护毛发纹理',detail:'跟随面部',eye:'根据眼白和环境光判断',lip:'让唇色与周围皮肤协调',teeth:'只处理清晰可见的偏色牙面'};
 if(!A||!results||target||mask)return {note:help[k],idle:true};
 if(k==='skin'){
  const [f,b]=A.stats.set.map(s=>s.all.length>=16);
  const note=f&&b?'已选面部和身体 · 点开检查':f?'身体样本较少 · 点开检查':b?'已选身体 · 请检查面部':'请用画笔检查选区';
  return {note:A.history.length?'已手动编辑，可再补选或擦除':note,active:f||b}
 }
 if(k==='brow'){
  const r=results[0],has=!!A.details?.boxes?.length;
  return {note:!has?'未定位':hasEdge()?edgeStrength?'边缘修正 '+edgeStrength+'%':'已关闭边缘补偿':'柔和过渡',active:has&&!!((r.p.some(Boolean)||r.tint?.length)&&r.valid.includes(0))}
 }
 if(k==='detail'){
  const list=A.spots||[],n=A.issues?.length;
  const more=list.some(c=>c.kind==='add'&&c.name.includes('耳周')&&c.points.some(i=>A.face[i]+A.body[i]>130));
  return {note:n?n+' 处待检查':!list.length?'未定位':more?'已补选耳周':'跟随面部',warn:!!n}
 }
 const paired=k==='lip'&&!!results[0].scene;
 const available=k==='eye'?!!A.eye:paired?!!A.canLip:!!A.mouth?.[k].can;
 const checked=$(switches[k]).checked;
 const active=k==='eye'?!!A.eyePlan:paired?!!results[0].scene.lip&&results[0].p.some(Boolean):!!A.mouth?.layers?.some(e=>e.kind===k);
 const power=+$(knobs[k]).value;
 let note;
 if(!available){
  if(A.count>1)note='多人合照，保留原色';
  else if(!A.count)note='未定位到五官';
  else if(k==='eye'){
   note=match?'参考匹配保留眼白原色':$('castMode').value==='off'?'环境色保护已关闭':
    !results[0].scene?.label&&!results[0].local&&!A.localMap?.active?'环境光偏色不明确':!A.eyeContours?.length?'未定位到眼睛':'眼白偏色不明确或选区太小'
  }else if(k==='teeth'){
   note=!A.mouth?.teethStats?'未看到清晰的牙面':A.mouth.teeth.note==='环境偏色证据不足'?'环境光偏色不明显':'牙色自然或受光不一致'
  }else note=paired||!A.mouth?.lipStats?'唇部取样不足':!opts().power?'整体强度为 0':'周围肤色变化小或不一致'
 }else if(!checked)note='已关闭，保留原色';
 else if(!active)note=!opts().power?'整体强度为 0':!paired&&!power?'校色强度为 0':k==='eye'&&results[0].scene?.keep===1?'已保留全部环境色':'无需额外校色';
 else if(paired)note='与皮肤共用调色参数';
 else if(k==='eye')note=(A.eyePlan.near?'减轻'+A.eyePlan.label.replace('局部','')+'色':A.eyePlan.green>.25?'减轻黄绿偏色':'减轻环境偏色')+' · '+power+'%';
 else note=(k==='lip'?'跟随口周肤色':'减轻牙面偏色')+' · '+power+'%';
 return {note,available,active,checked,paired,power}
}
function defaultRegion(k,list){
 if(k==='brow'&&list.length>1&&list[1].name.includes('眉周'))return list[1].size>list[0].size?1:0;
 if(k==='eye')return Math.max(0,list.findIndex(o=>o.slot>=0));
 if(k==='detail'&&list.length){
  // Anchors indicate a place to inspect. Favour an actual ear patch over
  // blank background, without changing masks or dropping the opposite side.
  let best=-Infinity,index=0;
  list.forEach((o,i)=>{
   if(!o.name.includes('耳周'))return;
   let score=o.why?1000:o.kind==='add'?500:0;
   for(let v=-6;v<=6;v++)for(let u=-6;u<=6;u++){
    const x=Math.round(o.x+u*.026*o.size),y=Math.round(o.y+v*.026*o.size);
    if(x>=0&&x<A.w&&y>=0&&y<A.h)score+=A.face[y*A.w+x]/255
   }
   if(score>best){best=score;index=i}
  });
  return index
 }
 return 0
}
function syncWorkspace(){
 const body=document.body;
 body.classList.toggle('hasPhoto',!!A);
 body.classList.toggle('maskEditing',!!mask);
 if(A!==lastImage){
  if(!lastImage&&A){goPane('parts');setSheet('normal')}
  if(!A){goPane('style');setSheet('normal')}
  lastImage=A;editWasOpen=false;$('scroll').scrollTop=0
 }
 const needRoom=mask||!!(which==='lum'&&!target&&A&&results&&smallScreen.matches);
 if(needRoom!==editWasOpen){
  if(needRoom){preEditSheet=sheet;setSheet('mini')}
  else if(sheet==='mini')setSheet(preEditSheet);
  editWasOpen=needRoom
 }
 const live=!!(A&&results&&!target&&!mask);
 syncField(live);
 const note=!A?'导入后，点部位查看实际选区和效果。':target?'正在查看参考图。返回待调照片后检查五官。':mask?(checking?({outline:'绿色细线标出选区轮廓。放大照片，检查发际线和肩线。',alpha:'白色是选中，灰色是部分选中，黑色是未选中。',black:'黑底便于检查漏进来的亮边。导出不带底色。',white:'白底便于检查深色杂边。导出不带底色。'}[inspection]):'珊瑚色是脸部，青色是身体。完成编辑后可查看五官。'):match&&!B?'请先添加参考图，再查看选区和调色效果。':!results?'皮肤样本不足，请先补选皮肤。':'';
 $('regionIntro').textContent=note;show('regionIntro',!!note);
 $('tab-parts').classList.toggle('flag',!!(live&&A.issues?.length));
 $('editSkin').disabled=!A;$('editSkin').lastElementChild.textContent=mask?'完成编辑':'编辑皮肤';
 $('seeSkin').disabled=!live||solving;
 $('seeSkin').innerHTML=ico('eye')+(which==='lum'?'看效果':'看蒙版');
 $('partHelp').textContent=live?'点部位放大检查':'按照片自动判断';
 for(const k of partKeys){
  const state=featureInfo(k),row=$('row-'+k),button=row.querySelector('button'),tile=$('crop-'+k);
  const list=live?regionList(k):[],box=list[defaultRegion(k,list)];
  const key='hint-'+k;
  $(key).textContent=state.note;
  row.classList.toggle('used',!!state.active);row.classList.toggle('warn',!!state.warn);
  button.disabled=solving||!box;button.title=box?'放大查看'+partTitles[k]:state.note;
  button.setAttribute('aria-describedby',key);
  const realThumb=!!(box&&(k!=='teeth'||A.mouth?.teethStats)&&(k!=='detail'||box.name.includes('耳周')||box.name.includes('下颌')));
  tile.hidden=!realThumb;
  if(realThumb){
   const factor=k==='detail'?.67:k==='brow'?.77:k==='lip'? .74:k==='eye'?.78:1;
   const view=box.full?box:{...box,size:box.size*factor};
   // Centre the thumbnail on skin on the visible side. Never move the
   // review frame itself, since its original border may be a missed area.
   if(k==='detail'&&box.kind==='look'&&box.name.includes('耳周')){
    let u=0,v=0,w=0;
    for(let x=-10;x<=10;x++)for(let y=-10;y<=10;y++){
     const px=Math.round(box.x+x*.021*box.size),py=Math.round(box.y+y*.021*box.size);
     const a=(A.face[py*A.w+px]||0)/255;
     u+=px*a;v+=py*a;w+=a
    }
    if(w>6){view.x=u/w;view.y=v/w;view.size=box.size*.61}
   }
   faceTile(tile.id,A,k==='brow'?A.fx:A.canvas,view);
   if(k==='skin')tintTile(tile,view,k)
  }else if(!A)tile.getContext('2d').clearRect(0,0,tile.width,tile.height);
  if(switches[k]){
   const enabled=!!state.available;
   const sw=$(switches[k]);sw.disabled=solving||!enabled;sw.setAttribute('aria-describedby',key);
   show('flip-'+k,enabled);show('skip-'+k,!enabled&&live)
  }
 }
 show('maskZones',live&&results.length===2);
 Array.from($('maskZones').children).forEach((b,i)=>{b.classList.toggle('on',zone===i);b.setAttribute('aria-pressed',String(zone===i))});
 $('settingBar').textContent=[desc(),$('channel').value==='none'?'标准蒙版':channelText(),results?.length===2?'脸身分开':''].filter(Boolean).join('  ·  ');
 show('rangeSummary',live);
 if(live){
  const r=results[zone],steps=Joint.steps(r.range);
  $('rangeSummary').textContent=(r.locked?'范围已固定，':'')+(steps.length?'当前减去'+steps.map(s=>s.name).join('和'):'当前保留整块皮肤')+'。'+(r.tint?.length?'已按区域减轻偏色。':r.blend?'已减轻眉周的青边。':'')
 }
 for(const btn of document.querySelectorAll('#looks button,#precision button,.modes button,#zones button'))btn.setAttribute('aria-pressed',String(btn.classList.contains('on')));
 if($('regionLoupe')){if(live)drawLoupe();else $('modal').close()}
}
// All overlays are sampled in source coordinates, including the actual
// brightness/channel mask and the smaller mouth cutout.
function tintTile(cv,box,k,extra=false,gated=false){
 const g=cv.getContext('2d'),n=cv.width,p=g.getImageData(0,0,n,n),d=p.data;
 const pair=k==='lip'&&!!results[0].scene,m=A.mouth;
 const oral=(k==='lip'&&!pair)||k==='teeth',map=oral?m?.[k+'Mask']:k==='eye'?A.eye?.mask:null;
 for(let y=0,j=0;y<n;y++)for(let x=0;x<n;x++,j+=4){
  const px=Math.floor(box.x+((x+.5)/n-.5)*box.size),py=Math.floor(box.y+((y+.5)/n-.5)*box.size);
  if(px<0||py<0||px>=A.w||py>=A.h)continue;
  const i=py*A.w+px;
  let weight=0;
  if(oral&&map){
   const u=px-m.x0,v=py-m.y0;
   if(u>=0&&u<m.W&&v>=0&&v<m.H)weight=map[v*m.W+u]
  }else if(k==='eye')weight=map?.[i]||0;
  else if(pair)weight=Math.min(A.lip?.[i]||0,A.selF[i]);
  else if(k==='skin'&&!extra&&!gated)weight=A.face[i]+A.body[i];
  else if(!oral)weight=extra?Math.min(A.face[i]+A.body[i],A.added?.[i]||0):A.selF[i]+A.selB[i];
  if(!weight)continue;
  const a=.73*weight/255;
  d[j]=Tone.mix(d[j],34,a);d[j+1]=Tone.mix(d[j+1],232,a);d[j+2]=Tone.mix(d[j+2],188,a)
 }
 g.putImageData(p,0,0)
}

// All entry points use this inspector. Switching parts keeps the same dialog,
// so comparing teeth, lips and ears never requires hunting for another tool.
function openPart(k,mode,focusFace=false){
 if(solving||!A||!results)return;
 if(mask||target){mask=target=false;resetFrame();refresh()}
 const list=regionList(k);if(!list.length)return;
 loupe={key:k,at:focusFace?Math.max(0,list.findIndex(c=>!c.full&&!c.patch)):defaultRegion(k,list),mode:mode||(k==='detail'||k==='skin'?'mask':'fx')};
 modal('选区与五官','<div id="regionLoupe">'+
 '<div id="partNav" class="group" aria-label="查看部位">'+partKeys.map(key=>'<button data-key="'+key+'">'+partTitles[key]+'</button>').join('')+'</div>'+
 '<div id="locationNav" class="row"><button id="spotPrev" aria-label="上一处">'+ico('chevron-right')+'</button><select id="positions" aria-label="查看位置"></select><button id="spotNext" aria-label="下一处">'+ico('chevron-right')+'</button></div>'+
 '<div id="faceTiles"><div><canvas id="firstFace" width="520" height="520"></canvas><span id="leftLabel">原图</span></div><div><canvas id="lastFace" width="520" height="520"></canvas><span id="rightLabel"></span></div></div>'+
 '<div class="group" id="partViews"><button data-pick="mask">选区</button><button data-pick="range">筛选后</button><button data-pick="extra">自动补选</button><button data-pick="fx">调色效果</button><button data-pick="ref" id="compareRef">参考对比</button></div>'+
 '<div class="row" id="partStatus" role="status"><strong id="activeName"></strong><span id="activeNote"></span></div>'+
 '<div id="inspectControl"><div class="row" id="switchLine"><label class="toggleRow"><span id="switchName"></span><span class="flip"><input type="checkbox" role="switch" id="partOn"><span></span></span></label><button class="mini plain" id="partReset">恢复建议</button></div>'+
 '<label id="levelRow" class="control liftControl"><span id="levelName">调整强度</span><input id="tune" type="range" min="0" step="5" max="100"><output class="mono" id="tuneOut"></output></label></div>'+
 '<p class="note" id="partExplain"></p>'+
 '<details id="readings"><summary>查看测量数据</summary><div id="levelTable"></div></details>'+
 '<div id="partFoot"><button id="spotBrush" class="raised">'+ico('brush')+'在这里修正</button><button class="primary" id="partDone">完成</button></div></div>');
 for(const b of $('partNav').children)b.onclick=()=>{
  const key=b.dataset.key;
  loupe.key=key;loupe.at=defaultRegion(key,regionList(key));
  if(key==='skin')loupe.mode='mask';else if(!['mask','fx'].includes(loupe.mode))loupe.mode=key==='detail'?'mask':'fx';
  $('readings').open=false;drawLoupe()
 };
 const move=n=>{const len=regionList(loupe.key).length;if(len){loupe.at=(loupe.at+n+len)%len;drawLoupe()}};
 $('spotPrev').onclick=()=>move(-1);$('spotNext').onclick=()=>move(1);
 $('positions').onchange=e=>{loupe.at=+e.target.value;drawLoupe()};
 for(const b of $('partViews').children)b.onclick=()=>{loupe.mode=b.dataset.pick;drawLoupe()};
 $('partOn').onchange=()=>{
  const el=$(switches[loupe.key]);el.checked=$('partOn').checked;loupe.mode='fx';el.onchange();if(solving)drawLoupe()
 };
 $('partReset').onclick=()=>{
  const k=loupe.key,el=$(switches[k]);el.checked=true;
  if(!featureInfo(k).paired)$(knobs[k]).value=defaultsByPart[k];
  loupe.mode='fx';el.onchange();if(solving)drawLoupe()
 };
 $('tune').oninput=e=>{
  const v=+e.target.value,k=loupe.key;loupe.mode='fx';
  if(k==='brow'){valueBar('tune',v,'%',100);adjustEdge(v);return}
  if(k==='skin'){
   const link=$(match?'faceLift':'retain');link.value=v;link.oninput();drawLoupe()
  }else{
   $(knobs[k]).value=v;if(k==='eye')reEye();else updateOral()
  }
 };
 $('spotBrush').onclick=()=>{
  const box=regionList(loupe.key)[loupe.at];if(!box||solving)return;
  $('modal').close();mask=true;target=false;tool=choosePen(A);which='after';resetFrame();
  $('brushZone').value=box.full?'-1':String(box.k||0);syncPreview();
  if(!box.full){
   const f=frame();zoom=Tone.clip(.76*Math.min(f.w,f.h)/Math.max(1,box.size)/f.scale,1,48);
   dx=(A.w/2-box.x)*f.scale*zoom;dy=(A.h/2-box.y)*f.scale*zoom
  }
  draw()
 };
 $('partDone').onclick=()=>$('modal').close();
 drawLoupe()
}
function guidance(k,box,state,mode){
 if(k==='brow'){
  if(mode==='mask')return '绿色标出皮肤调色的实际范围。毛发之间的皮肤跟着脸调，深色毛发和镜框只需少量或不涂。';
  return (hasEdge()?'根据附近皮肤减轻眉周、发际线和唇周的偏色。往左调可以多留一些原来的光。':'深色毛发减弱调色，露出的皮肤跟随脸部。')+'如果漏选，点「在这里修正」补上。'
 }
 if(mode==='extra')return '绿色只标出自动补上的皮肤。点「选区」查看完整范围。';
 if(k==='skin'&&mode==='mask')return '绿色标出选中的皮肤，保留原色的部位也会显示。'+(box.full&&regionList(k).length>1?'点上方位置或左右箭头放大检查。':box.patch?'如果有漏选或误选，点「在这里修正」。':'');
 if(mode==='ref')return '两张照片的受光可能不同。要看这次改了多少，切回「调色效果」。';
 if(k==='detail'){
  const why=box.why==='weak'?'选中了这里，但亮度范围或通道减弱了调色。':box.why==='review'?'不同视角的识别结果有出入，请检查这里是否露出皮肤。':'';
  return why+(mode==='mask'?'绿色越浓，调色越强。只补露出的皮肤，避开头发和饰品。':'对比周围皮肤，检查耳朵、颈部和脸颊的颜色是否协调。')
 }
 if(k==='skin')return (mode==='range'?'绿色是保留的调色范围，高光会受到保护。':'两边对齐同一位置，注意脸颊、下颌和脖子的过渡。')+(results[0].scene?.lip?'本次嘴唇也随皮肤调整。':'眼白和嘴唇单独判断。');
 if(mode==='mask')return (state.active?'绿色标出参与校色的区域。':'绿色是识别到的区域，本次保留原色。')+(k==='eye'?'不调整瞳孔和反光。':k==='teeth'?'不调整牙龈。':'避开唇缝和牙齿。');
 if(k==='eye')return state.available?(state.active?eyeCaption(A.eyePlan):'打开眼白校色后可微调强度。保留全部环境色时，眼白也跟着保留。'):match?'参考图只提供肤色方向。眼白保留待调照片的颜色。':'只有眼白足够清晰、偏色与环境光一致时才轻微校色。';
 if(k==='teeth')return state.available?'仅减轻露出牙面的偏色，不额外提亮牙齿。':'牙面需要清晰可见，受光偏色也要明确。轻微暖色会保留。';
 if(state.paired)return state.available?'保留环境色时，嘴唇跟皮肤用同一组参数。想保留口红原色，可以关闭。':'唇面不够清晰，保留原来的唇色。';
 return state.available?'根据口周肤色的变化微调唇色。想保留原来的口红颜色，可以关闭。':'口周肤色变化不明显或唇面不够清晰时，保留原来的唇色。'
}
function drawLoupe(){
 if(!$('regionLoupe')||!loupe||!results||!A)return;
 const k=loupe.key,list=regionList(k);
 if(!list.length){$('modal').close();return}
 if(loupe.at>=list.length)loupe.at=0;
 const box=list[loupe.at],info=featureInfo(k),skin=k==='skin',edge=k==='detail',brow=k==='brow',basic=skin||edge||brow;
 const canMask=basic||(k==='eye'?box.slot>=0:info.paired?results[0].scene.lip:!!A.mouth?.[k+'Stats']);
 const modes={mask:canMask,range:skin,extra:(edge||skin)&&!!A.added&&(!skin||!match||box.full||box.patch),fx:true,ref:skin&&!box.full&&!box.patch&&match&&B&&!!faceFrame(B)};
 if(!modes[loupe.mode])loupe.mode='fx';
 const mode=loupe.mode,overlay=mode==='mask'||mode==='range'||mode==='extra',ref=mode==='ref';
 const select=(el,yes)=>{el.classList.toggle('on',yes);el.setAttribute('aria-pressed',String(yes))};
 for(const b of $('partNav').children){
  const cur=b.dataset.key;
  b.disabled=!regionList(cur).length;select(b,cur===k)
 }
 for(const b of $('partViews').children){
  b.hidden=!modes[b.dataset.pick];select(b,b.dataset.pick===mode)
 }
 show('partViews',Object.values(modes).filter(Boolean).length>1);
 show('locationNav',list.length>1);
 const labels=list.map((o,i)=>[i,o.name+(o.why?' · 待确认':'')]);
 const pos=$('positions'),serial=JSON.stringify(labels);
 if(pos.dataset.serial!==serial){
  pos.replaceChildren(...labels.map(([i,name])=>new Option(name+'　'+(i+1)+' / '+list.length,String(i))));
  pos.dataset.serial=serial
 }
 pos.value=String(loupe.at);
 faceTile('firstFace',ref?B:A,ref?B.canvas:A.canvas,ref?faceFrame(B):box);
 faceTile('lastFace',A,overlay?A.canvas:A.fx,box);
 if(overlay)tintTile($('lastFace'),box,k,mode==='extra',mode==='range');
 $('leftLabel').textContent=ref?'参考图':'原图';
 $('rightLabel').textContent=mode==='extra'?'自动补选':mode==='mask'&&skin?'皮肤选区':overlay?(basic?'实际蒙版':partTitles[k]+'选区'):'调色效果';
 $('activeName').textContent=skin?(box.full?'全身皮肤':box.patch?'身体皮肤':'面部皮肤'):box.name&&(edge||brow)?box.name:partTitles[k];
 $('activeNote').textContent=solving?'正在更新…':edge?(box.why?'请核对选区':box.kind==='add'?'已检查补选区域':'跟随皮肤调色'):skin?(box.full?'整张照片':box.patch?box.name:A.count>1?'显示最大的一张脸':A.count?'已定位 1 张脸':'按皮肤取样定位'):k==='eye'&&A.eye&&box.slot<0?'这一侧保留原色':info.note;
 show('spotBrush',basic);$('spotBrush').disabled=solving;
 $('activeNote').classList.toggle('soft',!basic&&!info.active);
 const tuneFace=brow?hasEdge():skin&&!box.full&&!box.patch&&(match||results[0].scene),available=!basic&&info.available;
 show('inspectControl',available||tuneFace);show('switchLine',available);
 if(available){
  $('partOn').checked=info.checked;$('partOn').disabled=solving;
  $('switchName').textContent=info.paired?'嘴唇跟随皮肤':partTitles[k]+'校色';
  $('partReset').disabled=solving
 }
 show('levelRow',tuneFace||available&&!info.paired);
 if(tuneFace||available&&!info.paired){
  const fill=skin&&match,cap=fill?6:skin||brow||k==='lip'?100:65;
  $('tune').max=cap;$('tune').step=fill?.5:5;
  $('tune').disabled=!skin&&!brow&&!info.checked;
  $('levelName').textContent=brow?'边缘修正':fill?'脸部补光':skin?'保留程度':'校色强度';
  valueBar('tune',brow?edgeStrength:skin?(fill?opts().faceLift:+$('retain').value):info.power,fill?'L':'%',cap)
 }
 $('partExplain').textContent=guidance(k,box,info,mode);
 show('readings',skin||!basic&&!!info.active&&!info.paired);
 if(skin)$('levelTable').innerHTML=levelTable()+'<p class="note">L* 越高越亮，a* 增加偏红，b* 增加偏黄。面部取样共 '+A.stats.set[0].all.length+' 个点。</p>';
 else if(!basic&&info.active&&!info.paired){
  const a=k==='eye'?Sclera.audit(A):Mouth.audit(A,k);
  $('levelTable').textContent=a?'色度 '+rnd(a.pre.c)+' → '+rnd(a.post.c)+'　明度 '+rnd(a.pre.l)+' → '+rnd(a.post.l):'';
  show('readings',!!a)
 }
}
