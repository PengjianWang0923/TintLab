'use strict';
// Optional offline UI regression. Supply a portrait with one clearly visible
// face and a closed mouth. No photographs are bundled.
const {chromium}=require('playwright-core'),path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
(async()=>{
 const input=process.argv[2];if(!input)throw Error('node tests/workspace.cjs portrait.jpg');
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true}),errors=[],net=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))net.push(r.url())});
  await p.context().setOffline(true);p.setDefaultTimeout(15000);
  const touch=s=>p.locator(s).tap(),ready=()=>p.waitForSelector('aside[aria-busy=false] #copy:enabled');
  await p.goto(pathToFileURL(path.resolve(__dirname,'../dist/TintLab-Studio.html')).href);
  assert(await p.isHidden('aside .actions'));
  await touch('#tab-parts');assert(await p.isVisible('#pane-parts'));
  await p.evaluate(()=>window.scrollTo(0,0));
  await touch('#help');await touch('[data-page=style]');assert(await p.isVisible('#pane-style'));
  await p.setInputFiles('#upload',input);await p.locator('#wait').waitFor({state:'hidden',timeout:90000});await ready();
  assert(await p.isVisible('#pane-parts'));
  assert.equal(await p.locator('.partMain:visible').count(),6);
  assert(await p.isVisible('#skip-teeth'));
  const widths=async()=>p.evaluate(()=>[document.documentElement,...document.querySelectorAll('body,aside,header,#film,#toolbar,#scroll,#matchStrip,.groupList,.workNav,#modal,#content,#partNav,#partViews,#pane-guide,#deckHead')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+1).map(e=>[e.id||e.tagName,e.clientWidth,e.scrollWidth]));
  for(const [width,height] of [[320,640],[360,740],[390,844],[430,932],[740,850],[768,960],[1024,768],[1366,768],[1560,960]]){
   await p.setViewportSize({width,height});await p.waitForTimeout(75);
   assert.deepEqual(await widths(),[],'regions '+width+' '+JSON.stringify(await widths()));
   if(width===390||width===430){
    const fifth=await p.locator('#row-teeth').boundingBox(),end=await p.locator('.actions').boundingBox();
    assert(fifth.y+fifth.height<=end.y+1)
   }
   await touch('#tab-style');assert.deepEqual(await widths(),[],'style '+width+' '+JSON.stringify(await widths()));
   await touch('#tab-guide');assert.deepEqual(await widths(),[],'steps '+width+' '+JSON.stringify(await widths()));
   await touch('#tab-parts');
  }
  await p.setViewportSize({width:360,height:780});await p.waitForTimeout(100);
  if(await p.isVisible('#showField')){
   await touch('#showField');assert(await p.isVisible('#fieldCanvas'));
   await touch('#fieldNext');await touch('[data-field=effect]');
   assert(await p.isVisible('#patchPower'));
   for(const n of [0,100]){
    await p.locator('#patchPower').evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input'))},n);
    await p.waitForFunction(n=>document.querySelector('#fieldCaption').textContent.includes(n===0?'此处已保留':'已做局部调整'),n)
   }
   assert.deepEqual(await widths(),[]);await touch('#doneField');
   await touch('#diagnose');assert(await p.isVisible('#content'));await touch('#dismiss')
  }
  await touch('#browInspect');
  await touch('[data-pick=mask]');assert.equal(await p.innerText('#rightLabel'),'实际蒙版');
  await touch('[data-pick=fx]');assert.equal(await p.innerText('#rightLabel'),'调色效果');
  if(await p.isVisible('#tune')){
   for(const [n,note] of [[0,'已关闭边缘补偿'],[100,'边缘修正 100%']]){
    await p.locator('#tune').evaluate((e,n)=>{e.value=n;e.dispatchEvent(new Event('input',{bubbles:true}))},n);
    await p.waitForFunction(note=>document.querySelector('#hint-brow').textContent===note,note)
   }
  }
  await touch('#partDone');
  await touch('#help');await touch('[data-page=parts]');assert(await p.isVisible('#pane-parts'));
  await touch('#spotNotice');assert.equal(await p.innerText('#rightLabel'),'实际蒙版');
  const start=await p.inputValue('#positions');
  await touch('#spotNext');assert.notEqual(await p.inputValue('#positions'),start);
  for(const part of ['brow','eye','teeth','lip','skin','detail']){
   await touch('[data-key='+part+']');
   assert.equal(await p.getAttribute('[data-key='+part+']','aria-pressed'),'true');
   assert.deepEqual(await widths(),[],part+' '+JSON.stringify(await widths()))
  }
  await touch('#spotBrush');assert(await p.isVisible('#maskBar'));
  assert.equal(await p.getAttribute('#paint','aria-pressed'),'true');
  assert(await p.isDisabled('#undo'));assert(await p.isDisabled('#redo'));
  const v=await p.locator('#view').boundingBox(),dab=()=>p.touchscreen.tap(v.x+v.width/2,v.y+v.height/2);
  await touch('#erase');await dab();await ready();
  if(await p.isDisabled('#undo')){await touch('#plainPaint');await dab();await ready()}
  assert(await p.isEnabled('#undo'));await touch('#undo');await ready();
  assert(await p.isEnabled('#redo'));await touch('#redo');await ready();
  await touch('#undo');await ready();await touch('#paint');await touch('#mask');
  await touch('#panelSize');assert.equal(await p.getAttribute('body','data-sheet'),'large');
  await touch('#tab-style');await p.selectOption('#castMode','keep');await ready();
  await touch('#tab-parts');
  if(await p.isVisible('#lipOn')){
   const was=await p.isChecked('#lipOn');
   await touch('#lipOn');await ready();assert.equal(await p.isChecked('#lipOn'),!was);
   await touch('#oralInspect');assert.equal(await p.isChecked('#partOn'),!was);
   await touch('#partDone');await touch('#tab-style');await p.selectOption('#castMode','off');await ready();
   await touch('#tab-parts');assert.equal(await p.isChecked('#lipOn'),!was);
   if(await p.isVisible('#lipOn')){
    await touch('#oralInspect');await touch('#partReset');await ready();
    assert.equal(await p.inputValue('#tune'),'75');
    await p.fill('#tune','50');assert.equal(await p.inputValue('#lipStrength'),'50');
    await touch('#partDone');assert(await p.isChecked('#lipOn'))
   }
  }
  await p.selectOption('#channel','g');await ready();assert(await p.isVisible('#toStandard'));
  await touch('#toStandard');await ready();assert.equal(await p.inputValue('#channel'),'none');
  await touch('#editCut');await touch('#unpin');await ready();
  await touch('#tab-style');await touch('#lockL');await ready();assert(await p.isDisabled('#light'));
  await touch('#defaults');await ready();assert(await p.isEnabled('#light'));
  await touch('#tab-guide');await touch('#goParts');assert(await p.isVisible('#scope'));
  await touch('#seeSkin');assert(await p.isVisible('#lensBar'));await touch('#showBW');
  await touch('[data-view=after]');await touch('#closePic');assert(await p.isVisible('#welcome'));
  assert.deepEqual(errors,[]);assert.deepEqual(net,[]);console.log('PASS · workspace, review, linked states, brush, range, viewport and local-only checks')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
