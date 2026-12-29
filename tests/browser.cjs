// Optional UI verification with two local portrait fixtures.
'use strict';
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const [from,ref]=process.argv.slice(2).map(f=>path.resolve(f));
 if(!from||!ref)throw Error('node tests/browser.cjs source.jpg reference.jpg');
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,headless:true,args:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true}),errors=[],network=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
  await page.context().setOffline(true);await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/TintLab-Studio.html')).href);
  const load=async files=>{await page.setInputFiles('#upload',files);await page.locator('#wait').waitFor({state:'hidden',timeout:90000});assert(await page.isEnabled('#copy'),'No usable skin detected')};
  await load(from);await page.click('#mask');await page.click('#erase');await page.mouse.click(506,315);if(await page.isDisabled('#undo')){await page.click('#plainPaint');await page.mouse.click(506,315)}await page.click('#undo');await page.click('#mask');
  if(await page.isVisible('#faceCheck')&&await page.isEnabled('#faceCheck')){
   await page.click('#faceCheck');
   assert(await page.isVisible('#regionLoupe'));
   assert.equal(await page.innerText('#rightLabel'),'实际蒙版');
   await page.click('[data-pick="fx"]');
   assert.equal(await page.innerText('#rightLabel'),'调色效果');
   await page.click('#partDone');
  }
  if(await page.isEnabled('#spotNotice')){
   await page.click('#spotNotice');
   assert.equal(await page.innerText('#rightLabel'),'实际蒙版');
   if(await page.isVisible('[data-pick="extra"]')){
    await page.click('[data-pick="extra"]');
    assert.equal(await page.innerText('#rightLabel'),'自动补选');
   }
   await page.click('[data-pick="fx"]');
   assert.equal(await page.innerText('#rightLabel'),'调色效果');
   await page.click('#partDone');
  }
  await page.click('#save');await page.click('#printFile');
  assert(await page.isVisible('#printView'));
  assert((await page.inputValue('#printBefore')).trim().length>0);
  assert((await page.inputValue('#printAfter')).length>0);
  await page.click('#printLayout [data-value="tall"]');await page.click('#printTheme [data-value="ink"]');
  await page.setViewportSize({width:390,height:844});
  assert(await page.locator('#modal').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await page.fill('#printBefore','测试取景');
  await page.click('#printFrame [data-value="full"]');
  assert.equal(await page.inputValue('#printBefore'),'测试取景');
  await page.fill('#printBefore','');
  await page.click('#printTheme [data-value="paper"]');
  assert.equal(await page.inputValue('#printBefore'),'');
  await page.click('#printRestore');
  assert((await page.inputValue('#printBefore')).trim().length>0);
  assert.notEqual(await page.inputValue('#printBefore'),'测试取景');
  const saved=page.waitForEvent('download',{timeout:60000});await page.click('#printSave');
  const picture=await saved;assert.match(picture.suggestedFilename(),/Portrait\.png$/);assert.equal(await picture.failure(),null);await picture.delete();
  await page.setViewportSize({width:1440,height:900});
  await page.click('#match');await load([from,ref]);assert(await page.isVisible('#paired'));
  await page.click('#tab-style');assert.match(await page.innerText('#matchHint'),/保留原片明暗/);
  assert.equal(await page.inputValue('#follow'),'0');
  if(await page.isEnabled('#faceCheck')){
   await page.click('#faceCheck');assert(await page.isVisible('#faceTiles'));
   if(await page.isVisible('#compareRef'))await page.click('#compareRef');
   await page.click('#dismiss')
  }
  await page.click('#diagnose');console.log(await page.innerText('#content'));await page.click('#dismiss');
  await page.click('#tab-parts');await page.selectOption('#scope','dual');await page.click('#tab-guide');await page.click('#fine');
  for(let id of ['cardFile','txtFile','grayFile','lutFile','pngFile','jpgFile']){
   await page.click('#save');if(!await page.isVisible('#'+id)){await page.click('#dismiss');continue}const d=page.waitForEvent('download',{timeout:120000});await page.click('#'+id);const dl=await d;assert.equal(await dl.failure(),null);await dl.delete()
  }
  await load([from,from]);assert.match(await page.innerText('#recipe'),/接近/);
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);console.log('Browser checks passed')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
