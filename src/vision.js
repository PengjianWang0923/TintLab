/* Embedded MediaPipe, only local blob URLs. Do not store inputs or landmarks. */
const Vision=(()=>{
let task=null;
async function unpack(id){
 const t=document.getElementById('bin-'+id).textContent.trim();
 let b;
 if(Uint8Array.fromBase64)b=Uint8Array.fromBase64(t);
 else{const x=atob(t);b=new Uint8Array(x.length);for(let i=0;i<x.length;i++)b[i]=x.charCodeAt(i)}
 const stream=new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'));
 return new Uint8Array(await new Response(stream).arrayBuffer())
}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
function shrink(img,max){
 const k=Math.min(1,max/Math.max(img.width,img.height)),c=canvas(Math.max(1,Math.round(img.width*k)),Math.max(1,Math.round(img.height*k)));
 const ctx=c.getContext('2d');ctx.fillStyle='#aaaaaa';ctx.fillRect(0,0,c.width,c.height);ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,c.width,c.height);return c
}
async function init(){
 const urls=[],script='text/javascript';
 const blob=(bytes,type)=>{const url=URL.createObjectURL(new Blob([bytes],{type}));urls.push(url);return url};
 try{
 const [code,loader,wasm,model]=await Promise.all(['vision','loader','wasm','skin'].map(unpack));
 const lib=await import(blob(code,script));
 const files={wasmLoaderPath:blob(loader,script),wasmBinaryPath:blob(wasm,'application/wasm')};
 const segment=await lib.ImageSegmenter.createFromOptions(files,{baseOptions:{modelAssetBuffer:model,delegate:'CPU'},runningMode:'IMAGE',outputCategoryMask:false,outputConfidenceMasks:true});
 let faces=null;
 try{
  faces=await lib.FaceLandmarker.createFromOptions(files,{baseOptions:{modelAssetBuffer:await unpack('face'),delegate:'CPU'},numFaces:5,minFaceDetectionConfidence:.43,minFacePresenceConfidence:.45,runningMode:'IMAGE'});
 }catch(err){console.warn('五官保护不可用',err)}
 return {segment,faces}
 }finally{for(const url of urls)URL.revokeObjectURL(url)}
}
// The outer lip can re-enter the skin group. The inner mouth is protected.
function featureMaps(w,h,list,free,data,shapes){
 if(!list.length)return {};
 const rim=new Uint8Array(w*h),lipRim=rim.slice(),lip=rim.slice();
 const inside=[78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95];
 for(const pts of list){
  const len=(i,j)=>Math.hypot((pts[i].x-pts[j].x)*w,(pts[i].y-pts[j].y)*h);
  const scale=len(234,454),mouth=len(61,291);
  if(scale<34)continue;
  const xs=pts.map(t=>t.x*w),ys=pts.map(t=>t.y*h),pad=Math.ceil(scale*.14);
  const x0=Math.max(0,Math.floor(Math.min(...xs))-pad),x1=Math.min(w,Math.ceil(Math.max(...xs))+pad);
  const y0=Math.max(0,Math.floor(Math.min(...ys))-pad),y1=Math.min(h,Math.ceil(Math.max(...ys))+pad);
  const W=x1-x0,H=y1-y0;
  if(W<=0||H<=0)continue;
  const c=canvas(W,H),ctx=c.getContext('2d',{willReadFrequently:true});
  function shape(pathList,stroke,r){
   ctx.clearRect(0,0,W,H);ctx.fillStyle=ctx.strokeStyle='#fff';ctx.lineJoin='round';ctx.lineWidth=Math.max(1,scale*stroke);
   for(const path of pathList){
    ctx.beginPath();for(const i of path)ctx.lineTo(xs[i]-x0,ys[i]-y0);
    ctx.closePath();ctx.fill();if(stroke)ctx.stroke()
   }
   const bytes=ctx.getImageData(0,0,W,H).data;
   let v=new Float32Array(W*H);for(let i=0;i<v.length;i++)v[i]=bytes[4*i+3]/255;
   const rad=Math.min(45,Math.max(1,Math.round(r*scale)));
   return box(box(v,W,H,rad),W,H,rad)
  }
  const eyes=shape([shapes[0],shapes[1]],.003,.009);
  const soft=shape([shapes[2]],.007,.012);
  const edge=shape([shapes[2]],.044,.008),opening=shape([inside],.004,.006);
  const reliable=mouth>=12&&mouth>.10*scale&&mouth<.67*scale&&len(0,17)>.018*scale&&len(0,17)<.48*scale;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
   const i=y*w+x,j=(y-y0)*W+x-x0;
   if(eyes[j]>0)rim[i]=Math.max(rim[i],Math.round(255*Tone.smooth(.015,.67,eyes[j])));
   if(soft[j]>0)lipRim[i]=Math.max(lipRim[i],Math.round(255*Tone.smooth(.015,.68,soft[j])));
   if(!reliable||!free[i]||edge[j]<.001)continue;
   const n=i*4,r=data[n],g=data[n+1],b=data[n+2],high=Math.max(r,g,b),low=Math.min(r,g,b);
   const white=Tone.smooth(145,206,low)*(1-Tone.smooth(28,88,high-low));
   const m=free[i]*edge[j]*(1-Tone.smooth(.02,.81,opening[j]))*(1-white)*Tone.smooth(20,58,high);
   lip[i]=Math.max(lip[i],Math.round(m))
  }
  c.width=c.height=1
 }
 return {rim,lipRim,lip}
}

