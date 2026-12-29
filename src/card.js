/* Always-on-top readout when Document PiP is available. Otherwise use a plain
 * local popup or, if popups are blocked, a same-document dialog. No image in it. */
let cardWindow=null,cardFollows=false;
function entryFor(label,rs,flag='',meta=recipeContext()){
 const layers=rs.map((r,i)=>({zone:rs.length===1?'全部皮肤':masks[i],q:r.range,lines:[...masksText(r),...paramLines(r.p)]}));
 for(const e of rs[0].tint||[])layers.push({zone:'局部偏色 · '+e.zone,lines:[tintTip(e),...(e.p?paramLines(e.p):[])]});
 if(rs[0]?.eye)layers.push({zone:'眼白 · 独立蒙版',lines:[eyeCaption(rs[0].eye),...paramLines(rs[0].eye.p)]});
 for(const e of rs[0]?.oral||[])layers.push({zone:e.name+' · 独立蒙版',lines:[oralCaption(e),...paramLines(e.p)]});
 return {label,flag,layers,channel:meta.channel+(rs[0]?.scene?' · '+sceneName(rs[0]):meta.useRef?' · '+settingLabel(meta.o):'')}
}
const cardStyle=`
 :root{color-scheme:dark}
 body{margin:0;background:#1b1c20;font:14px/1.55 "Microsoft YaHei","PingFang SC",sans-serif;color:#eee}
 .pad{padding:15px 17px}.pad h2{color:#fff;font-size:15px;overflow-wrap:anywhere;margin:5px 0}
 .pad .top{font-size:12px;letter-spacing:.03em;color:#babcc0}
 .pad .layer{font-size:14px;color:#fdc59e;border-top:1px solid #38393e;padding:13px 0 4px;margin:14px 0 0}
 .pad .line{font-size:14px;padding:4px 0;font-variant-numeric:tabular-nums;color:#f4f3f2;white-space:pre-wrap;overflow-wrap:anywhere}
 .pad footer{font-size:12px;color:#adaeb5;margin:15px 0 0}
 .pad .nav{display:flex;align-items:center;gap:10px;justify-content:space-between;font-size:12px;margin-bottom:12px}
 .pad button{padding:6px 11px;color:#eee;border:1px solid #4b4d52;background:#313237;cursor:pointer;border-radius:7px}
 .pad button:disabled{opacity:.33}
`;
function populate(doc,host,entries,index=0){
 host.replaceChildren();
 const add=(tag,cls,text,root=host)=>{let el=doc.createElement(tag);el.className=cls;el.textContent=text;root.append(el);return el};
 const wrap=add('div','pad','');
 if(!entries.length){add('div','top','TintLab Studio · 等待下一张照片',wrap);return}
 if(entries.length>1){
  const nav=add('div','nav','',wrap),prev=add('button','','上一张',nav);
  add('span','',(index+1)+' / '+entries.length,nav);const next=add('button','','下一张',nav);
  prev.disabled=index===0;next.disabled=index===entries.length-1;
  prev.onclick=()=>populate(doc,host,entries,index-1);next.onclick=()=>populate(doc,host,entries,index+1)
 }
 const e=entries[index];
 add('div','top','TintLab Studio  ·  '+e.channel,wrap);add('h2','',e.label,wrap);
 if(e.flag)add('div','top',e.flag,wrap);
 for(let l of e.layers){
  const layer=add('div','layer','',wrap);const label=add('label','','',layer);const check=add('input','','',label);check.type='checkbox';check.style.cssText='margin:0 8px 0 0;accent-color:#a4deca;vertical-align:middle';
  label.append(doc.createTextNode(l.zone));check.onchange=()=>{label.style.color=check.checked?'#9ee3c4':'';label.style.textDecoration=check.checked?'line-through':''};
  for(let line of l.lines){
   const el=add('div','line',line,wrap);
   if(line.includes('减去 →')){el.style.color='#ffc69c';el.style.background='#3e3029';el.style.borderRadius='7px';el.style.padding='7px 9px';el.style.margin='5px 0';
    const q=Joint.steps(l.q).find(s=>line.includes(s.name))?.range;
    if(q){
     const track=add('div','','',el);track.style.cssText='margin:6px 2px 0;height:12px;border-radius:2px;background:linear-gradient(90deg,#0f1013,#dcdedf);position:relative';
     const tint=add('div','','',track);tint.style.cssText='position:absolute;inset:0;background:#fb9765a8;clip-path:polygon('+q[0]+'% 100%,'+q[1]+'% 0,'+q[2]+'% 0,'+q[3]+'% 100%)';
     q.forEach((x,j)=>{const spot=add('i','','',track);spot.style.cssText='position:absolute;transform:translate(-50%,-50%);height:5px;width:5px;border:1px solid #ffc092;background:#121317;border-radius:50%;left:'+x+'%;top:'+(j===0||j===3?100:0)+'%'})
    }}
  }
 }
 add('footer','',!e.channel.startsWith('标准皮肤')?'要在像素蛋糕里照填，请先切回标准并重新计算。':'仅填写所列参数。分区时不要叠加全部皮肤。',wrap)
}
function followCard(){
 if(!cardWindow||cardWindow.closed||!cardFollows)return;
 const dst=cardWindow.document;
 populate(dst,dst.body,results&&A?[entryFor(A.name,results,desc())]:[])
}
async function openCard(entries,follow=false){
 cardFollows=follow;
 try{
  if(!cardWindow||cardWindow.closed){
   if(window.documentPictureInPicture)try{cardWindow=await window.documentPictureInPicture.requestWindow({width:398,height:590})}catch{}
   if(!cardWindow||cardWindow.closed)cardWindow=window.open('','_blank','popup,width=395,height=545');
   if(!cardWindow)throw Error('popup blocked');
   const doc=cardWindow.document,css=doc.createElement('style');
   css.textContent=cardStyle;doc.head.append(css);doc.title='TintLab Studio · 参数对照'
  }
  const doc=cardWindow.document;populate(doc,doc.body,entries);cardWindow.focus()
 }catch{
  cardWindow=null;
  if($('modal').open){
   if(!$('inlineCard')){const el=document.createElement('div');el.id='inlineCard';$('batchPin').after(el)}
  }else modal('参数对照','<div id="inlineCard"></div>');
  populate(document,$('inlineCard'),entries)
 }
}
$('pin').onclick=()=>{if(results)openCard([entryFor(A.name,results,desc())],true)};
window.addEventListener('pagehide',()=>{if(cardWindow&&!cardWindow.closed)cardWindow.close()});
// Render a parameter-only card, never the user's photo or thumbnails.
async function makeCard(filename,rs,meta=recipeContext()){
 const S=2,cv=Vision.canvas(600*S,2912*S),c=cv.getContext('2d',{alpha:false});
 c.scale(S,S);const peach='#ffc3a3',green='#9be5cf',white='#f6f3ef',muted='#b2b5be',bg='#16171b';
 function box(x,y,w,h,color,r=8){
  c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()
 }
 function write(t,x,y,n=14,color=white,w=400,align='left',max=523){
  c.font=w+' '+n+'px "Segoe UI","Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
  c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';c.fillText(t,x,y,max)
 }
 const line=y=>box(41,y,518,1,'#393b42',0);
 box(0,0,600,2912,bg,0);
 c.fillStyle=peach;c.beginPath();c.arc(43,42,14,0,2*Math.PI);c.fill();c.fillStyle='#bd6650';c.beginPath();c.arc(43,42,14,.12*Math.PI,1.12*Math.PI);c.fill();
 c.fillStyle=bg;c.beginPath();c.arc(43,42,6,0,Math.PI*2);c.fill();
 write('TintLab',67,42,22,white,700);write('STUDIO   /   {{TL_VERSION}}',155,43,11,peach,600);
 write('像素蛋糕  ·  局部调色',570,42,14,muted,500,'right');
 write(filename,30,88,23,white,650,'left',537);write(meta.look+'   /   '+(meta.o.detail?'精细':'快捷')+'   /   '+meta.channel+(rs[0].scene?'   /   '+sceneName(rs[0]):meta.useRef?'   /   '+settingLabel(meta.o):''),30,119,14,muted,500,'left',536);
 let y=147;
 for(let [i,r] of rs.entries()){
  const p=r.p,q=r.range,rows=Joint.steps(q),hasCurve=p.slice(1,4).some(Boolean),colorGroups=names.map((name,j)=>({name,j,vals:p.slice(4+4*j,8+4*j)})).filter(v=>v.vals.some(Boolean));
  const active=p.some(Boolean);
  const h=active?77+(r.earTip?34:0)+(edgeTip(r)?34:0)+(lipNote(r)?40:0)+(rows.length?36+rows.length*108:40)+(p[0]?42:0)+(hasCurve?65:0)+(colorGroups.length?60+colorGroups.length*41:0)+17:115;
  const bottom=y+h;
  box(24,y,552,h,'#22242a',15);
  box(42,y+17,35,27,'#48352e',7);write('0'+(i+1),59,y+30,14,peach,700,'center');
  write('所有人  /  '+(rs.length===1?'全部皮肤':masks[i]),90,y+30,17,white,600);
  write(r.guard?'自然肤色保护':'预测 ΔE00    '+r.before.toFixed(2)+' → '+r.after.toFixed(2),558,y+30,13,green,500,'right');
  y+=58;line(y);y+=12;
  if(!active)write(r.tint?.length?'保留整体肤色，只调下方列出的局部。':'已接近目标，跳过这一区。',43,y+11,14,green);
  else{
   if(r.earTip){write(r.earTip,43,y+12,13,peach,550,'left',507);y+=34}
   if(lipNote(r)){write(lipNote(r),43,y+13,13,peach,550,'left',507);y+=40}
   if(rows.length){
    write('编辑蒙版  →  减去  →  亮度范围',43,y+12,15,white,600);write(rows.length===2?'同组分两次减去 · 反相关闭':'反相关闭',558,y+12,13,muted,400,'right');y+=36;
    for(const row of rows){
     const u=row.range;box(42,y,516,98,'#312b29');
     write('减去'+row.name,56,y+19,14,peach,600);
     write('左   '+u[0]+' / '+u[1],336,y+19,16,white,600,'right');
     write('右   '+u[2]+' / '+u[3],542,y+19,16,white,600,'right');
     const g=c.createLinearGradient(60,0,540,0);
     g.addColorStop(0,'#0a0c0f');g.addColorStop(1,'#d6d4d2');box(60,y+38,480,32,g,2);
     c.lineWidth=2.2;c.strokeStyle='#f29e70';
     c.beginPath();c.moveTo(60,y+68);
     for(const [j,v] of u.entries())c.lineTo(60+4.8*v,y+(j===0||j===3?68:40));
     c.lineTo(540,y+68);c.stroke();c.fillStyle='#f899644d';c.fill();
     u.forEach((v,j)=>{
      c.beginPath();c.arc(60+v*4.8,y+(j===0||j===3?68:40),4.2,0,Math.PI*2);
      c.fillStyle='#1c1c1f';c.fill();c.strokeStyle=peach;c.lineWidth=1.5;c.stroke()
     });
     for(let t of [0,25,50,75,100])write(t,60+4.8*t,y+84,11,muted,400,'center');
     y+=108
    }
   }else{write(lipNote(r)?'以上选区无需减去亮度范围。':'使用原皮肤选区，无需减去亮度范围。',43,y+15,14,green);y+=40}
   if(edgeTip(r)){write(edgeTip(r),43,y+12,13,peach,550,'left',507);y+=34}
   if(p[0]){write('曝光',43,y+19,15);write(ev(p)+' EV',556,y+19,17,peach,650,'right');y+=42}
   if(hasCurve){
    write('RGB 总曲线  ·  输入 → 输出',43,y+13,14);
    Tone.nodes.forEach((x,k)=>{box(43+104*k,y+29,97,27,'#33353b');write(x+' → '+(x+(k===0||k===4?0:p[k])),91+104*k,y+42,13,white,550,'center')});y+=65
   }
   if(colorGroups.length){
    write('可选颜色  ·  相对',43,y+18,15,white,600);y+=34;
    ['色组','青','洋红','黄','黑'].forEach((s,j)=>write(s,j?130+j*99:43,y+12,13,muted,400,j?'center':'left'));y+=26;
    for(const g of colorGroups){
     line(y);box(44,y+16,9,9,colors[g.j],5);write(g.name,62,y+21,14);
     g.vals.forEach((v,j)=>write(sign(v),229+j*99,y+21,17,v?peach:'#8e929b',600,'center'));y+=41
    }
   }
  }
  y=bottom+14
 }
 if(rs[0]?.tint?.length){
  const layers=rs[0].tint;
  const limit=Math.max(1,Math.min(layers.length,Math.floor((2800-y-225*((rs[0].eye?1:0)+(rs[0].oral?.length||0))-73)/62)));
  box(24,y,552,65+limit*62,'#22292c',14);
  write('局部偏色  ·  各建一层软画笔蒙版',43,y+23,16,green,600);
  write('可选颜色使用相对模式、中性色。数值为近似值。'+(limit<layers.length?'其余区域见 TXT。':''),43,y+46,13,muted);y+=62;
  for(const e of layers.slice(0,limit)){
   line(y);write(e.zone+' · 偏'+e.label+'    距左 '+e.xy[0]+'%  距顶 '+e.xy[1]+'%',43,y+17,14,white,560);
   write(e.p?'青  '+sign(e.p[12])+'       洋红  '+sign(e.p[13])+'       黄  '+sign(e.p[14])+'       黑  0':'偏差较小，建议网页导出。',43,y+41,14,peach,500);y+=62
  }
  y+=17
 }
 const extras=[...(rs[0]?.eye?[{...rs[0].eye,name:'眼白',kind:'eye'}]:[]),...(rs[0].oral||[])];
 for(const [idx,e] of extras.entries()){
  box(24,y,552,209,'#20292b',15);
  box(42,y+17,35,27,'#29433f',7);write('0'+(rs.length+1+idx),59,y+30,14,green,700,'center');
  write('人物  /  '+e.name,90,y+30,17,white,600);write('独立新建蒙版',558,y+30,13,green,500,'right');
  line(y+55);write(e.kind==='eye'?eyeCaption(e):oralCaption(e),43,y+78,13,green,500);
  write('可选颜色  ·  相对',43,y+113,15,white,600);
  ['色组','青','洋红','黄','黑'].forEach((s,j)=>write(s,j?130+j*99:43,y+143,13,muted,400,j?'center':'left'));
  line(y+159);
  names.forEach((name,i)=>{
   const vals=e.p.slice(4+i*4,8+i*4);if(!vals.some(Boolean))return;
   box(44,y+177,9,9,colors[i],5);write(name,62,y+181,14);
   vals.forEach((v,j)=>write(sign(v),229+j*99,y+181,17,v?green:'#929ba0',600,'center'))
  });
  y+=223
 }
 write(rs[0].tint?.length?'每处偏色分别选区，按图中位置羽化边缘，勿全脸叠加。':extras.length?'按卡片编号分别建层，独立选区勿叠加到皮肤。':rs.length===2?'脸和身体分别建层，勿叠加全部皮肤。':'在相同底图的新皮肤蒙版中填写。',30,y+12,13,white);
 write(meta.o.channel==='none'?'参数为模拟值，未列项保持默认。请核对蒙版，并用导出成片复核。':'要在像素蛋糕里照填，请先切回标准并重新计算。',30,y+39,13,muted);
 const dst=Vision.canvas(cv.width,(y+68)*S);dst.getContext('2d').drawImage(cv,0,0);
 cv.width=1;
 const file=await new Promise((resolve,reject)=>dst.toBlob(blob=>blob?resolve(blob):reject(Error('参数卡生成失败')),'image/png'));
 dst.width=1;return file
}
// Optional diagnostic, only on explicit export. These are actual processed
// pixels, with the exact same skin and lip treatment in both columns.
async function eyeComparison(){
 const eyes=A.eye,pre=beforeEye(A),post=A.fx;
 const W=1240,w=572,x0=36,x1=632,cols=[x0,x1],head=172,h=312,step=330;
 const total=head+step*eyes.boxes.length+127,c=Vision.canvas(W,total),p=c.getContext('2d',{alpha:false});
 p.fillStyle='#17191d';p.fillRect(0,0,W,total);
 const green='#a3e5d3',white='#f3f0ea',muted='#bdc0cb';
 function label(s,x,y,size=26,color=white,weight=500){
  p.fillStyle=color;p.font=weight+' '+size+'px "Segoe UI","Noto Sans CJK SC","Microsoft YaHei","PingFang SC",sans-serif';p.textBaseline='middle';p.fillText(s,x,y)
 }
 label('眼白校色',x0,59,41,white,650);
 ComparePrint.logo(p,W-208,36,44,white);
 label('未调眼白',x0,133,28,white,550);label('调整后',x1,133,28,green,550);
 eyes.boxes.forEach((a,i)=>{
  const y=head+step*i,span=a.size*.99;
  [pre,post].forEach((src,k)=>{
   const x=cols[k];p.save();p.beginPath();p.roundRect(x,y,w,h,15);p.clip();
   p.imageSmoothingQuality='high';p.drawImage(src,x+w/2-a.x*w/span,y+h/2-a.y*w/span,src.width*w/span,src.height*w/span);
   p.restore()
  })
 });
 const y=total-92;
 label(A.eyePlan?.green>.25?'减轻眼白里的黄绿，留一点现场的暖光。':'减轻灯光留在眼白里的颜色。',x0,y,28,green,550);
 label('两边的肤色和唇色相同，眼白没有额外提亮。',x0,total-39,22,muted);
 const result=await new Promise((ok,fail)=>c.toBlob(b=>b?ok(b):fail(Error('生成对比图失败')),'image/png'));
 c.width=1;return result
}
