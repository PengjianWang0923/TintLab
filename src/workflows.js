/* Included in the app closure. All File and Blob objects are local. */
$('verify').onclick=()=>{
 modal('复核实际成片','<p>先在像素蛋糕中用<b>同一张底图</b>录入当前参数。以同方向、同裁切导出 sRGB 成片，尽量保留原尺寸。不要额外改变全局调色、液化或构图。</p><p>这里会将成片与当前网页预览做同位置比较。误差较小时建议停手，偏差一致时计算一组补调值。只检验这次效果。</p><button class="primary" id="doVerify">选择像素蛋糕导出的成片</button>');
 $('doVerify').onclick=()=>{$('modal').close();$('checkFile').value='';$('checkFile').click()}
};
$('checkFile').onchange=()=>{
 const f=$('checkFile').files[0];$('checkFile').value='';if(!f||!A||!results)return;
 task('正在核对同一位置的肤色',async()=>{
  await PhotoInput.inspect(f);
  const bmp=await createImageBitmap(f,{imageOrientation:'from-image'});
  try{
   if(Math.abs(bmp.width/bmp.height*A.H/A.W-1)>.003||Math.min(bmp.width,bmp.height)<Math.min(180,A.W,A.H))throw Error('尺寸或构图不同，请选同方向、同裁切的成片。');
   const canvas=Vision.canvas(A.w,A.h),c=canvas.getContext('2d',{colorSpace:'srgb',willReadFrequently:true});
   c.imageSmoothingQuality='high';c.drawImage(bmp,0,0,A.w,A.h);
   const data=c.getImageData(0,0,A.w,A.h).data,rs=Pro.compare(A,data,results);
   let html='<p>以网页预览为目标，在成片相同位置取 5 × 5 平均色。以下是实测差异和补调建议。</p>';
   rs.forEach((r,i)=>{
    html+='<h3>'+zoneName(i)+'</h3>';
    if(!r){html+='<p>高置信样本不足，请先检查蒙版。</p>';return}
    html+='<p>'+r.n+' 处取样，实测 ΔE00 中位数 <b>'+r.med.toFixed(2)+'</b></p>';
    if(r.p.some(Boolean))html+='<div class="batchOpt">'+fields(r.p)+'<p class="note">分档偏差预计从 '+r.before.toFixed(2)+' 降到 '+r.after.toFixed(2)+'。这是模拟值。</p></div>';
    else html+='<p>'+(r.med<1?'已很接近预览，无需补调。':'没有找到可靠的统一补调方向，请检查局部选区。')+'</p>'
   });
   if(A.eyePlan){const chk=Sclera.audit(A,data);if(chk)html+='<h3>独立眼白层</h3><p>'+chk.n+' 个眼白采样点与预览的实测 ΔE00 中位数 <b>'+chk.med.toFixed(2)+'</b>。'+(chk.med>1?'请放大看眼白覆盖范围，避免调到虹膜或眼皮。':'已很接近预览。')+'</p>'}
   for(const e of A.mouth?.layers||[]){
    const chk=Mouth.audit(A,e.kind,data);if(!chk)continue;
    html+='<h3>独立'+e.name+'层</h3><p>'+chk.n+' 个采样点与预览的实测 ΔE00 中位数 <b>'+chk.med.toFixed(2)+'</b>。'+(chk.med>1?'请放大核对选区和参数。':'已很接近预览。')+'</p>'
   }
   if(rs.some(r=>r?.p.some(Boolean)))html+='<p>如需补调，在<b>刚导出的成片</b>上按对应区域新建标准皮肤蒙版，按相对模式录入上面的增量。保留原始工程，勿将这些数字直接相加到第一套参数中。</p>';
   html+='<p class="note">缩放、压缩、肤质修饰和选区边缘都会影响测量。此处只复核当前成片，不更改主面板参数。</p>';
   modal('成片与预览的差距',html)
  }finally{bmp.close()}
 })
};
const csvRow=row=>row.map(v=>{if(typeof v==='number')return String(v);let s=String(v??'').replace(/[\r\n\t]+/g,' ');if(/^\s*[+=@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(',');

/* BATCH DIALOG */
let stopBatch=false;
$('batch').onclick=()=>batchDialog();
$('cancel').onclick=()=>{stopBatch=true;$('cancel').disabled=true;$('cancel').textContent='正在完成本张…'};
async function batchSolve(img,opt,ref){
 const rs=await workerCalc(preparePhoto(img,opt,ref));
 if(!rs)throw Error(img.stats.mono?'照片接近黑白，缺少肤色信息':img.manual?'识别不可用，请单张手涂':'未找到足够的皮肤，请单张检查');
 finishPhoto(img,rs,opt);return rs
}
function batchChecks(img,rs,opt){
 const flags=[],checked=SkinReview.report(img,rs,opt.channel);
 if(img.incomplete)flags.push('局部检查未完成');
 if(checked.some(a=>a.why==='review'))flags.push('检查局部皮肤');
 if(checked.some(a=>a.why==='weak'))flags.push('局部调整很弱');
 if(img.spots?.some(c=>c.kind==='add'&&c.name.includes('耳周')))flags.push('核对耳朵选区');
 for(const e of rs[0].oral||[])flags.push('核对'+e.name);
 if(rs[0].eye)flags.push('核对眼白');
 if(img.count>1)flags.push('多人');if(!img.count)flags.push('五官未定位');
 if(img.stats.n<160)flags.push('取样少');if(img.stats.lit>.06)flags.push('高光');
 if(rs[0]?.scene?.lip)flags.push('核对唇面');if(rs.some(r=>r.limited))flags.push('明暗保护限制了幅度');
 if(rs.some(r=>r.fallback))flags.push('参考跨区');if(rs.some(r=>!r.test))flags.push('验证样本少');
 if(rs.some(r=>r.after>r.unmasked+.08))flags.push('普通皮肤验证更优');
 if(rs.some(r=>r.after>3||r.after>r.before+.07))flags.push('残余色差');
 if(rs[0]?.tint?.length)flags.push('局部补色手填为近似值');
 return [...new Set(flags)]
}
function batchColumns(){
 return ['编号','原文件','分区','状态','蒙版','减去暗部_左1','减去暗部_左2','减去暗部_右1','减去暗部_右2','减去亮部_左1','减去亮部_左2','减去亮部_右1','减去亮部_右2','普通皮肤预测ΔE00','曝光EV','曲线64','曲线128','曲线192',...names.flatMap(n=>['青','洋红','黄','黑'].map(q=>n+'_'+q)),'预测ΔE00前','预测ΔE00后','参考文件','风格','借用参考明暗百分比','脸部补光目标L*','参考明度偏移_强度前','环境色','保留程度百分比','蒙版补充说明','提亮','红润','冷暖','强度百分比','成片文件']
}
function batchRows(n,img,rs,meta,verdict,photo){
 const {o,look,refName,useRef,channel}=meta,rows=[];
 const common=[refName||'',look,useRef?o.follow:'',useRef?o.faceLift:''];
 const add=(zone,mask,tuning,data,variance,tail)=>{
  rows.push(csvRow([n,img.name,zone,verdict,mask,...tuning,...data,...variance,...common,...tail,o.lockL?'停用':o.light,o.rose,o.warm,o.power,photo]))
 };
 const val=(r,k)=>Number.isFinite(r[k])?+r[k].toFixed(3):'';
 for(const [j,r] of rs.entries()){
  const p=r.p;
  const low=Joint.dark(r.range)?[0,0,r.range[0],r.range[1]]:['','','',''];
  const high=Joint.light(r.range)?[r.range[2],r.range[3],100,100]:['','','',''];
  add(rs.length===1?'全部皮肤':masks[j],channel,[...low,...high,val(r,'unmasked')],
   [p[0]/100,p[1]+64,p[2]+128,p[3]+192,...p.slice(4)],[val(r,'before'),val(r,'after')],
   [useRef?val(r,'sharedOffset'):'',r.scene?r.scene.label||'手动':'',r.scene?Math.round(r.scene.keep*100):'',[r.earTip,lipNote(r),edgeTip(r)].filter(Boolean).join(' ')])
 }
 const detail=(title,mask,e,label,tip)=>add(title,mask,Array(9).fill(''),[0,64,128,192,...(e.p||Tone.ZERO()).slice(4)],['',''],['',label||'',rs[0].scene?Math.round(rs[0].scene.keep*100):'',tip]);
 for(const e of rs[0].tint||[])detail('局部 · '+e.zone,'独立软画笔',e,e.label,tintTip(e)+' 手填近似值');
 if(rs[0].eye){const e=rs[0].eye;detail('眼白','独立眼白蒙版',e,e.near?e.label||'局部偏色':rs[0].scene?.label,eyeCaption(e))}
 for(const e of rs[0].oral||[])detail(e.name,'独立'+e.name+'蒙版',e,img.sceneInfo?.label,oralCaption(e));
 return rows
}
async function batchOutputs(img,rs,plan,name,head){
 const {meta,out,print}=plan,o=meta.o,p=rs.map(r=>r.p),parts=[],bad=[],notes=[];
 let photo='';
 async function write(title,path,producer){
  status(head+title,img.name.slice(0,80));
  try{
   const blob=await producer();
   if(!blob?.size)throw Error('文件为空');
   parts.push([path,blob]);return true
  }catch(e){bad.push(title+'失败');console.warn(title+'未完成',e);return false}
 }
 const progress=label=>v=>status(head+label+' '+Math.round(100*v)+'%',img.name.slice(0,80));
 if(out.format!=='none'){
  const png=out.format==='png'||img.W*img.H>40000000;
  const m={...Scene.base(img),rangePlans:rs,channel:o.channel};
  const path='images/'+name+(png?'.png':'.jpg');
  const ok=await write('成片',path,()=>png?Output.png(m,p,0,progress('PNG')):Output.jpeg(m,p,progress('JPEG')));
  if(ok){
   photo=path;
   if(png&&out.format==='jpeg')notes.push('超过 4000 万像素，已用 PNG')
  }else if(!png){
   const alt='images/'+name+'.png';
   if(await write('备用 PNG',alt,()=>Output.png(m,p,0,progress('PNG')))){
    photo=alt;bad.pop();notes.push('JPEG 编码失败，已改为 PNG')
   }
  }
 }
 if(out.skin)await write('皮肤蒙版','masks/'+name+'_Skin.png',()=>Output.png(img,p,4,progress('蒙版')));
 if(out.compare)await write('对比图','comparisons/'+name+'.'+print.format,()=>{
  proofRenderBatch(img,rs,o.channel);
  const conf=printConfig(img,print);
  return printFile(img,conf,ComparePrint.describe(img,rs,meta.useRef,conf),rs,o.channel)
 });
 if(out.cards)await write('对照卡','cards/'+name+'.png',()=>makeCard(img.name,rs,meta));
 return {parts,bad,notes,photo}
}
function batchRun(jobs,plan,partNo=1,previousFailures=[]){
 if(!jobs.length||busy)return;
 const {meta,ref,out}=plan,opt=meta.o;
 task('准备批量导出',async()=>{
  const rows=[],entries=[],cards=[],csv=[csvRow(batchColumns())],retry=[];
  let count=0,images=0,bytes=0;
  const start=performance.now(),meter=$('batchProgress');
  stopBatch=false;$('cancel').disabled=false;$('cancel').textContent='完成本张后暂停';show('cancel',true);show('batchProgress',true);
  meter.max=jobs.length;meter.value=0;
  try{
   for(const job of jobs){
    if(count>=5000||stopBatch||bytes>=256*1024*1024)break;
    const {file:f,num:n}=job,id=String(n).padStart(4,'0'),head=(++count)+' / '+jobs.length+'　',name=id+'_'+trimName(f.name).slice(0,78);
    let img;
    try{
     status(head+'识别皮肤',f.name.slice(0,80));
     img=await decode(f,true);status(head+'计算调色参数',f.name.slice(0,80));await Output.tick();
     const rs=await batchSolve(img,opt,ref),flags=batchChecks(img,rs,opt);
     const {parts,bad,notes,photo}=await batchOutputs(img,rs,plan,name,head);
     const info=[...bad,...notes,...flags],state=bad.length?'partial':flags.length?'check':'ok';
     const verdict=({partial:'导出不全',check:'建议复核',ok:'已完成'})[state]+(info.length?' · '+info.join('、'):'');
     const card=entryFor(f.name,rs,verdict,meta);
     if(out.recipes){
      const text='\uFEFF'+verdict+'\r\n'+recipeText(img,rs,meta);
      parts.push(['recipes/'+name+'.txt',text]);csv.push(...batchRows(n,img,rs,meta,verdict,photo))
     }
     for(const [key,blob] of parts){bytes+=typeof blob==='string'?blob.length*3:blob.size;entries.push([key,blob])}
     if(photo)images++;
     if(bad.length)retry.push(job);
     cards.push(card);rows.push({id,name:f.name,state,verdict,photo})
    }catch(e){
     const note=e.message||'读取失败',verdict='已跳过 · '+note;
     csv.push(csvRow([n,f.name,'',verdict,...Array(batchColumns().length-4).fill('')]));
     rows.push({id,name:f.name,state:'skip',verdict});retry.push(job)
    }finally{cleanup(img);meter.value=count}
    await Output.tick()
   }
  }finally{show('cancel',false);show('batchProgress',false)}
  const rest=jobs.slice(count),first=jobs[0].num;
  const summary=batchConfigText(meta,out),unresolved=[...previousFailures,...retry];
  const report=['TintLab Studio {{TL_VERSION}}　批量导出　·　第 '+partNo+' 包',...summary,
   '每张独立识别，未套用单张手绘选区、局部手动强度和固定亮度节点。',
   '照片在 images，选区在 masks，前后对比在 comparisons，对照卡在 cards，逐张参数在 recipes。只保存勾选的内容。',
   out.recipes?'可选颜色按相对模式填写，曲线给出输出值。亮度范围的四个数依次为左侧一对和右侧一对，整组留空时跳过。眼白、牙齿和单列的嘴唇各用一个独立蒙版。':'',
   '本包处理 '+rows.length+' 张，成片 '+images+' 张，待继续 '+rest.length+' 张。',
   previousFailures.length?'之前分包中尚未完成的编号　'+previousFailures.map(item=>String(item.num).padStart(4,'0')).join('、'):'',
   unresolved.length?'本批已有 '+unresolved.length+' 张缺项或跳过，全部处理后可单独重试。':'',
   ...rows.map(r=>r.id+'　'+r.name.replace(/[\r\n]/g,' ')+'　'+r.verdict+(r.photo?'　'+r.photo:''))];
  if(out.recipes)entries.unshift(['TintLab.csv','\uFEFF'+csv.join('\r\n')]);
  entries.unshift(['Readme.txt','\uFEFF'+report.join('\r\n')]);
  status('整理本批文件');await stamp();
  const archive=await Output.pack(entries,v=>status('正在打包 '+Math.round(v*100)+'%'));
  const name='TintLab_'+plan.stamp+'_'+String(partNo).padStart(2,'0')+'_'+String(first).padStart(4,'0')+'.zip';
  const result={archive,name,plan,partNo,rows,images,cards,retry,unresolved,rest,paused:stopBatch,seconds:rnd((performance.now()-start)/1000)};
  lastBatch=result;
  if(out.auto)try{Output.save(archive,name);result.requested=true}catch{}
  showBatchResult(result)
 })
}
function showBatchResult(r){
 const {archive,name,plan,rows,images,rest,retry,unresolved,cards}=r;
 const saved=rows.filter(t=>t.state==='ok'||t.state==='check').length,check=rows.filter(t=>t.state==='check').length;
 const taken=plan.out.format==='none'?saved:images;
 const title=rest.length?(r.paused?'批量已暂停':'本包已完成'):unresolved.length?'请检查导出结果':'批量导出完成';
 const metric=(v,k)=>'<div><strong>'+v+'</strong><small>'+k+'</small></div>';
 modal(title,'<section id="btResults"><div class="btMetrics">'+metric(taken,plan.out.format==='none'?'已完整导出':'已生成成片')+metric(check,'建议复核')+metric(retry.length,'缺项或跳过')+metric(rest.length,'剩余')+'</div>'+
  '<p id="summaryBar"></p><button id="downloadPack" class="primary">'+ico('download')+(r.requested?'再次下载':'下载')+' ZIP · '+Math.max(.01,archive.size/1048576).toFixed(2)+' MiB</button>'+
  '<p id="btSaveHint"></p><button id="newBatch" class="raised">按相同设置继续 '+rest.length+' 张'+ico('arrow-right')+'</button>'+
  '<div class="btTop"><strong>第 '+r.partNo+' 包 · 处理 '+rows.length+' 张</strong><select id="btFilter" aria-label="筛选导出状态"><option value="all">全部照片</option><option value="check">建议复核</option><option value="problem">缺项或跳过</option></select></div>'+
  '<div id="batchReport"></div><div class="btTop" id="btPages"><button id="btEarlier" class="plain">上一页</button><span></span><button id="btLater" class="plain">下一页</button></div>'+
  '<div class="btRow"><button id="batchPin" class="raised">小窗对照参数</button><button id="btRetry" class="raised">重试未完成的照片</button></div>'+
  '<details><summary>查看本批设置</summary><div id="btResultMeta"></div></details></section>');
 $('summaryBar').textContent=(r.requested?'已请求浏览器下载，若未开始可再次下载。':'请保存 ZIP。')+'　用时 '+r.seconds+' 秒';
 $('btResultMeta').textContent=batchConfigText(plan.meta,plan.out).join('\n');
 $('btSaveHint').textContent=rest.length?'先确认本包已保存，再继续。下一包将沿用本批设置，文件编号接着排。':'本页只保留最近一包，关闭网页前请确认已下载。';
 $('downloadPack').onclick=()=>Output.save(archive,name);
 show('newBatch',!!rest.length);show('batchPin',!!cards.length);show('btRetry',!!unresolved.length&&!rest.length);
 $('btRetry').textContent='重试本批未完成的 '+unresolved.length+' 张';
 if(unresolved.length>retry.length)$('btSaveHint').textContent+=' 前面分包中另有 '+(unresolved.length-retry.length)+' 张未完成，可在处理完全部照片后一起重试。';
 $('batchPin').onclick=()=>openCard(cards);
 function proceed(items,retryOnly=false){
  if(busy)return;
  $('modal').close();batchRun(items,retryOnly?{...plan,stamp:Date.now()}:plan,retryOnly?1:r.partNo+1,retryOnly?[]:unresolved)
 }
 $('newBatch').onclick=()=>proceed(rest);
 $('btRetry').onclick=()=>proceed(unresolved,true);
 let page=0;
 function showRows(){
  const v=$('btFilter').value,items=rows.filter(t=>v==='all'||(v==='problem'?['partial','skip'].includes(t.state):t.state===v));
  const el=$('batchReport'),pg=batchFileList(items.length,page);page=pg.page;el.replaceChildren();
  if(!items.length)el.textContent='没有符合条件的照片。';
  for(const item of items.slice(pg.start,pg.end)){
   const row=document.createElement('div'),file=document.createElement('strong'),desc=document.createElement('span');
   row.className=item.state;file.textContent=item.id+'　'+item.name;desc.textContent=item.verdict;
   row.append(file,desc);el.append(row)
  }
  show('btPages',pg.max>0);$('btEarlier').disabled=!page;$('btLater').disabled=page===pg.max;
  $('btPages').querySelector('span').textContent=(page+1)+' / '+(pg.max+1);el.scrollTop=0
 }
 $('btFilter').onchange=()=>{page=0;showRows()};$('btEarlier').onclick=()=>{page--;showRows()};$('btLater').onclick=()=>{page++;showRows()};showRows()
}
