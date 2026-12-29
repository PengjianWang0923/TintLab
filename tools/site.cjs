'use strict';
// Build a standalone project site with no root-relative dependencies.
// Keep the exact published offline HTML reproducible, including its update stamp.
const fs=require('node:fs');
module.exports=function site({text,fields,read,sum,streams,runtime}){
 const out='dist/site', web=name=>read('web/'+name);
 const replace=(needle,body)=>{
  const i=text.indexOf(needle);
  if(i===-1||text.indexOf(needle,i+1)!==-1)throw Error('Ambiguous web build marker: '+needle.slice(0,70));
  text=text.slice(0,i)+body+text.slice(i+needle.length)
 };
 const section=(first,stop,body)=>{
  const i=text.indexOf(first),j=text.indexOf(stop,i+first.length);
  if(i<0||j<=i)throw Error('Missing web section '+first);
  replace(text.slice(i,j),body)
 };
 fs.rmSync(out,{force:true,recursive:true});
 fs.mkdirSync(out+'/assets',{recursive:true});
 const sources={};
 for(const [id,data] of Object.entries(streams)){
  const meta=runtime[id],path='assets/'+id+'-'+meta.sha256.slice(0,16)+'.bin';
  fs.writeFileSync(out+'/'+path,data);
  sources[id]={path,...meta}
 }
 const description='人像肤色校正工具。单张调色、参考匹配、批量出片，也能生成像素蛋糕调色步骤和 Photoshop 蒙版。照片只在你的浏览器里处理。';
 const title='TintLab Studio · 人像肤色校正';
 const icon=read('docs/tintlab.svg').split('<g transform="translate(18 16) scale(1.46)">')[1].split('</g>')[0];
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">'+icon+'</svg>';
 replace('<title>TintLab Studio {{TL_VERSION}} · 肤色校准工作室</title>',[
  '<title>'+title+'</title>',
  '<meta name="description" content="'+description+'">',
  '<meta name="theme-color" content="#191a1e">',
  '<meta property="og:type" content="website">',
  '<meta property="og:title" content="'+title+'">',
  '<meta property="og:description" content="'+description+'">',
  '<link rel="icon" href="data:image/svg+xml,'+encodeURIComponent(svg)+'">',
 ].join('\n'));
 replace('</style></head>',web('site.css')+'</style></head>');
 replace('<!-- TL_RUNTIME_V1 -->','');
 replace('<div class="privacy"><i data-i="lock-keyhole"></i>本地修图，照片不上传</div>',web('status.html'));
 replace('<span id="substatus">运算只在本机进行</span>','<span id="substatus">运算只在本机进行</span><div class="webLoading" id="webBusy" hidden></div>');
 section('<template id="updateTemplate">','<details><summary>关于 TintLab 与使用许可',web('guide.html')+'\n');
 replace(' · 离线单文件版',' · 网页版');
 replace('当前正式版 {{TL_VERSION}}','当前网页版 {{TL_VERSION}}');
 replace(read('src/update.js'),web('loader.js'));
 replace(read('src/update-ui.js'),web('updates.js'));
 section('async function unpack(id){','function canvas(w,h)',"const unpack=id=>TLWeb.unpack(id);\n");
 replace("if('requestIdleCallback' in window)requestIdleCallback(()=>Vision.warmup(),{timeout:1450});","TLWeb.start(Vision.warmup);");
 replace("task.catch(()=>{task=null})","task.catch(()=>{task=null;TLWeb.initFailed()})");
 replace('if(files.length>2||files.length===2&&!match){batchDialog(files);return}',"if(files.length>2||files.length===2&&!match){if(TLWeb.manual){toast('当前浏览器只能手动选区，请一次选择一张照片。');return}batchDialog(files);return}");
 replace('const {w,h,data}=img,s=shrink(img.canvas,640);',"const {w,h,data}=img;if(TLWeb.manual)return {face:new Uint8Array(w*h),body:new Uint8Array(w*h),count:0,manual:true,failedAt:'init',landmarkOK:false};const s=shrink(img.canvas,640);");
 replace("if(one.manual||two?.manual)toast(","if(TLWeb.manual){$('plainPaint').click();toast('用普通笔涂出皮肤，橡皮擦去多选处，然后点「完成选区」。',6500)}else if(one.manual||two?.manual)toast(");
 replace("const [code,loader,wasm,model]=await Promise.all(['vision','loader','wasm','skin'].map(unpack));","const [code,loader,wasm,model,faceModel]=await Promise.all(['vision','loader','wasm','skin','face'].map(unpack));");
 replace("modelAssetBuffer:await unpack('face')","modelAssetBuffer:faceModel");
 replace('自动识别没能启动。请用电脑上的 Chrome 或 Edge 打开完整的离线文件。','自动识别未启动。可用画笔手动选区，或检查网络后重新导入。');
 replace("$('guideUpdate').onclick=()=>updateCenter(true);","$('guideUpdate').onclick=()=>updateCenter(true);\n initWebGuide();");
 const vars={...fields,CONNECT:"'self'",SOURCES:JSON.stringify(sources)};
 text=text.replace(/\{\{TL_([A-Z]+)\}\}/g,(_,k)=>{
  if(!Object.hasOwn(vars,k))throw Error('Unknown web variable: '+k);
  return vars[k]
 });
 const stamp=sum(text);
 replace('name="tintlab-build" content="'+vars.STAMP+'"','name="tintlab-build" content="'+stamp+'"');
 fs.writeFileSync(out+'/index.html',text);
 fs.writeFileSync(out+'/version.json',JSON.stringify({product:'tintlab-site',version:fields.VERSION,build:stamp})+'\n');
 fs.writeFileSync(out+'/.nojekyll','\n');
 console.log('Web · '+Buffer.byteLength(text)+' bytes · '+fields.REPO+' · '+stamp.slice(0,12))
};
