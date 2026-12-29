/* Read only the five named static resources. No input files enter this module. */
const TLWeb=(()=>{
 'use strict';
 const sources={{TL_SOURCES}};
 const count=Object.keys(sources).length;
 const total=Object.values(sources).reduce((n,s)=>n+s.bytes,0);
 const loaded=new Map(),done=new Set(),pending=new Map(),failed=new Set();
 const line=document.querySelector('#webText'),retry=document.querySelector('#webRetry');
 const box=document.querySelector('#webLoading'),busy=document.querySelector('#webBusy');
 let reason='';
 function support(){
  if(!globalThis.crypto?.subtle||!globalThis.DecompressionStream||!globalThis.WebAssembly)
   return '请使用新版浏览器，或手动选区';
  try{
   const probe=document.createElement('canvas');probe.width=probe.height=1;
   const gl=probe.getContext('webgl2')||probe.getContext('webgl');
   if(gl){
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return ''
   }
  }catch{}
  return '当前浏览器未启用 WebGL，可手动选区'
 }
 function fallback(message){
  reason=message;
  const intro=document.querySelector('#intro'),button=document.querySelector('#batch');
  intro.textContent='选择照片后，用画笔涂出皮肤';
  button.disabled=true;button.title='批量处理需要自动识别，建议在支持 WebGL 的浏览器打开';
  render()
 }
 function render(){
  const ready=done.size===count&&!reason,problem=failed.size>0;
  const progress=Math.min(99,Math.floor([...loaded.values()].reduce((a,b)=>a+b,0)/total*100));
  const msg=reason||(problem?'识别组件未加载完整':ready?'识别组件已就绪':'加载识别组件 '+progress+'%  ·  约 '+Math.ceil(total/1048576)+' MB');
  line.textContent=msg;busy.textContent=msg;
  box.hidden=ready;busy.hidden=ready;retry.hidden=!problem||!!reason;
  box.classList.toggle('webProblem',problem||!!reason);
 }
 async function download(id,meta){
  const ac=new AbortController();let timer;
  const pulse=()=>{clearTimeout(timer);timer=setTimeout(()=>ac.abort(),30000)};
  pulse();
  try{
   const res=await fetch(meta.path,{mode:'same-origin',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:ac.signal,cache:failed.has(id)?'reload':'default'});
   if(!res.ok||!res.body)throw Error('Missing component '+id);
   const reader=res.body.getReader(),data=new Uint8Array(meta.bytes);
   let n=0;
   for(;;){
    const part=await reader.read();
    if(part.done)break;
    if(n+part.value.length>meta.bytes)throw Error('Unexpected size '+id);
    data.set(part.value,n);n+=part.value.length;pulse();
    if(loaded.get(id)===undefined||n-loaded.get(id)>120000||n===meta.bytes){loaded.set(id,n);render()}
   }
   if(n!==meta.bytes)throw Error('Incomplete component '+id);
   const digest=await crypto.subtle.digest('SHA-256',data);
   const hex=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
   if(hex!==meta.sha256)throw Error('Component check failed '+id);
   done.add(id);failed.delete(id);render();
   return data
  }finally{clearTimeout(timer);ac.abort()}
 }
 async function unpack(id){
  if(!Object.hasOwn(sources,id))throw Error('Unknown component');
  if(reason)throw Error(reason);
  if(!pending.has(id)){
   const request=download(id,sources[id]).catch(err=>{
    pending.delete(id);loaded.delete(id);failed.add(id);render();throw err
   });
   pending.set(id,request)
  }
  const data=await pending.get(id);
  const zipped=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes=new Uint8Array(await new Response(zipped).arrayBuffer());
  if(done.size===count)pending.clear();
  return bytes
 }
 function start(warmup){
  const blocked=support();
  if(blocked){fallback(blocked);return}
  retry.onclick=()=>{retry.hidden=true;line.textContent='正在重试…';warmup()};
  warmup()
 }
 function initFailed(){
  if(!reason&&!failed.size)fallback('自动识别启动失败，可手动选区')
 }
 return Object.freeze({start,unpack,initFailed,get manual(){return !!reason}});
})();
