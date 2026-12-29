'use strict';
const assert=require('node:assert/strict');
const P=require('../src/smart-brush.js'),M=require('../src/matte.js');
function sample(rgb=[110,93,86]){
 const w=185,h=103,n=w*h,data=new Uint8ClampedArray(n*4),face=new Uint8Array(n),body=new Uint8Array(n);
 const raw=new Uint8Array(n*4),votes=new Uint8Array(n),cloth={w,h,map:new Uint8Array(n)};
 votes.body=new Uint8Array(n);
 const at=(x,y=50)=>y*w+x;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=at(x,y);
  data.set([...(x>=95&&x<108?[224,237,249]:rgb),255],i*4);
  if(x<43){body[i]=raw[i*4+1]=votes[i]=votes.body[i]=248}
  if(x>=75&&x<95)cloth.map[i]=218;
 }
 const im={w,h,data,face,body,raw,cloth,votes,baseB:body.slice(),baseF:face.slice(),lip:new Uint8Array(n),history:[],at};
 im.baseLip=im.lip.slice();im.pen=P.guide(im,face,body,raw,votes,null,null,cloth);
 return im
}
function stroke(im,tool,start,end,r=16,area=1,tol=1){
 const s=P.start(im,tool,area,r,tol);
 for(let k=0;k<5;k++)P.line(im,s,start+(end-start)*k/5,50.5,start+(end-start)*(k+1)/5,50.5);
 return P.commit(im,s)
}
for(const color of [[90,62,14],[154,163,172],[60,73,81],[42,29,24],[229,183,145]]){
 const im=sample(color),i=im.at,off=i(60);
 assert.equal(im.pen.cap[off],0);assert.equal(im.body[off],0);
 assert(stroke(im,'edgePaint',60.5,150));
 assert.equal(im.body[off],255,'paint an entirely new sample');
 assert.equal(im.body[i(71)],255);
 for(let x=75;x<im.w;x++)assert.equal(im.body[i(x)],0,'hold same-colour sleeve and separated object');
 assert.equal(im.body[i(64,69)],0,'footprint');
 const painted=im.body.slice();
 assert(P.step(im));assert.deepEqual(im.body,im.baseB);
 assert(P.step(im,true));assert.deepEqual(im.body,painted);
 const change=P.start(im,'smartErase',-1,15);
 P.line(im,change,60,50,64,50);const once=im.body.slice();
 P.line(im,change,60,50,64,50);assert.deepEqual(im.body,once,'overlap with itself');
 P.cancel(im,change);assert.deepEqual(im.body,painted);
 im.face.fill(0);im.body.fill(255);
 assert(stroke(im,'smartErase',100,162,21,-1));
 assert.equal(im.body[i(102)],0);assert.equal(im.body[i(84)],255);assert.equal(im.body[i(114)],255);
 assert(P.step(im));assert(im.body.every(x=>x===255));assert(P.step(im,true));
 assert.equal(im.body[i(97)],0);assert(im.face.every((x,j)=>x+im.body[j]<=255));
 // Same appearance on the far side of a colour edge may not be re-seeded.
 im.pen=null;im.manual=true;im.body.fill(0);im.baseB.fill(0);
 assert(stroke(im,'edgePaint',70,155,12,0));
 assert.equal(im.face[i(73)],255);assert.equal(im.face[i(130)],0);assert.equal(im.body[i(73)],0);
 const sub=P.start(im,'edgePaint',1,.6,1);P.line(im,sub,53,20,53,20);assert(P.commit(im,sub));
 assert.equal(im.body[i(53,20)],255);
 const near=sample(color);near.body.fill(255);
 assert(stroke(near,'smartErase',84,22,12));
 assert.equal(near.body[i(85)],0,'false positive on identical clothing');
 assert.equal(near.body[i(38)],255,'leave known skin next to a same-colour sleeve');
 const miss=sample(color);
 assert(!stroke(miss,'smartErase',151,140,4));
 assert.equal(miss.history.length,0)
}
{
 const im=sample([175,177,179]),{raw,votes,data,at,face,body,cloth}=im;
 for(let j=0;j<body.length;j++){
  if(j%im.w>=43&&j%im.w<150){raw[j*4+2]=174;votes.body[j]=votes[j]=236}
 }
 data[at(51)*4+3]=0;const added=new Uint8Array(body.length);
 M.refine(im,face,body,raw,votes,null,cloth,null,added);
 assert(body[at(64)]>226&&added[at(64)]>226,'supported rim');
 assert.equal(body[at(51)],0,'transparent');
 assert.equal(body[at(90)],0,'fabric');
 assert.equal(body[at(99)],0,'contrast edge');
 assert.equal(body[at(114)],0,'disconnected');
 assert(face.every((v,i)=>v+body[i]<=255));
}
console.log('PASS · empty seeds, paint and erase barriers, repeated strokes, cancel, history, zero-model path, high-contrast rim');
