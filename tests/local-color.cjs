// Deterministic fixtures. No personal pictures or network requests.
'use strict';
const T=require('../src/core.js'),F=require('../src/local-color.js'),assert=require('node:assert/strict');
const W=180,H=132;
const defaults={spatial:true,spatialPower:100,style:0,rose:12,warm:0,light:0,channel:'none',castMode:'auto',power:100};
function fixture(fn,hue=0,rgb=[184,137,114]){
 const img={face:new Uint8Array(W*H),body:new Uint8Array(W*H),data:new Uint8ClampedArray(W*H*4),w:W,h:H,stats:{},sceneInfo:{active:false}};
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const i=x+y*W,j=i*4;
  const d=Math.round((y-H*.5)*.36)+(x+y*3)%3-1;
  const pixel=rgb.map(n=>n+d);img.data.set([...pixel,255],j);
  if(x>4&&x<W-5&&y>4&&y<H-5)img.face[i]=255;
  const [strength,angle=hue]=fn(x,y);
  if(strength)F.shift(img.data,j,strength*Math.cos(angle*Math.PI/180),strength*Math.sin(angle*Math.PI/180))
 }
 return img
}
function processImage(img,o={},ref=false,st={}){
 const opt={...defaults,...o},src=F.prepare(img,st,opt,ref);
 const rs=[{p:T.ZERO(),range:[0,0,100,100]}];
 F.finalize(img,rs,opt);
 const output=img.data.slice();
 F.apply(img.localMap,output,img.face,img.body);
 return {output,rs,m:img.localMap,guard:!!src.guard}
}
const lab=(data,i)=>T.lab(data[i*4]/255,data[i*4+1]/255,data[i*4+2]/255);
const original=fixture(()=>[0]);
const err=(a,b,i)=>T.delta(lab(a,i),lab(b,i));
let count=0,maxDrift=0;
for(let deg=0;deg<360;deg+=15){
 const img=fixture(x=>[x<60?29:0],deg);
 const {output,m,rs,guard}=processImage(img);
 assert(m.active&&guard,'missing hue '+deg);assert(rs[0].tint?.length);
 const loc=64*W+32;
 const past=err(img.data,original.data,loc),post=err(output,original.data,loc);
 assert(post<past-4&&post>past*.18,'retention '+deg);
 assert.deepEqual(output.slice((64*W+93)*4,(64*W+165)*4),img.data.slice((64*W+93)*4,(64*W+165)*4),'neutral side '+deg);
 assert.deepEqual(output.slice(0,W*4*4),img.data.slice(0,W*4*4));
 for(let i=0;i<W*H;i+=9)maxDrift=Math.max(maxDrift,Math.abs(lab(output,i)[0]-lab(img.data,i)[0]));
 const half=processImage(img,{spatialPower:50});assert(err(half.output,img.data,loc)<err(output,img.data,loc));
 assert.deepEqual(processImage(img,{power:0}).output,img.data);
 assert.deepEqual(processImage(img,{spatial:false}).output,img.data);
 assert.deepEqual(processImage(img,{channel:'r'}).output,img.data);
 assert.deepEqual(processImage(img,{castMode:'off'}).output,img.data);
 assert.deepEqual(processImage(img,{},true).output,img.data);count++
}
assert(maxDrift<.27);
let clean=0;
for(const rgb of [[227,191,163],[184,137,114],[125,83,64],[89,60,45],[72,49,36],[188,132,119]]){
 const img=fixture((x,y)=>[x>26&&x<95&&y>34&&y<88?5:0,12],0,rgb);
 const report=processImage(img);assert(!report.m?.active);assert(report.guard,'skin protected '+rgb);assert.deepEqual(report.output,img.data);clean++
}
const split=fixture(x=>x<53?[30,260]:x>123?[29,34]:[0]);
const {output:s,m:map,rs}=processImage(split);
assert.equal(map.groups.length,2);assert.equal(rs[0].tint.length,2);
for(const x of [22,152]){
 const i=W*63+x;assert(err(s,original.data,i)<err(split.data,original.data,i))
}
map.levels[map.region[W*63+22]]=0;
const mute=processImage(split);
assert.equal(mute.rs[0].tint.length,1);
assert.equal(err(mute.output,split.data,W*63+22),0);
assert(err(mute.output,split.data,W*63+152)>4);
const muted=processImage(split,{},false,{cast:{keep:1}});
assert.deepEqual(muted.output,split.data);
const spot=fixture((x,y)=>[(x-60)**2+(y-50)**2<13?32:0]);
assert.deepEqual(processImage(spot).output,spot.data);
const erased=fixture(x=>[x<63?30:0],160);
for(let y=23;y<39;y++)erased.face.fill(0,y*W+15,y*W+36);
assert.equal(err(processImage(erased).output,erased.data,W*30+24),0);
// Full, high resolution strips, and identity crop use the same centres.
const m=processImage(erased).m;
for(const [w,h,crop] of [[W,H,null],[2*W,2*H,null],[153,137,[1.5,12,105,90]]]){
 const f=new Uint8Array(w*h).fill(225),b=new Uint8Array(w*h);
 const out=new Uint8ClampedArray(w*h*4).fill(151),parts=out.slice();
 F.apply(m,out,f,b,{W:w,H:h,crop,y:0});
 for(let y=0;y<h;y+=15){
  const i=y*w,j=Math.min(w*h,i+15*w);
  F.apply(m,parts.subarray(4*i,4*j),f.subarray(i,j),b.subarray(i,j),{W:w,H:h,crop,y})
 }
 assert.deepEqual(out,parts)
}
console.log('PASS · '+count+' hue directions, '+clean+' natural controls, mixed lighting, local mute, strength, mask boundaries, reference, strips and crop. Maximum sampled |ΔL*| '+maxDrift.toFixed(3))
