'use strict';
const assert=require('node:assert/strict');
const F=require('../src/face-detail.js'),T=require('../src/core.js'),J=require('../src/joint.js');
const w=200,h=200,marks=Array.from({length:478},()=>({x:.5,y:.5}));
const shapes=F.exclude(w,h,[]).shapes;
const at=(x,y)=>({x:x/w,y:y/h});
marks[234]=at(12,100);marks[454]=at(188,100);
for(const [k,x,y,rx,ry] of [[0,65,82,18,6],[1,135,82,18,6],[2,100,133,28,10],[3,65,61,23,7],[4,135,61,23,7]]){
 const path=shapes[k];
 path.forEach((id,i)=>{const t=2*Math.PI*i/path.length;marks[id]=at(x+rx*Math.cos(t),y+ry*Math.sin(t))})
}
const {alpha}=F.exclude(w,h,[marks]);
for(const x of [65,135]){
 assert.equal(alpha[61*w+x],0,'no hard brow cutout');
 assert.equal(alpha[82*w+x],255,'eye opening excluded')
}
assert.equal(alpha[133*w+100],255,'lip excluded');
assert(alpha.some(x=>x>0&&x<255),'soft contour');
assert.equal(F.opacity(8,10,8,150,1),0,'dark frame preserved');
assert(F.opacity(151,168,163,172,1)>.98,'skin through brow');
assert(F.opacity(37,38,39,172,1)<.12,'neutral dark hair');
assert(F.opacity(70,99,160,132,1)<.16,'lens glare');
assert(F.opacity(32,61,60,172,1)>F.opacity(32,61,60,172,0),'shared cyan cast');
const details={fringe:Uint8Array.from([0,60,135,255,10,255,255,88,90,255,0,18]),w:4,h:3};
const p=T.ZERO();p[12]=-31;p[13]=10;p[14]=11;
const r={p,range:[0,76,100,100],blend:1};
const input=(W,H,pixel=[51,66,64,255])=>({details,face:new Uint8Array(W*H).fill(181),body:new Uint8Array(W*H).fill(40),data:Uint8Array.from(Array.from({length:W*H},()=>pixel).flat())});
for(const [W,H,crop] of [[4,3,null],[12,9,null],[13,8,[.55,.2,2.8,2.6]]]){
 const s=input(W,H);
 const calc=(s,t=r,y=0,ch='none')=>J.masks(s,[t],ch,{W,H,crop,y});
 const off={...r,blend:0},mid={...r,blend:.5},base=calc(s,off),half=calc(s,mid),full=calc(s);
 assert(full.face.some((v,i)=>v>base.face[i]),'extra fringe correction');
 assert(full.face.every((v,i)=>v<=s.face[i]&&v>=half.face[i]&&half.face[i]>=base.face[i]),'bounded matte');
 assert.deepEqual(full.body,base.body);
 if(W===4)assert.deepEqual(full.face,J.masks(s,[r]).face);
 for(const y of [0,2,H-1]){
  const chunk=calc(input(W,1),r,y);
  assert.deepEqual(chunk.face,full.face.slice(y*W,(y+1)*W),'full/strip mismatch')
 }
 for(const ch of ['r','g'])assert.deepEqual(calc(s,r,0,ch).face,calc(s,off,0,ch).face);
 for(const pixel of [[35,35,35,255],[140,97,89,255]]){
  const a=input(W,H,pixel);
  assert.deepEqual(calc(a).face,calc(a,off).face,'neutral and warm unaffected')
 }
 s.face.fill(0);
 assert(!calc(s).face.some(Boolean),'never fill erased skin')
}
console.log('Face details OK · contours, material protection, native/crop/strip parity, channels and manual exclusion')
