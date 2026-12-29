'use strict';
// Offline synthetic landmarks and colours. No photographs needed.
const M=require('../src/mouth.js'), T=require('../src/core.js'), assert=require('node:assert/strict');
function fixture(open=true,colour=[218,193,124],cast=true) {
 const w=240,h=166,ring=(a,b)=>Array.from({length:20},(_,i)=>[120-a*Math.cos(i*Math.PI/10),83-b*Math.sin(i*Math.PI/10)]),
 mouthGeo={outer:ring(60,27),inner:ring(51,open?12:1)},lip=new Uint8Array(w*h),data=new Uint8ClampedArray(w*h*4),all=[];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const dx=x+.5-120,dy=y+.5-83,i=y*w+x;
  const gap=(dx/51)**2+(dy/(open?12:1))**2<1,edge=(dx/60)**2+(dy/27)**2<1;
  const pix=gap?colour:edge?[147,53,41]:[186,113,76],rgb=pix.map(v=>v/255);
  if(edge&&!gap)lip[i]=255;
  data.set([...pix,255],4*i);
  if(!edge&&x%4===0&&y%4===0)all.push({x,y,m:1,rgb,v:T.lab(...rgb)});
 }
 return {count:1,w,h,data,lip,mouthGeo,stats:{set:[{all}]},ambient:{a:.25,b:Math.sqrt(.9375),usable:cast},sceneInfo:{center:[45,21,33],label:cast?'暖橙':'',agreement:.96,offset:18}}
}
const p=T.ZERO();p[5]=-22;p[6]=-38;
const rs=[{valid:[0],p,range:[0,0,100,100]}],opts={power:100,channel:'none',lipStrength:75,toothStrength:35};
function run(img,config={},recipe=rs){
 M.plan(img,recipe,{...opts,...config});
 return (recipe[0].oral||[]).map(a=>a.kind)
}
const img=fixture();
assert.deepEqual(run(img),['lip','teeth']);
const m=img.mouth;
assert(!m.lipMask.some((v,i)=>v&&m.teethMask[i]));
const rendered=img.data.slice();
M.apply(img,rendered);
assert(!img.data.every((v,i)=>v===rendered[i]));
const mask=kind=>{const a=new Uint8Array(img.w*img.h);M.apply(img,a,img.w,img.h,0,img.h,kind);return a};
const enamel=mask('teeth'),lips=mask('lip');
for(let i=0;i<rendered.length;i++)if(rendered[i]!==img.data[i])assert(i%4!==3&&(lips[i>>2]||enamel[i>>2]));
const W=img.w*2,H=img.h*2;
const full=new Uint8ClampedArray(W*H*4);
for(let i=0;i<full.length;i+=4)full.set([189,120,95,255],i);
const tiled=full.slice();
M.apply(img,full,W,H);
for(let y=0;y<H;y+=23)M.apply(img,tiled.subarray(y*W*4,(y+23)*W*4),W,H,y,Math.min(23,H-y));
assert.deepEqual(full,tiled);
assert.deepEqual(run(img,{lipOn:false}),['teeth']);
assert.deepEqual(run(img,{toothOn:false}),['lip']);
assert.deepEqual(run(img,{power:0}),[]);
assert.deepEqual(run(img,{lipStrength:0,toothStrength:0}),[]);
assert.deepEqual(run(img,{},[{...rs[0],scene:{lip:true,keep:.55}}]),['teeth']);
assert.deepEqual(run(img,{},[{...rs[0],p:T.ZERO()}]),['teeth']);
assert.deepEqual(run(fixture(false)),['lip']);
assert.deepEqual(run(fixture(true,undefined,false)),['lip']);
for(const rgb of [[110,36,30],[58,19,15],[215,206,192],[255,253,251],[171,205,231]]){
 assert.deepEqual(run(fixture(true,rgb)),['lip']);
}
assert.deepEqual(run({...fixture(),count:2}),[]);
assert.deepEqual(run({...fixture(),mouthGeo:null}),[]);
console.log('PASS · independent lip and tooth masks, warm enamel, dark mouth, ambient evidence, disabled layers, strip export');
