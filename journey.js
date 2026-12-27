"use strict";

// 原版子页也可独立刷新。偏好由外层持有，系统减少动效始终优先。
const siteMotion=(()=>{
  const storageKey=(document.baseURI.indexOf("file:")===0?"dayforge.local.rc034a.":"")+"liantu.lab.growth01.motion";
  const media=matchMedia("(prefers-reduced-motion: reduce)");
  let optedIn=true;
  try{optedIn=localStorage.getItem(storageKey)!=="off"}catch{}
  const enabled=()=>optedIn&&!media.matches&&typeof Element.prototype.animate==="function";
  function sync(){
    document.body.classList.toggle("motionOn",enabled());
    if(!enabled()){
      document.querySelector("#battle-turns")?.classList.remove("play-rounds");
      for(const a of document.getAnimations?.()||[]){
        if(a.id?.startsWith("journey-"))a.cancel();
      }
      document.querySelectorAll(".journey-spark").forEach(node=>node.remove());
    }
    const frame=document.getElementById("notebook")?.contentWindow;
    if(frame)frame.dispatchEvent(new Event("dayforge-motion"));
  }
  if(media.addEventListener)media.addEventListener("change",sync);
  else media.addListener?.(sync);
  window.addEventListener("storage",event=>{
    if(event.key!==storageKey&&event.key!==null)return;
    optedIn=event.newValue!=="off";
    sync();
  });
  sync();
  return {
    get enabled(){return enabled()},
    get reduced(){return media.matches},
    toggle(){
      if(media.matches)return;
      optedIn=!optedIn;
      try{localStorage.setItem(storageKey,optedIn?"on":"off")}catch{}
      sync();
    }
  };
})();

function journeyState(data){
  const t=data.traveler;
  return {
    fed:data.companion?.fed??0,
    fought:!!data.adventure?.attacks?.[currentDay()],
    levels:JSON.stringify(t?.levels||{}),
    equipment:JSON.stringify(t?.equipment||[])
  };
}

// 只在对应操作已落盘后反馈。结算、签到和兑换沿用原有文字提示。
function journeyEffect(old,now){
  if(!siteMotion.enabled)return;
  let selector,kind;
  if(view==="adventure"&&!old.fought&&now.fought){selector="#encounter-image";kind="hit"}
  else if(view==="companion"&&now.fed>old.fed){selector=".companion-portrait img";kind="heart"}
  else if(view==="forge"&&now.levels!==old.levels){selector="#forge-state";kind="forge"}
  else if(view==="traveler"&&now.equipment!==old.equipment){selector="#traveler-art";kind="gear"}
  else return;
  const element=document.querySelector(selector);
  if(!element)return;
  const frames={
    hit:[0,-4,3,-1,0].map(x=>({translate:x+"px 0"})),
    heart:[{translate:"0 0"},{translate:"0 -5px"},{translate:"0 0"}],
    gear:[{opacity:.68},{opacity:1}],
    forge:[{backgroundColor:"#f8d47791"},{backgroundColor:"transparent"}]
  };
  const duration={hit:210,heart:295,gear:175,forge:450}[kind];
  element.animate(frames[kind],{duration,easing:"ease-out",id:"journey-"+kind});
  if(kind!=="heart")return;
  // 爱心跟随伙伴图，滚动时不能漂在文字和按钮上。
  const parent=element.parentElement;
  const heart=document.createElement("span");
  heart.className="journey-spark";
  heart.setAttribute("aria-hidden","true");
  parent.append(heart);
  const a=heart.animate([{opacity:0},{opacity:1,offset:.18},{translate:"0 -32px",opacity:0}],
    {duration:620,easing:"steps(12)",fill:"forwards",id:"journey-spark"});
  a.onfinish=a.oncancel=()=>heart.remove();
}
if(typeof window!=="undefined"&&window.dfBoot)window.dfBoot.part("journey.js");
