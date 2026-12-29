// Numeric regression checks for the color transforms and the optimizer. No personal data.
'use strict';
const assert=require('node:assert/strict'),T=require('../src/core.js');
const P=require('../src/engine.js');
const z=T.ZERO(),near=(x,y,d=1e-7)=>assert(Math.abs(x-y)<d,[x,y].join(' vs '));
assert(T.delta(T.lab(1,1,1),[100,0,0])<.001);
assert(T.delta(T.lab(0,0,0),[0,0,0])<.001);
assert(T.delta(T.lab(1,0,0),[54.292,80.812,69.885])<.003);
const p=z.slice();p[4]=-20;p[5]=10;
const red=T.formula(p)(.7,.5,.3,[]);near(red[0],.712);near(red[1],.49);near(red[2],.3);
near(T.formula([100,...z.slice(1)])(.5,.5,.5,[])[1],.685836119,1e-5);
for(const a of [z,[0,15,-16,14,...z.slice(4)],[0,-15,16,-14,...z.slice(4)]]){
 let prev=-1;for(let i=0;i<1024;i++){let val=T.curve(a)(i/1023);assert(val>prev);prev=val}
}
function input(n=384){
 const data=new Uint8ClampedArray(4*n*n),face=new Uint8Array(n*n),body=face.slice();
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const i=y*n+x,faceRegion=x<n*.5,v=40+Math.floor(100*y/n);
  data.set([v+70,v+(faceRegion?10:39),v+(faceRegion?3:13),255],i*4);
  if(x>n*.10&&x<n*.90)(faceRegion?face:body)[i]=255
 }
 return {w:n,h:n,data,face,body}
}
const im=input(),s=T.collect(im),noSkin={...im,face:new Uint8Array(im.face.length),body:new Uint8Array(im.body.length)};
const opt={rose:0,light:0,warm:0,power:100,scope:'dual'};
assert.equal(P.solve(T.collect(noSkin),null,opt),null);
const zeroResult=P.solve(s,s,opt);
assert.equal(zeroResult.length,2);
for(const r of zeroResult){assert.deepEqual(r.p,z);near(r.after,0)}
for(const r of P.solve(s,null,{...opt,power:0}))assert.deepEqual(r.p,z);
const both=P.solve(s,null,opt);
for(let r of both){assert(r.p.every(Number.isInteger));assert(r.test&&r.after<r.before);console.log('holdout error',r.before.toFixed(3),'->',r.after.toFixed(3))}
const J=require('../src/joint.js'),finalMask=J.masks(im,both);
// Check the two subtractive steps at the breakpoints and between them.
const gate=[10,30,65,91];
assert.deepEqual(J.steps(J.FULL),[]);
assert.deepEqual(J.steps(gate).map(x=>x.range),[[0,0,10,30],[65,91,100,100]]);
for(const q of [gate,[0,0,32,46],[31,52,100,100],J.FULL]){
 for(let i=0;i<=1000;i++){
  const y=i/10;
  near(J.weight(y,q)+J.steps(q).reduce((n,r)=>n+J.weight(y,r.range),0),1);
 }
}
near(J.luma(1,1,1),100);near(J.luma(1,0,0),21.26);
near(J.weight(20,gate),.5);near(J.weight(78,gate),.5);
assert(!J.checked([0,70,30,100]));
assert.equal(J.masks(im,[{range:J.FULL}]),im);
const noGate=P.solve(s,null,{...opt,rangeMode:'off'});
const forced=P.solve(s,null,{...opt,rangeMode:'force'});
assert(noGate.every(r=>!J.count(r.range)));
assert(forced.some(r=>J.count(r.range)>0));
// Place both ramps inside the synthetic gradient so the fitted recipe has to change.
const inside=[20,44,52,67],pinned=P.solve(s,null,{...opt,pins:{'0':inside}});
assert(pinned[0].locked&&!pinned[1].locked);
assert.deepEqual(pinned[0].range,inside);
assert.notDeepEqual(pinned[0].p,noGate[0].p);
assert.deepEqual(pinned[1].p,both[1].p);
const feathered=J.masks(im,pinned);
assert(feathered.face.some((v,i)=>v>0&&v<im.face[i]));
assert(feathered.face.every((v,i)=>v<=im.face[i]&&feathered.body[i]<=im.body[i]));
const corrected=T.render(im.data,finalMask.face,finalMask.body,both.map(x=>x.p),im.data.slice());
assert.deepEqual(im.data,T.render(im.data,im.face,im.body,[z],im.data.slice()));
let diff=0;
for(let i=0;i<im.face.length;i++){
 const a=i*4,mask=im.face[i]+im.body[i];
 for(let j=a;j<a+4;j++){if(!mask||j===a+3)assert.equal(corrected[j],im.data[j]);if(corrected[j]!==im.data[j])diff++}
}
assert(diff>5000);
const lines=T.cube(z,5).trim().split('\n');assert.equal(lines.length,129);
assert.equal(lines[5],'0.2500000 0.0000000 0.0000000');
assert.equal(lines.at(-1),'1.0000000 1.0000000 1.0000000');

// Check the sign and wrap-around cases for CIEDE2000 (Sharma, Wu & Dalal).
for(const [v,w,d] of [
 [[50,2.6772,-79.7751],[50,0,-82.7485],2.0425],
 [[50,3.1571,-77.2803],[50,0,-82.7485],2.8615],
 [[50,0,0],[50,-1,2],2.3669],
 [[50,2.49,-.001],[50,-2.49,.001],7.1792],
 [[50,2.49,-.001],[50,-2.49,.0011],7.2195]
]){near(P.delta00(v,w),d,.000051);near(P.delta00(w,v),d,.000051);near(P.delta00(v,v),0)}
const ch=P.weighted(im,'g');
for(let i=0;i<ch.face.length;i++){
 assert(ch.face[i]+ch.body[i]<=255);
 assert.equal(ch.face[i],Math.round(im.face[i]*im.data[4*i+1]/255));
 assert.equal(ch.body[i],Math.round(im.body[i]*im.data[4*i+1]/255))
}
for(const key of ['none','r','g'])for(const scope of ['all','dual','auto']){
 const quick=P.solve(s,null,{scope,channel:key,rose:12});
 assert(quick&&quick.every(q=>q.count<=4&&q.p.slice(1,4).every(x=>!x)));
 for(const r of quick)assert(r.after<=r.before+.1);
 const still=P.solve(s,s,{scope,channel:key,detail:true});
 assert(still.every(r=>r.count===0&&r.after<1e-7))
}
assert.equal(P.solve({...s,mono:true},null),null);
const img={...im,stats:s,after:corrected};
for(const r of P.compare(img,corrected,both)){assert.equal(r.med,0);assert.deepEqual(r.p,z)}
assert.throws(()=>P.compare(img,im.data.slice().fill(0),both));
const fs=require('node:fs');
if(process.argv[2]){
 const pairs=fs.readFileSync(process.argv[2],'utf8').trim().split(/\r?\n/).map(row=>row.trim().split(/\s+/).map(Number));
 for(const a of pairs)near(P.delta00(a.slice(0,3),a.slice(3,6)),a[6],.000051);
 console.log('CIEDE2000 reference cases:',pairs.length)
}
console.log('All math checks passed.');
