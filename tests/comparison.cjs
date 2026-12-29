// No external packages, model inference or test portraits required.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const CompareNotes=require('../src/compare-notes.js'),T=require('../src/core.js');
const P=vm.runInNewContext(fs.readFileSync(require.resolve('../src/compare-print.js'),'utf8')+'\nComparePrint;',{CompareNotes});
function region(w=120,h=160){
 const data=new Uint8ClampedArray(w*h*4),after=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(x+w*y)*4;
  data.set([100+y*.5,44+y*.45,18+y*.35,255],i);
  after.set([100+y*.5,57+y*.45,46+y*.35,255],i)
 }
 const face=new Uint8Array(w*h).fill(255),body=new Uint8Array(w*h);
 const photo={w,h,data,after,count:1,faceRect:{x:w/2,y:h/2,size:73},face,body};
 photo.stats=T.collect(photo);
 return photo
}
const pic=region(),base=CompareNotes.describe(pic,[{}]);
assert.equal(base.palette.length,2);
assert.equal(base.palette[0].length,5);
assert.notDeepEqual(base.palette[0],base.palette[1]);
assert(!base.notes.join('').match(/Lab|RGB|%|Δ|曝光|曲线|牙齿|眼白|唇色/));
assert.deepEqual(CompareNotes.describe({...pic,after:pic.data},[{}]).palette[0],base.palette[0]);
assert.match(CompareNotes.describe({...pic,after:pic.data},[{}]).notes[1],/保留原色/);
for(const [w,h] of [[1200,1600],[1600,1200],[720,720],[1600,520],[512,1777],[1800,5],[8,1770]]){
 for(const count of [0,1,2])for(const layout of ['wide','tall'])for(const frame of ['full','face','fill']){
  const p={...pic,count,w,h,faceRect:{x:w*.83,y:h*.9,size:.32*Math.min(w,h)}};
  const c=P.fit(p,P.config(p,{layout}),frame),sheet=P.boxes(p,c);
  const [x,y,d,e]=P.windowFor(p,c,sheet);
  assert(x>=0&&y>=0&&x+d<=w+1e-6&&y+e<=h+1e-6&&d>0&&e>0);
  if(frame==='full'||frame==='face'&&count!==1)assert(x===0&&y===0&&d===w&&e===h);
  for(const [a,b,tw,th] of sheet.panel)assert(a>=0&&b>=0&&a+tw<=sheet.w&&b+th<=sheet.h&&tw>0&&th>0);
  assert.deepEqual(sheet.panel[0].slice(2),sheet.panel[1].slice(2))
 }
}
console.log('Comparison notes, swatches, matching crops and full-frame geometry passed.');

// Synthetic pairs. No portrait data is needed for these caption checks.
function paired(colours){
 const w=160,h=96,photo={w,h,face:new Uint8Array(w*h),body:new Uint8Array(w*h),
  data:new Uint8ClampedArray(w*h*4),after:new Uint8ClampedArray(w*h*4)};
 for(let i=0;i<w*h;i++){
  const [pre,post,mask='face']=colours(i%w,Math.floor(i/w));
  photo.data.set([...pre,255],4*i);photo.after.set([...post,255],4*i);
  if(mask)photo[mask][i]=255
 }
 photo.stats=T.collect(photo);return photo
}
const warm=[[161,97,48],[162,103,62]],cool=[[80,145,148],[122,141,140]],
 localTag=[{tint:[{id:1,label:'青'}]}],strong=paired(()=>warm);
