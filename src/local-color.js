/* TintLab 4 — local chromatic adaptation.
 * Separate colour evidence from the optimization of the broad skin layer.
 * A signed 2-D field in D50 Lab is evaluated under the FINAL skin matte.
 * No replacement pixels or spatial filtering of image texture.
 */
const LocalColor=(()=>{
'use strict';
const T=typeof module!=='undefined'&&module.exports?require('./core.js'):Tone;
const {clip,smooth,mix,lab,median}=T;
const len=Math.hypot,rad=Math.PI/180,scale=6;
const hue=(a,b)=>(Math.atan2(b,a)/rad+360)%360;
const names=['红','橙红','橙','金黄','黄','黄绿','绿','青绿','青','青蓝','蓝','蓝紫','紫','紫红','品红','玫红'];
function label(x,y){
 // Names are for the UI only. The correction uses the continuous vector.
 const h=hue(x,y);
 const cuts=[12,34,59,78,101,128,153,179,208,237,264,286,307,324,340,353];
 const j=cuts.findIndex(v=>h<v);return names[j<0?0:j]
}
const norm=L=>Math.max(.44,(.73+.27*smooth(8,44,L))*(1-.61*smooth(67,98,L)));
const fade=L=>smooth(7,31,L)*(1-smooth(73,97,L));
const medianOf=(rows,key)=>median(rows.map(v=>v[key]));
const signed=(a,b)=>Math.atan2(b,a)/rad;
function natural(a,b){
 const c=len(a,b),h=signed(a,b);
 // A wide envelope, especially in the normal red/yellow variation of skin.
 return a>=2.1&&b>=2.4&&h>14&&h<77&&c>6&&c<34+5*smooth(25,44,h)*(1-smooth(55,71,h))
}
function reference(cells,env){
 const plausible=cells.filter(c=>natural(c.a,c.b));
 const balanced=plausible.filter(c=>c.a<=23&&c.b<=25&&c.a>4&&c.b>4);
 const n=cells.length,ratio=plausible.length/n;
 const ref=balanced.length>=Math.max(5,n*.11)?balanced:plausible;
 const pa=medianOf(cells,'a'),pb=medianOf(cells,'b');
 const reliable=ref.length>=Math.max(6,n*.115);
 // On a heavily tinted frame take the prevailing grade as the starting
 // point. Only differences from that light should get a second pass.
 const scene=env&&len(pa,pb)>3;
 const source=scene?cells:reliable?ref:[];
 const defaultA=12.8,defaultB=14.8;
 const ma=source.length?medianOf(source,'a'):defaultA,mb=source.length?medianOf(source,'b'):defaultB;
 const jitter=median(cells.map(c=>len(c.a-pa,c.b-pb)));
 const tones=[];
 for(let t=0;t<10;t++){
  const rows=source.filter(c=>Math.abs(c.l-5-t*10)<13);
  let a=ma,b=mb;
  if(rows.length>=5){
   const w=clip(rows.length/22)*.72;
   a+=w*clip(medianOf(rows,'a')-ma,-3.6,3.6);
   b+=w*clip(medianOf(rows,'b')-mb,-4,4)
  }
  tones.push({a,b})
 }
 const d=len(pa-defaultA,pb-defaultB);
 const most=cells.filter(c=>(c.a-defaultA)*(pa-defaultA)+(c.b-defaultB)*(pb-defaultB)>.63*d*len(c.a-defaultA,c.b-defaultB));
 const shared=!scene&&ratio<.25&&d>11.8&&most.length>=.66*n&&!natural(pa,pb);
 return {scene,ratio,jitter,reliable,ma,mb,pa,pb,tones,shared,trust:ratio>.63&&jitter<7.8}
}
function target(L,g){
 const q=clip(L/10-.5,0,9),j=Math.floor(q),k=Math.min(9,j+1);
 return [mix(g.tones[j].a,g.tones[k].a,q-j),mix(g.tones[j].b,g.tones[k].b,q-j)]
}
function evidence(c,r){
 const [a,b]=target(c.l,r),x=c.a-a,y=c.b-b,n=len(x,y);
 const C=len(c.a,c.b),h=signed(c.a,c.b);
 const believable=natural(c.a,c.b),warm=c.a>0&&c.b>0&&h>13&&h<75;
 // Tolerate skin variation, blush, warm ears and lower chroma in shadows.
 let threshold=warm?11.7:8.2;
 if(c.a>a+4&&Math.abs(y)<9)threshold+=3.4;
 if(r.scene)threshold=Math.max(11,threshold);
 if(!r.reliable&&!r.shared&&!r.scene)threshold+=2.4;
 const contrast=r.reliable&&r.ratio>.52&&n>14.4&&r.jitter<7;
 if(believable&&C<33&&!contrast&&Math.abs(x)<15&&Math.abs(y)<15)return null;
 if(!r.scene&&believable&&n<19&&!contrast)return null;
 if(!r.scene&&warm&&C<31&&c.a>4&&c.b>5&&!contrast)return null;
 if(!r.scene&&C<5.8&&c.a>-.6&&c.b>-.6&&!contrast)return null;
 if(contrast)threshold=Math.min(11.3,threshold);
 if(n<=threshold||n>88)return null;
 const confidence=smooth(threshold,threshold+(warm?9:7),n)*smooth(9,28,c.l)*(1-smooth(77,95,c.l));
 const amt=confidence*Math.min(r.scene?11:18,(n-(warm?6.8:3.1))*(r.scene?.45:.73))*(r.shared&&warm?.78:1);
 return {x,y,n,a,b,amt,confidence}
}
function regionBoxes(img){
 const d=img.details?.persons;
 return d?.length?d:img.faceRect?[img.faceRect]:[]
}
function analyze(img,info={}){
 const {w,h,data,face,body}=img,sz=w*h;
 if(!w||!h||!data||!face||!body||img.stats?.mono)return null;
 const persons=regionBoxes(img),hasMany=persons.length>1;
 const D=clip(Math.round((persons[0]?.size||Math.min(w,h)*.57)/31),5,Math.max(6,Math.floor(Math.max(w,h)/36)));
 const step=Math.max(1,Math.round(D/6)),nx=Math.ceil(w/D),ny=Math.ceil(h/D);
 const cells=new Map(),sets=new Map();
 const ID=(x,y,k)=>x+nx*(y+ny*k);
 function owner(x,y){
  if(!hasMany)return 0;
  let dist=Infinity,id=0;
  for(let j=0;j<persons.length;j++){
   const q=persons[j],d=((x-q.x)**2+(y-q.y)**2)/(q.size*q.size);
   if(d<dist){dist=d;id=j}
  }
  return id
 }
 for(let y=step>>1;y<h;y+=step)for(let x=step>>1;x<w;x+=step){
  const i=x+y*w,j=i*4,k=face[i]>=body[i]?0:1,m=k?body:face;
  if(m[i]<145||data[j+3]<215||img.details?.skip?.[i]||img.lip?.[i]>50)continue;
  if(Math.max(data[j],data[j+1],data[j+2])>251)continue;
  const [l,a,b]=lab(data[j]/255,data[j+1]/255,data[j+2]/255),s=norm(l);
  if(l<13||l>92||len(a,b)>78)continue;
  const u=Math.floor(x/D),v=Math.floor(y/D),z=k?1:2*owner(x,y),id=ID(u,v,z);
  let c=cells.get(id);
  if(!c){c={u,v,z,k,x:(u+.5)*D,y:(v+.5)*D,L:[],A:[],B:[]};cells.set(id,c)}
  c.L.push(l);c.A.push(a/s);c.B.push(b/s)
 }
 for(const [id,c] of cells){
  const n=c.L.length;
  if(n<Math.max(5,.19*(D/step)**2)){cells.delete(id);continue}
  c.l=median(c.L);c.a=median(c.A);c.b=median(c.B);c.n=n;
  c.scatter=median(c.A.map((a,i)=>len(a-c.a,c.B[i]-c.b)));
  delete c.L;delete c.A;delete c.B;
  if(c.scatter>10){cells.delete(id);continue}
  if(!sets.has(c.z))sets.set(c.z,[]);
  sets.get(c.z).push(c)
 }
 let good=0,seen=0,sites=0,main=null,zoneList=[];
 const near=(c,dx,dy)=>{
  const x=c.u+dx,y=c.v+dy;
  return x>=0&&x<nx&&y>=0&&y<ny?cells.get(ID(x,y,c.z)):null
 };
 for(const [z,list] of sets){
  if(list.length<8)continue;
  const r=reference(list,info.active);
  if(!main||z===0)main=r;
  zoneList.push({k:z,n:list.length,ratio:r.ratio,shared:r.shared,a:r.pa,b:r.pb});
  seen+=list.length;if(r.trust)good+=list.length;
  for(const c of list){c.ref=r;c.e=evidence(c,r)}
  for(const c of list){
   const e=c.e;if(!e||e.amt<.45)continue;
   let hits=0,nearby=0,adj=0,sum=0;
   for(let v=-2;v<=2;v++)for(let u=-2;u<=2;u++){
    if((!u&&!v)||u*u+v*v>5)continue;
    const q=near(c,u,v);if(!q)continue;nearby++;
    if(!q.e||q.e.amt<.3)continue;
    const agree=(e.x*q.e.x+e.y*q.e.y)/(e.n*q.e.n);
    if(agree<.80)continue;
    hits++;sum+=agree;if(Math.abs(u)+Math.abs(v)<=1)adj++
   }
   if(hits<3||adj<1||hits<nearby*.21||sum/hits<.87)continue;
   const conf=smooth(.16,.61,hits/nearby)*smooth(1.9,5.3,hits)*(1-.76*smooth(4.4,10,c.scatter));
   c.gain=e.amt*conf;
   if(c.gain<.65){c.gain=0;continue}
   sites++
  }
 }
 if(!seen)return null;
 const safe=good>=.77*seen&&seen>=14;
 const cache={safe,zoneList,main,sites,seen,D,w,h,groups:[],n:0};
 if(sites<Math.max(3,Math.min(8,.004*seen)))return cache;
 // Adjacent cells must agree on the direction. Unsupported isolated pixels
 // (freckles, lashes, makeup accents) never seed a correction.
 const seeds=[];
 for(const c of cells.values()){
  if(!c.gain||c.touched)continue;
  const region=[],stack=[c];c.touched=true;
  while(stack.length){
   const a=stack.pop();region.push(a);
   for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
    const q=near(a,u,v);if(!q?.gain||q.touched)continue;
    const dot=(c.e.x*q.e.x+c.e.y*q.e.y)/(q.e.n*c.e.n);
    if(dot<.77)continue;
    q.touched=true;stack.push(q)
   }
  }
  const mass=region.reduce((n,q)=>n+q.gain,0);
  if(region.length<4||mass<16||mass<(c.ref.scene?.13:.034)*sets.get(c.z).length)continue;
  const mean=k=>region.reduce((n,q)=>n+q.gain*k(q),0)/mass;
  const dx=mean(q=>q.e.x),dy=mean(q=>q.e.y),d=len(dx,dy);
  const g={id:seeds.length+1,z:c.z,x:mean(q=>q.x),y:mean(q=>q.y),u:dx/d,v:dy/d,label:label(dx,dy),mass,shared:c.ref.shared};
  for(const a of region)a.seed=g;
  seeds.push(g)
 }
 if(!seeds.length)return cache;

 // Smooth the *correction* on a compact grid, never the RGB. In the gaps
 // between brow hairs, sample supporting skin beyond the exclusion band.
 const X=new Int8Array(sz),Y=new Int8Array(sz),region=new Uint16Array(sz);
 const grids=new Map();
 for(const [z,list] of sets){
  const nodes=new Array(nx*ny);
  for(const c of list)if(c.seed){
   for(let v=-2;v<=2;v++)for(let u=-2;u<=2;u++){
    const x=c.u+u,y=c.v+v;if(x<0||y<0||x>=nx||y>=ny)continue;
    const q=near(c,u,v),d=u*u+v*v;
    if(q?.seed&&q.seed!==c.seed)continue;
    const wt=Math.exp(-.56*d);
    const m=nodes[y*nx+x]??(nodes[y*nx+x]={sx:0,sy:0,n:0,w:0,seed:null});
    m.sx+=wt*c.e.x/c.e.n*c.gain;m.sy+=wt*c.e.y/c.e.n*c.gain;m.n+=wt;
    if(wt*c.gain>m.w){m.w=wt*c.gain;m.seed=c.seed}
   }
  }
  for(let i=0;i<nodes.length;i++){
   const m=nodes[i];if(!m)continue;
   const u=i%nx,v=Math.floor(i/nx),q=cells.get(ID(u,v,z));
   const denom=Math.max(m.n,q&&!q.seed?2.8:.36);
   m.sx/=denom;m.sy/=denom
  }
  grids.set(z,nodes)
 }
 const groupStats=seeds.map(()=>({n:0,samples:[],s:0,x:0,y:0,lo:w,hi:0,top:h,bot:0}));
 const sampleStep=Math.max(1,Math.round(D/4));
 const first=grids.get(0),second=grids.get(1);
 for(let y=0;y<h;y++){
  const ty=clip((y+.5)/D-.5,0,ny-1),v=Math.floor(ty),bottom=Math.min(ny-1,v+1),fy=ty-v;
  for(let x=0;x<w;x++){
   const i=y*w+x,j=i*4,bodyPart=face[i]<body[i];
   if((face[i]+body[i])<4||data[j+3]<70||img.lip?.[i]>228)continue;
   const G=bodyPart?second:hasMany?grids.get(2*owner(x,y)):first;if(!G)continue;
   const tx=clip((x+.5)/D-.5,0,nx-1),u=Math.floor(tx),right=Math.min(nx-1,u+1),fx=tx-u;
   const a=G[v*nx+u],b=G[v*nx+right],c=G[bottom*nx+u],d=G[bottom*nx+right];
   const seed=((fy<.5?fx<.5?a:b:fx<.5?c:d)||a||b||c||d)?.seed;if(!seed)continue;
   const dx=mix(mix(a?.sx||0,b?.sx||0,fx),mix(c?.sx||0,d?.sx||0,fx),fy);
   const dy=mix(mix(a?.sy||0,b?.sy||0,fx),mix(c?.sy||0,d?.sy||0,fx),fy);
   const amt=len(dx,dy);if(amt<.4)continue;
   const R=data[j]/255,G0=data[j+1]/255,B=data[j+2]/255;
   const [L,A,B0]=lab(R,G0,B),f=norm(L);
   if(L<8||L>94)continue;
   const ref=sets.get(seed.z)[0].ref,goal=target(L,ref);
   const da=A/f-goal[0],db=B0/f-goal[1],dist=len(da,db);
   const proj=(da*dx+db*dy)/amt,align=proj/(dist||.001);
   const hair=img.details?.edge?.[i]/255||0;
   const neutral=smooth(1.6,8.3,len(A,B0));
   const tint=(A*dx+B0*dy)/amt;
   // Fade over the actual skin colour boundary. Strongly different noise
   // and oriented lens flashes cannot inherit a neighbour's correction.
   const key=smooth(.45,.91,align)*smooth(4.6,13.4,proj);
   const material=mix(1,Math.max(neutral,smooth(.2,5,tint)),hair*.85*(1-smooth(26,53,L)));
   const spec=1-smooth(.975,1,Math.max(R,G0,B));
   const strength=fade(L)*material*spec*key*(1-smooth(85,230,img.lip?.[i]||0));
   let amount=Math.min(amt*f,.81*Math.max(0,(proj-2.8)*f),18)*strength;
   if(amount<.28)continue;
   X[i]=Math.round(-scale*dx/amt*amount);Y[i]=Math.round(-scale*dy/amt*amount);
   region[i]=seed.id;
   const acc=groupStats[seed.id-1];
   const m=(face[i]+body[i])/255;
   if(amount*m<.42)continue;
   cache.n++;acc.n++;acc.x+=x;acc.y+=y;acc.s+=amount*m;
   acc.lo=Math.min(acc.lo,x);acc.hi=Math.max(acc.hi,x);acc.top=Math.min(acc.top,y);acc.bot=Math.max(acc.bot,y);
   if(x%sampleStep===0&&y%sampleStep===0&&m>.55)acc.samples.push([i,amount*m])
  }
 }
 const groups=[];
 for(const seed of seeds){
  const acc=groupStats[seed.id-1];
  if(acc.n<Math.max(14,.82*D*D)||acc.s<4.0*D*D||acc.samples.length<4)continue;
  const q=persons[seed.z/2]||img.faceRect;
  const x=acc.x/acc.n,y=acc.y/acc.n;
  const width=acc.hi-acc.lo,height=acc.bot-acc.top;
  const cx=q?.x||w/2,cy=q?.y||h/2,side=q?.size||Math.min(w,h);
  const wide=width>side*.45&&height>side*.4;
  const left=x<cx-.072*side,right=x>cx+.072*side;
  const prefix=hasMany&&seed.z!==1?'人物 '+(seed.z/2+1)+' · ':'';
  const neck=seed.z===1&&q&&Math.abs(cx-x)<side*.29&&y>cy+.2*side&&y<cy+.61*side&&height<side*.47&&width<side*.65;
  const zone=prefix+(neck?'下颌与颈部':seed.z===1?(x<w*.39?'画面左侧':'')+(x>w*.61?'画面右侧':'')+'身体皮肤':wide?'面部':(left?'画面左侧':right?'画面右侧':'')+(y<cy-.17*side?'额头':y>cy+.19*side?'下颌':'脸颊'));
  const values=acc.samples.sort((p,q)=>p[1]-q[1]),peak=values[Math.floor(.90*values.length)][1];
  const samples=Array.from({length:Math.min(36,values.length)},(_,k)=>values[Math.floor(values.length*(.58+.35*k/Math.min(36,values.length)))][0]);
  const g={...seed,zone,x,y,width,height,size:Math.min(Math.max(w,h),Math.max(width,height)*1.42+2*D),amount:peak,n:acc.n,box:[acc.lo,acc.top,acc.hi,acc.bot],samples};
  groups.push(g)
 }
 if(!groups.length)return {...cache,n:0};
 const ids=new Set(groups.map(g=>g.id));
 if(ids.size!==seeds.length)for(let i=0;i<sz;i++)if(region[i]&&!ids.has(region[i]))X[i]=Y[i]=region[i]=0;
 groups.sort((a,b)=>b.n*b.amount-a.n*a.amount);
 return {...cache,X,Y,region,groups,n:groups.reduce((n,g)=>n+g.n,0)}
}
// An explicit identity path is preferable to inventing an adjustment when
// no local correction is warranted. User-chosen styles and references win.
function prepare(img,st,o,ref){
 img.localMap=null;
 if(ref||img.stats.mono||o.spatial===undefined)return st;
 const info=img.sceneInfo;
 if(img.localStats!==img.stats){
  img.localStats=img.stats;img.localEvidence=analyze(img,info);img.zoneStrength={}
 }
 const field=img.localEvidence;
 if(!field)return st;
 const auto=o.style===0&&o.light===0&&o.rose===12&&o.warm===0&&o.protect!==false&&!st.cast;
 const safe=auto&&o.channel==='none'&&o.castMode!=='off'&&(field.safe||!!field.groups.length||field.main?.shared);
 const enabled=o.spatial&&o.channel==='none'&&o.castMode!=='off';
 const keep=st.cast?clip((1-st.cast.keep)/.50):1;
 const gain=(enabled?1:0)*clip((o.spatialPower??100)*.01)*clip(o.power*.01)*keep;
 img.localMap={...field,enabled,levels:img.zoneStrength,guard:safe,gain,edge:clip((o.edgeStrength??100)*.01),edgeMask:img.details?.edge,active:gain>0&&field.groups.length>0};
 // Paired grade handling continues to follow the scene controls. With no
 // room consensus, keep the common exposure and treat each light separately.
 if(safe)return {...st,guard:true,local:false,allowFringe:false};
 return st
}
// Reconcile per-zone strengths along their common edge. A fully muted
// patch stays at zero on its side, the neighbour eases into the boundary.
function soften(map){
 map.soft=null;
 if(map.groups.length<2)return;
 const {w,h,region}=map,R=Math.max(2,Math.round(map.D*1.35));
 const strengths={};let lo=1,hi=0;
 for(const g of map.groups){
  const f=(map.levels[g.id]??1)*(map.factors[g.id]??1);
  strengths[g.id]=f;lo=Math.min(lo,f);hi=Math.max(hi,f)
 }
 if(hi-lo<.13)return;
 const gx=Math.ceil(w/4),gy=Math.ceil(h/4),r=Math.max(1,Math.round(R/4));
 const sums=new Float32Array((gx+1)*(gy+1)),hits=new Uint32Array(sums.length);
 const stride=gx+1;
 for(let y=0;y<gy;y++){
  let s=0,n=0;
  for(let x=0;x<gx;x++){
   const i=Math.min(4*y+2,h-1)*w+Math.min(4*x+2,w-1),id=region[i];
   if(id&&strengths[id]!=null){s+=strengths[id];n++}
   const j=(y+1)*stride+x+1;sums[j]=sums[j-stride]+s;hits[j]=hits[j-stride]+n
  }
 }
 const local=new Float32Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,id=region[i],target=strengths[id];
  if(!id||!target)continue;
  const a=Math.max(0,(x>>2)-r),b=Math.min(gx,(x>>2)+r+1),c=Math.max(0,(y>>2)-r)*stride,d=Math.min(gy,(y>>2)+r+1)*stride;
  const n=hits[d+b]-hits[c+b]-hits[d+a]+hits[c+a],s=sums[d+b]-sums[c+b]-sums[d+a]+sums[c+a];
  const ratio=n?s/n:target;
  local[i]=Math.min(target,Math.max(lo,2*ratio-hi))
 }
 map.soft=local
}
function take(map,i){
 if(map.soft)return map.gain*map.soft[i]*(map.edgeMask?1-(1-map.edge)*map.edgeMask[i]/255:1)
 return map.gain*(map.levels?.[map.region[i]]??1)*(map.factors?.[map.region[i]]??1)*(map.edgeMask?1-(1-map.edge)*map.edgeMask[i]/255:1)
}
// Inverse Lab at constant Y. If any RGB channel would clip, move toward the
// source on the constant-Y line until it fits. This also protects tiny lights.
const lin=Float64Array.from({length:256},(_,n)=>{const x=n/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4});
const f=x=>x>216/24389?Math.cbrt(x):x*841/108+4/29;
const inv=x=>x>6/29?x*x*x:(x-4/29)*108/841;
const enc=x=>Math.round(255*(x<=.0031308?12.92*x:1.055*Math.pow(x,1/2.4)-.055));
const limit=(x,d)=>d>0?(1-x)/d:d<0?-x/d:1;
function shift(data,j,a,b){
 if(a*a+b*b<.002||!data[j+3])return;
 const r=lin[data[j]],g=lin[data[j+1]],v=lin[data[j+2]];
 const X=.4360747*r+.3850649*g+.1430804*v,Z=.0139322*r+.0971045*g+.7141733*v;
 const dx=.96422*inv(f(X/.96422)+a/500)-X,dz=.82521*inv(f(Z/.82521)-b/200)-Z;
 const dr=3.1338561*dx-.4906146*dz,db=.0719453*dx+1.4052427*dz;
 const dg=-(.2225045*dr+.0606169*db)/.7168786;
 const w=clip(Math.min(1,limit(r,dr),limit(g,dg),limit(v,db)));
 data[j]=enc(r+dr*w);data[j+1]=enc(g+dg*w);data[j+2]=enc(v+db*w)
}

