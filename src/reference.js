/* Rendered sample checks and a mobile face loupe. No hidden post-processing. */
const refState=()=>state[1];
function levelReport(img){
 const out={w:img.w,h:img.h,data:img.after};
 return img.stats.set.map(({all})=>{
  if(all.length<16)return null;
  const step=Math.max(1,Math.ceil(all.length/2200)),l0=[],l1=[],delta=[],da=[],db=[];
  for(let i=0;i<all.length;i+=step){
   const s=all[i],v=Tone.lab(...Tone.pixel(out,s.x,s.y));
   l0.push(s.v[0]);l1.push(v[0]);delta.push(Math.abs(v[0]-s.v[0]));
   da.push(v[1]-s.v[1]);db.push(v[2]-s.v[2])
  }
  delta.sort((a,b)=>a-b);
  const l=Tone.median(l0),post=Tone.median(l1);
  return {l,post,d:post-l,p95:delta[Math.floor((delta.length-1)*.95)],da:Tone.median(da),db:Tone.median(db)}
 })
}
function settingLabel(o){
 return (o.follow?'参考明暗 '+o.follow+'%':'不借参考明暗')+(o.faceLift?' · 脸部补光 +'+rnd(o.faceLift)+' L*':'')
}
function valueBar(id,num,unit,cap){
 const el=$(id);if(!el)return;
 el.value=num;$(id+'Out').textContent=unit==='%'?num+'%':sign(num,1);
 const w=num/cap*100+'%';el.style.setProperty('--track','linear-gradient(90deg,#f0ad8a '+w+',#505158 '+w+')')
}
function reflectSliders(){
 const o=refState();
 valueBar('faceLift',o.faceLift,'L',6);valueBar('follow',o.follow,'%',100);
 const reason=o.follow?'参考明暗 '+o.follow+'%':o.faceLift||o.light?'自定明暗':'保留原片明暗';
 $('matchHint').textContent=reason+' · 参考冷暖、红润和浓淡';
 $('matchHint').classList.toggle('custom',!!o.follow);
 const noFace=A?.stats?.set[0].all.length<16;
 $('faceLift').disabled=!!noFace;

}
function syncReference(){
 show('borrow',match);show('refControls',match);show('referenceLight',match);show('lockRow',!match);
 reflectSliders()
}
function refUpdate(el,key){
 const o=refState();o[key]=+el.value;
 if(key==='faceLift'&&o.faceLift>0&&$('scope').value==='all'){
  clearPins();$('scope').value='auto';zone=0
 }
 if(key==='faceLift'&&o.faceLift>0&&pins.all){clearPins();$('scope').value='auto'}
 reflectSliders();clearTimeout(pending);++seq;setSolving(!!A);pending=setTimeout(compute,118)
}
function connectRef(id,key){
 const el=$(id);
 el.oninput=()=>refUpdate(el,key);el.onchange=()=>{clearTimeout(pending);compute()};
 el.ondblclick=()=>{el.value=0;refUpdate(el,key)}
}
connectRef('faceLift','faceLift');connectRef('follow','follow');
function levelTable(){
 if(!A?.levels)return '';
 return '<table class="table reading"><thead><tr><th>肤色</th><th>原图 L*</th><th>效果 L*</th><th>Δa*</th><th>Δb*</th></tr></thead><tbody>'+
 A.levels.map((v,k)=>v?'<tr><td>'+['脸部','身体'][k]+'</td><td>'+rnd(v.l)+'</td><td>'+rnd(v.post)+'</td><td>'+sign(v.da,1)+'</td><td>'+sign(v.db,1)+'</td></tr>':'').join('')+'</tbody></table>'
}
function syncReadout(){
 syncScene();
 const scene=results?.[0]?.scene;
 const ok=!!(results&&A?.levels&&(match||scene||A.levels[0]||A.count)&&!mask&&!target);
 show('matchStrip',ok);if(!ok)return;
 const levels=A.levels;
 $('matchNumbers').innerHTML=levels.map((v,k)=>!v?'':'<div class="lightPair"><span>'+['脸','身'][k]+'</span> <b>'+rnd(v.l)+'</b><em>→</em><b class="afterL">'+rnd(v.post)+'</b></div>').join('');
 $('faceCheck').disabled=solving||!levels[0];
 $('lightTag').textContent=scene?(scene.label?scene.label+'光':'环境色'):!match?(A.count?'已定位 '+A.count+' 张脸':'面部选区'):opts().follow?'借用明暗':opts().faceLift||opts().light?'手动明暗':'原片明暗';
 reflectSliders();

}
function faceFrame(img){
 if(img.faceRect)return img.faceRect;
 const rows=img.stats.set[0].all;
 if(rows.length<16)return null;
 const limits=key=>{
  const v=rows.map(s=>s[key]).sort((a,b)=>a-b);
  return [v[Math.floor(v.length*.02)],v[Math.floor(v.length*.98)]]
 };
 const [x,X]=limits('x'),[y,Y]=limits('y');
 return {x:(X+x)/2,y:(Y+y)/2,size:Math.max(X-x,Y-y)*1.58}
}
function faceTile(id,im,canvas,focus){
 const tile=$(id),ctx=tile.getContext('2d');
 const box=focus||faceFrame(im),size=box?box.size:Math.max(im.w,im.h),m=tile.width/Math.max(1,size);
 ctx.fillStyle='#101113';ctx.fillRect(0,0,tile.width,tile.height);ctx.imageSmoothingQuality='high';
 ctx.drawImage(canvas,tile.width/2-m*(box?.x??im.w/2),tile.height/2-m*(box?.y??im.h/2),im.w*m,im.h*m)
}
