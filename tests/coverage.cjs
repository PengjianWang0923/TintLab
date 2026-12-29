'use strict';
// Use a local portrait with face and body visible. Observe the canvas actually
// drawn by the shipping HTML, without requiring access to application state.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright-core');
(async()=>{
 const input=process.argv[2];if(!input)throw Error('node tests/coverage.cjs portrait.jpg');
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-unsafe-swiftshader']});
 try{
 const p=await browser.newPage({acceptDownloads:true,viewport:{width:1440,height:940}}),errors=[];
 p.setDefaultTimeout(120000);await p.context().setOffline(true);
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/i.test(r.url()))errors.push(r.url())});
 await p.addInitScript(()=>{
  const real=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
   if(this.canvas.id==='view'&&source instanceof HTMLCanvasElement)window.__lastDraw=source;
   return real.call(this,source,...args)
  };
  window.__read=()=>{
   const c=window.__lastDraw,d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   return Uint8Array.from({length:d.length/4},(_,i)=>d[i*4])
  }
 });
 await p.goto(pathToFileURL(path.resolve(__dirname,'../dist/TintLab-Studio.html')).href);
 const ready=async()=>{await p.locator('#wait').waitFor({state:'hidden'});await p.waitForSelector('aside[aria-busy=false] #copy:enabled')};
 const click=async s=>p.locator(s).click();
 await p.setInputFiles('#upload',input);await ready();
 await click('#skinInspect');assert.equal(await p.innerText('#activeName'),'全身皮肤');
 assert.equal(await p.innerText('#rightLabel'),'皮肤选区');
 await click('[data-pick=range]');assert.equal(await p.innerText('#rightLabel'),'实际蒙版');
 await click('#partDone');
 if(await p.isVisible('#showField')){
  await click('#showField');await click('#fieldNext');await click('[data-field=skin]');
  assert.equal(await p.inputValue('#fieldSelect'),'0');assert(!await p.isVisible('#patchSlider'));
  await click('[data-field=mask]');assert(await p.isVisible('#patchSlider'));await click('#doneField')
 }
 await click('#tab-style');if(await p.isChecked('#stayNatural')){await click('#stayNatural');await ready()}
 await click('#tab-parts');await p.selectOption('#scope','dual');await ready();
 assert(await p.isVisible('#maskZones'),'Need a portrait with measurable skin in both areas');
 await p.selectOption('#channel','g');await ready();
 await click('#lumView');
 assert.equal(await p.inputValue('#maskFilter'),'-1');assert.equal(await p.getAttribute('#showSkin','aria-pressed'),'true');
 if(process.env.QA_OUT)await p.screenshot({path:process.env.QA_OUT+'-desktop.png'});
 await click('#showBW');
 await p.evaluate(()=>{window.__whole=__read()});
 for(const [value,key] of [['0','__face'],['1','__body']]){
  await p.selectOption('#maskFilter',value);
  await p.evaluate(key=>{window[key]=__read()},key)
 }
 const metrics=await p.evaluate(()=>{
  let f=0,b=0,d=0;
  for(let i=0;i<__whole.length;i++){f+=__face[i];b+=__body[i];if(__whole[i]!==__face[i]+__body[i])d++}
  return [Math.round(f/255),Math.round(b/255),d]
 });
 console.log('face / body / differing pixels',metrics);
 assert(metrics[0]>80&&metrics[1]>80&&metrics[2]===0);
 await p.selectOption('#maskFilter','-1');await click('#showKeep');
 assert(await p.evaluate(()=>{const a=__read();return a.some((q,i)=>q+15<__whole[i])}));
 await click('#showDrop');await click('#showSkin');
 await click('#maskZones [data-z="1"]');assert.equal(await p.inputValue('#maskFilter'),'-1');
 assert(await p.evaluate(()=>__read().every((v,i)=>v===__whole[i])));
 await p.selectOption('#maskFilter','0');await click('[data-view=after]');await click('#lumView');
 assert.equal(await p.getAttribute('#showBW','aria-pressed'),'false');assert.equal(await p.inputValue('#maskFilter'),'-1');
 for(const [width,height] of [[320,660],[390,844],[768,1024],[1366,800]]){
  await p.setViewportSize({width,height});await p.waitForTimeout(200);
  assert.deepEqual(await p.evaluate(()=>['#lensBar','#notices','#toolbar'].filter(id=>{
   const e=document.querySelector(id),a=e.getBoundingClientRect();
   return a.x<0||a.right>innerWidth+1||e.scrollWidth>e.clientWidth+1
  })),[],'controls at '+width);
  if(width===390&&process.env.QA_OUT)await p.screenshot({path:process.env.QA_OUT+'-phone.png'})
 }
 const save=async id=>{
  await click('#save');const event=p.waitForEvent('download');await click(id);
  const download=await event;assert.equal(await download.failure(),null);const file=await download.path();
  const data=fs.readFileSync(file);if(process.env.QA_OUT)fs.copyFileSync(file,process.env.QA_OUT+id.slice(1)+'.png');
  await download.delete();await ready();return data.toString('base64')
 };
 const all=await save('#grayFile'),gated=await save('#rangeFile');
 const result=await p.evaluate(async args=>{
  const read=async str=>{
   const pic=new Image();pic.src='data:image/png;base64,'+str;await pic.decode();
   const c=document.createElement('canvas');c.width=pic.width;c.height=pic.height;
   const ctx=c.getContext('2d');ctx.drawImage(pic,0,0);
   return [pic.width,pic.height,ctx.getImageData(0,0,pic.width,pic.height).data]
  };
  const [w,h,full]=await read(args.all),[w2,h2,narrow]=await read(args.gated);
  let mismatch=0,removed=0;
  if(w===__lastDraw.width&&h===__lastDraw.height){
   for(let i=0;i<__whole.length;i++)if(full[4*i]!==__whole[i])mismatch++
  }
  for(let i=0;i<full.length;i+=4)if(full[i]>narrow[i]+10)removed++;
  return {w,h,w2,h2,mismatch,removed,sameGrid:w===__lastDraw.width&&h===__lastDraw.height}
 },{all,gated});
 console.log(result);assert.equal(result.w,result.w2);assert.equal(result.h,result.h2);
 assert(result.removed>100&&result.mismatch===0);assert.deepEqual(errors,[]);
 console.log('PASS · skin union, independent filters, dual recipes, full + range export, local browsing')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
