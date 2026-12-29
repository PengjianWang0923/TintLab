'use strict';
// Real touch input, two points. First point fully selected, second in the
// nearby background. Arguments use 0..1 fractions of the oriented image.
const {chromium}=require('playwright-core'),{pathToFileURL}=require('node:url');
const path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const [input,...coords]=process.argv.slice(2),xy=coords.map(Number);
 assert(input&&xy.length===4&&xy.every(x=>x>0&&x<1),'node tests/edge-flow.cjs image skinX skinY backgroundX backgroundY');
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-unsafe-swiftshader']});
 try {
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  p.setDefaultTimeout(90000);
  await p.context().setOffline(true);const err=[];
  p.on('pageerror',e=>err.push(e.message));p.on('request',r=>{if(/^https?:/i.test(r.url()))err.push(r.url())});
  await p.addInitScript(()=>{
   const draw=CanvasRenderingContext2D.prototype.drawImage;
   CanvasRenderingContext2D.prototype.drawImage=function(canvas,...args){
    if(this.canvas.id==='view'&&canvas instanceof HTMLCanvasElement)window.__layer={canvas,args};
    return draw.call(this,canvas,...args)
   }
  });
  await p.goto(pathToFileURL(path.resolve(__dirname,'../dist/TintLab-Studio.html')).href);
  const ready=async()=>{await p.locator('#wait').waitFor({state:'hidden'});await p.waitForSelector('aside[aria-busy=false] #copy:enabled')};
  const tap=s=>p.locator(s).tap();
  await p.setInputFiles('#upload',input);await ready();await tap('#mask');
  const state=()=>p.evaluate(xy=>{
   const {canvas,args:[l,t,w,h]}=window.__layer,r=document.querySelector('#view').getBoundingClientRect();
   return [0,2].map(i=>({
    point:[r.x+l+xy[i]*w,r.y+t+xy[i+1]*h],
    color:[...canvas.getContext('2d').getImageData(Math.floor(xy[i]*canvas.width),Math.floor(xy[i+1]*canvas.height),1,1).data]
   }))
  },xy);
  for(const width of [320,360,390,430,740,768,1024,1430,390]){
   await p.setViewportSize({width,height:844});await p.waitForTimeout(100);
   assert.deepEqual(await p.evaluate(()=>['#maskBar','.penTools','.penAdjust','#notices'].filter(id=>{
    const el=document.querySelector(id),r=el.getBoundingClientRect();
    return el.scrollWidth>el.clientWidth+1||r.left<0||r.right>innerWidth+1
   })),[],'toolbar overflow at '+width);
  }
  const initial=await state();assert(initial[0].color[3]>=145&&initial[1].color[3]===0,'choose reliable positions');
  await tap('#edgeCheck');assert.equal(await p.getAttribute('#edgeCheck','aria-pressed'),'true');
  await tap('[data-check=alpha]');
  let result=await state();assert(result[0].color[0]>238);assert.equal(result[1].color[0],0);
  for(const [mode,bg] of [['white',255],['black',0]]){
   await tap('[data-check='+mode+']');result=await state();
   assert.deepEqual(result[1].color,[bg,bg,bg,255]);assert(result[0].color.slice(0,3).some(v=>v!==bg))
  }
  await tap('[data-check=alpha]');
  const dab=async(tool,k)=>{
   await tap('#'+tool);await p.touchscreen.tap(...(await state())[k].point);await ready()
  };
  await dab('smartErase',0);assert.equal((await state())[0].color[0],0);
  await dab('paint',0);assert((await state())[0].color[0]>236);
  await dab('plainPaint',1);assert((await state())[1].color[0]>240);
  await dab('smartErase',1);assert.equal((await state())[1].color[0],0);assert((await state())[0].color[0]>236);
  await tap('#undo');await ready();assert((await state())[1].color[0]>240);
  await tap('#redo');await ready();assert.equal((await state())[1].color[0],0);
  await tap('#restore');await ready();await tap('#smartErase');
  const before=await state(),start=before[0].point;
  const cmd=await p.context().newCDPSession(p);
  const touch=(type,pts)=>cmd.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map(([x,y],id)=>({id,x,y}))});
  const startZoom=parseFloat(await p.innerText('#zoom'));
  await touch('touchStart',[start]);await touch('touchStart',[start,[start[0]-116,start[1]]]);
  await touch('touchMove',[start,[start[0]-165,start[1]]]);await touch('touchEnd',[]);
  await p.waitForTimeout(260);assert(parseFloat(await p.innerText('#zoom'))>startZoom);
  assert.deepEqual((await state()).map(t=>t.color),before.map(t=>t.color),'pinch must cancel partial brush');
  await tap('#resetView');await tap('#edgeCheck');
  assert.deepEqual((await state()).map(t=>t.color),initial.map(t=>t.color));
  assert.deepEqual(err,[]);console.log('PASS · mobile layout, contours, alpha, white/black, both smart tools, restore and two-finger rollback')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
