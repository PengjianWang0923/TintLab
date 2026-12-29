/* TintLab update protocol v1. The update path has no reference to photos.
 * Only the user can initiate requests. No remote code is run by this page. */
const TLUpdate=(()=>{
 'use strict';
 const keys=['vision','wasm','loader','skin','face'];
 const marker='<!'+'-- TL_RUNTIME_V1 -->',product='tintlab-studio',channel='tintlab-updates';
 const encoder=new TextEncoder(),decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 const hashRE=/^[0-9a-f]{64}$/;
 const versionRE=/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
 const err=(msg)=>{throw Error(msg)};
 const validate=(ok,msg='更新清单不完整，请稍后重试。')=>{if(!ok)err(msg)};
 function repo(value){
  if(typeof value!=='string')return '';
  const name=value.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'');
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/.test(name)&&!name.includes('..')?name:''
 }
 function compare(a,b){
  validate(versionRE.test(a)&&versionRE.test(b));
  const x=a.split('.'),y=b.split('.');
  for(let i=0;i<3;i++)if(+x[i]!==+y[i])return Math.sign(+x[i]-y[i]);
  return 0
 }
 async function sha(data){
  validate(globalThis.crypto?.subtle,'当前浏览器不支持文件校验。可点「前往 GitHub 下载」获取正式版。');
  const u8=typeof data==='string'?encoder.encode(data):data;
  const b=new Uint8Array(await crypto.subtle.digest('SHA-256',u8));
  return [...b].map(n=>n.toString(16).padStart(2,'0')).join('')
 }
 function entry(raw,expected){
  validate(repo(expected)&&expected===repo(expected),'请填写有效的 GitHub 仓库地址。');
  validate(raw&&raw.product===product&&raw.protocol===1&&raw.channel==='stable'&&
   typeof raw.repository==='string'&&raw.repository.toLowerCase()===expected.toLowerCase(),
   '这不是当前项目的正式更新。');
  validate(typeof raw.version==='string'&&versionRE.test(raw.version)&&typeof raw.released==='string'&&/^\d{4}-\d\d-\d\d$/.test(raw.released));
  validate(Array.isArray(raw.notes)&&raw.notes.length<=8&&raw.notes.every(t=>typeof t==='string'&&t.length<=204));
  const item=(s,limit)=>{
   validate(s&&Number.isSafeInteger(s.bytes)&&s.bytes>0&&s.bytes<=limit&&typeof s.sha256==='string'&&hashRE.test(s.sha256));
   return {bytes:s.bytes,sha256:s.sha256}
  };
  const runtime={};
  for(const key of keys)runtime[key]=item(raw.runtime?.[key],32*1024*1024);
  const html=item(raw.html,72*1024*1024),shell=item(raw.shell,4*1024*1024);
  const size=keys.reduce((n,k)=>n+4*Math.ceil(runtime[k].bytes/3),0);
  validate(size+shell.bytes<html.bytes&&html.bytes<size+shell.bytes+1024);
  return {version:raw.version,notes:raw.notes,repository:expected,released:raw.released,html,shell,runtime}
 }
 const base=r=>'https://raw.githubusercontent.com/'+r+'/'+channel+'/';
 async function read(url,limit,signal,timeout=18000){
  const controller=new AbortController(),cancel=()=>controller.abort();
  if(signal?.aborted)throw new DOMException('已取消','AbortError');
  signal?.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(cancel,timeout);
  let stream;
  try{
   const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',mode:'cors',redirect:'error',cache:'no-store',signal:controller.signal});
   if(res.status===404)err('没有找到正式版。请核对仓库地址或等发布完成再试。');
   if(!res.ok)err('GitHub 暂时未能提供更新，请稍后重试。');
   validate(res.body&&Number(res.headers.get('content-length')||0)<=limit,'文件大小异常，已停止更新。');
   stream=res.body.getReader();
   const bytes=new Uint8Array(limit);let size=0;
   for(;;){
    const {done,value}=await stream.read();
    if(done)break;
    validate(size+value.length<=limit,'下载内容超过预期大小，已停止更新。');
    bytes.set(value,size);size+=value.length
   }
   return bytes.subarray(0,size)
  }catch(e){
   if(controller.signal.aborted&&!signal?.aborted)err('连接超时，请检查网络后重试。');
   if(e instanceof TypeError)err('无法连接 GitHub。离线修图仍可使用。');
   throw e
  }finally{
   clearTimeout(timer);signal?.removeEventListener('abort',cancel);
   if(stream)stream.cancel().catch(()=>{});
   controller.abort()
  }
 }
 async function check(value,signal){
  const r=repo(value);
  validate(r,'请填写 GitHub 公开仓库的地址。');
  const bytes=await read(base(r)+'stable.json',16384,signal);
  let json;
  try{json=JSON.parse(decode(bytes))}catch{err('无法读取版本信息，请核对更新源。')}
  return entry(json,r)
 }
 function encode(bytes){
  if(bytes.toBase64)return bytes.toBase64();
  let out='';
  for(let i=0;i<bytes.length;i+=24576)out+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));
  return out
 }
 function block(key,payload){
  return '<script type="application/octet-stream" id="bin-'+key+'">'+payload+'<'+ '/script>'
 }
 function assemble(shell,blocks){
  const parts=shell.split(marker);
  validate(parts.length===2,'更新包结构不正确，已停止更新。');
  return parts[0]+keys.map(k=>block(k,blocks[k])).join('\n')+parts[1]
 }
 async function checked(url,meta,signal){
  const b=await read(url,meta.bytes,signal,meta.bytes>2000000?90000:30000);
  validate(b.length===meta.bytes&&await sha(b)===meta.sha256,'文件校验失败，原版未变。请稍后重试。');
  return b
 }
 async function obtain(info,local,signal,report=()=>{}){
  const root=base(info.repository)+'v'+info.version+'/';
  const stop=()=>{if(signal?.aborted)throw new DOMException('已取消','AbortError')};
  report(.05,'正在下载程序');
  const text=decode(await checked(root+'shell.txt',info.shell,signal));
  const blocks={};
  for(const [i,key] of keys.entries()){
   stop();
   const meta=info.runtime[key],reuse=local.lock[key]?.sha256===meta.sha256&&local.block(key);
   if(reuse)blocks[key]=reuse;
   else{
    report(.15+.12*i,'正在更新识别组件');
    blocks[key]=encode(await checked(root+key+'.bin',meta,signal))
   }
  }
  stop();report(.82,'正在核对完整文件');
  const bytes=encoder.encode(assemble(text,blocks));
  validate(bytes.length===info.html.bytes&&await sha(bytes)===info.html.sha256,'完整文件校验失败，已保留原版。');
  stop();report(1,'校验通过');
  return new Blob([bytes],{type:'text/html;charset=utf-8'})
 }
 async function replace(handle,newBlob,stamp,signal){
  const file=await handle.getFile();
  validate(/\.html?$/i.test(file.name)&&file.size<72*1024*1024,'请选择正在使用的 TintLab 网页文件。');
  const b=new Uint8Array(await file.arrayBuffer()),start=decodeHeader(b),id='name="tintlab-build" content="';
  const i=start.indexOf(id);
  validate(i>0&&hashRE.test(stamp)&&start.slice(i+id.length,i+id.length+64)===stamp,'该文件与当前版本不同，已取消替换。');
  const offset=encoder.encode(start.slice(0,i+id.length)).length;
  b.fill(48,offset,offset+64);
  validate(await sha(b)===stamp,'原文件已被修改，请另存新版。');
  const writer=await handle.createWritable();
  try{
   const latest=await handle.getFile();
   validate(!signal?.aborted&&latest.size===file.size&&latest.lastModified===file.lastModified,'原文件有变化，已停止替换。');
   await writer.write(newBlob);
   if(signal?.aborted)throw new DOMException('已取消','AbortError');
   await writer.close()
  }catch(e){await writer.abort().catch(()=>{});throw e}
 }
 const decodeHeader=b=>new TextDecoder().decode(b.subarray(0,4096));
 return {repo,compare,check,entry,obtain,replace,sha,keys,marker,assemble,block}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=TLUpdate;
