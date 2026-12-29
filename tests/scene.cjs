// No portraits required. Test mixed lightness bands, lip sampling and fallbacks.
'use strict';
const assert=require('node:assert/strict');
const T=require('../src/core.js'),P=require('../src/engine.js'),S=require('../src/scene.js');
function image(yellow=true,background=true){
 const w=240,h=220,m=()=>new Uint8Array(w*h);
 const img={w,h,data:new Uint8ClampedArray(w*h*4),face:m(),body:m(),rim:m(),lip:m(),lipRim:m()};
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,inside=x>65&&x<175&&y>45&&y<185,mouth=x>104&&x<136&&y>118&&y<140;
  if(mouth)img.lip[i]=255;
  else if(inside)img.face[i]=255;
  const bg=[[54,51,27],[127,123,40],[205,205,100],[228,231,166]][Math.floor(x/18)%4];
  const skin=yellow?[184,150,72]:[191,141,116];
  const v=mouth?[144,87,51]:inside?skin.map(t=>t+Math.round((y-110)/4)):background?bg:bg.map(()=>bg[1]);
  img.data.set([...v,255],4*i);
 }
 img.stats=T.collect(img);
 return img
}
const o={castMode:'auto',retain:60,pairLips:true,power:100,light:0,rose:12,warm:0};
const a=image(),pos=130*a.w+120,original=a.face.slice(),st=S.prep(a,o);
assert(st.cast?.active && st.cast.lip && st.lips.length);
assert.equal(S.base(a).face[pos],255);
assert.deepEqual(a.face,original);
const s=st.set[0].tr[5];
assert.deepEqual(S.target(s,55,o,{...st.cast,keep:1}),s.v);
assert.deepEqual(S.target(s,55,{...o,power:0},st.cast),s.v);
assert(P.solve(st,null,o).some(r=>r.p.some(Boolean)));
assert(P.solve(st,null,{...o,power:0}).every(r=>r.p.every(n=>n===0)));
const noLip=S.prep(a,{...o,pairLips:false});
assert(!noLip.cast.lip && !noLip.lips.length);
assert.equal(S.base(a).face[pos],0);
assert.equal(S.prep(a,{...o,castMode:'off'}),a.stats);
assert.equal(S.base(a),a);
assert.equal(S.prep(a,{...o,castMode:'keep'},true),a.stats);
const warm=image(false),neutral=image(true,false);
assert.equal(S.prep(warm,o),warm.stats);
assert.equal(S.prep(neutral,o),neutral.stats);
assert(S.prep(neutral,{...o,castMode:'keep'}).cast);
a.lip.fill(0);assert(!S.prep(a,o).cast.lip);
console.log('Scene detection, lip masks, solver and compatibility checks passed');
