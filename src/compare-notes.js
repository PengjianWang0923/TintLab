/* Descriptive captions for comparison prints. A local residual, a fitting
 * target or an active switch is not a measurement of an original skin hue.
 * Only describe differences between corresponding, visible skin samples. */
const CompareNotes=(()=>{
'use strict';
const node=typeof module!=='undefined'&&module.exports;
const T=node?require('./core.js'):Tone;
const {median,center,pixel,lab}=T;
const length=v=>Math.hypot(v[1],v[2]);
const inside=(box,x,y,margin=0)=>!box||x-margin>=box[0]&&y-margin>=box[1]&&x+margin<box[0]+box[2]&&y+margin<box[1]+box[3];
// Fitting drops colour outliers. For captions these can be the very pixels
// we need to describe, so sample the visible skin independently, without a
// hue prior. Keep the same mask quality, transparency and detail safeguards.
function sites(img,box){
 const {w,h,face,body,data}=img;
 if(!face||!body||!data)return null;
 const [left,top,width,height]=box||[0,0,w,h],indices=[[],[]];
 const stride=Math.max(1,Math.round(Math.sqrt(width*height/40000)));
 for(let y=Math.max(2,Math.ceil(top+2));y<Math.min(h,top+height)-2;y+=stride){
  for(let x=Math.max(2,Math.ceil(left+2));x<Math.min(w,left+width)-2;x+=stride){
   const i=y*w+x,k=face[i]>=body[i]?0:1,m=k?body:face;
   if(m[i]<168||data[4*i+3]<224||img.details?.skip?.[i]||img.lip?.[i]>50)continue;
   if(m[i-2]<96||m[i+2]<96||m[i-2*w]<96||m[i+2*w]<96)continue;
   indices[k].push(i)
  }
 }
 return indices
}
function study(img,k,box,indices=sites(img,box)){
 if(!img.after)return null;
 const rows=indices?indices[k]:(img.stats?.set[k]?.all||[]).filter(s=>inside(box,s.x,s.y,2));
 if(rows.length<8)return null;
 const n=Math.min(1600,rows.length),list=[],dst={w:img.w,h:img.h,data:img.after};
 for(let j=0;j<n;j++){
  const s=rows[Math.floor((j+((.5+j*.61803398875)%1))*rows.length/n)];
  const x=indices?s%img.w:s.x,y=indices?Math.floor(s/img.w):s.y;
  const from=indices?pixel(img,x,y):s.rgb,pre=indices?lab(...from):s.v;
  if(pre[0]<10||pre[0]>93||Math.max(...from)>.987||length(pre)>68)continue;
  const to=pixel(dst,x,y),post=lab(...to),d=post.map((value,i)=>value-pre[i]);
  list.push({x,y,i:y*img.w+x,pre,post,d,from,to,distance:Math.hypot(...d),dc:length(post)-length(pre)})
 }
 const count=list.length;
 if(count<8)return null;
 list.sort((a,b)=>a.pre[0]-b.pre[0]);
 const pre=center(list,'pre'),post=center(list,'post'),d=center(list,'d');
 const diff=list.map(t=>t.distance).sort((a,b)=>a-b);
 // Keep paired samples in the same order, sorted by original brightness.
 const blocks=[.09,.27,.5,.73,.91].map(q=>list.slice(Math.floor((q-.072)*count),Math.ceil((q+.072)*count)));
 const palette=['from','to'].map(key=>blocks.map(g=>center(g,key).map(x=>Math.round(x*255))));
 const changed=list.filter(r=>r.distance>=1.15);
 return {k,n:Math.round(rows.length*count/n),pre,post,d,palette,p90:diff[Math.floor(.9*count)],change:median(diff),
  dc:median(list.map(t=>t.dc)),coverage:changed.length/count,observed:list,changed}
}
function studyFeatures(img,rs,box){
 const features=[];
 function measure(name,points){
  if(!points?.length||!img.after)return;
  const d=[],c=[],l=[],evidence=[];
  for(const s of points){
   if(!inside(box,s.i%img.w,Math.floor(s.i/img.w)))continue;
   const i=s.i*4,r=img.after,v=lab(r[i]/255,r[i+1]/255,r[i+2]/255);
   evidence.push({v:s.v,delta:v.map((z,j)=>z-s.v[j])});d.push(T.delta(s.v,v));c.push(length(v)-length(s.v));l.push(v[0]-s.v[0])
  }
  if(d.length>=6&&median(d)>=1.25)features.push({name,dc:median(c),dl:median(l),change:median(d),pre:center(evidence,'v'),delta:center(evidence,'delta')})
 }
 if(rs[0]?.scene?.lip||img.mouth?.layers?.some(e=>e.kind==='lip'))measure('唇色',img.mouth?.lipStats?.audit);
 if(img.eyePlan)measure('眼白',img.eye?.audit);
 if(img.mouth?.layers?.some(e=>e.kind==='teeth'))measure('牙齿',img.mouth?.teethStats?.audit);
 return features.sort((a,b)=>b.change-a.change)
}
// A named hue requires both visible colour in the original AND movement
// away from that colour in the paired pixels. Thresholds are for wording
// only. They neither define a target skin tone nor change the photo.
function reduced([,a,b],[,da,db],dc){
 if(a< -3&&b< -3&&a<.38*b&&b<.22*a&&da>.7&&db>.7)return '青';
 if(a< -2.5&&b>14&&da>.7&&db<-.7)return '黄绿';
 if(a< -2.5&&da>1.1&&da>=Math.abs(db)*.65)return '绿';
 if(b< -3&&a>Math.max(5,-b*.42)&&da<-.75&&db>.75)return a>Math.abs(b)*1.75?'品红':'紫';
 if(b< -3&&db>1.1&&db>=Math.abs(da)*.65)return '蓝';
 if(a>22&&b<7&&da< -1.2&&dc<-.8)return '品红';
 if(a>19&&a>b*1.5&&da< -1.2&&dc<-.8)return '红';
 if(a>9&&b>14&&Math.hypot(a,b)>26&&da<-.45&&db<-.75&&dc<-1.1&&a<b*1.5&&b<a*2.55)return b>a*1.18?'橙黄':'橙';
 if(b>16&&b>a*.93&&db<-1.25&&dc<-.75)return '黄';
 return ''
}
function agreedTone(part,local){
 const list=local?part.changed:part.observed;
 if(!list)return reduced(part.pre,part.d,part.dc);
 if(list.length<16||local&&part.coverage<.085)return '';
 const votes=new Map();
 for(const t of list){
  const hue=reduced(t.pre,t.d,t.dc);
  if(hue)votes.set(hue,(votes.get(hue)||0)+1)
 }
 const need=list.length*(local ? .70 : .56);
 for(const [name,n] of votes)if(n>=need)return name;
 // Orange through yellow varies with lightness. Combine these contiguous
 // warm votes only when no single name is representative.
 if(['橙','橙黄','黄'].reduce((n,k)=>n+(votes.get(k)||0),0)>=need)return '暖';
 return ''
}
// Write a cause and its measured correction together. Avoid diagnosing
// exposure from the lightness of a person's skin or from a preset name.
const fraction=(list,test)=>list.reduce((n,t)=>n+Number(test(t)),0)/Math.max(1,list.length);
const hueAngle=v=>Math.atan2(v[2],v[1])*180/Math.PI;
const pair=(before,after,kind='skin',score=0)=>({before:before+'。',after:after+'。',kind,score});
const join=parts=>parts.filter(Boolean).join('，');
const vivid=p=>p?.observed?.length>=8&&p.coverage>=.45&&p.change>=.85;
const faint=p=>!p||p.change<.65&&p.p90<1.1&&p.coverage<.025;
function appearance(p){
 const rows=p.observed||[],yes=fn=>fraction(rows,fn)>=.6;
 return {
  dim:yes(t=>t.pre[0]<43),bright:yes(t=>t.pre[0]>73),
  grey:yes(t=>length(t.pre)<15&&t.pre[1]<11),
  warm:yes(t=>t.pre[1]>5&&t.pre[2]>18&&length(t.pre)>25),
  cold:yes(t=>t.pre[2]<-3&&t.pre[1]<8),rich:yes(t=>length(t.pre)>31),
  red:yes(t=>t.pre[1]>18&&t.pre[1]>t.pre[2]*1.35),
  yellow:yes(t=>t.pre[2]>20&&t.pre[2]>t.pre[1]*1.55)
 }
}
// Use measured directions, not an inverse of a desired look. An intentional
// lift on correctly coloured skin is not proof that the original was grey.
function mainPair(part,label='肤色',partial=false){
 if(!part)return null;
 const named=agreedTone(part,partial),values=partial?part.changed:part.observed;
 if(!values?.length)return null;
 const p=partial?{observed:values,pre:center(values,'pre'),post:center(values,'post'),d:center(values,'d'),dc:median(values.map(t=>t.dc))}:part;
 const [,a,b]=p.pre,[dl,da,db]=p.d,dc=p.dc,A=appearance(p);
 const spot=label==='脸色'?'面部':label==='身体肤色'?'身体':partial?'局部':'肤色';
 const lift=dl>=1.9,lower=dl<=-1.9,light=lift?'提亮'+spot:lower?'压低'+spot+'亮度':'';
 const addRed=da>=1.15&&dc>=.85,tooStrong=dc<=-1.25;
 const subject=partial?'局部肤色':label;
 const out=(before,action,kind='skin')=>pair(before,action,kind);
 if(named){
  let before=subject+'偏'+named,action='减淡'+named+'调';
  if(named==='暖'){
   before=subject+(A.rich?'偏橙黄':'偏暖');
   action=da<-.9&&db<-.95?'减黄、压红':db<-.95?'减黄':'降低暖色饱和度'
  }else if(named==='橙黄'||named==='橙'){
   before=subject+'偏'+named;
   action=da<-.95&&db<-.95?(da<db?'压红、减黄':'减黄、压红'):'压低'+named+'调'
  }else if(named==='黄'){
   before=subject+'偏黄';
   action=da>=1.25?'减黄，补回红调':'减淡黄调'
  }else if(named==='绿'||named==='青'||named==='蓝'){
   action='减'+named;
   if(named!=='蓝'&&db>1.65&&p.post[2]>6)action+='，补回暖色';
   else if(da>1.45&&p.post[1]>2)action+='，补回红调';
   else action='减淡'+named+'调'
  }else if(named==='黄绿')action='减黄、减绿';
  else if(named==='红')action='压低红调';
  else if(named==='紫')action='减淡紫调';
  else if(named==='品红')action='压低品红';
  if(light)action=light+'，'+action.split('，')[0];
  return out(before,action,'cast')
 }
 if(A.grey&&addRed){
  if(A.dim&&lift)return out(subject+'暗沉，缺少血色',light+'，补回红调','grey');
  return out(subject+(a<4?'发灰':'偏淡'),join([light,'补回红调']),'grey')
 }
 if(A.grey&&dc>=1.35)return out(subject+'发灰',join([light,db>=1.35?'补回暖色':'增加肤色饱和度']),'grey');
 if(A.rich&&tooStrong)return out(subject+'过浓',join([light,'降低肤色饱和度']),'chroma');
 if(A.yellow&&db<-1.1)return out(subject+'偏黄',join([light,'减淡黄调']),'cast');
 if(A.red&&da<-1.1)return out(subject+'偏红',join([light,'压低红调']),'cast');
 if((A.warm||b>17&&a>4&&b>.7*a)&&db<-.9)return out(subject+'偏暖',join([light,'减淡黄调']),'cast');
 if(A.cold&&db>1.1)return out(subject+'偏冷',join([light,'补回暖色']),'cast');
 if(lift&&A.dim)return out(spot+'偏暗',join([light,addRed?'补红':'']),'light');
 if(lower&&A.bright)return out(spot+'偏亮',join([light,tooStrong?'降低饱和度':'']),'light');
 return null
}
function typeOfChange(p){
 const [dl,da,db]=p.d;
 const tone=Math.abs(dl)>=1.25?(dl>0?'提亮肤色':'压低亮度'):'';
 const color=Math.abs(da)>=Math.abs(db)&&Math.abs(da)>.74?(da>0?'加红':'减红'):
  Math.abs(db)>.74?(db>0?'增加暖色':'减黄'):Math.abs(p.dc)>1?(p.dc>0?'增加饱和度':'降低饱和度'):'';
 return join([tone,color])
}
function neutralPair(p,label='肤色'){
 const A=appearance(p);
 const untinted='未见明显偏色';
 const before=A.cold?label+'偏冷':A.warm?label+'偏暖':A.grey?label+(A.dim?'暗沉，缺少血色':'偏淡'):A.red?label+'偏红':untinted;
 if(faint(p))return pair(before,'保留原色','neutral');
 const action=typeOfChange(p);
 if(action)return pair(before,action,'style');
 // A change can be too small or too mixed to name one global direction.
 // In that case report the visible area that actually changed.
 const changed=p.changed||[];
 if(changed.length>=6){
  const note=typeOfChange({d:center(changed,'d'),dc:median(changed.map(t=>t.dc))});
  if(note)return pair(before,'局部'+note,'style')
 }
 return pair(before,p.change<.01&&p.p90<.01?'保留原色':'无明显变化','neutral')
}

// The grading grid spans the head, so an "upper" cell can land beside an
// eye or on the visible ear in a profile. Localise the visible samples again.
function regionName(img,g,x,y,patch){
 const plain=(g.zone||'').replace(/^画面/,'').replace('身体皮肤','皮肤');
 const f=img.faceRect;
 if(g.z===1||img.count!==1||!f?.size)return plain;
 const dx=(x-f.x)/f.size,dy=(y-f.y)/f.size;
 const side=dx<-.065?'左侧':dx>.065?'右侧':'';
 const nearEye=img.eyeContours?.some(({iris})=>iris&&Math.hypot(x-iris[0],y-iris[1])<.13*f.size);
 if(nearEye)return side+'眼周';
 if(Math.abs(dx)>.32){
  const ear=img.spots?.find(s=>s.name?.includes(side+'耳周')&&s.size>0&&
   fraction(patch,t=>Math.hypot(t.x-s.x,t.y-s.y)<.39*s.size)>.68);
  if(ear&&Math.abs(dy)<.29)return side+'耳周';
  return side+'脸缘'
 }
 if(plain.includes('额头')&&dy>-.18)return side+'面部';
 if(plain.includes('脸颊')&&dy>.29)return side+'下颌';
 return plain
}
function regionDetail(img,rs,parts){
 const map=img.localMap;
 if(!map?.active||!map.region||!rs[0]?.tint?.length)return null;
 let best=null;
 const large=Math.max(...parts.map(p=>p.n),1);
 for(const layer of rs[0].tint){
  const g=map.groups?.find(group=>group.id===layer.id);
  if(!g||map.levels?.[g.id]===0)continue;
  const part=parts.find(p=>p.k===(g.z===1?1:0));
  if(!part||part.n<large*.035)continue;
  const all=part.observed;
  const patch=all.filter(t=>map.region[t.i]===g.id);
  if(patch.length<Math.max(12,.009*all.length)||patch.length>all.length*.56)continue;
  const base=center(patch,'pre'),end=center(patch,'post'),d=center(patch,'d');
  if(Math.hypot(d[1],d[2])<1||fraction(patch,t=>t.distance>=.9)<.60)continue;
  const side=img.faceRect?.size||Math.min(img.w,img.h);
  const cx=median(patch.map(t=>t.x)),cy=median(patch.map(t=>t.y));
  // Do not compare two people, or compare a sunlit cheek with a shadow.
  const radius=Math.max(12,Math.min(side*.43,Math.max(side*.20,(g.size||0)*.86)));
  const neighbours=all.filter(t=>!map.region[t.i]&&Math.abs(t.pre[0]-base[0])<6&&
   (t.x-cx)**2+(t.y-cy)**2<=radius*radius);
  if(neighbours.length<14||img.count>1)continue;
  const n0=center(neighbours,'pre'),n1=center(neighbours,'post');
  if(Math.abs(n0[0]-base[0])>4)continue;
  const a=base[1]-n0[1],b=base[2]-n0[2],c=end[1]-n1[1],e=end[2]-n1[2];
  const gap=Math.hypot(a,b),shrink=gap-Math.hypot(c,e);
  if(gap<3.5||shrink<Math.max(1,.16*gap)||-(d[1]*a+d[2]*b)<gap*.72)continue;
  if(fraction(patch,t=>(t.pre[1]-n0[1])*a+(t.pre[2]-n0[2])*b>gap*1.6)<.62)continue;
  const place=regionName(img,g,cx,cy,patch);
  if(!place||place.length>8)continue;
  const name=place==='面部'||place==='皮肤'?'局部肤色':place;
  // A patch with less red or yellow than the adjacent skin may still be warm.
  // Describe the difference, and only name the direction that actually moved.
  let relative,action;
  if(a< -2&&b< -2&&d[1]>.7&&d[2]>.7){
   relative='冷';action='补回暖色'
  }else if(a>2&&b>2&&d[1]<-.7&&d[2]<-.7){
   relative='暖';action='减黄、压红'
  }else if((Math.abs(b)>=Math.abs(a)&&-b*d[2]>0)||-a*d[1]<=0){
   relative=b>0?'黄':'冷';action=b>0?'减黄':'补回暖色'
  }else if(a>0){
   relative='红';action='减红'
  }else if(base[1]<-2){
   relative='绿';action='减绿'
  }else{
   relative='更灰';action='补红'
  }
  const score=Math.min(12,shrink)*Math.min(1,Math.sqrt(patch.length/50));
  const prefix=name==='局部肤色'?'局部':name;
  if(!best||score>best.score){
   let problem=name+'比周围'+relative;
   let fix=action==='补回暖色'?'给'+prefix+'补暖':prefix+action;
   if(/^[左右]侧[眼耳]周$/.test(name)){
    const area=name.slice(2);
    const where=name[0]+name[2]+'周围';
    problem=where+(relative==='更灰'?'发灰':'偏'+relative);
    fix=action==='补回暖色'?'给'+area+'补暖':action==='减红'?'减淡'+area+'红调':area+action
   }
   best=pair(problem,fix,'region',score)
  }
 }
 return best
}
// Colour differences between light and shade are more useful than a
// redundant summary of the overall warmth.

function lightDetail(part,img){
 if(!part||img.count>1||part.observed.length<80||part.coverage<.56)return null;
 const all=part.observed,n=all.length;
 const band=(lo,hi)=>{
  const rows=all.slice(Math.floor(n*lo),Math.ceil(n*hi));
  return {rows,pre:center(rows,'pre'),post:center(rows,'post'),d:center(rows,'d'),dc:median(rows.map(t=>t.dc))}
 };
 const dark=band(.09,.33),bright=band(.67,.91);
 const span=bright.pre[0]-dark.pre[0];
 if(span<13||Math.min(bright.pre[2],dark.pre[2])<18||Math.min(bright.pre[1],dark.pre[1])<3)return null;
 const h1=hueAngle(dark.pre),h2=hueAngle(bright.pre);
 if(Math.abs(h2-h1)<8)return null;
 const [yellow,orange]=h2>h1?[bright,dark]:[dark,bright];
 if(fraction(yellow.rows,t=>hueAngle(t.pre)>61&&t.pre[2]>16&&t.pre[1]>1)<.58||
    fraction(orange.rows,t=>hueAngle(t.pre)>32&&hueAngle(t.pre)<60&&t.pre[1]>9)<.58)return null;
 if(yellow.d[2]>-1.25||orange.d[1]>-.55||orange.d[2]>-.8||Math.max(yellow.dc,orange.dc)>-1.1)return null;
 return h2>h1?pair('亮处偏黄，暗处偏橙','亮处减黄，暗处减橙','bands'):
  pair('亮处偏橙，暗处偏黄','亮处减橙，暗处减黄','bands')
}
function featureDetail(features,sole=false){
 for(const f of features){
  const name=f.name,[l,a,b]=f.pre,[dl,da,db]=f.delta;
  const strong=Math.max(Math.abs(da),Math.abs(db),Math.abs(f.dc),Math.abs(dl));
  // Minor lip spill should not take a separate line from the face.
  if(!sole&&(f.change<2||strong<2.5))continue;
  const tell=(problem,fix)=>pair(name+problem,fix,'feature',f.change);
  if(name==='唇色'){
   if(length(f.pre)<13&&da>1&&f.dc>1.2)return tell(a<5?'发灰':'偏淡','补回唇红');
   if(a>14&&b>18&&b>a*.67&&db< -2&&f.dc< -1.8)return tell('偏橘','减淡唇部橘调');
   if(a>24&&da< -2&&f.dc< -2)return tell('过浓','压低唇部红调');
   if(b< -3&&a>6&&db>1.4)return tell('偏紫','减淡唇部紫调')
  }
  if(a< -2.5&&b>12&&da>1&&db< -1.35)return tell('偏黄绿',name+'减黄、去绿');
  if(a< -3&&da>1.25)return tell('偏绿',name+'减绿');
  if(b>12&&db< -1.5&&name!=='唇色')return tell('偏黄',name+'减黄');
  if(b< -4&&db>1.5)return tell('偏蓝',name+'减蓝');
  if(l<42&&dl>2.5)return tell('偏暗','提亮'+name);
  if(sole){
   const tone=b>13?'偏暖':b< -4?'偏冷':length(f.pre)<8?'颜色较淡':'未见明显偏色';
   const fix=Math.abs(dl)>=1.8?(dl>0?'提亮':'压暗')+name:
    Math.abs(f.dc)>=1.25?(f.dc>0?'增加':'降低')+name+'饱和度':
    Math.abs(da)>Math.abs(db)?(da>0?'增加红调':'减淡红调'):(db>0?'增加暖调':'减淡黄调');
   return tell(tone,fix)
  }
 }
 return null
}
function compose(img,rs,main,other,features){
 const answer=(first,second=null)=>{
  const parts=[first,second].filter(Boolean);
  return {notes:['before','after'].map(key=>parts.map(v=>v[key]).join('\n')),detail:second||
   (first?.kind==='region'||first?.kind==='bands'?first:null)}
 };
 if(!main)return answer(featureDetail(features,true));
 const visible=[main,other].filter(Boolean);
 // Prefer the face for a portrait even when the visible torso covers more
 // area, but only if the face actually changed and has sufficient samples.
 const face=visible.find(p=>p.k===0&&p.n>=Math.max(16,.04*main.n)&&vivid(p));
 const p=img.count===1&&face?face:main;
 const name=img.count===1&&p.k===0?'脸色':p.k===1&&other?.k===0&&other.n>=16?'身体肤色':'肤色';
 const patch=regionDetail(img,rs,visible);
 const bands=lightDetail(p,img);
 const broad=vivid(p);
 let primary=bands||(broad?mainPair(p,name):null);
 // A relative patch colour is meaningful only in its neighbourhood.
 // Never turn a correction of one small patch into a whole-face diagnosis.
 if(!primary&&!broad&&patch){
  if(appearance(p).warm&&/(比周围冷|偏冷)。$/.test(patch.before)){
   return answer({...patch,before:'整体偏暖，'+patch.before.replace('比周围冷','偏冷')})
  }
  return answer(patch)
 }
 if(!primary&&!broad&&p.coverage>=.085)primary=mainPair(p,'肤色',true);
 const detail=featureDetail(features);
 if(!primary&&faint(p)&&detail)return answer(detail);
 if(!primary&&faint(p)&&features.length)return answer(featureDetail(features,true));
 if(!primary)primary=neutralPair(p,name);
 const local=patch&&patch.score>=1.3?patch:null;
 const extra=local&&(!detail||local.score>detail.score)?local:detail;
 if(!extra)return answer(primary);
 if(primary.kind==='neutral')return answer(extra);
 return answer(primary,extra)
}
function captions(part,features=[]){
 return compose({},[],part,null,features).notes
}

function describe(img,rs=[],match=false,box=null){
 const points=sites(img,box),face=study(img,0,box,points),body=study(img,1,box,points);
 // Prefer visible facial skin. A sliver of another mask must not hijack
 // the palette and the wording of a portrait with an unchanged face.
 let main=face||body;
 if(face&&body&&(face.n<16&&body.n>=16||body.n>face.n*10||
     face.coverage<.025&&body.n>=Math.max(24,face.n*.25)&&body.coverage>.2))main=body;
 const other=main===face?body:face;
 if(other&&other.n>=main.n*.6&&other.coverage<.1)main.partial=true;
 const features=studyFeatures(img,rs,box);
 const {notes,detail}=compose(img,rs,main,other,features);
 // A local adjustment label is relative to the estimated baseline. It
 // never replaces or supplies a hue in a public-facing comparison.
 for(const s of [face,body])if(s){delete s.observed;delete s.changed}
 return {palette:main?.palette,notes,main,features,detail}
}
return {describe,study,captions}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=CompareNotes;
