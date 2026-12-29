/* Scoped to the workspace. Uses the same accessible modal as export. */
const releaseInfo=Object.freeze({version:'{{TL_VERSION}}',repository:'{{TL_REPO}}',date:'{{TL_DATE}}',lock:JSON.parse('{{TL_LOCK}}')});
let trustedRepository=releaseInfo.repository;
const linkKey='tintlab-v1-publisher';
if(!trustedRepository)try{trustedRepository=TLUpdate.repo(localStorage.getItem(linkKey))}catch{}
function updateCenter(now=false){
 const el=$('modal');
 modal('版本与更新',$('updateTemplate').innerHTML);
 const root=$('updatesPanel'),source=$('updateSource'),message=$('updateMessage'),sub=$('updateHint');
 const button=$('updatePrimary'),save=$('writeUpdate'),progress=$('updateProgress');
 let request,verified,info,done=false,checking=false;
 const bound=!!releaseInfo.repository;
 const here=()=>root.isConnected&&el.open;
 source.value=trustedRepository?'https://github.com/'+trustedRepository:'';
 source.readOnly=bound;
 show('updateUnbound',!bound);
 $('updatePublisher').textContent=bound?'发布仓库':'更新来源';
 const canWrite=window.isSecureContext&&typeof window.showOpenFilePicker==='function'&&location.protocol==='file:';
 const status=(title,explain,tone='')=>{
  message.textContent=title;sub.textContent=explain;root.dataset.tone=tone
 };
 const lock=(working,caption)=>{
  checking=working;button.disabled=working;source.disabled=working;save.disabled=working;
  if(caption)button.textContent=caption;
  root.setAttribute('aria-busy',String(working));progress.hidden=!working
 };
 const reset=()=>{
  info=null;verified=null;done=false;
  const link=$('updatePage'),path=bound?releaseInfo.repository:TLUpdate.repo(source.value);
  link.hidden=!path;
  if(path)link.href='https://github.com/'+path+'/releases/latest';
  else link.removeAttribute('href');
  show('writeUpdate',false);show('updateChanges',false);show('updateLatest',false);
  lock(false,'检查更新');
  if(!source.value)status('尚未绑定仓库','首次发布后，粘贴项目的 GitHub 公开仓库地址。');
  else status('可手动检查更新','只查询正式版，不会自动安装。')
 };
 const onClose=()=>{
  if(el.open&&root.isConnected)return;
  request?.abort();verified=null;el.removeEventListener('close',onClose)
 };
 el.addEventListener('close',onClose);
 function fail(e){
  if(!here())return;
  lock(false,info?(done?'再次下载':'一键更新'):'重新检查');
  if(e.name==='AbortError')status('已取消','原文件没有改动。');
  else status(info?'更新未完成':'暂时无法检查',e.name==='Error'?e.message:'浏览器未允许写入，请直接下载新版。','error')
 }
 async function check(){
  if(checking)return;
  const repo=TLUpdate.repo(source.value);
  if(!repo){status('请填写有效的仓库地址','例如 https://github.com/发布者/TintLab','error');source.focus();return}
  if(bound&&repo!==releaseInfo.repository)return;
  reset();request=new AbortController();progress.removeAttribute('value');
  lock(true,'正在检查…');status('正在连接 GitHub','只读取这个仓库的版本清单。');
  try{
   const next=await TLUpdate.check(repo,request.signal);
   if(!here())return;
   const order=TLUpdate.compare(next.version,releaseInfo.version);
   if(!bound){
    trustedRepository=repo;
    try{localStorage.setItem(linkKey,repo)}catch{}
   }
   if(order<=0){
    lock(false,'重新检查');
    status(order===0?'已是最新正式版':'当前版本更新','当前版本 '+releaseInfo.version+'　·　仓库版本 '+next.version,'ok');return
   }
   info=next;
   const needed=info.shell.bytes+TLUpdate.keys.reduce((v,k)=>v+(releaseInfo.lock[k].sha256===info.runtime[k].sha256?0:info.runtime[k].bytes),0);
   const display=needed<1048576?Math.ceil(needed/1024)+' KB':(needed/1048576).toFixed(1)+' MB';
   $('updateVersion').textContent='v'+info.version;
   show('updateLatest',true);
   $('updateChanges').replaceChildren(...info.notes.map(note=>{const li=document.createElement('li');li.textContent=note;return li}));
   show('updateChanges',info.notes.length>0);
   status('发现新版本 '+info.version,info.released+'　·　需下载 '+display+'。更新后打开新文件即可使用。','ready');
   lock(false,'一键更新');show('writeUpdate',canWrite)
  }catch(e){fail(e)}
 }
 async function install(replace=false){
  if(!info||checking)return;
  request=new AbortController();
  const signal=request.signal;
  progress.value=0;lock(true,'正在更新…');
  try{
   // The file picker must be invoked while the click is still active.
   let handle;
   if(replace){
    [handle]=await window.showOpenFilePicker({multiple:false,types:[{description:'TintLab 离线网页',accept:{'text/html':['.html','.htm']}}]});
    if(!handle||signal.aborted)return;
    if(handle.requestPermission&&(await handle.requestPermission({mode:'readwrite'}))!=='granted')throw Error('写入未获授权，可改用一键下载。')
   }
   if(!here())return;
   const local={lock:releaseInfo.lock,block:k=>document.getElementById('bin-'+k)?.textContent.trim()};
   if(!verified)verified=await TLUpdate.obtain(info,local,signal,(p,title)=>{
    progress.value=p;status(title,'下载并校验后再保存。当前的照片和参数保持不变。')
   });
   if(!here()||signal.aborted)return;
   const name='TintLab-Studio-'+info.version+'.html';
   if(replace){
    status('正在保存','文件写入期间请勿关闭页面。');
    await TLUpdate.replace(handle,verified,document.querySelector('meta[name="tintlab-build"]').content,signal);
    if(!here())return;
    status('已更新原文件','请先导出当前作品，重新打开已更新的文件即可使用 '+info.version+'。','ok');
    show('writeUpdate',false)
   }else{
    Output.save(verified,name);
    status('新版已校验，已请求下载','请在下载列表中打开 '+name+'。旧文件仍可使用。','ok')
   }
   done=true;lock(false,'再次下载')
  }catch(e){fail(e)}
 }
 reset();source.oninput=reset;
 source.onkeydown=e=>{if(e.key==='Enter')check()};
 button.onclick=()=>info?install():check();save.onclick=()=>install(true);
 if(now&&bound)check();
 else if(!source.value)source.focus()
}
$('checkUpdates').onclick=()=>updateCenter(true);
