'use strict';
// No models or personal photos required. The missing strip starts with zero
// automatic alpha, so a brush that only restores erased areas fails this test.
const assert=require('node:assert/strict'),P=require('../src/smart-brush.js');
function fixture(rgb=[177,126,101],faceRegion=false){
 const w=177,h=99,n=w*h,im={w,h,data:new Uint8ClampedArray(n*4),history:[],face:new Uint8Array(n),body:new Uint8Array(n),lip:new Uint8Array(n)};
 const pair=new Uint8Array(n*4),cloth={w,h,map:new Uint8Array(n)},second=new Uint8Array(n);
 const holes={alpha:new Uint8Array(n)},details={edge:new Uint8Array(n),skip:new Uint8Array(n)};
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,j=i*4,skin=x>=12&&x<83;
  im.data.set([...(x<103||x>=126?rgb:[74,97,117]),255],j);
  pair[j+3]=255;
  if(skin){
   const f=faceRegion?0:1;
   if(x<73)(faceRegion?im.face:im.body)[i]=255;
   pair[j+f]=x<73?241:105;
   second[i]=x<73?245:137
  }else if(x>=83&&x<=102){
   // Clothing matching the exact RGB of the skin. A colour-only pen leaks.
   cloth.map[i]=239;pair[j+1]=33;second[i]=57
  }else if(x>126){
   // Spurious model votes on a disconnected, identical-colour object.
   pair[j+1]=163;second[i]=173
  }
  if(y===50&&x===77){holes.alpha[i]=255;im.lip[i]=217}
  if(y===50&&x===78)pair[j+2]=190;
  if(y===50&&x===79)details.skip[i]=1;
  if(y===50&&x===80)im.data[j+3]=0;
  if(y===50&&x===81)details.edge[i]=250
 }
 im.baseF=im.face.slice();im.baseB=im.body.slice();im.baseLip=im.lip.slice();
 im.pen=P.guide(im,im.face,im.body,pair,second,holes,details,cloth);
 im.at=(x,y)=>y*w+x;
 return im
}
function tx(s,mode,area=-1,from=[40,50],to=[147,50],r=16){
 const b=P.start(s,mode,area,r);P.line(s,b,...from,...to);return P.commit(s,b)
}
const copy=s=>[s.face.slice(),s.body.slice(),s.lip.slice()];
for(const color of [[183,127,104],[97,65,41],[157,181,170],[195,157,67],[235,204,186],[85,70,142]]){
 for(const isFace of [false,true]){
  const s=fixture(color,isFace),at=s.at,group=isFace?s.face:s.body,base=copy(s);
  assert.equal(group[at(75,45)],0);
  assert(tx(s,'paint'));
  assert(group[at(75,45)]>160,'missed skin must be recoverable');
  for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){
   const i=at(x,y);
   assert(s.body[i]+s.face[i]<=255);
   if(x>=83||Math.abs(y+.5-50)>=16||x<24){
    assert.equal(s.body[i],base[1][i]);assert.equal(s.face[i],base[0][i])
   }
  }
  for(const x of [77,78,79,80,81])assert.equal(group[at(x,50)],0,'features, hair and transparency');
  assert.equal(s.lip[at(77,50)],217);
  const got=copy(s);assert(!tx(s,'paint'));assert.deepEqual(copy(s),got);
  assert(P.step(s));assert.deepEqual(copy(s),base);assert(!P.step(s));
  // No-op on empty or protected background must preserve the redo branch.
  assert(!tx(s,'paint',-1,[150,46],[150,60],7));
  assert(P.step(s,true));assert.deepEqual(copy(s),got);assert(!P.step(s,true));
  assert(tx(s,'plainPaint',0));assert.equal(s.face[at(114,50)],255);assert.equal(s.lip[at(77,50)],0);
  const plain=copy(s);assert(P.restore(s));assert.deepEqual(copy(s),base);
  assert(P.step(s));assert.deepEqual(copy(s),plain);
  assert(tx(s,'erase'));assert.equal(s.face[at(114,50)],0);assert(!P.step(s,true));
  assert(tx(s,'paint'));assert.equal(group[at(52,48)],255);
  assert.equal(s.face[at(114,50)]+s.body[at(114,50)],0);
  const before=copy(s),stroke=P.start(s,'plainPaint',1,22);
  P.line(s,stroke,15,5,189,89);P.line(s,stroke,177,98,138,33);P.cancel(s,stroke);
  assert.deepEqual(copy(s),before,'cancelled path must roll back all tiles');
  P.restore(s);assert(tx(s,'paint',isFace?1:0));assert.equal(group[at(48,48)],255);
  assert((isFace?s.body:s.face)[at(75,45)]>160,'explicit assignment only affects additions')
 }
}
const s=fixture();s.pen=null;assert.equal(tx(s,'paint'),false);assert(tx(s,'plainPaint',1));
for(let i=0;i<44;i++)tx(s,i%2?'plainPaint':'erase',0,[84,50],[84,50],9);
assert.equal(s.history.length,30);
console.log('PASS · smart brush, unknown skin, same-colour sleeve, protected detail, disconnected object, footprint, manual fallback, undo and redo');
