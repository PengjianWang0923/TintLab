'use strict';
// End-to-end tests. Two distinct, supported portraits. No external network.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs'),
 path=require('node:path'),{pathToFileURL}=require('node:url');
function files(buffer){
 const parts=new Map();let offset=0;
 while(buffer.readUInt32LE(offset)===0x04034b50){
  assert.equal(buffer.readUInt16LE(offset+8),0);
  const length=buffer.readUInt32LE(offset+18),nameLen=buffer.readUInt16LE(offset+26),
   extra=buffer.readUInt16LE(offset+28),start=offset+30+nameLen+extra;
  const name=buffer.toString('utf8',offset+30,offset+30+nameLen);
  assert(!parts.has(name));parts.set(name,buffer.subarray(start,start+length));offset=start+length
 }
 assert.equal(buffer.readUInt32LE(offset),0x02014b50);
 return parts
}
function rows(parts){
 const lines=parts.get('TintLab.csv').toString().trim().split(/\r\n/);
 const cells=s=>Array.from((','+s).matchAll(/,("(?:[^"]|"")*"|[^,]*)/g),v=>v[1].replace(/^"|"$/g,'').replace(/""/g,'"'));
 const cols=cells(lines.shift());
 return lines.map(line=>{
  const data=cells(line);assert.equal(data.length,cols.length);
  return Object.fromEntries(cols.map((k,i)=>[k,data[i]]))
 })
}
(async()=>{
 const [from,ref]=process.argv.slice(2).map(s=>path.resolve(s));
 if(!from||!ref)throw Error('node tests/batch.cjs source.jpg reference.jpg');
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage({viewport:{width:1390,height:960},acceptDownloads:true});
  const errors=[],net=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  p.on('request',r=>{if(/^https?:/.test(r.url()))net.push(r.url())});
  await p.context().setOffline(true);p.setDefaultTimeout(15000);
  const click=sel=>p.locator(sel).click(),tab=n=>click('#btTabs [data-tab="'+n+'"]'),
   set=(k,v)=>p.locator('#bt-'+k).evaluate((e,x)=>{e.value=x;e.dispatchEvent(new Event('input',{bubbles:true}))},String(v)),
   main=()=>p.evaluate(()=>['rose','power','warm','light','scope','channel','castMode','rangeMode','lipOn','eyeOn','toothOn','lockL'].map(id=>{const e=document.getElementById(id);return e.type==='checkbox'?e.checked:e.value})),
   get=async(selector,pause=false)=>{
    const [d]=await Promise.all([p.waitForEvent('download',{timeout:180000}),(async()=>{
     await click(selector);if(pause)await click('#cancel')
    })()]);
    const parts=files(fs.readFileSync(await d.path()));await p.waitForSelector('#downloadPack');
    return parts
   };
  await p.goto(pathToFileURL(path.resolve(__dirname,'../dist/TintLab-Studio.html')).href);
  await p.setInputFiles('#upload',from);await p.locator('#wait').waitFor({state:'hidden',timeout:90000});
  await p.waitForSelector('aside[aria-busy=false] #copy:enabled',{timeout:90000});
  const before=await main();
  await click('#batch');await click('#btCurrent');await tab(2);
  assert.equal(await p.inputValue('#format'),'jpeg');assert(await p.isChecked('#btOut-recipes'));
  await p.selectOption('#format','none');await click('#btOut-recipes');assert(await p.isDisabled('#runBatch'));
  await p.selectOption('#format','jpeg');await click('#btOut-recipes');
  await click('#btOut-compare');await click('#btOut-cards');await click('#btOut-skin');
  const [chooser]=await Promise.all([p.waitForEvent('filechooser'),click('#btPick')]);
  await chooser.setFiles(ref);
  await p.setInputFiles('#manyFiles',{name:'broken.jpg',mimeType:'image/jpeg',buffer:Buffer.from('bad')});
  assert.match(await p.textContent('#btCount'),/3/);await click('#btPrev');
  await tab(0);await set('rose',32);await click('#btReset');
  assert.equal(await p.inputValue('#bt-rose'),before[0]);assert.match(await p.textContent('#btCount'),/3/);
  await click('#btPanel [data-look="1"]');await set('rose',31);
  await tab(1);await p.selectOption('#bt-scope','dual');await p.selectOption('#bt-channel','g');
  await click('#btTry');await p.waitForSelector('#btCompare:enabled',{timeout:120000});
  await click('#btCompare');assert.equal(await p.textContent('#btBadge'),'原图');
  await click('#btCompare');assert.equal(await p.textContent('#btBadge'),'本批效果');
  await tab(0);await set('rose',33);assert(await p.isDisabled('#btCompare'));
  const first=await get('#runBatch',true);
  for(const key of ['images','cards','masks','comparisons','recipes'])
   assert([...first.keys()].some(name=>name.startsWith(key+'/0001_')),key+' missing, '+first.get('Readme.txt'));
  const info=rows(first);
  assert(info.every(r=>r['红润']==='33'&&r['风格'].includes('白里透红')&&r['成片文件'].endsWith('.jpg')));
  assert(info[0]['蒙版'].includes('绿通道'));
  assert.match(first.get('Readme.txt').toString(),/红润 \+33/);
  const fName=info[0]['成片文件'];
  const dimensions=await p.evaluate(async data=>{
   const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))]));
   return [bitmap.width,bitmap.height]
  },first.get(fName).toString('base64'));
  const original=await p.locator('#upload').evaluate(async el=>{
   if(!el.files[0])return null;const bmp=await createImageBitmap(el.files[0]);return [bmp.width,bmp.height]
  });
  if(original)assert.deepEqual(dimensions,original);
  console.log('Offline trial and first export passed',dimensions);
  const second=await get('#newBatch'),next=rows(second);
  assert(next.some(r=>r['成片文件'].includes('0002_')&&r['红润']==='33'));
  assert(next.some(r=>r['原文件']==='broken.jpg'&&r['状态'].includes('跳过')));
  await p.selectOption('#btFilter','problem');assert.match(await p.textContent('#batchReport'),/broken\.jpg/);
  await click('#dismiss');assert.deepEqual(await main(),before);
  await click('#batch');assert.equal(await p.inputValue('#bt-rose'),before[0]);
  await click('#btCurrent');await click('#btMode [data-mode="1"]');
  assert(await p.isDisabled('#runBatch'));await p.setInputFiles('#btRefFile',ref);
  await p.waitForSelector('#btTry:enabled',{timeout:90000});await set('follow',20);
  await tab(2);for(const k of ['skin','compare','cards','auto'])await click('#btOut-'+k);
  await p.selectOption('#format','none');
  await click('#runBatch');await p.waitForSelector('#downloadPack',{timeout:90000});
  const third=await get('#downloadPack'),borrow=rows(third);
  assert(borrow.length>0&&borrow.every(r=>r['参考文件']===path.basename(ref)&&r['借用参考明暗百分比']==='20'));
  assert(![...third.keys()].some(name=>name.startsWith('images/')));
  await click('#dismiss');assert.deepEqual(await main(),before);
  await click('#batch');await click('#btLast');await p.waitForSelector('#btResults');
  assert.deepEqual(errors,[]);assert.deepEqual(net,[]);
  console.log('Pause, continuation, invalid file, isolation, reference and manual download passed')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