const expected=['肤色偏橙黄。','减黄、压红。'];
for(const ref of [false,true])for(const rs of [localTag,[{guard:true,tint:[{label:'青'},{label:'绿'}]}],[{scene:{label:'青',u:-1,v:-1,keep:.4}}],[{}]]){
 assert.deepEqual(CompareNotes.describe(strong,rs,ref).notes,expected)
}
const article=paired(x=>x<80?warm:[...cool,'body']);
const warmView={frame:'fill',cx:39,cy:48,layout:'tall',zoom:1.3};
const coolView={...warmView,cx:120};
const a=P.describe(article,localTag,false,warmView),b=P.describe(article,localTag,false,coolView);
assert.deepEqual(a.notes,expected);
assert.match(b.notes[0],/偏青/);
assert.notDeepEqual(a.palette,b.palette);
assert.deepEqual(P.describe(article,localTag,false,{...warmView,frame:'full',zoom:1}).notes,expected);
assert.deepEqual(CompareNotes.describe(paired(()=>[...warm,'body']),localTag).notes,expected);
const untracked=paired(x=>x>90?warm:[...warm,null]);
const empty=P.describe(untracked,localTag,false,warmView);
assert.deepEqual(empty.notes,['','']);assert(!empty.palette);
const feature={...strong,eyePlan:true,eye:{audit:[]}};
for(let i=0;i<36;i++)feature.eye.audit.push({i:120+160*i,v:[54,10,6]});
assert(!P.describe(feature,localTag,false,warmView).notes.join('').includes('眼白'));
const still=paired(()=>[warm[0],warm[0]]);
assert.deepEqual(CompareNotes.describe(still,localTag).notes,['肤色偏暖。','保留原色。']);
const spot=paired(x=>x<50?cool:[warm[0],warm[0]]);
assert.match(CompareNotes.describe(spot,[{tint:[{label:'红'}]}]).notes[0],/局部肤色偏青/);
for(const [pre,post,expectedHue] of [
 [[120,155,123],[134,151,118],'绿'],[[123,129,173],[129,130,150],'蓝'],
 [[205,105,99],[189,118,107],'红'],[[209,161,51],[207,161,94],'黄'],
 [[152,110,163],[150,127,148],'紫']]){
 const r=CompareNotes.describe(paired(()=>[pre,post]),localTag);
 assert(r.notes[0].includes(expectedHue),expectedHue+' '+r.notes[0])
}
console.log('Visible skin, real changes, misleading local labels, features, crop and zero-change checks passed.');


// Compare a still-warm patch with nearby skin at the same brightness.
// Its relative deficit of red/yellow must never be presented as cyan skin.
const insidePatch=(x,y)=>x>=30&&x<=63&&y>=22&&y<=71;
function patchScene(enabled){
 const u=paired((x,y)=>insidePatch(x,y)?[[149,120,95],enabled?[165,118,79]:[149,120,95]]:[[168,112,65],[168,112,65]]);
 u.faceRect={x:80,y:48,size:148};u.count=1;
 u.localMap={active:true,region:Uint16Array.from(u.face,(_,i)=>Number(insidePatch(i%u.w,Math.floor(i/u.w)))),
  groups:[{id:1,z:0,size:60,zone:'画面左侧脸颊'}]};
 return u
}
const patchResult=CompareNotes.describe(patchScene(true),localTag);
assert.match(patchResult.notes[0],/^整体偏暖，左侧脸颊偏冷。$/);
assert.match(patchResult.notes[1],/^给左侧脸颊补暖。$/);
assert(!patchResult.notes.join('').includes('青'));
assert(!CompareNotes.describe(patchScene(false),localTag).detail);
assert(!CompareNotes.describe(patchScene(true),localTag,false,[75,0,85,96]).detail);
const double=paired(x=>x<84?[[130,70,31],[130,76,44]]:[[210,173,110],[210,176,127]]);
const report=CompareNotes.describe(double,localTag);
assert.deepEqual(report.notes,['亮处偏黄，暗处偏橙。','亮处减黄，暗处减橙。']);
const smallEdge=paired(x=>x<150?[warm[0],warm[0]]:[...cool,'body']);
const unchanged=CompareNotes.describe(smallEdge,localTag);
assert.equal(unchanged.main.k,0);
assert(!unchanged.notes.join('').includes('青'));
console.log('Overall and local notes, paired changes, hidden or muted areas and small second mask passed.');

