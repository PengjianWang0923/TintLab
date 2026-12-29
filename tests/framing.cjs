'use strict';
// Optional real-model check. Pass a local image and manually annotated regions.
// Region coordinates use the displayed orientation. Positive rectangles must
// lie within skin, negative rectangles fully inside non-skin areas.
const {chromium}=require('playwright-core'),path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
(async()=>{
 const [source,...boxes]=process.argv.slice(2);
 const resize=boxes[0]==='--resize';
 if(resize)boxes.shift();
 if(!source||!boxes.length)throw Error('node tests/framing.cjs image.png skin,x,y,w,h other,x,y,w,h');
 const rects=boxes.map(s=>{
  const [type,...nums]=s.split(','),positions=nums.map(Number);
  assert(['skin','other'].includes(type)&&positions.length===4&&positions.every(Number.isInteger));
  return {type,positions}
 });
 const b=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,headless:true,args:['--enable-unsafe-swiftshader']});
 try{
  const p=await b.newPage();await p.context().setOffline(true);
  await p.goto(pathToFileURL(path.resolve(__dirname,'../dist/TintLab-Studio.html')).href);
  const results=await p.evaluate(async({image,rects,resize})=>{
   const src=new Image();src.src=image;await src.decode();
   const iw=src.width,ih=src.height,rows=[];
   for(const {positions:[x,y,w,h]} of rects){
    if(Math.min(x,y)<0||Math.min(w,h)<1||x+w>iw||y+h>ih)throw Error('Invalid region')
   }
   const trials=resize?[1,5/6,2/3,.5]:[1,1.25,1.6,1.9,2.2,2.6,3.15,3.9];
   for(const flip of [false,true])for(const scale of trials){
    const W=resize?iw:Math.round(iw*scale),H=resize?ih:Math.round(ih*scale),dx=Math.round((W-iw)*.5),dy=Math.round((H-ih)*.22);
    const r=Math.min(resize?scale:1,1800/Math.max(W,H)),w=Math.round(W*r),h=Math.round(H*r);
    const canvas=Vision.canvas(w,h),g=canvas.getContext('2d',{willReadFrequently:true});
    if(flip){g.translate(w,0);g.scale(-1,1)}
    g.imageSmoothingQuality='high';
    if(resize)g.drawImage(src,0,0,w,h);
    else{
    g.scale(w/W,h/H);
    // Pad with stretched strips from the outer edge. This tests crop changes
    // without requiring a separate set of photographed distances.
    g.drawImage(src,iw*.90,0,iw*.1,ih*.724,0,0,W,H);
    if(H>ih)g.drawImage(src,iw*.08,ih*.865,iw*.87,ih*.135,dx,dy+ih,iw,H-dy-ih);
    g.drawImage(src,dx,dy,iw,ih);
    }
    const data=g.getImageData(0,0,w,h).data,mask=await Vision.detect({canvas,w,h,data});
    if(mask.incomplete||mask.manual)throw Error('Automatic skin review unavailable');
    const row={scale,flip,w,h,faces:mask.count};
    rects.forEach(({type,positions:[x,y,a,c]},j)=>{
     let sum=0;
     for(let u=x;u<x+a;u++)for(let v=y;v<y+c;v++){
      const px=Math.floor((u+dx+.5)*w/W),py=Math.floor((v+dy+.5)*h/H);
      const i=py*w+(flip?w-1-px:px);sum+=mask.face[i]+mask.body[i]
     }
     row[type+j]=Math.round(100*sum/(a*c*255))
    });
    rows.push(row);canvas.width=1
   }
   return rows
  },{image:'data:image/'+({'.webp':'webp','.jpeg':'jpeg','.jpg':'jpeg'}[path.extname(source).toLowerCase()]||'png')+';base64,'+fs.readFileSync(source).toString('base64'),rects,resize});
  console.table(results);
  for(const r of results)rects.forEach(({type},j)=>{
   const value=r[type+j];
   assert(type==='skin'?value>=75:value<=10,'Check region '+j+' at scale '+r.scale+' flip '+r.flip)
  })
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
