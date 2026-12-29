'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const input=require('../src/photo-input.js');
const inspect=(b,ext)=>input.inspect(new File([b],'input.'+ext));
async function photos(){
 const png=Buffer.alloc(48);png.set([137,80,78,71,13,10,26,10]);png.write('IHDR',12);png.writeUInt32BE(1600,16);png.writeUInt32BE(970,20);
 assert.deepEqual(await inspect(png,'png'),{w:1600,h:970});
 png.writeUInt32BE(32001,20);await assert.rejects(inspect(png,'png'),/32000/);
 png.writeUInt32BE(11000,16);png.writeUInt32BE(11000,20);await assert.rejects(inspect(png,'png'),/8500/);
 const jpg=Buffer.alloc(16024);jpg.set([255,216,255,225,62,124]);jpg.set([255,194,0,11,8,3,48,7,1],16000);
 assert.deepEqual(await inspect(jpg,'jpeg'),{w:1793,h:816});
 jpg[16007]=255;await assert.rejects(inspect(jpg,'jpg'),/32000/);
 await assert.rejects(inspect(jpg.slice(0,960),'jpg'),/读取/);
 await assert.rejects(inspect(Buffer.alloc(64),'png'),/读取/);
 await assert.rejects(inspect(png,'exe'),/仅支持/);
 const web=Buffer.alloc(72);web.write('RIFF',0);web.write('WEBPVP8X',8);web.writeUIntLE(149,24,3);web.writeUIntLE(47,27,3);
 assert.deepEqual(await inspect(web,'webp'),{w:150,h:48});
 web.write('VP8L',12);web[20]=47;web.writeUInt32LE(149+(47<<14),21);
 assert.deepEqual(await inspect(web,'webp'),{w:150,h:48});
 web.write('VP8 ',12);web.set([157,1,42],23);web.writeUInt16LE(850,26);web.writeUInt16LE(567,28);
 assert.deepEqual(await inspect(web,'webp'),{w:850,h:567});
 const header=new Uint8Array(16000);header.set([255,216,255,225,62,124]);
 await assert.rejects(inspect(header,'jpeg'),/读取/)
}
async function workers(){
 const src=fs.readFileSync(path.join(__dirname,'../src/studio.js'),'utf8').split('function setSolving(')[0];
 const handles=[];
 let last;
 class Worker{
  constructor(){last=this}
  postMessage(args){if(args.throw)throw Error('postMessage');this.sent=args}
  terminate(){this.dead=true}
 }
 const start=()=>vm.runInNewContext(src+'\nworkerCalc;',{
  Worker,$:()=>({textContent:''}),Blob,URL,Pro:{choose:x=>{if(x.fail)throw Error('failed');return x.n}},
  setTimeout:fn=>handles.push(fn),clearTimeout:()=>{}
 });
 const solve=start();
 const a=solve({n:1}),b=solve({n:2}),c=solve({n:3});assert.equal(await b,null);
 last.onmessage({data:{result:1}});assert.equal(await a,1);assert.equal(last.sent.n,3);
 last.onmessageerror();assert.equal(await c,3);assert(last.dead);
 await assert.rejects(solve({fail:true}),/failed/);
 const broken=start();assert.equal(await broken({n:9,throw:true}),9);
 const wait=start(),one=wait({n:1}),two=wait({n:2});const stale=last;
 handles.at(-1)();await assert.rejects(one,/超时/);assert(stale.dead);
 stale.onmessage({data:{result:0}});last.onmessage({data:{result:2}});
 assert.equal(await two,2);
 const fatal=start(),err=fatal({fail:true});last.onmessage({data:{fail:true}});await assert.rejects(err,/failed/)
}
(async()=>{await photos();await workers();console.log('PASS file headers, large EXIF, dimensions, interrupted workers, timeouts, and superseded responses')})().catch(e=>{console.error(e);process.exitCode=1});
