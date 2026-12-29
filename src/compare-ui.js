// An export-only view. No changes to the source crop, mask, solver or result.
const printPrefs={layout:window.matchMedia('(max-width: 700px)').matches?'tall':'wide',theme:'paper',frame:'face',samples:true,format:'png'};
function printConfig(img,prefs=printPrefs){return ComparePrint.fit(img,ComparePrint.config(img,prefs))}
const draftSheets=new WeakMap();
function proofRenderBatch(img,rs,channel){
 const ctx=img.fx.getContext('2d'),dst=ctx.createImageData(img.w,img.h);
 const gated=Joint.masks(Scene.base(img),rs,channel);
 Tone.render(img.data,gated.face,gated.body,rs.map(r=>r.p),dst.data);
 LocalColor.apply(img.localMap,dst.data,gated.face,gated.body);
 if(img.eyePlan)Sclera.render(dst.data,img.eye.mask,img.eyePlan.p);
 Mouth.apply(img,dst.data);ctx.putImageData(dst,0,0);img.after=dst.data
}
async function printFile(img,o,report,rs,ch){
 const canvas=Vision.canvas(1,1);
 const s=ComparePrint.boxes(img,o),crop=ComparePrint.windowFor(img,o,s);
 let pair=null;
 try{
  // Recover detail from the native bitmap for high-resolution close-ups.
  if(img.W>img.w&&s.panel[0][2]*2>crop[2]*1.03){
   pair=ComparePrint.detail(img,rs,ch,crop,s.panel[0])
  }
  ComparePrint.draw(canvas,img,o,report,2,pair);
  return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('图片编码失败，可改选另一种格式。')),o.format==='jpg'?'image/jpeg':'image/png',.96))
 }finally{
  if(pair)for(const c of pair)c.width=c.height=1;
  canvas.width=canvas.height=1
 }
}
function comparisonEditor(){
 if(!A||!results||solving||busy)return;
 const img=A,rs=results,hasFace=ComparePrint.faceOK(img);
 const ch=$('channel').value;
 const o=draftSheets.get(rs)||{...printConfig(img),notes:['',''],manual:[false,false]};
 let report,previousBox;
 const fields=['printBefore','printAfter'];
 function readVisible(force=false){
  const box=ComparePrint.windowFor(img,o,ComparePrint.boxes(img,o));
  if(!force&&previousBox&&box.every((v,i)=>v===previousBox[i]))return;
  previousBox=box;
  report=ComparePrint.describe(img,rs,match,o);
  $('printCopyHint').textContent=report.notes.some(Boolean)
   ?'左边写问题，右边写改动。清空任意一栏可隐藏说明。'
   :'当前取景里可判断的皮肤太少。试试切到全图，或自己写说明。';
  fields.forEach((id,i)=>{
   if(!o.manual[i])o.notes[i]=report.notes[i];
   if($(id).value!==o.notes[i])$(id).value=o.notes[i]
  })
 }
 draftSheets.set(rs,o);
 const segment=(id,list)=>'<div class="group" id="'+id+'">'+list.map(([val,name])=>'<button data-value="'+val+'">'+name+'</button>').join('')+'</div>';
 modal('前后对比图',
  '<div id="printEditor"><div class="printStage">'+
  '<div id="printMat"><canvas id="printView" aria-label="原片和调整后对比，可拖动两张照片同步取景" tabindex="0"></canvas></div>'+
  '<div class="printHint"><span id="printDirection"></span><button class="plain mini" id="printExpand">'+ico('maximize')+'<span>放大预览</span></button></div></div>'+
  '<div id="printTools">'+
  '<div class="printRow"><span>版式</span>'+segment('printLayout',[['wide','横版'],['tall','竖版']])+'</div>'+
  '<div class="printRow"><span>底色</span>'+segment('printTheme',[['paper','<i class="paperDot"></i>米白'],['ink','<i class="inkDot"></i>炭黑']])+'</div>'+
  '<div class="printRow"><span>取景</span>'+segment('printFrame',[['full','全图'],['face',hasFace?'脸部':'局部']])+'</div>'+
  '<div class="printCrop" id="printCrop"><button class="plain" id="printHome" title="重置取景" aria-label="重置取景">'+ico('rotate-ccw')+'</button><input type="range" id="printZoom" aria-label="两张照片同步缩放" min="1" max="7" step=".01"><output id="printScale"></output></div>'+
  '<label class="check printChecks"><input type="checkbox" id="printSamples">显示取色圆点</label>'+
  '<div class="row printEditTitle"><span>图片说明</span><button id="printRestore" class="plain mini">恢复自动说明</button></div>'+
  '<small class="printCopyHint" id="printCopyHint"></small><label class="printText">原片<textarea rows="2" id="printBefore" maxlength="48" placeholder="留空可隐藏这段说明"></textarea></label>'+
  '<label class="printText">调整后<textarea rows="2" id="printAfter" maxlength="48" placeholder="留空可隐藏这段说明"></textarea></label>'+
  '</div><div class="printFooter"><button id="printBack" class="plain">'+ico('arrow-left')+'返回</button>'+
  '<span id="printDimensions"></span><select id="printFmt" aria-label="保存格式"><option value="png">PNG</option><option value="jpg">JPG</option></select>'+
  '<button id="printSave" class="primary">'+ico('download')+'保存对比图</button></div></div>');
 const canvas=$('printView'),editor=$('printEditor');
 let sheet=null,frameID=0,move=null;
 const sync=()=>{
  if(!editor.isConnected)return;
  for(const [id,val] of [['printFrame',o.frame==='full'?'full':'face'],['printTheme',o.theme],['printLayout',o.layout]]){
   $(id).querySelectorAll('button').forEach(b=>{const sel=b.dataset.value===val;b.classList.toggle('on',sel);b.setAttribute('aria-pressed',sel)})
  }
  $('printSamples').checked=o.samples;$('printFmt').value=o.format;
  $('printZoom').value=o.zoom;$('printScale').textContent=o.zoom.toFixed(1)+'×';
  show('printCrop',o.frame!=='full');
  canvas.classList.toggle('movable',o.frame!=='full');
  $('printDirection').textContent=o.frame==='full'?'保留完整构图':'拖动任一张照片，同步取景';
  editor.classList.toggle('portrait',o.layout==='tall')
 };
 function paint(){
  frameID=0;if(!editor.isConnected)return;
  readVisible();
  sheet=ComparePrint.draw(canvas,img,o,report,1);
  $('printDimensions').textContent=(sheet.w*2)+' × '+(sheet.h*2);
  canvas.style.aspectRatio=sheet.w+'/'+sheet.h;
  sync()
 }
 function request(){
  if(!frameID)frameID=requestAnimationFrame(paint)
 }
 function fit(frame){
  ComparePrint.fit(img,o,frame);
  if(frame==='fill')o.zoom=1.25;
  paint()
 }
 for(const [id,key] of [['printLayout','layout'],['printTheme','theme'],['printFrame','frame']]){
  $(id).querySelectorAll('button').forEach(button=>button.onclick=()=>{
   let val=button.dataset.value;
   printPrefs[key]=val;
   if(key==='frame')return fit(val==='face'&&!hasFace?'fill':val);
   o[key]=val;paint()
  })
 }
 $('printSamples').onchange=e=>{o.samples=printPrefs.samples=e.target.checked;paint()};
 $('printFmt').onchange=e=>{o.format=printPrefs.format=e.target.value};
 $('printHome').onclick=()=>fit(o.frame);
 $('printZoom').oninput=e=>{o.zoom=+e.target.value;request()};
 fields.forEach((id,i)=>{
  $(id).oninput=e=>{o.manual[i]=true;o.notes[i]=e.target.value;request()}
 });
 $('printRestore').onclick=()=>{o.manual=[false,false];readVisible(true);paint()};
 $('printBack').onclick=()=>$('save').click();
 $('printExpand').onclick=()=>{
  const zoomed=editor.classList.toggle('expanded');
  $('printExpand').querySelector('span').textContent=zoomed?'返回编辑':'放大预览';
  $('printDirection').textContent=zoomed?'滑动查看细节':o.frame==='full'?'保留完整构图':'拖动任一张照片，同步取景';
  $('modal').scrollTop=0;
  if(zoomed){const mat=$('printMat');mat.scrollLeft=0;mat.scrollTop=0}
 };
 const hit=e=>{
  const b=canvas.getBoundingClientRect(),x=(e.clientX-b.left)*sheet.w/b.width,y=(e.clientY-b.top)*sheet.h/b.height;
  const box=sheet.panel.find(([a,c,w,h])=>x>=a&&y>=c&&x<a+w&&y<c+h);
  return box&&[x,y,box]
 };
 const center=(x,y,w,h)=>{o.cx=Tone.clip(x,w/2,img.w-w/2);o.cy=Tone.clip(y,h/2,img.h-h/2);request()};
 canvas.onpointerdown=e=>{
  if(move||e.button!==0)return;
  if(editor.classList.contains('expanded')){
   if(e.pointerType==='touch')return;
   const mat=$('printMat');
   move={id:e.pointerId,mat,x:e.clientX+mat.scrollLeft,y:e.clientY+mat.scrollTop};
   canvas.setPointerCapture(e.pointerId);return
  }
  if(o.frame==='full')return;
  const pos=hit(e);if(!pos)return;
  const [x,y,w,h]=sheet.crop;
  move={id:e.pointerId,pos,x:x+w/2,y:y+h/2,w,h};canvas.setPointerCapture(e.pointerId)
 };
 canvas.onpointermove=e=>{
  if(!move||move.id!==e.pointerId)return;
  if(move.mat){move.mat.scrollLeft=move.x-e.clientX;move.mat.scrollTop=move.y-e.clientY;return}
  const b=canvas.getBoundingClientRect(),[a,c,box]=move.pos;
  center(move.x-((e.clientX-b.left)*sheet.w/b.width-a)*move.w/box[2],
         move.y-((e.clientY-b.top)*sheet.h/b.height-c)*move.h/box[3],move.w,move.h)
 };
 canvas.onpointerup=canvas.onlostpointercapture=canvas.onpointercancel=()=>{move=null};
 canvas.onkeydown=e=>{
  if(editor.classList.contains('expanded')||o.frame==='full')return;
  const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(step){e.preventDefault();const [x,y,w,h]=sheet.crop;center(x+w*(.5+step[0]*.035),y+h*(.5+step[1]*.035),w,h)}
 };
 $('printSave').onclick=()=>{
  if(!img||img!==A||rs!==results)return;
  readVisible();
  const conf={...o,notes:o.notes.slice()};
  $('modal').close();
  task('正在生成前后对比图',async()=>{
   const blob=await printFile(img,conf,report,rs,ch);
   Output.save(blob,trimName(img.name)+'_TintLab_'+(conf.layout==='wide'?'Compare':'Portrait')+'.'+conf.format);
   toast('对比图已生成，浏览器将保存图片。')
  })
 };
 paint()
}