// A measured effect may have no named source hue. Never drop the entire
// source column, and never convert an editing direction into a diagnosis.
const dim=[[85,68,60],[98,73,64]];
const pale=[[153,140,132],[157,138,132]];
const natural=[158,127,110];
const studyPair=(pair,mode=false)=>CompareNotes.describe(paired(()=>pair),localTag,mode);
for(const mode of [true,false]){
 const both=studyPair(dim,mode);
 assert.deepEqual(both.notes,['肤色暗沉，缺少血色。','提亮肤色，补回红调。']);
 for(const input of [pale,[natural,natural],[natural,[165,134,117]],[natural,[155,127,109]],[natural,[169,124,113]]]){
  const text=studyPair(input,mode).notes;
  assert(text[0].trim()&&text[1].trim());
  assert(!/偏青|偏绿|偏蓝|偏冷|偏红|曝光不足|过曝/.test(text[0]));
  assert(!/(?:Lab|RGB|Δ|%)/.test(text.join('')))
 }
 assert.equal(studyPair([dim[0],dim[0]],mode).notes[0],both.notes[0]);
 const mild=paired(x=>x<11?pale:[pale[0],pale[0]]);
 const localOnly=CompareNotes.describe(mild,[{}],mode);
 assert(localOnly.notes[0].includes('偏淡'));assert(localOnly.notes[1].includes('局部'));
 const f=paired(()=>dim);
 f.mouth={layers:[{kind:'lip'}],lipStats:{audit:Array.from({length:32},(_,j)=>({i:j*160+25,v:[24,3,4]}))}};
 const lips=CompareNotes.describe(f,[{}],mode);
 assert.equal(lips.notes[0],'肤色暗沉，缺少血色。\n唇色发灰。');
 assert(lips.notes[1].includes('补回唇红'));
 f.face.fill(0);
 assert.deepEqual(CompareNotes.describe(f,[{}],mode).notes,['唇色发灰。','补回唇红。']);
 assert.deepEqual(CompareNotes.describe(f,[{}],mode,[85,0,70,85]).notes,['',''])
}
for(const layout of ['tall','wide'])for(const frame of ['full','face']){
 const v=paired(()=>dim);v.count=1;v.faceRect={x:80,y:48,size:78};
 const conf=P.fit(v,P.config(v,{layout,frame}));
 assert.deepEqual(P.describe(v,localTag,false,conf).notes,['脸色暗沉，缺少血色。','提亮面部，补回红调。'])
}
console.log('Paired source captions for dim, neutral, unchanged, local, reference, feature-only and skin-free crops passed.');


// 4.4.2. Say what changed. A coloured reflection or mild shadow alone
// cannot justify claiming a global cast. Never repeat a weak lip change.
const backlit=paired(()=>dim);
backlit.count=1;
const dataAt=(v)=>Array.from({length:28},(_,j)=>({i:j*160+25,v}));
const after=T.lab(...dim[1].map(x=>x/255));
backlit.mouth={layers:[{kind:'lip'}],lipStats:{audit:dataAt([after[0]-1.2,after[1]-1.8,after[2]-.7])}};
const direct=CompareNotes.describe(backlit,[{}]);
assert.deepEqual(direct.notes,['脸色暗沉，缺少血色。','提亮面部，补回红调。']);
assert(direct.features.length&&!direct.detail,'Suppress weak lip change even when detected');
const ear=patchScene(true);
ear.localMap.groups[0].zone='画面左侧额头';
ear.faceRect={x:105,y:48,size:151};
ear.spots=[{name:'画面左侧耳周',x:46,y:46,size:90}];
const nearEar=CompareNotes.describe(ear,localTag);
assert.deepEqual(nearEar.notes,['整体偏暖，左耳周围偏冷。','给耳周补暖。']);
ear.eyeContours=[{iris:[45,46]}];
const nearEye=CompareNotes.describe(ear,localTag);
assert.deepEqual(nearEye.notes,['整体偏暖，左眼周围偏冷。','给眼周补暖。']);
assert(!CompareNotes.describe(ear,localTag,false,[76,0,84,96]).notes.join('').includes('眼周'));
const feat=paired(()=>[natural,natural]);
feat.face.fill(0);
feat.eyePlan=true;feat.eye={audit:dataAt([55,-8,34])};
assert.deepEqual(CompareNotes.describe(feat,[{}]).notes,['眼白偏黄绿。','眼白减黄、去绿。']);
feat.eyePlan=false;
feat.mouth={layers:[{kind:'lip'}],lipStats:{audit:dataAt([29,36,34])}};
assert.deepEqual(CompareNotes.describe(feat,[{}]).notes,['唇色偏橘。','减淡唇部橘调。']);
feat.mouth={layers:[{kind:'teeth'}],teethStats:{audit:dataAt([76,1,26])}};
assert.deepEqual(CompareNotes.describe(feat,[{}]).notes,['牙齿偏黄。','牙齿减黄。']);
for(const sample of [direct,nearEar,nearEye,patchResult,report,unchanged,a,b,studyPair([natural,natural]),studyPair(pale)]){
 const [why,action]=sample.notes;
 assert(why&&action);
 assert.equal(why.split('\n').length,action.split('\n').length);
 for(const line of [why,action].join('\n').split('\n')){
  assert(line.length<=16,line);
  assert(!/更协调|有明暗层次|更自然|更柔和|更鲜明|色差减小了|稍微|这次|微调了|基本不变|暗部较多|分区减轻/.test(line),line)
 }
}
console.log('Short paired changes, local anatomy, feature strength and caption wording passed.');
