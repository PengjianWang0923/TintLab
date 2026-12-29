// Works for bound and unbound builds. All responses come from local fixtures.
'use strict';
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core'),crypto=require('node:crypto'),U=require('../src/update.js');
const cfg=require('../release.json'),lock=require('../runtime/lock.json');
const file=path.resolve(__dirname,'../dist/TintLab-Studio.html'),uri=pathToFileURL(file).href;
const meta=s=>({bytes:Buffer.byteLength(s),sha256:crypto.createHash('sha256').update(s).digest('hex')});
const html=fs.readFileSync(file,'utf8');
const bound=html.match(/const releaseInfo=Object\.freeze\(\{version:'[^']+',repository:'([^']*)'/)[1];
const r=bound||'ExampleOrg/TintLab';
const start=html.indexOf('<script type="application/octet-stream" id="bin-vision">');
const end=html.indexOf('</script>',html.indexOf('id="bin-face">'))+9;
assert(start>0&&end>start);
const newer=(Number(cfg.version.split('.')[0])+1)+'.0.0';
const demo=html.replaceAll(cfg.version,newer);
const content=demo.slice(0,start)+U.marker+demo.slice(end);
const info={product:'tintlab-studio',version:newer,protocol:1,channel:'stable',repository:r,released:cfg.released,runtime:lock,notes:['<b>仅显示为文字</b>'],shell:meta(content),html:meta(demo)};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage({viewport:{width:1380,height:900},acceptDownloads:true}),errors=[],calls=[];
  p.setDefaultTimeout(16000);
  p.on('pageerror',e=>errors.push(String(e)));let mode='current';
  await p.route(/^https?:/,async h=>{
   const link=h.request().url();
   calls.push(link);assert(link.startsWith('https://raw.githubusercontent.com/'+r+'/tintlab-updates/'));
   assert(!h.request().postData());assert.equal(h.request().headers().referer,undefined);
   if(mode==='offline')return h.abort();
   const m={...info,version:mode==='current'?cfg.version:newer};
   const response=link.endsWith('stable.json')?JSON.stringify(m):mode==='damaged'?content.replace('html','htmL'):content;
   return h.fulfill({headers:{'access-control-allow-origin':'*'},body:response});
  });
  await p.goto(uri);
  const snap=async name=>{if(process.env.QA_DIR)await p.screenshot({path:path.join(process.env.QA_DIR,name+'.png')})};
  assert.equal(calls.length,0);await snap('desktop');
  await p.click('#checkUpdates');assert(await p.isVisible('#updateSource'));
  if(bound){
   assert.equal(await p.inputValue('#updateSource'),'https://github.com/'+r);
   assert.equal(await p.isEditable('#updateSource'),false);
  }else{
   assert.equal(calls.length,0);
   await p.fill('#updateSource','https://github.com/'+r);
   await p.click('#updatePrimary')
  }
  await p.waitForSelector('#updatesPanel[data-tone=ok]');
  assert.deepEqual(calls,['https://raw.githubusercontent.com/'+r+'/tintlab-updates/stable.json']);
  assert.match(await p.innerText('#updateMessage'),/最新/);
  mode='offline';await p.click('#updatePrimary');await p.waitForSelector('#updatesPanel[data-tone=error]');
  assert.match(await p.innerText('#updateHint'),/离线/);
  mode='damaged';await p.click('#updatePrimary');await p.waitForSelector('#updatesPanel[data-tone=ready]');
  await p.click('#updatePrimary');await p.waitForSelector('#updatesPanel[data-tone=error]');
  assert.match(await p.innerText('#updateHint'),/校验/);
  mode='new';await p.click('#dismiss');await p.click('#help');await p.click('#guideUpdate');
  if(!bound)await p.click('#updatePrimary');
  await p.waitForSelector('#updatesPanel[data-tone=ready]');
  assert.equal(await p.locator('#updateChanges b').count(),0);
  await snap('update');
  const finished=p.waitForEvent('download');await p.click('#updatePrimary');const d=await finished;
  assert.equal(d.suggestedFilename(),'TintLab-Studio-'+newer+'.html');
  assert.equal(meta(fs.readFileSync(await d.path())).sha256,info.html.sha256);await d.delete();
  assert.equal(calls.length,6);
  await p.click('#dismiss');
  for(const width of [390,320,360,430,768,920,1024,1280]){
   await p.setViewportSize({width,height:840});
   if(width===390)await snap('mobile');
   const state=await p.evaluate(()=>{
    const h=document.querySelector('header');
    const [brand,mode,action]=[...h.children].map(e=>e.getBoundingClientRect());
    const conflict=(a,b)=>a.left+1<b.right&&b.left+1<a.right&&a.top+1<b.bottom&&b.top+1<a.bottom;
    return [h.scrollWidth<=h.clientWidth+1,!conflict(brand,mode),!conflict(action,mode),!conflict(action,brand)]
   });
   assert(state.every(Boolean),width+' '+state);
   await p.click('#help');await p.click('#guideUpdate');
   if(bound)await p.waitForSelector('#updatesPanel[data-tone=ready]');
   assert(await p.locator('#modal').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'dialog overflow '+width);
   if(width===390)await snap('mobile-update');await p.click('#dismiss')
  }
  assert.deepEqual(errors,[]);assert.equal(calls.length,bound?14:6);
  console.log('PASS UI: manual checks only, offline, current, damaged, one-click download, exact bytes, responsive header and update dialog')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
