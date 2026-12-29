/* Single-image controls. The actual rendered lip and skin selection can also
 * be viewed at high magnification on a small screen. */
function sceneName(r){
 const s=r?.scene;
 if(!s)return '';
 return (s.label?s.label+'环境色':'环境色')+' · 保留 '+Math.round(s.keep*100)+'%'+(s.lip?' · 唇色联动':'')
}
function lipNote(r){
 return r?.scene?.lip&&r.p.some(Boolean)?'同一蒙版添加嘴唇，或用软画笔补刷唇面，避开唇缝和牙齿。':''
}
function clearScene(){
 $('eyeOn').checked=true;$('eyeStrength').value=40;
 $('retain').value=60;$('castMode').value='auto'
}
function sceneAction(){
 clearTimeout(pending);++seq;setSolving(!!A);
 pending=setTimeout(compute,105)
}
function linkKeep(id){
 const el=$(id);
 el.oninput=()=>{const v=+el.value;$('retain').value=v;valueBar('retain',v,'%',100);sceneAction()};
 el.ondblclick=()=>{el.value=60;el.oninput()}
}
linkKeep('retain');
$('castMode').onchange=()=>{clearPins();syncScene();compute()};

function syncScene(){
 show('sceneOptions',!match);
 if(match)return;
 const info=A?.sceneInfo;
 const forced=$('castMode').value==='keep',off=$('castMode').value==='off';
 const active=forced||(!off&&!!info?.active);
 show('castAdjust',active);
 const msg=$('castMsg');
 const label=info?.label||'有色';
 const green=info?.center?.[1]<-3&&A?.stats?.set[0]?.tr?.length>=30;
 msg.textContent=off?'常规调色，不额外保留环境色。':info?.active?'检测到'+label+'环境光，保留整体色调。':forced?'手动保留画面原有色调。':!A?'当皮肤和背景都染上同一种颜色时，自动保留一部分现场光。':!info?.center?'皮肤样本不足，暂时无法判断环境色。':info.local?'脸部受青绿光影响。按明暗分别减轻偏色，眼白单独判断。':green?'脸部偏绿，按肤色单独判断。':'肤色和背景没有明显的共同偏色，使用常规调色。';
 if(A?.localMap?.active&&results?.[0]?.tint?.length&&!active)msg.textContent='已微调局部肤色。到「选区与五官」查看修正位置。';
 else if(A?.localMap?.guard&&info?.local&&!off)msg.textContent='局部校色已减弱或关闭，保留原有光线。';
 msg.classList.toggle('engaged',active);msg.hidden=false;
 valueBar('retain',+$('retain').value,'%',100);
}
function eyeCaption(e){
 const side=e.sides.length===2?'双眼':e.sides[0]?'仅画面右侧，减去另一侧':'仅画面左侧，减去另一侧';
 return side+' · 只选眼白，避开眼瞳、眼皮和反光。曝光留 0。'
}
function eyeRecipe(e){
 if(!e)return '';
 return '<section class="eyeRecipe"><div class="qstep"><b>'+ (results[0].p.some(Boolean)?'03':'02')+'</b><strong>另建蒙版 · 眼白</strong><button class="mini plain" id="eyeZoomBtn">'+ico('eye')+'放大</button></div><p class="note">'+eyeCaption(e)+'</p>'+fields(e.p)+'</section>'
}
function eyeReport(){
 if(!A?.eyePlan)return '';
 const e=Sclera.audit(A);
 return '<h3>独立眼白层</h3><p>选区内 '+e.n+' 个高权重点的色度 C* 中位数从 '+rnd(e.pre.c)+' 到 '+rnd(e.post.c)+'，明度 L* 从 '+rnd(e.pre.l)+' 到 '+rnd(e.post.l)+'。色度降低代表减弱偏色。这里只比较网页实际渲染结果。</p>'
}
// A separate interactive pass: changing eye strength can't refit skin or lips.
function reEye(){
 if(!A||!results||!A.eye||match||busy)return;
 if(solving){sceneAction();return}
 Sclera.plan(A,results,settings());
 const out=A.buf;
 Tone.render(A.data,A.selF,A.selB,results.map(r=>r.p),out.data);
 LocalColor.apply(A.localMap,out.data,A.selF,A.selB);
 if(A.eyePlan)Sclera.render(out.data,A.eye.mask,A.eyePlan.p);
 Mouth.apply(A,out.data);
 A.fx.getContext('2d').putImageData(out,0,0);
 A.after=out.data;refresh()
}
function beforeEye(pic){
 if(!pic.eyePlan)return pic.fx;
 if(pic.eyeOnlyBase&&pic.eyeBaseKey===results)return pic.eyeOnlyBase;
 const cv=pic.eyeOnlyBase||(pic.eyeOnlyBase=Vision.canvas(pic.w,pic.h)),ctx=cv.getContext('2d');
 const img=ctx.createImageData(pic.w,pic.h);
 Tone.render(pic.data,pic.selF,pic.selB,results.map(r=>r.p),img.data);LocalColor.apply(pic.localMap,img.data,pic.selF,pic.selB);Mouth.apply(pic,img.data);ctx.putImageData(img,0,0);
 pic.eyeBaseKey=results;return cv
}
