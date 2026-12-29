// Deterministic transport and file-system tests. No live GitHub connection.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const U=require('../src/update.js');
const raw=b=>Buffer.from(b);
const meta=b=>({bytes:Buffer.byteLength(b),sha256:crypto.createHash('sha256').update(b).digest('hex')});
const blocks=Object.fromEntries(U.keys.map(k=>[k,raw('runtime '+k).toString('base64')]));
const bin=k=>Buffer.from(blocks[k],'base64');
const lock=Object.fromEntries(U.keys.map(k=>[k,meta(bin(k))]));
const shell='<!doctype html><html lang="zh-CN"><meta name="tintlab-build" content="'+'0'.repeat(64)+'">新版\n'+U.marker+'</html>';
const stamp=meta(U.assemble(shell,blocks)).sha256;
const rendered=shell.replace('0'.repeat(64),stamp);
const html=U.assemble(rendered,blocks),owner='ExampleOrg/TintLab';
const latest={repository:owner,product:'tintlab-studio',protocol:1,version:'1.1.0',channel:'stable',released:'2026-12-29',notes:['更新'],shell:meta(rendered),html:meta(html),runtime:lock};
const local={lock,block:k=>blocks[k]};
const url='https://raw.githubusercontent.com/'+owner+'/tintlab-updates/';
async function run(){
 for(const [a,b,n] of [['1.12.0','1.9.8',1],['1.1.0','1.1.0',0],['0.99.0','1.0.0',-1]])assert.equal(U.compare(a,b),n);
 for(const v of ['1.2','01.2.3','2.0.0-rc','v1.0.0','1.2.3/../../'])assert.throws(()=>U.compare(v,'1.0.0'));
 assert.equal(U.repo('https://github.com/'+owner+'.git'),owner);
 for(const s of ['https://github.com.attacker.example/a/b','https://a.b/c','a/../c','a/b?url=x','a/b#q','a//b','a/%61','a/b/c','a:b/c','a/b@'])assert.equal(U.repo(s),'');
 for(const alt of [{repository:'someone/else'},{product:'abc'},{channel:'rc'},{protocol:2},{version:'1.0.1-alpha'},{html:{...latest.html,bytes:9e8}},{runtime:{}},{notes:[{html:'x'}]},{shell:{...latest.shell,sha256:'x'}}])assert.throws(()=>U.entry({...latest,...alt},owner));
 const calls=[],route=(fn)=>global.fetch=async(u,o)=>{
  assert(u.startsWith(url));assert.equal(o.credentials,'omit');assert.equal(o.redirect,'error');assert.equal(o.referrerPolicy,'no-referrer');assert.equal(o.body,undefined);
  const file=u.slice(url.length);calls.push(file);return fn(file)
 };
 route(name=>new Response(name==='stable.json'?JSON.stringify(latest):name.endsWith('shell.txt')?rendered:bin(name.split('/').at(-1).split('.')[0])));
 const current=await U.check(owner);
 const got=await U.obtain(current,local);assert.equal(await got.text(),html);
 assert.deepEqual(calls,['stable.json','v1.1.0/shell.txt']);
 const other=await U.obtain(current,{...local,lock:{...lock,loader:null}});
 assert.equal(await other.text(),html);assert.equal(calls.at(-1),'v1.1.0/loader.bin');
 await assert.rejects(U.obtain({...current,html:meta('x')},local),/校验/);
 route(()=>new Response(rendered+'unexpected'));await assert.rejects(U.obtain(current,local),/大小/);
 route(()=>new Response(rendered.replace('html','HTML')));await assert.rejects(U.obtain(current,local),/校验/);
 route(()=>new Response('bad'));await assert.rejects(U.check(owner),/读取/);
 route(()=>new Response('',{status:404}));await assert.rejects(U.check(owner),/没有找到/);
 route(()=>{throw TypeError('offline')});await assert.rejects(U.check(owner),/无法连接/);
 const cancel=new AbortController();cancel.abort();await assert.rejects(U.check(owner,cancel.signal),{name:'AbortError'});
 const file=text=>({name:'TintLab.html',size:Buffer.byteLength(text),lastModified:1,arrayBuffer:async()=>raw(text)});
 let writes=0,closed=0,aborted=0;
 const handle={getFile:async()=>file(html),createWritable:async()=>({write:async b=>{assert.equal(b,got);writes++},close:async()=>closed++,abort:async()=>aborted++})};
 await U.replace(handle,got,stamp);assert.equal(writes,1);assert.equal(closed,1);
 await assert.rejects(U.replace({...handle,getFile:async()=>file(html+'!')},got,stamp),/原文件已被修改/);
 await assert.rejects(U.replace({...handle,getFile:async()=>file('another file')},got,stamp),/当前版本/);
 await assert.rejects(U.replace(handle,got,stamp,cancel.signal));assert.equal(aborted,1);
 assert.equal(writes,1);assert.equal(closed,1);
 // Also confirm the real distribution's stamp.
 const built=fs.readFileSync(path.resolve(__dirname,'../dist/TintLab-Studio.html'),'utf8');
 const id=built.match(/name="tintlab-build" content="([0-9a-f]{64})"/)[1];
 assert.equal(meta(built.replace(id,'0'.repeat(64))).sha256,id);
 assert(!built.includes('{{TL_'));assert(!built.includes('<!-- PROJECT_LICENSE -->'));
 const filePath=path.resolve(__dirname,'../dist/updates/stable.json');
 if(fs.existsSync(filePath)){
  const manifest=JSON.parse(fs.readFileSync(filePath));
  const real=U.entry(manifest,manifest.repository);
  const root=path.dirname(filePath),base='https://raw.githubusercontent.com/'+real.repository+'/tintlab-updates/';
  global.fetch=async href=>{assert(href.startsWith(base));return new Response(fs.readFileSync(path.join(root,href.slice(base.length))))};
  const result=await U.obtain(real,{lock:{},block:()=>''});assert.equal(await result.text(),built)
 }
 console.log('PASS updates: version rules, origin restrictions, reuse, integrity, cancellation, file replacement, build stamp')
}
run().catch(e=>{console.error(e);process.exitCode=1});
