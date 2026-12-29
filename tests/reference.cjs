// Reference regressions. Procedural colour ramps only, no third-party photos.
'use strict';
const assert=require('node:assert/strict'),T=require('../src/core.js'),P=require('../src/engine.js'),J=require('../src/joint.js'),Style=require('../src/appearance.js');
function fixture(face=0,body=0,cast=[0,0,0]){
 const w=248,h=192,data=new Uint8ClampedArray(w*h*4),f=new Uint8Array(w*h),b=f.slice();
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,isFace=x<w/2,shade=(isFace?face:body)+Math.floor(y*63/h)+Math.round(Math.sin(x*.12)*3);
  const base=isFace?[138,99,82]:[159,115,93];
  data.set([...base.map((v,j)=>v+shade+cast[j]),255],4*i);
  (isFace?f:b)[i]=255
 }
 return T.collect({w,h,data,face:f,body:b})
}
const src=fixture(),dark=fixture(-48,-50,[14,-6,-6]),opp=fixture(-45,16),light=fixture(21,19,[-10,1,7]);
const all=arr=>arr.every(v=>v===0);
function check(ref,opt={}){
 const args=P.prepare(src,ref,opt),rs=P.choose(args);
 assert(args.data.every(d=>d.train.concat(d.val,d.test).every(row=>row.t[0]===row.v[0])));
 const changes=[];
 for(const d of args.data){
  const r=rs.length===1?rs[0]:rs[d.k];
  assert(Style.safe(r.p,r.range,[d],J.weight));assert(r.protectedLight);
  assert(r.after<=r.before+.09,'guard should not make the result worse');
  const op=T.formula(r.p);
  const l=d.test.map(s=>T.lab(...P.predicted({...s,alpha:s.alpha*J.weight(s.y,r.range)},op))[0]-s.v[0]);
  assert(l.every(v=>Math.abs(v)<1.2),'unexpected brightness excursion');
  changes.push(T.median(l))
 }
 assert(changes.every(x=>Math.abs(x)<.36));
 console.log('holdout median L* shifts',changes.map(v=>v.toFixed(3)),rs.map(r=>r.count));return rs
}
const q=check(dark);
assert(q.some(r=>!all(r.p)&&r.after<r.before-.15),'colour must still move');
check(light,{detail:true,scope:'dual'});
check(opp,{rangeMode:'force'});
check(dark,{scope:'all',channel:'g'});
check(light,{scope:'dual',pins:{0:[0,0,50,68]}});
assert(check(src).every(r=>all(r.p)));
assert(check(dark,{power:0}).every(r=>all(r.p)));
assert(!Style.safe([-45,...T.ZERO().slice(1)],J.FULL,P.prepare(src,dark).data,J.weight));
assert.equal(Style.offset(src,opp,{follow:100}),0);
assert.equal(Style.offset(src,dark,{follow:100}),-4);
assert.equal(Style.offset(src,light,{follow:100}),4);
assert.equal(Style.offset(src,light,{follow:100,lockL:true}),0);
const filled=P.prepare(src,dark,{faceLift:2,scope:'auto'});
assert(!filled.data[0].lock&&filled.data[1].lock);
assert(filled.data[0].train.every(s=>s.t[0]>s.v[0]));
assert(filled.data[1].train.every(s=>s.t[0]===s.v[0]));
const dual=P.choose(filled);assert.equal(dual.length,2);
const op=T.formula(dual[0].p);assert(T.median(dual[0].train.map(s=>T.lab(...P.predicted(s,op))[0]-s.v[0]))>1);
console.log('Reference lightness tests passed');
