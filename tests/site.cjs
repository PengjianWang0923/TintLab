'use strict';
// Check the deployed files against the offline package, without a browser.
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),vm=require('node:vm');
const root=__dirname+'/../dist/site/',read=f=>fs.readFileSync(root+f);
const sum=s=>crypto.createHash('sha256').update(s).digest('hex');
const config=require('../release.json'),lock=require('../runtime/lock.json');
const page=read('index.html').toString(),version=JSON.parse(read('version.json'));
assert(fs.existsSync(root+'.nojekyll'));
assert.equal(version.version,config.version);assert.equal(version.product,'tintlab-site');
assert.equal(version.build,sum(page.replace(version.build,'0'.repeat(64))));
assert(page.includes("connect-src blob: 'self';"));
assert(page.includes("form-action 'none'"));
assert(!page.includes('TL_RUNTIME_V1')&&!page.includes('{{TL_'));
assert(!page.includes('id="bin-skin"')&&!page.includes('raw.githubusercontent.com'));
assert(!/<script[^>]+src\s*=/i.test(page));
assert(Buffer.byteLength(page)<1024*1024,'Web entry page should stay below 1 MiB');
const sources=JSON.parse(page.match(/const sources=(\{"vision":.*\});/)[1]);
for(const [id,entry] of Object.entries(lock)){
 const {path,...meta}=sources[id];
 assert.equal(path,'assets/'+id+'-'+entry.sha256.slice(0,16)+'.bin');
 assert.deepEqual(meta,entry);
 const file=read(path);
 assert.equal(file.length,entry.bytes);assert.equal(sum(file),entry.sha256);
 assert(file.equals(read('../updates/v'+config.version+'/'+id+'.bin')))
}
assert.deepEqual(fs.readdirSync(root+'/assets').sort(),Object.values(sources).map(x=>x.path.slice(7)).sort());
assert.deepEqual(fs.readdirSync(root).sort(),['.nojekyll','assets','index.html','version.json']);
for(const m of page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
console.log('PASS web build, script syntax, privacy restrictions, release stamp, five matching assets');
