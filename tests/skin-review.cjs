'use strict';
// Synthetic fixtures. No user photographs or model weights are needed.
const assert=require('node:assert/strict');
const S=require('../src/skin-review.js'), J=require('../src/joint.js');
const w=100,h=100,n=w*h,at=(x,y)=>y*w+x;
const block=(x,y,a,b,f)=>{for(let i=x;i<x+a;i++)for(let k=y;k<y+b;k++)f(at(i,k))};
const prob=new Float32Array(n);
block(15,21,10,9,i=>prob[i]=1);block(63,36,11,10,i=>prob[i]=.72);
prob[0]=1;
assert.deepEqual(S.components({w,h,face:prob},w,h).map(x=>x.area),[110,90]);
assert.deepEqual(S.frame(w,h,99,-12,42,30),{x:58,y:0,w:42,h:30});
const data=new Uint8ClampedArray(n*4),base=new Uint8ClampedArray(n*4);
const A=base.slice(),B=base.slice(),bump=new Uint8Array(n*2),doubt=new Uint8Array(n);
const q={x:0,y:0,w,h},heads=[{x:50,y:48,d:50}];
const add=(x,y,a,b,variant,body=0)=>block(x,y,a,b,i=>{
 const k=i*4;
 data.set(variant==='blue'?[10,50,220,255]:[190,117,53,variant==='clear'?0:255],k);
 A[k+body]=238;B[k+body]=variant==='one'?0:231;
 if(variant==='hair'){B[k]=90;B[k+2]=156}
 if(variant==='core')base[k]=242;
});
add(35,28,30,38,'core');add(17,40,9,17,'ear');add(23,57,4,4,'lobe');
add(40,80,8,12,'hand',1);add(70,32,8,12,'one');add(22,21,6,9,'hair');
add(72,56,8,8,'blue');add(18,66,7,7,'clear');add(32,45,1,1,'speck');
add(70,86,12,10,'falseFace');
const img={w,h,data};
S.merge(img,base,bump,{a:q,b:q},A,B,heads,doubt);
S.clean(bump,base,w,h);
const strength=(x,y)=>bump[2*at(x,y)];
for(const xy of [[19,46],[24,59],[44,84]])assert(strength(...xy)>200);
assert.equal(bump[2*at(44,84)+1],0);
assert.equal(bump[2*at(19,46)+1],255);
for(const xy of [[40,39],[71,39],[25,28],[75,60],[19,69],[32,45],[73,88]])assert.equal(strength(...xy),0);
assert.equal(doubt[at(71,39)],1);
const blank=bump.slice().fill(0);
S.merge(img,base.slice().fill(0),blank,{a:q,b:q},A,B,heads,doubt);
assert.equal(blank.some(Boolean),false);
const face=new Uint8Array(n),body=face.slice(),added=face.slice();
for(let i=0;i<n;i++){
 added[i]=bump[2*i];
 face[i]=Math.max(base[4*i],bump[2*i+1]?added[i]:0);
 body[i]=bump[2*i+1]?0:added[i]
}
const pts=Array.from({length:478},()=>({x:.50,y:.48}));
pts[234]={x:.27,y:.48};pts[454]={x:.73,y:.48};pts[152]={x:.50,y:.73};
const shift=(dx,dy)=>pts.map(p=>({x:p.x+dx,y:p.y+dy}));
const nearby=shift(.24,0),duplicate=shift(-.01,-.047);
const unique=S.uniqueFaces([duplicate,pts,nearby],[S.head(pts,w,h)],w,h);
assert.equal(unique.length,2);assert.equal(unique[0],pts);assert.equal(unique[1],nearby);
const distinct=shift(0,0);distinct[13]={x:.63,y:.48};
assert.equal(S.uniqueFaces([pts,distinct],[],w,h).length,2);
Object.assign(img,{face,body,added,doubt});
img.spots=S.spots(img,[pts]);
assert(img.spots.some(c=>c.name.includes('耳周')&&c.kind==='add'));
assert(img.spots.some(c=>c.kind==='review'));
const profiles=S.profiles(img);
assert.deepEqual(profiles.map(x=>x.k).sort(),[0,1]);
assert.equal(J.coverage(J.FULL,profiles),1);
const highOnly=[70,85,100,100];
assert.equal(J.coverage(highOnly,profiles),0);
const full=[{range:J.FULL,p:[1]}];
assert.deepEqual(S.report(img,full).map(e=>e.why),['review']);
assert(full[0].earTip.includes('耳朵'));
assert.equal(S.report(img,[{range:highOnly,p:[1]}]).filter(e=>e.why==='weak').length,2);
assert.equal(S.report(img,[{range:highOnly,p:[0]}]).filter(e=>e.why==='weak').length,0);
// Manual erasure is respected and removes the correction from the sampled profile.
face.fill(0);
assert.deepEqual(S.profiles(img).map(x=>x.k),[1]);
assert(!S.report(img,[{range:J.FULL,p:[1]}]).some(e=>e.why==='weak'));
// Foreground obstruction crossing a shoulder. The weak tail and corroborated
// hair must fade, but an isolated finger and a detached ear keep their own cores.
for(const mirror of [false,true]){
 const raw=new Uint8ClampedArray(n*4),local=new Uint8Array(n*2),hair=new Uint8Array(n*2),support=new Uint8Array(n);
 const map=(x,y)=>at(mirror?w-x-1:x,y);
 for(let y=20;y<75;y++)for(let x=20;x<43;x++){
  let i=map(x,y);raw[4*i+1]=y<36?232:y<47?124:177;
  support[i]=y<47?197:61
 }
 for(let y=60;y<80;y++)for(let x=75;x<83;x++){
  let i=map(x,y);raw[4*i+1]=75;local[2*i]=211;support[i]=195
 }
 const ear=map(65,33),bang=map(69,22),conflict=map(66,23);
 raw[4*ear]=32;local[2*ear]=217;local[2*ear+1]=255;
 for(const i of [bang,conflict]){raw[4*i]=117;hair[2*i]=222}
 hair[2*conflict+1]=211;
 S.guardEdges(raw,local,hair,w,h,support);
 assert.equal(raw[4*map(30,27)+1],232);
 assert.equal(raw[4*map(32,36)+1],124);
 assert.equal(raw[4*map(30,70)+1],0);
 assert.equal(local[2*map(77,74)],211);
 assert.equal(local[2*ear],217);assert(raw[4*bang]<18);assert.equal(raw[4*conflict],117);
}
{
 const raw=new Uint8ClampedArray(n*4),local=new Uint8Array(n*2);
 const support=new Uint8Array(n),reject=new Uint8Array(n);
 const edge=at(31,79),tip=at(71,79),side=at(29,32);
 for(const k of [edge,tip,side]){
  raw[4*k+1]=98;local[2*k]=207;support[k]=172;reject[k]=175;
 }
 support[tip]=236;
 local[2*side+1]=236;raw[4*side]=98;raw[4*side+1]=0;support[side]=0;
 S.guardEdges(raw,local,null,w,h,support,reject);
 assert(local[2*edge]<50);
 assert.equal(local[2*tip],207);
 assert.equal(local[2*side],207)
}
console.log('Local face & body consensus, exclusions, brightness and edit tests passed');
