'use strict';
// Serve a local copy under a repository subpath. The browser is not allowed
// to send ANY requests outside the release artifact set, even by accident.
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../dist/site'),base='/TintLab/';
const assets=fs.readdirSync(root+'/assets').map(k=>'assets/'+k);
const files=['','index.html','version.json',...assets];
let failOnce=true;
const server=http.createServer((req,res)=>{
 const key=req.url.slice(base.length);
 if(!req.url.startsWith(base)||!files.includes(key)||req.method!=='GET'){res.writeHead(403).end();return}
 if(key.startsWith('assets/skin-')&&failOnce){failOnce=false;res.end('bad');return}
 const type=key.endsWith('bin')?'application/octet-stream':key.endsWith('json')?'application/json':'text/html; charset=utf-8';
 res.writeHead(200,{'Content-Type':type});
 fs.createReadStream(path.join(root,key||'index.html')).pipe(res)
});
(async()=>{
 const photos=process.argv.slice(2).map(x=>path.resolve(x));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-unsafe-swiftshader']});
 const url='http://127.0.0.1:'+server.address().port+base;
 try{
  const p=await browser.newPage({viewport:{width:1366,height:860},acceptDownloads:true}),errors=[],requests=[];
  const snap=async name=>{if(process.env.QA_DIR)await p.screenshot({path:path.join(process.env.QA_DIR,name+'.png')})};
  p.on('pageerror',e=>{errors.push(e.message);console.log('FAIL',e.message.slice(0,150))});
  p.setDefaultTimeout(19000);
  await p.route('**/*',r=>{
   const q=r.request();
   if(!/^https?:/.test(q.url()))return r.continue();
   requests.push(q.url().slice(url.length));
   if(!files.some(f=>url+f===q.url())||q.method()!=='GET'||q.postData()!==null){
    errors.push('Unexpected network access');return r.abort()
   }
   return r.continue()
  });
  await p.goto(url);await p.waitForSelector('#webRetry:visible');
  await p.click('#webRetry');await p.waitForSelector('#webLoading[hidden]',{state:'attached'});
  assert(assets.every(x=>requests.includes(x)));assert.equal(assets.length,5);
  await snap('landing');
  await p.click('#checkUpdates');await p.waitForSelector('#updatePrimary:enabled');
  assert.match(await p.innerText('#updateMessage'),/最新/);
  await p.click('#updatePrimary');
  for(const width of [320,375,390,768,1024,1366]){
   await p.setViewportSize({width,height:840});
   if(width===390)await snap('compact');
   await p.click('#help');await p.waitForSelector('#webStart');
   assert(await p.locator('#modal').evaluate(d=>d.scrollWidth<=d.clientWidth+1),'guide width '+width);
   if(width===390)await snap('help');
   await p.click('#dismiss')
  }
  if(photos.length===2){
   const mark=requests.length;
   const load=async list=>{
    await p.setInputFiles('#upload',list);
    await p.locator('#wait').waitFor({state:'hidden',timeout:120000});
    await p.waitForSelector('aside[aria-busy=false] #copy:enabled',{timeout:90000})
   };
   await load(photos[0]);
   await p.click('#help');await p.click('#guideSteps [data-page=style]');assert(await p.isVisible('#pane-style'));
   await p.click('#save');
   const file=p.waitForEvent('download',{timeout:90000});await p.click('#pngFile');
   const result=await file;assert.equal(await result.failure(),null);
   assert(fs.statSync(await result.path()).size>1024);await result.delete();
   await p.context().setOffline(true);
   await p.click('#match');await load(photos);assert(await p.isVisible('#paired'));
   assert.equal(await p.inputValue('#follow'),'0');assert.equal(requests.length,mark);
   console.log('PASS local recognition, PNG and disconnected reference mode with no photo requests')
  }
  await p.context().setOffline(false);
  await p.addInitScript(()=>{
   const original=HTMLCanvasElement.prototype.getContext;
   HTMLCanvasElement.prototype.getContext=function(type,...args){
    return type.includes('webgl')?null:original.call(this,type,...args)
   }
  });
  const mark=requests.length;
  await p.goto(url);
  assert.match(await p.innerText('#webText'),/WebGL/);
  assert(await p.isDisabled('#batch'));
  if(photos.length){
   await p.setInputFiles('#upload',photos[0]);
   await p.locator('#wait').waitFor({state:'hidden',timeout:40000});
   await p.waitForSelector('#plainPaint[aria-pressed=true]');
   const area=await p.locator('#view').boundingBox();
   await p.mouse.click(area.x+area.width/2,area.y+area.height/2);
   await p.waitForSelector('#undo:enabled');
   await snap('manual')
  }
  assert.deepEqual(requests.slice(mark),['']);
  console.log('PASS manual fallback without WebGL or model requests');
  assert.deepEqual(errors,[]);
  console.log('PASS project path, component verification & retry, version, responsive guide, local-only GETs')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
