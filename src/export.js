/* Lossless 8-bit sRGB PNG writer. Bounded strip buffers and streamed IDAT compression.
 * (The browser decoder still needs sufficient memory for the original bitmap.)
 */
const Output=(()=>{
 function save(blob,name){
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
 }
 const tick=()=>new Promise(r=>setTimeout(r,0));
 function text(s,name){save(new Blob([s],{type:'text/plain;charset=utf-8'}),name)}
 function maskCanvas(img){
  const c=Vision.canvas(img.w,img.h),ctx=c.getContext('2d'),d=ctx.createImageData(c.width,c.height);
  for(let i=0,j=0;i<img.face.length;i++,j+=4){d.data[j]=img.face[i];d.data[j+1]=img.body[i];if(img.eyePlan)d.data[j+2]=img.eye.mask[i];d.data[j+3]=255}ctx.putImageData(d,0,0);return c
 }
 const table=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i&1)?0xedb88320^(i>>>1):i>>>1;return i});
 function u32(n){return new Uint8Array([n>>>24,n>>>16,n>>>8,n])}
 function chunk(tag,bytes){
  let crc=0xffffffff,t=new TextEncoder().encode(tag);
  for(let b of t)crc=(crc>>>8)^table[(crc^b)&255];
  for(let i=0;i<bytes.length;i++)crc=(crc>>>8)^table[(crc^bytes[i])&255];
  return [u32(bytes.length),t,bytes,u32((crc^0xffffffff)>>>0)]
 }
 async function png(img,params,maskOnly,progress){
  if(typeof CompressionStream!=='function')throw Error('此浏览器无法导出 PNG，请改用新版 Chrome 或 Edge。');
  const W=img.bitmap.width,H=img.bitmap.height;
  const header=new Uint8Array([...u32(W),...u32(H),8,maskOnly?0:6,0,0,0]);
  const pieces=[new Uint8Array([137,80,78,71,13,10,26,10]),...chunk('IHDR',header)];
  if(!maskOnly)pieces.push(...chunk('sRGB',new Uint8Array([0])));
  const zip=new CompressionStream('deflate'),wr=zip.writable.getWriter(),reader=zip.readable.getReader();
  const drain=(async()=>{while(true){const {done,value}=await reader.read();if(done)break;pieces.push(...chunk('IDAT',value))}})();
  const bh=Math.min(256,Math.max(16,Math.floor(800000/W))),msk=maskCanvas(img);
  const m=Vision.canvas(W,bh).getContext('2d',{willReadFrequently:true}),c=Vision.canvas(W,bh).getContext('2d',{willReadFrequently:true,colorSpace:'srgb'});
  let closed=false;
  // Always release strip canvases, including on out-of-memory and codec errors.
  drain.catch(()=>{});
  try{
  if(!m||!c)throw Error('图像尺寸超过浏览器支持范围');
  m.imageSmoothingEnabled=true;m.imageSmoothingQuality='low';
  const stride=maskOnly?W:W*4;
  for(let y=0;y<H;y+=bh){
   const hh=Math.min(bh,H-y),len=W*hh;
   m.drawImage(msk,0,-y,W,H);
   const md=m.getImageData(0,0,W,hh).data,F=new Uint8Array(len),B=new Uint8Array(len);
   for(let i=0;i<len;i++){F[i]=md[i*4];B[i]=Math.min(255-F[i],md[i*4+1])}
   let data;
   // Re-evaluate the brightness gate on the full-resolution original rather
   // than enlarging a low-resolution gradient. Only the skin matte is resampled.
   const needMask=maskOnly!==4&&img.rangePlans&&(img.rangePlans.some(r=>Joint.count(r.range))||img.channel!=='none');
   if(!maskOnly||needMask){
    c.clearRect(0,0,W,bh);c.drawImage(img.bitmap,0,y,W,hh,0,0,W,hh);data=c.getImageData(0,0,W,hh).data;
    if(needMask){
     const gated=Joint.masks({face:F,body:B,data,details:img.details},img.rangePlans,img.channel,{W,H,y});
     F.set(gated.face);B.set(gated.body)
    }
   }
   if(maskOnly){
    data=new Uint8Array(len);if(maskOnly==='spatial')LocalColor.apply(img.localMap,data,F,B,{W,H,y},true);else if(typeof maskOnly==='string')Mouth.apply(img,data,W,H,y,hh,maskOnly);else for(let i=0;i<len;i++)data[i]=maskOnly===3?md[i*4+2]:maskOnly===4||params.length===1?F[i]+B[i]:maskOnly===1?F[i]:B[i]
   }else{
    Tone.render(data,F,B,params);if(img.localMap?.active)LocalColor.apply(img.localMap,data,F,B,{W,H,y});if(img.eyePlan)Sclera.render(data,md,img.eyePlan.p,4,2);Mouth.apply(img,data,W,H,y,hh);
   }
   const packed=new Uint8Array((stride+1)*hh),step=maskOnly?1:4;
   for(let row=0;row<hh;row++){
    const k=row*stride,z=k+row;packed[z]=1;
    for(let x=0;x<stride;x++)packed[z+1+x]=data[k+x]-(x<step?0:data[k+x-step])
   }
   await wr.write(packed);progress((y+hh)/H);await tick()
  }
  await wr.close();await drain;closed=true;pieces.push(...chunk('IEND',new Uint8Array(0)));
  return new Blob(pieces,{type:'image/png'})
  }finally{
   if(!closed)await Promise.allSettled([wr.abort(),reader.cancel()]);
   if(m)m.canvas.width=1;if(c)c.canvas.width=1;msk.width=1
  }
 }
 async function jpeg(img,params,progress=()=>{}){
  const {W,H}=img;if(W*H>40000000)throw Error('此尺寸请用 PNG 分块导出。');
  const dst=Vision.canvas(W,H),ctx=dst.getContext('2d',{alpha:false,colorSpace:'srgb',willReadFrequently:true});
  if(!ctx)throw Error('内存不足，请用 PNG 分块导出。');
  ctx.fillStyle='white';ctx.fillRect(0,0,W,H);ctx.drawImage(img.bitmap,0,0);
  const rows=Math.max(12,Math.min(256,Math.floor(1000000/W)));
  const map=maskCanvas(img),tmp=Vision.canvas(W,rows),m=tmp.getContext('2d',{willReadFrequently:true});
  try{
   if(!m)throw Error('内存不足，请用 PNG 分块导出。');
   for(let y=0;y<H;y+=rows){
    const n=Math.min(rows,H-y),buf=ctx.getImageData(0,y,W,n);
    m.drawImage(map,0,-y,W,H);
    const md=m.getImageData(0,0,W,n).data,f=new Uint8Array(W*n),b=new Uint8Array(W*n);
    for(let i=0;i<f.length;i++){f[i]=md[4*i];b[i]=Math.min(255-f[i],md[4*i+1])}
    const mat=Joint.masks({face:f,body:b,data:buf.data,details:img.details},img.rangePlans,img.channel,{W,H,y});
    Tone.render(buf.data,mat.face,mat.body,params);if(img.localMap?.active)LocalColor.apply(img.localMap,buf.data,mat.face,mat.body,{W,H,y});if(img.eyePlan)Sclera.render(buf.data,md,img.eyePlan.p,4,2);Mouth.apply(img,buf.data,W,H,y,n);ctx.putImageData(buf,0,y);
    progress((y+n)/H);await tick()
   }
   return await new Promise((resolve,reject)=>dst.toBlob(blob=>blob?resolve(blob):reject(Error('JPEG 编码失败，请改用 PNG。')),'image/jpeg',.96))
  }finally{dst.width=tmp.width=map.width=1}
 }
 // No compression. JPEG/PNG already have internal compression. ZIP32 with UTF-8 names.
 async function pack(entries,update=()=>{}){
  if(entries.length>=65535)throw Error('请拆分过大的批次。');
  const enc=new TextEncoder(),locals=[],directory=[];
  const le=(n,size=2)=>Array.from({length:size},(_,i)=>(n>>>(8*i))&255);
  let pos=0,total=0,index=0;
  const d=new Date(),time=(d.getHours()<<11)+(d.getMinutes()<<5)+(d.getSeconds()>>1),date=((d.getFullYear()-1980)<<9)+((d.getMonth()+1)<<5)+d.getDate();
  for(const [name,value] of entries){
   const f=enc.encode(name),b=typeof value==='string'?enc.encode(value):value;
   let crc=0xffffffff;
   const size=b instanceof Blob?b.size:b.length;
   if(pos+size+total+f.length*2+110>0xffffffff)throw Error('文件包过大，请分批导出。');
   // Keep image Blobs intact and checksum a few MiB at a time. Avoid
   // retaining a second full copy of every PNG while the ZIP is built.
   const digest=bytes=>{for(let i=0;i<bytes.length;i++)crc=(crc>>>8)^table[(crc^bytes[i])&255]};
   if(b instanceof Blob){
    for(let i=0;i<size;i+=4194304)digest(new Uint8Array(await b.slice(i,i+4194304).arrayBuffer()))
   }else digest(b);
   ++index;if(index===entries.length||index%64===0||b instanceof Blob)update(index/entries.length);
   if(index%128===0)await tick();
   const header=[20,0,0,8,0,0,...le(time),...le(date),...le(crc^0xffffffff,4),...le(size,4),...le(size,4),...le(f.length),0,0];
   const local=new Uint8Array([80,75,3,4,...header,...f]);
   const central=new Uint8Array([80,75,1,2,20,0,...header,0,0,0,0,0,0,0,0,0,0,...le(pos,4),...f]);
   locals.push(local,b);directory.push(central);pos+=local.length+size;total+=central.length
  }
  return new Blob([...locals,...directory,new Uint8Array([80,75,5,6,0,0,0,0,...le(entries.length),...le(entries.length),...le(total,4),...le(pos,4),0,0])],{type:'application/zip'})
 }
 // Same opacity and RGB as liveMask. The proof always shows the union,
 // independent of the current recipe, zoom, brush or view filters.
 async function green(img){
  const {w,h,face,body}=img,c=Vision.canvas(w,h),ctx=c.getContext('2d'),mask=Vision.canvas(w,h);
  try{
   const m=mask.getContext('2d'),buf=m.createImageData(w,h),d=buf.data;
   for(let i=0,j=0;i<w*h;i++,j+=4){
    d[j]=35;d[j+1]=224;d[j+2]=185;d[j+3]=.73*(face[i]+body[i])
   }
   m.putImageData(buf,0,0);ctx.drawImage(img.canvas,0,0);ctx.drawImage(mask,0,0);
   return await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('无法保存选区图，请改用灰度蒙版')),'image/png'))
  }finally{mask.width=c.width=1}
 }
 return {save,text,png,jpeg,green,pack,tick}

})();
