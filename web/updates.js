function initWebGuide(){
 const pick=$('webStart');
 pick.hidden=!!A;
 $('guideSteps').hidden=!A;
 pick.onclick=()=>{$('modal').close();$('open').click()};
}
async function updateCenter(){
 modal('版本与更新',$('webVersion').innerHTML);
 const pane=$('siteCheck'),title=$('updateMessage'),hint=$('updateHint'),action=$('updatePrimary');
 const showStatus=(text,extra)=>{title.textContent=text;hint.textContent=extra};
 const version='{{TL_VERSION}}',stamp=document.querySelector('meta[name="tintlab-build"]').content;
 const ac=new AbortController(),timeout=setTimeout(()=>ac.abort(),12000);
 action.disabled=true;action.textContent='正在检查…';
 try{
  const res=await fetch('./version.json',{cache:'no-store',mode:'same-origin',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:ac.signal});
  if(!res.ok)throw Error();
  const info=await res.json();
  if(!pane.isConnected)return;
  if(info.product!=='tintlab-site'||!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(info.version)||!/^[\da-f]{64}$/.test(info.build))throw Error();
  if(info.build===stamp){
   showStatus('网页版已是最新','下次打开这个链接即可使用当时的版本。');
   action.textContent='完成';action.onclick=()=>$('modal').close()
  }else{
   showStatus('网页版有更新','刷新会清空当前照片和选区。请先导出需要保留的结果。');
   action.textContent='刷新网页版';
   action.onclick=()=>{
    if((A||B)&&!confirm('当前照片和选区会清空。确认刷新？'))return;
    const url=new URL(location.href);url.search='?v='+info.build.slice(0,12);location.replace(url.href)
   }
  }
 }catch{
  showStatus('暂时无法检查','请检查网络后重试。当前编辑不会丢失。');
  action.textContent='重新检查';action.onclick=()=>updateCenter()
 }finally{clearTimeout(timeout);action.disabled=false}
}
$('checkUpdates').onclick=updateCenter;
