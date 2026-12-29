/* TintLab comparison print. Identical geometry and resampling for both plates. */
const ComparePrint=(()=>{
'use strict';
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const colors={
 paper:{paper:'#f6f4ee',ink:'#262522',sub:'#655f58',hair:'#ccc7bf',accent:'#984b3b'},
 ink:{paper:'#1c1c1c',ink:'#f3efe9',sub:'#bcb7b2',hair:'#56524e',accent:'#edb39c'}
};
const sans='"Helvetica Neue",Arial,"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
const serif='"Songti SC","STSong","Noto Serif CJK SC","Source Han Serif SC","SimSun","PingFang SC","Microsoft YaHei",serif';
function logo(g,x,y,size,ink){
 g.save();g.translate(x,y);g.scale(size/36,size/36);
 const arc=(x,y,r,c)=>{g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()};
 arc(18,18,17,'#ffd4aa');
 g.fillStyle='#ef9474';g.fill(new Path2D('M1 18A17 17 0 0 0 30 30L6 6A17 17 0 0 0 1 18Z'));
 g.fillStyle='#b5534a';g.fill(new Path2D('M18 35c5 0 9-2 12-5L18 18 6 30c3 3 7 5 12 5Z'));
 arc(18,18,7.75,'#191a1e');arc(28,8,3.4,'#fff6e9');
 g.fillStyle=ink;g.textAlign='left';g.textBaseline='alphabetic';
 g.font='bold 29.8px '+sans;
 let left=41;
 for(const t of 'TintLab'){g.fillText(t,left,28.4);left+=g.measureText(t).width-1.53}
 g.restore()
}
function faceOK(img){return !!(img.count===1&&img.faceRect?.size>34&&img.stats?.set[0]?.all?.length>=16)}
function config(img,pref={}){
 const useFace=(pref.frame||'face')==='face'&&faceOK(img);
 return {layout:pref.layout||'wide',theme:pref.theme||'paper',samples:pref.samples!==false,
  frame:useFace?'face':'full',zoom:1,cx:img.w/2,cy:img.h/2,format:pref.format||'png'}
}
function boxes(img,o){
 const vertical=o.layout==='tall',full=o.frame==='full'&&o.zoom===1;
 const aspect=img.w/img.h,stack=full&&aspect>=(vertical?1.08:1.86);
 const w=vertical?1200:1800;
 let h=vertical?1500:1080,panel,labels;
 if(vertical){
  panel=stack?[[48,140,776,580],[48,815,776,580]]:[[48,140,544,863],[608,140,544,863]];
  labels=stack?[759,1433]:[1054,1054]
 }else{
  if(full&&!stack)h=clamp(Math.round(630/aspect)+150,686,1080);
  panel=stack?[[46,38,1276,430],[46,558,1276,430]]:[[46,44,630,h-150],[692,44,630,h-150]];
  labels=stack?[505,1025]:[h-53,h-53]
 }
 const [,,W,H]=panel[0];
 if(full){
  const k=Math.min(W/img.w,H/img.h),dw=Math.max(1,Math.round(img.w*k)),dh=Math.max(1,Math.round(img.h*k));
  for(const [i,box] of panel.entries()){
   box[0]+=Math.round((W-dw)/2);box[1]+=Math.round((H-dh)/2);box[2]=dw;box[3]=dh;
   labels[i]=box[1]+dh+(stack?37:52)
  }
 }
 return {w,h,vertical,stack,panel,labels}
}
function windowFor(img,o,sheet){
 const [,,pw,ph]=sheet.panel[0];
 if(o.frame==='full'&&o.zoom===1)return [0,0,img.w,img.h];
 const ratio=pw/ph;
 const h=Math.min(img.h,img.w/ratio)/o.zoom,w=h*ratio;
 return [clamp(o.cx-w/2,0,img.w-w),clamp(o.cy-h/2,0,img.h-h),w,h]
}
function fit(img,o,frame=o.frame){
 o.zoom=1;o.cx=img.w/2;o.cy=img.h/2;
 o.frame=frame==='face'&&faceOK(img)?'face':frame==='fill'?'fill':'full';
 if(o.frame==='face'){
  const {size,x,y}=img.faceRect;
  const [,,pw,ph]=boxes(img,o).panel[0],max=Math.min(img.h,img.w*ph/pw);
  o.zoom=clamp(max/Math.max(1.22*size,.86*size*ph/pw),1,7);
  o.cx=x;o.cy=y-.075*size
 }
 return o
}
// Keep the overall observation and the local detail on separate lines.
// A user-supplied line break follows the same hierarchy in the editor and file.
function pairedLines(g,parts,x,y,width,space,size,theme){
 const split=(text,font,px)=>{
  g.font=font;
  const lines=[];
  const max=width-px*.45;
  const units=text.match(/[^，。！？!?]+[，。！？!?]?/gu)||[text];
  let line='';
  for(const unit of units){
   if(line&&g.measureText(line+unit).width>max){lines.push(line);line=''}
   for(const c of unit){
    if(line&&g.measureText(line+c).width>max&&!'，。、：！？）」』）】,.!?'.includes(c)){
     lines.push(line);line=''
    }
    line+=c
   }
  }
  if(line)lines.push(line);
  return lines
 };
 const [first,...rest]=parts;
 let layout=[];
 for(let px=size;px>=12;px-=.5){
  const small=px*.79,primary='400 '+px+'px '+serif,secondary='400 '+small+'px '+sans;
  const a=split(first,primary,px),b=split(rest.join(' '),secondary,small);
  const h=(a.length-1)*px*1.44;
  layout=a.map((v,i)=>[v,i*px*1.44,primary,theme.ink])
   .concat(b.map((v,i)=>[v,h+px*1.55+i*small*1.46,secondary,theme.sub]));
  if(layout.at(-1)[1]+px*.9<=space)break
 }
 g.textAlign='left';g.textBaseline='middle';
 for(const [line,offset,font,color] of layout){
  g.fillStyle=color;g.font=font;g.fillText(line,x,y+offset,width)
 }
}
function block(g,text,x,y,width,space,size,theme){
 const parts=text.trim().split(/\r?\n/u).map(v=>v.trim()).filter(Boolean);
 if(parts.length>1)return pairedLines(g,parts,x,y,width,space,size,theme);
 const chars=Array.from(text.trim().replace(/\s+/g,' '));
 const breaks='，。、：！？）」』）】,.!?”’';
 if(!chars.length)return;
 const wrap=(px,limit)=>{
  g.font='400 '+px+'px '+serif;
  const out=[];let line='';
  for(const c of chars){
   if(line&&g.measureText(line+c).width>limit&&!breaks.includes(c)){
    out.push(line.trim());line=''
   }
   line+=c
  }
  if(line.trim())out.push(line.trim());
  return out
 };
 let px=size,lines,dy;
 for(;;){
  dy=px*1.56;lines=wrap(px,width-px*.45);
  if(px<=16||((lines.length-1)*dy+px*1.10<=space&&lines.every(t=>g.measureText(t).width<=width+2)))break;
  px-=.5
 }
 // Prefer complete phrases and avoid a single trailing character.
 const words=text.trim().replace(/\s+/g,' ').match(/[^，。！？!?]+[，。！？!?]?/gu);
 if(words&&words.length<=4&&words.length>1){
  const groups=words.slice();
  for(let i=0;i<groups.length-1;i++){
   if(g.measureText(groups[i]+groups[i+1]).width<=width-2){groups.splice(i,2,groups[i]+groups[i+1]);i--}
  }
  if(groups.length*dy-dy+px*1.1<=space&&groups.every(t=>g.measureText(t).width<=width+2))lines=groups
 }
 if(lines.length>1&&Array.from(lines.at(-1)).length<=2){
  const test=wrap(px,width-1.9*px);if(test.length<=lines.length)lines=test
 }
 g.fillStyle=theme.ink;g.textAlign='left';g.textBaseline='middle';
 for(let i=0;i<lines.length;i++)g.fillText(lines[i],x,y+i*dy,width)
}
function draw(canvas,img,o,report,scale=1,pair=null){
 const sheet=boxes(img,o),{w,h,panel,vertical,labels,stack}=sheet,colorset=colors[o.theme]||colors.paper;
 const {paper,ink,sub,hair,accent}=colorset;
 if(canvas.width!==Math.round(w*scale))canvas.width=Math.round(w*scale);
 if(canvas.height!==Math.round(h*scale))canvas.height=Math.round(h*scale);
 const g=canvas.getContext('2d',{alpha:false,colorSpace:'srgb'});
 if(!g)throw Error('画布空间不足，请关闭其他大图后重试。');
 g.setTransform(scale,0,0,scale,0,0);g.fillStyle=paper;g.fillRect(0,0,w,h);
 const crop=windowFor(img,o,sheet),photos=pair||[img.canvas,img.fx];
 g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
 const rect=(x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h)};
 const text=(s,x,y,size,weight,color,space=0)=>{
  g.textBaseline='middle';g.textAlign='left';g.fillStyle=color;g.font=weight+' '+size+'px '+sans;
  if(!space){g.fillText(s,x,y);return}
  for(const ch of s){g.fillText(ch,x,y);x+=g.measureText(ch).width+space}
 };
 if(vertical)logo(g,46,37,61,ink);
 else logo(g,1371,45,60,ink);
 // Use a common raster origin in both panels. This avoids subpixel
 // rounding differences when the browser scales a fractional source crop.
 const tile=scale===2?Vision.canvas(panel[0][2]*scale,panel[0][3]*scale):null;
 const tc=tile?.getContext('2d',{alpha:false,colorSpace:'srgb'});
 if(tc){tc.imageSmoothingEnabled=true;tc.imageSmoothingQuality='high'}
 for(let i=0;i<2;i++){
  const box=panel[i],x=box[0],y=labels[i];
  const src=pair?[0,0,photos[i].width,photos[i].height]:crop;
  if(tc){
   tc.fillStyle=paper;tc.fillRect(0,0,tile.width,tile.height);
   tc.drawImage(photos[i],...src,0,0,tile.width,tile.height);
   g.drawImage(tile,...box)
  }else g.drawImage(photos[i],...src,...box);
  const section=i?'调整后':'原片',label=i?'AFTER':'BEFORE',band=report.palette?.[i];
  const captionX=box[2]<340?(vertical?(i?608:48):(i?692:46)):x;
  const compact=vertical&&!stack;
  if(!compact)text(label,captionX,y,vertical?22:19,600,sub,3.1);
  const X=vertical?(stack?864:(i?608:48)):1376;
  const Y=vertical?(stack?(i?978:301):1120):(i?.565*h:Math.max(192,.27*h));
  const W=vertical?(stack?288:537):374;
  const titleSize=vertical?32:23;
  const note=(o.notes||report.notes)[i];
  if(note.trim()||compact){
   text(section,X,Y,titleSize,550,accent,2);
   const lineX=X+(i?3:2)*(titleSize+2)+23;
   if(!compact)rect(lineX,Y,W+X-lineX,1.3,hair);
   const short=!vertical&&h<850;
   block(g,note,X,Y+(compact?93:short?52:69),W,compact?238:stack&&vertical?345:short?h*.22:255,compact?44:short?30:33,colorset)
  }
  if(band&&o.samples){
   const start=compact?X+W-142:captionX+152;
   const step=compact?31:24,rad=compact?18:14;
   for(const [j,col] of band.entries()){
    g.beginPath();g.arc(start+j*step,compact?Y:y-1,rad,0,Math.PI*2);
    g.fillStyle='rgb('+col.join(',')+')';g.fill()
   }
  }
 }
 if(tile)tile.width=tile.height=1;
 return {...sheet,crop}
}
// Both photos are decoded from the same source rectangle. Only resample
// the alpha maps. The brightness range is evaluated on the cropped source.
function detail(img,rs,channel,crop,box){
 const [x,y,w,h]=crop,sx=img.W/img.w,sy=img.H/img.h;
 const W=Math.max(1,Math.min(2*box[2],Math.round(sx*w))),H=Math.max(1,Math.min(2*box[3],Math.round(sy*h)));
 const src=Vision.canvas(W,H),dst=Vision.canvas(W,H),mask=Vision.canvas(img.w,img.h);
 const a=src.getContext('2d',{willReadFrequently:true,colorSpace:'srgb'}),b=dst.getContext('2d',{willReadFrequently:true,colorSpace:'srgb'});
 a.imageSmoothingQuality='high';
 a.drawImage(img.bitmap,x*sx,y*sy,w*sx,h*sy,0,0,W,H);
 const map=mask.getContext('2d'),pix=map.createImageData(img.w,img.h),base=Scene.base(img);
 for(let i=0,j=0;i<base.face.length;i++,j+=4){
  pix.data[j]=base.face[i];pix.data[j+1]=base.body[i];
  if(img.eyePlan)pix.data[j+2]=img.eye.mask[i];
  pix.data[j+3]=255
 }
 map.putImageData(pix,0,0);
 b.drawImage(mask,x,y,w,h,0,0,W,H);mask.width=1;
 const md=b.getImageData(0,0,W,H).data,face=new Uint8Array(W*H),body=new Uint8Array(W*H);
 for(let i=0;i<face.length;i++){
  face[i]=md[i*4];body[i]=Math.min(255-face[i],md[i*4+1])
 }
 const buf=a.getImageData(0,0,W,H),gate=Joint.masks({face,body,data:buf.data,details:img.details},rs,channel,{W,H,y:0,crop});
 Tone.render(buf.data,gate.face,gate.body,rs.map(q=>q.p));
 if(img.localMap?.active)LocalColor.apply(img.localMap,buf.data,gate.face,gate.body,{W,H,y:0,crop});
 if(img.eyePlan)Sclera.render(buf.data,md,img.eyePlan.p,4,2);
 if(img.mouth?.layers?.length){
  const m=img.mouth;
  Mouth.apply({w,h,mouth:{...m,x0:m.x0-x,y0:m.y0-y}},buf.data,W,H)
 }
 b.putImageData(buf,0,0);
 return [src,dst]
}
function describe(img,rs,match=false,o=null){
 const box=o?windowFor(img,o,boxes(img,o)):null;
 return CompareNotes.describe(img,rs,match,box)
}
return {describe,detail,config,faceOK,fit,boxes,windowFor,draw,logo}
})();
