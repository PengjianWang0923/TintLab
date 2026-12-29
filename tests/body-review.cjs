'use strict';
// Model-independent tests for the extra body pass. No real photo is stored.
const assert=require('node:assert/strict');
const R=require('../src/body-review.js'),S=require('../src/scene.js');
const w=200,h=280,n=w*h;
const idx=(x,y)=>x+y*w;
const base=new Uint8Array(n*4),bump=new Uint8Array(n*2),raw=new Uint8Array(n);
const data=new Uint8Array(n*4),review=new Uint8Array(n);
const fields=Array.from({length:5},()=>new Uint8Array(n));
const block=(x,y,W,H,fn)=>{for(let j=y;j<y+H;j++)for(let i=x;i<x+W;i++)fn(idx(i,j))};
const fill=(r,g,b,p,alpha=255)=>i=>{
 data.set([r,g,b,alpha],4*i);
 raw[i]=p[0];fields.forEach((a,k)=>a[i]=p[k+1])
};
const strong=[154,204,196,216,214,211],nulls=[3,5,4,6,4,5];
block(0,0,w,h,fill(67,97,92,nulls));
block(76,18,46,57,i=>{base[4*i]=230});
block(14,96,22,127,i=>{base[i*4+1]=217;raw[i]=212});
block(14,223,22,28,fill(124,93,61,[94,112,105,194,181,188]));
block(87,233,30,47,fill(81,53,35,[6,4,4,227,157,12]));
block(137,100,30,55,fill(238,221,199,strong));
block(141,120,21,12,fill(20,19,17,nulls));
block(50,124,24,24,fill(168,116,77,[8,9,12,223,8,7]));
block(123,42,36,30,fill(202,119,83,strong));
block(123,42,36,30,i=>base[4*i+2]=204);
block(53,207,18,16,fill(253,202,147,strong,0));
block(0,161,8,19,fill(105,65,54,[15,1,3,223,168,4]));
block(108,104,16,26,fill(191,133,115,nulls));
block(185,164,9,9,fill(235,235,235,[5,5,4,222,128,4]));
block(190,189,2,2,fill(175,133,93,strong));
const before=base.slice();
R.combine({w,h,data},base,bump,review,raw,fields,[{x:100,y:50,d:46}]);
assert.deepEqual(base,before);
for(const [x,y] of [[21,234],[91,256],[94,279],[150,110],[1,167]]){
 const i=idx(x,y);assert(bump[2*i]>176,'missed '+x+' '+y);assert.equal(bump[2*i+1],0)
}
for(const [x,y] of [[150,124],[63,129],[150,57],[60,213],[111,118],[189,168],[191,190],[81,42]]){
 assert.equal(bump[2*idx(x,y)],0,'leak '+x+' '+y)
}
const empty=new Uint8Array(n*2);
R.combine({w,h,data},base,empty,review,new Uint8Array(n),fields.map(()=>new Uint8Array(n)),[]);
assert(!empty.some(Boolean));
for(const list of [[],[{x:0,y:38,d:19}],[{x:w,y:0,d:38}],[{x:40,y:33,d:54},{x:159,y:48,d:50}]]){
 const views=R.views(w,h,list,[]);
 assert(views.length>=2&&views.some(q=>q.w===w&&q.h===h));
 for(const q of views)assert(q.x>=0&&q.y>=0&&q.w>1&&q.h>1&&q.x+q.w<=w&&q.y+q.h<=h)
}
const img={face:Uint8Array.of(0,120),body:Uint8Array.of(255,135),data:Uint8ClampedArray.of(255,254,253,255,123,114,99,255)};
const protection=S.protectSpeculars(img);
assert.equal(img.body[0],255);assert(protection.body[0]<=32);assert.equal(protection.body[1],135);assert.equal(protection.face[1],120);
console.log('PASS · hand and limb consensus, edge, foreground/hair/alpha veto, detached highlights, specular protection')
