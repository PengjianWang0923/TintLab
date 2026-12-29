// Two small source-relative layers, independent of the skin optimizer.
const oralNames={lip:'嘴唇',teeth:'牙齿'};
const oralField=k=>k==='lip'?'lip':'tooth';
function oralSettings(){
 return {lipOn:$('lipOn').checked,lipStrength:+$('lipStrength').value,
  toothOn:$('toothOn').checked,toothStrength:+$('toothStrength').value}
}
function resetOral(){
 $('lipOn').checked=$('toothOn').checked=true;
 $('lipStrength').value=75;$('toothStrength').value=35
}
function oralCaption(e){
 return e.kind==='lip'?'仅选嘴唇，避开唇缝和牙齿。保留原有唇色层次。':'仅选露出的牙面，避开牙龈和唇面。曝光保持 0。'
}
function oralStatus(img,k,policy=oralSettings()){
 const m=img.mouth;
 if(!m)return img.count>1?'多人，已跳过':'定位不足，已跳过';
 if(m[k].can&&!policy[oralField(k)+'On'])return '已关闭';
 return m[k].note
}
function oralRecipe(r){
 if(!r.oral?.length)return '';
 return r.oral.map((e,i)=>'<section class="eyeRecipe oralRecipe"><div class="qstep"><b>0'+((r.p.some(Boolean)?3:2)+(r.eye?1:0)+i)+'</b><strong>另建蒙版 · '+e.name+'</strong><button class="mini plain" data-oral="'+e.kind+'">'+ico('eye')+'放大</button></div><p class="note">'+oralCaption(e)+'</p>'+fields(e.p)+'</section>').join('')
}
function oralReport(){
 if(!A.mouth)return '';
 const m=A.mouth;
 let html='<h3>口周协调</h3>';
 if(m.skin){
  const s=m.skin;
  html+='<p>口周 '+s.n+' 处皮肤的预计变化中位数　ΔL* '+sign(s.d[0],1)+'　Δa* '+sign(s.d[1],1)+'　Δb* '+sign(s.d[2],1)+'。嘴唇保留与皮肤的固有差异。</p>'
 }
 for(const k of ['lip','teeth']){
  const a=Mouth.audit(A,k);
  html+='<p><b>'+oralNames[k]+'</b>　'+oralStatus(A,k)+(a?'。采样点色度 C* 中位数 '+rnd(a.pre.c)+' → '+rnd(a.post.c)+'，明度 L* '+rnd(a.pre.l)+' → '+rnd(a.post.l)+'。':'。')+'</p>'
 }
 return html
}
function updateOral(){
 if(!A||!results||busy)return;
 if(solving){sceneAction();return}
 Mouth.plan(A,results,settings());
 const out=A.buf;
 Tone.render(A.data,A.selF,A.selB,results.map(r=>r.p),out.data);
 LocalColor.apply(A.localMap,out.data,A.selF,A.selB);
 if(A.eyePlan)Sclera.render(out.data,A.eye.mask,A.eyePlan.p);
 Mouth.apply(A,out.data);
 A.fx.getContext('2d').putImageData(out,0,0);A.after=out.data;
 A.eyeBaseKey=null;refresh()
}
function beforeMouth(img){
 if(img.oralBase&&img.oralKey===results&&img.oralEye===img.eyePlan)return img.oralBase;
 const cv=img.oralBase||(img.oralBase=Vision.canvas(img.w,img.h)),ctx=cv.getContext('2d');
 const tmp=ctx.createImageData(img.w,img.h);
 Tone.render(img.data,img.selF,img.selB,results.map(r=>r.p),tmp.data);
 LocalColor.apply(img.localMap,tmp.data,img.selF,img.selB);
 if(img.eyePlan)Sclera.render(tmp.data,img.eye.mask,img.eyePlan.p);
 ctx.putImageData(tmp,0,0);img.oralKey=results;img.oralEye=img.eyePlan;
 return cv
}
async function oralComparison(){
 const m=A.mouth,pre=beforeMouth(A),post=A.fx;
 const w=570,W=1240,row=384,H=2*row+294;
 const c=Vision.canvas(W,H),p=c.getContext('2d',{alpha:false}),green='#9ce1d0',white='#f4f1ed',muted='#bfc2ca';
 p.fillStyle='#17191d';p.fillRect(0,0,W,H);
 function textAt(s,x,y,size=25,color=white,weight=500){
  p.fillStyle=color;p.font=weight+' '+size+'px "Segoe UI","Noto Sans CJK SC","Microsoft YaHei","PingFang SC",sans-serif';p.textBaseline='middle';p.fillText(s,x,y,1040)
 }
 const label=m.layers.map(e=>e.name).join('与');
 textAt(label+'校色',36,57,40,white,650);
 textAt('TintLab   /   {{TL_VERSION}}',W-224,57,25,muted,600);
 textAt('独立校色前',36,126,28,white,550);textAt('独立校色后',634,126,28,green,550);
 for(const [k,source] of [pre,post].entries()){
  for(const i of [0,1]){
   const size=m.span*(i?1.60:3.62),x=k?634:36,y=160+row*i,cy=m.cy-m.span*(i?.025:.51);
   p.save();p.beginPath();p.roundRect(x,y,w,row-16,14);p.clip();p.imageSmoothingQuality='high';
   p.drawImage(source,x+w/2-m.cx*w/size,y+(row-16)/2-cy*w/size,A.w*w/size,A.h*w/size);p.restore()
  }
 }
 const a=Mouth.audit(A,m.layers[0].kind);
 textAt(m.layers[0].name+'色度 C*    '+rnd(a.pre.c)+'  →  '+rnd(a.post.c),36,H-94,28,green,550);
 textAt('明度 L*    '+rnd(a.pre.l)+'  →  '+rnd(a.post.l),634,H-94,28,green,550);
 textAt('两侧皮肤参数相同    ·    '+(m.layers.some(e=>e.kind==='teeth')?'牙齿独立校色':'牙齿未调整'),36,H-38,22,muted);
 const out=await new Promise((ok,fail)=>c.toBlob(b=>b?ok(b):fail(Error('口周对比图生成失败')),'image/png'));
 c.width=1;return out
}