// Pixel centres match preview, native-size strips and comparison crops.
function apply(map,data,F,B,strip=null,mask=false){
 if(!map?.active)return;
 const {w,h,X,Y}=map,W=strip?.W||w,H=strip?.H||h,y=strip?.y||0;
 const [x0,y0,dw,dh]=strip?.crop||[0,0,w,h],same=!strip?.crop&&w===W&&h===H;
 const val=(a,i)=>a[i]*take(map,i);
 for(let i=0,j=0;i<F.length;i++,j+=4){
  if(!(F[i]+B[i]))continue;
  let a,b;
  if(same){
   const k=y*w+i;if(!X[k]&&!Y[k])continue;
   const gain=take(map,k);a=X[k]*gain;b=Y[k]*gain
  }else{
   const x=clip(x0+(i%W+.5)*dw/W-.5,0,w-1),v=clip(y0+(Math.floor(i/W)+y+.5)*dh/H-.5,0,h-1);
   const col=Math.floor(x),row=Math.floor(v),k=col+row*w,n=row===h-1?k:k+w,d=col===w-1?0:1;
   const fx=x-col,fy=v-row;
   a=mix(mix(val(X,k),val(X,k+d),fx),mix(val(X,n),val(X,n+d),fx),fy);
   b=mix(mix(val(Y,k),val(Y,k+d),fx),mix(val(Y,n),val(Y,n+d),fx),fy)
  }
  const t=(F[i]+B[i])/(scale*255);
  if(mask)data[i]=Math.round(255*clip(t*len(a,b)/Math.max(2,map.peak||15)));
  else shift(data,j,a*t,b*t)
 }
}
function at(map,i){
 if(!map?.active)return [0,0];
 const gain=take(map,i)/scale;return [map.X[i]*gain,map.Y[i]*gain]
}
function caption(n){return n>10?'明显':n>5?'适中':'轻微'}
function finalize(img,rs,o){
 const map=img.localMap,r=rs[0];r.guard=!!map?.guard;delete r.tint;
 if(!map?.active)return;
 // Estimate transferable neutral CMY values per region from the same
 // processed RGB samples. Spatially varying opacity remains an approximation.
 const J=typeof module!=='undefined'&&module.exports?require('./joint.js'):Joint;
 const layers=[],ops=rs.map(l=>T.formula(l.p,true)),rgb=[];
 map.factors={};map.soft=null;
 for(const g of map.groups){
  const rows=[],removed=[];
  for(const i of g.samples){
   const j=4*i,[R,G,B]=[img.data[j],img.data[j+1],img.data[j+2]];
   const k=rs.length===2&&img.body[i]>img.face[i]?1:0;
   const w=(img.face[i]+img.body[i])/255*J.weight(J.luma(R/255,G/255,B/255),rs[k].range);
   if(w<.14)continue;
   ops[k](R,G,B,rgb);
   const base=[R,G,B].map((v,m)=>mix(v/255,rgb[m],w)),[l,a,b]=lab(...base);
   const [dx,dy]=at(map,i);
   if(!map.guard){
    const original=lab(R/255,G/255,B/255),den=(dx*dx+dy*dy)*w;
    if(den>.01)removed.push(((a-original[1])*dx+(b-original[2])*dy)/den)
   }
   rows.push({rgb:base,v:[l,a,b],t:[l,a+dx*w,b+dy*w],n:w*len(dx,dy),lock:true,local:true,alpha:1,weight:1})
  }
  if(!rows.length){map.factors[g.id]=0;continue}
  for(const s of rows)s.weight=1/rows.length;
  // Do not correct the same light twice after a style or an ambient grade.
  const budget=removed.length?clip(1-median(removed)):1;
  map.factors[g.id]=budget;
  for(const s of rows){
   s.n*=budget;s.t[1]=mix(s.v[1],s.t[1],budget);s.t[2]=mix(s.v[2],s.t[2],budget)
  }
  const amount=medianOf(rows,'n');
  if(amount<.25){map.factors[g.id]=0;continue}
  const p=T.fit(rows,[12,13,14]);
  const err=q=>{
   const op=T.formula(q);let e=0;
   for(const row of rows){
    const [l,a,b]=lab(...op(...row.rgb,[]));
    e+=4*(l-row.t[0])**2+(a-row.t[1])**2+(b-row.t[2])**2
   }
   return e
  };
  for(const step of [5,2,1])for(let z=0;z<5;z++){
   let changed=false;
   for(const j of [12,13,14]){
    const orig=p[j];let best=orig,e=err(p);
    for(const q of [0,orig-step,orig+step]){
     if(Math.abs(q)>38)continue;p[j]=q;const now=err(p);if(now<e){best=q;e=now}
    }
    p[j]=best;changed||=best!==orig
   }
   if(!changed)break
  }
  const good=err(p)<err(T.ZERO())*.77;
  layers.push({zone:g.zone,label:g.label,amount,level:caption(amount),p:good?p:null,id:g.id,xy:[Math.round(100*g.x/map.w),Math.round(100*g.y/map.h)]})
 }
 soften(map);
 map.peak=Math.max(1,...map.groups.map(g=>g.amount));
 if(layers.length)r.tint=layers
}
// Independent regional evidence for the nearest eye or tooth mask.
function near(img,x,y,radius){
 const m=img.localMap;if(!m?.active||!radius)return null;
 let sx=0,sy=0,total=0,n=0;
 const step=Math.max(1,Math.round(radius/17));
 for(let dy=-radius;dy<=radius;dy+=step)for(let dx=-radius;dx<=radius;dx+=step){
  const xx=Math.round(x+dx),yy=Math.round(y+dy);
  if(xx<0||yy<0||xx>=m.w||yy>=m.h||dx*dx+dy*dy>radius*radius)continue;
  const i=xx+yy*m.w;
  if(img.face[i]<105)continue;
  const [a,b]=at(m,i);sx-=a;sy-=b;total+=len(a,b);n++
 }
 const mag=len(sx,sy);
 if(n<20||mag/n<3||mag<.84*total)return null;
 return {a:sx/mag,b:sy/mag,strength:mag/n,label:label(sx,sy)}
}
return {label,analyze,prepare,apply,shift,at,finalize,caption,natural,near}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=LocalColor;