// Local guided filter. Smooth uncertain logits while retaining luminance boundaries.
function box(a,w,h,r){
 const b=new Float32Array(a.length),out=new Float32Array(a.length);
 for(let y=0;y<h;y++){
  let j=y*w,sum=0;for(let x=0;x<r&&x<w;x++)sum+=a[j+x];
  for(let x=0;x<w;x++){
   if(x+r<w)sum+=a[j+x+r];if(x>r)sum-=a[j+x-r-1];
   b[j+x]=sum/(Math.min(w-1,x+r)-Math.max(0,x-r)+1)
  }
 }
 for(let x=0;x<w;x++){
  let sum=0;for(let y=0;y<r&&y<h;y++)sum+=b[y*w+x];
  for(let y=0;y<h;y++){
   if(y+r<h)sum+=b[(y+r)*w+x];if(y>r)sum-=b[(y-r-1)*w+x];
   out[y*w+x]=sum/(Math.min(h-1,y+r)-Math.max(0,y-r)+1)
  }
 }return out
}
function guided(p,g,w,h,r){
 const mul=(a,b)=>{let o=new Float32Array(a.length);for(let i=0;i<o.length;i++)o[i]=a[i]*b[i];return o};
 const B=a=>box(a,w,h,r);
 const u=B(g),v=B(p),gg=B(mul(g,g)),gp=B(mul(g,p));
 for(let i=0;i<p.length;i++){
  const a=(gp[i]-u[i]*v[i])/(Math.max(0,gg[i]-u[i]*u[i])+.0018);
  gp[i]=a;gg[i]=v[i]-a*u[i]
 }
 const a=B(gp),b=B(gg);
 for(let i=0;i<p.length;i++)p[i]=a[i]*g[i]+b[i];return p
}
function resizePair(face,body,w,h,W,H,hair){
 const src=canvas(w,h),ctx=src.getContext('2d'),img=ctx.createImageData(w,h);
 for(let i=0;i<w*h;i++){const j=i*4;img.data[j]=Math.round(255*face[i]);img.data[j+1]=Math.round(255*body[i]);img.data[j+2]=Math.round(255*hair[i]);img.data[j+3]=255}
 ctx.putImageData(img,0,0);
 const dst=canvas(W,H),d=dst.getContext('2d',{willReadFrequently:true});d.drawImage(src,0,0,W,H);
 return d.getImageData(0,0,W,H).data
}
async function detect(img,interactive=true){
 const {w,h,data}=img,s=shrink(img.canvas,640);
 let masks,cloth,landmarks=[],landmarkOK=false,subjects=null,regions=[],models;
 try{
  if(!task)task=init();
  models=await task;
  const {segment,faces}=models;
  segment.segment(s,res=>{
   const q=res.confidenceMasks;
   if(!q||q.length<6)throw new Error('模型类别异常');
   {
    const a=q[4].getAsFloat32Array(),b=q[5].getAsFloat32Array(),map=new Uint8ClampedArray(a.length);
    for(let i=0;i<a.length;i++)map[i]=255*(a[i]+b[i]);
    cloth={w:q[4].width,h:q[4].height,map}
   }
   masks={face:q[3].getAsFloat32Array().slice(),body:q[2].getAsFloat32Array().slice(),hair:q[1].getAsFloat32Array().slice(),w:q[2].width,h:q[2].height}
  });
  if(faces)try{landmarks=faces.detect(shrink(img.canvas,960)).faceLandmarks;landmarkOK=true}catch(err){console.warn('未获取五官边界',err)}
 }catch(e){
  console.warn('分割模型不可用',e);
  for(const item of [models?.segment,models?.faces]){try{item?.close()}catch{}}
  task=null;
  return {face:new Uint8Array(w*h),body:new Uint8Array(w*h),count:0,manual:true,failedAt:models?'scan':'init',landmarkOK:false}
 }
 let incomplete=false;
 try{
  subjects=SkinReview.findHeads(img,masks,landmarks,models.faces,canvas);
  landmarks=subjects.list;
  regions=SkinReview.components(masks,w,h,true)
 }catch(err){incomplete=true;console.warn('局部定位已跳过',err)}
 const W=masks.w,H=masks.h;
 let low=s;if(s.width!==W||s.height!==H){low=canvas(W,H);low.getContext('2d').drawImage(s,0,0,W,H)}
 const d=low.getContext('2d').getImageData(0,0,W,H).data,g=new Float32Array(W*H);
 for(let i=0;i<g.length;i++)g[i]=(.27*d[4*i]+.65*d[4*i+1]+.08*d[4*i+2])/255;
 const r=Math.max(2,Math.round(Math.max(W,H)/72));
 guided(masks.face,g,W,H,r);guided(masks.body,g,W,H,r);
 const pair=resizePair(masks.face,masks.body,W,H,w,h,masks.hair),holes=landmarks.length?FaceDetail.exclude(w,h,landmarks):null;
 let extra=null,doubt=null;
 const votes=new Uint8Array(w*h);
 if(subjects)try{
  const review=await SkinReview.enhance(img,pair,subjects,regions,models.segment,canvas,votes);
  extra=review?.bump;doubt=review?.doubt;if(review?.partial)incomplete=true
 }catch(err){incomplete=true;console.warn('已保留初始皮肤选区',err)}
 const added=extra?new Uint8Array(w*h):null;
 const face=new Uint8Array(w*h),body=new Uint8Array(w*h),free=holes?face.slice():null;
 for(let i=0,j=0;i<w*h;i++,j+=4){
  const f=pair[j]/255,b=pair[j+1]/255,old=f+b,upgrade=extra?extra[i*2]/255:0,sum=Math.max(old,upgrade);
  if(sum<.19||data[j+3]<3)continue;
  const hi=Math.max(data[j],data[j+1],data[j+2]);
  // Dark non-skin edges stay suppressed. Preserve bright skin in the
  // selection and protect speculars only when applying colour (Scene.prep).
  const edge=Tone.smooth(.23,.75,sum),shadow=Tone.smooth(14,53,hi);
  const raw=255*edge*shadow,mask=Math.round(raw*(holes?1-holes.alpha[i]/255:1));
  if(holes)free[i]=Math.max(0,Math.round(raw)-mask);
  let fraction=old?f/old:0;
  if(upgrade>old){
   const original=255*Tone.smooth(.23,.75,old)*shadow;
   added[i]=Math.max(0,mask-Math.round(original*(holes?1-holes.alpha[i]/255:1)));
   fraction=Tone.mix(fraction,extra[i*2+1]/255,(upgrade-old)/upgrade)
  }
  face[i]=Math.round(mask*Tone.smooth(.12,.88,fraction));body[i]=mask-face[i]
 }
 // Only the enclosing square is used for the optional comparison loupe.
 let faceRect=null;
 for(const p of landmarks){
  const xs=p.map(t=>t.x*w),ys=p.map(t=>t.y*h),x=Math.min(...xs),X=Math.max(...xs),y=Math.min(...ys),Y=Math.max(...ys);
  const size=Math.max(X-x,Y-y)*1.37;
  if(size>8&&(!faceRect||size>faceRect.size))faceRect={x:(x+X)/2,y:(y+Y)/2,size}
 }
 const features=holes?featureMaps(w,h,landmarks,free,data,holes.shapes):{};
 if(holes)features.eyeContours=Sclera.contours(landmarks,w,h,holes.shapes);
 if(holes)features.mouthGeo=Mouth.contours(landmarks,w,h,holes.shapes[2]);
 if(holes)features.details=FaceDetail.build(img,holes,face,body,added,box,pair);
 try{SkinMatte.refine(img,face,body,pair,votes,holes,cloth,subjects,added)}catch(err){incomplete=true;console.warn("已保留初始边缘",err)}
 if(interactive)try{features.pen=SkinPen.guide(img,face,body,pair,votes,holes,features.details,cloth)}catch(err){console.warn('已切换到按落笔处颜色补选',err)}
 const spots=SkinReview.spots({w,h,data,face,body,added,doubt},landmarks);
 return {face,body,added,spots,incomplete,count:landmarks.length,manual:false,landmarkOK,faceRect,...features}
}
function warmup(){
 if(!task){task=init();task.catch(()=>{task=null})}
}
return {canvas,shrink,detect,warmup};
})();
