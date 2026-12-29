'use strict';
// Cross a chosen skin/non-skin boundary through the shipping UI. No photo is
// bundled. Use two unambiguous points in original orientation, scaled to 0..1.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright-core');
(async()=>{
 const file=process.argv[2],xy=process.argv.slice(3).map(Number);
 assert(file&&xy.length===4&&xy.every(x=>x>0&&x<1),'node tests/brush-flow.cjs image skinX skinY otherX otherY');
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage({acceptDownloads:true,viewport:{width:1440,height:940}}),errors=[];
  p.setDefaultTimeout(90000);await p.context().setOffline(true);
  p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/i.test(r.url()))errors.push(r.url())});
  await p.addInitScript(()=>{
   const real=CanvasRenderingContext2D.prototype.drawImage;
   CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
    if(this.canvas.id==='view'&&source instanceof HTMLCanvasElement)window.__penView={source,args};
    return real.call(this,source,...args)
   }
  });
  await p.goto(pathToFileURL(path.resolve(__dirname,'../dist/TintLab-Studio.html')).href);
  const ready=async()=>{await p.locator('#wait').waitFor({state:'hidden'});await p.waitForSelector('aside[aria-busy=false] #copy:enabled')};
  const click=sel=>p.locator(sel).click();
  const read=()=>p.evaluate(xy=>{
   const {source:c}=window.__penView,ctx=c.getContext('2d');
   return [0,2].map(i=>ctx.getImageData(xy[i]*c.width,xy[i+1]*c.height,1,1).data[3])
  },xy);
  await p.setInputFiles('#upload',file);await ready();await click('#mask');
  assert.equal(await p.getAttribute('#paint','aria-pressed'),'true');
  const {x,y}=await p.locator('#view').boundingBox();
  const [l,t,w,h]=await p.evaluate(()=>window.__penView.args);
  const start=[x+l+w*xy[0],y+t+h*xy[1]],end=[x+l+w*xy[2],y+t+h*xy[3]];
  const stroke=async sel=>{
   await click(sel);await p.mouse.move(...start);await p.mouse.down();
   await p.mouse.move(...end,{steps:10});await p.mouse.up();await ready()
  };
  const original=await read();
  assert(original[0]>=125&&original[1]===0,'Choose fully selected skin and a clear non-skin endpoint');
  await stroke('#erase');assert.deepEqual(await read(),[0,0]);
  await stroke('#paint');assert.deepEqual(await read(),original);
  await click('#undo');await ready();assert.deepEqual(await read(),[0,0]);
  await click('#redo');await ready();assert.deepEqual(await read(),original);
  await stroke('#plainPaint');assert((await read())[1]>125);
  await p.keyboard.press('Control+z');await ready();assert.deepEqual(await read(),original);
  await p.keyboard.press('Control+Shift+z');await ready();assert((await read())[1]>125);
  await click('#restore');await ready();assert.deepEqual(await read(),original);
  await click('#undo');await ready();assert((await read())[1]>125);
  await click('#redo');await ready();assert.deepEqual(await read(),original);
  await click('#mask');await click('#save');
  const event=p.waitForEvent('download');await click('#grayFile');const d=await event;
  assert.equal(await d.failure(),null);
  const png=fs.readFileSync(await d.path()).toString('base64');
  const out=await p.evaluate(async({png,xy})=>{
   const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
   const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
   return [0,2].map(i=>ctx.getImageData(xy[i]*c.width,xy[i+1]*c.height,1,1).data[0])
  },{png,xy});
  await d.delete();assert(out[0]>205&&out[1]===0);assert.deepEqual(errors,[]);
  console.log('PASS · real stroke, manual control, undo/redo, restore, exported mask and offline-only checks',out)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
