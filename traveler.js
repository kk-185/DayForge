"use strict";

const travelerLooks = {sun:"日光发带", ridge:"赤陶领巾"};
const wearableItems = ["wrap","cloak"];
let travelerDraft = null;
let fittingItem = null;

function resetTravelerDraft() {
  travelerDraft = null;
  fittingItem = null;
  el("traveler-name").setCustomValidity("");
}

function equippedItems() {
  return wearableItems.filter(id => state.traveler?.equipment?.includes(id) && owned(id) > 0);
}

// Finite catalog. A save stores four digits only. It never stores an image or an address.
const wardrobeParts=[
 ['日光发带','山风短发','栗色齐肩','轻盈丸子','麦穗长辫','雾银碎发'],
 ['原野背带','松林领巾','湖蓝风衣','赤陶短衫','暮紫披肩','麦黄马甲']
];
function validLook(id){return typeof id==='string'&&/^[0-5]{2}[01]{2}$/.test(id)}
function lookColor(j){return j==='2'||j==='4'?'秋栗':'雾蓝'}
function describeLook(id,style){
 if(!validLook(id))return travelerLooks[style];
 return [wardrobeParts[0][+id[0]],wardrobeParts[1][+id[1]],id[2]==='1'?lookColor(id[1]):'原色',...(id[3]==='1'?['原比例']:[])].join(' · ');
}
function outfitBits(items){return (items.includes('wrap')?1:0)+(items.includes('cloak')?2:0)}
function lookTexture(id,bits){return 'assets/pixels/wardrobe/'+id+bits+'.webp'}
function travelerStamp(t){return JSON.stringify(t?[t.name,t.style,t.lookV1]:null)}
// Shared by the embedded book and the traveler detail form. A draft changes no saved fields.
function mountCloset(root,model,gear){
 const field=root.querySelector('fieldset'),doc=root.ownerDocument;
 const old=root.querySelector('.closet');
 if(old)old.remove();
 const tray=doc.createElement('div');tray.className='closet';
 const mode=(id,text)=>'<button type="button" data-mode33="'+id+'">'+text+'</button>';
 tray.innerHTML='<div class="modes33" role="group" aria-label="造型方式">'+mode('base','经典旅人')+mode('pick','自选搭配')+'</div>'+
 '<div class="custom33" hidden><figure class="outlook"><img alt=""><figcaption aria-live="polite"></figcaption></figure>'+
 '<div class="design33"><div class="parts33" role="group" aria-label="修改类别">'+['发型','行装'].map((t,i)=>'<button type="button" data-part33="'+i+'">'+t+'</button>').join('')+'</div>'+
 '<div class="swatches33"></div><div class="dyes34" role="group" aria-label="行装配色"></div><p class="rule33"></p></div></div>';
 field.before(tray);
 const q=s=>tray.querySelector(s),custom=q('.custom33'),mirror=q('img'),status=q('figcaption'),swatches=q('.swatches33'),notice=q('.rule33');
 let customOn=validLook(model.lookV1),draft=customOn?model.lookV1:model.style==='ridge'?'1100':'0000',part=0;
 let picked=customOn;let request=0,painted='';
 const set=(button,pressed)=>button.setAttribute('aria-pressed',String(pressed));
 function draw(){
   const key=draft,src=lookTexture(key,outfitBits(gear));
   const actor=describeLook(key,model.style);if(mirror.getAttribute("src")===src&&painted===src)return;
   const serial=++request;painted='';status.textContent=actor;
   mirror.alt=actor;
   mirror.onload=()=>{if(request===serial)painted=src};
   mirror.onerror=()=>{if(request===serial){painted='';status.textContent='未能载入造型，请重选或使用经典旅人。'}};
   mirror.src=src;
   const stage=doc.getElementById('traveler-art');if(stage)stage.src=src;
 }
 function colorChips(){
   const cloth=+draft[1],holder=q('.dyes34');if(holder.dataset.dye===draft[1])return;
   holder.dataset.dye=draft[1];
   const original=['#f3d09b','#677047','#35699f','#a03926','#63385b','#d69533'][cloth];
   const tone=lookColor(draft[1]),alt=tone==='秋栗'?'#99532c':'#40797d';
   holder.innerHTML='<strong>行装配色</strong>'+[original,alt].map((col,i)=>'<button type="button" data-attr33="2" data-value33="'+i+'" aria-label="行装配色，'+(i?tone:'原色')+'"><i style="--chip:'+col+'"></i>'+(i?tone:'原色')+'</button>').join('');
 }
 function refresh(){
   for(const b of tray.querySelectorAll('[data-mode33]'))set(b,(b.dataset.mode33==='pick')===customOn);
   field.hidden=customOn;custom.hidden=!customOn;
   root.classList.toggle('choosing33',customOn);
   if(!customOn){
     delete model.lookV1;
     const stage=doc.getElementById('traveler-art');if(stage)stage.src=travelerImage(model.style,gear,false,null);
     return;
   }
   model.lookV1=draft;colorChips();
   for(const b of tray.querySelectorAll('[data-part33]'))set(b,+b.dataset.part33===part);
   for(const b of tray.querySelectorAll('[data-value33]'))set(b,b.dataset.value33===draft[+b.dataset.attr33]);
   draw();
 }
 function list(){
   const choice=(attr,i,inside)=>'<button type="button" data-attr33="'+attr+'" data-value33="'+i+'">'+inside+'</button>';
   swatches.innerHTML=wardrobeParts[part].map((text,i)=>choice(part,i,'<img alt="" src="assets/pixels/wardrobe/'+(part?'j':'h')+i+'.webp"><span>'+text+'</span>')).join('');
   notice.textContent=part?'配色只改行装。护腕与斗篷单独穿戴。':'发型与面容一起更换。';
 }
 tray.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.dataset.mode33){
     if(!customOn&&!picked)draft=model.style==='ridge'?'1100':'0000';
     customOn=b.dataset.mode33==='pick';if(customOn)list()
   }else if(b.hasAttribute('data-part33')){part=+b.dataset.part33;list()}
   else if(b.hasAttribute('data-value33')){const k=+b.dataset.attr33;draft=draft.slice(0,k)+b.dataset.value33+draft.slice(k+1);picked=true}
   refresh();
 });
 field.onchange=e=>{
   if(!customOn&&['sun','ridge'].includes(e.target.value))model.style=e.target.value;
 };
 root.previewReady=()=>{
   if(!customOn)return true;
   if(painted===mirror.getAttribute('src')&&mirror.complete&&mirror.naturalWidth>0)return true;
   if(!mirror.complete)status.textContent='正在载入造型，请稍候。';
   return false
 };
 if(customOn)list();refresh();
}

function travelerImage(style,equipment,portrait=false,look=state.traveler?.lookV1) {
  if(validLook(look))return lookTexture(look,outfitBits(equipment));
  let version;
  if (portrait) version = equipment.includes("cloak") ? "face-cloak" : "face-base";
  else version = equipment.length === 2 ? "both" : equipment[0] || "base";
  return "assets/pixels/"+style+"-"+(equipment.length===2?"both":equipment[0]||"base")+".png";
}

function renderResultTraveler() {
  const button = el("result-traveler");
  const traveler = state.traveler;
  button.classList.toggle("nav-next", !traveler);
  if (!traveler) {
    button.removeAttribute("aria-label");
    button.textContent = "创建我的旅人";
    return;
  }
  const face = node("img");
  face.alt = "";
  face.src = travelerImage(traveler.style, equippedItems(), true);
  button.replaceChildren(face, node("span", traveler.name));
  const withFox=(state.companion?.fed??0)>0;
  if(withFox){
    const fox=node("i","","pixelFox");
    fox.setAttribute("aria-hidden","true");
    button.append(fox);
  }
  button.setAttribute("aria-label","查看旅人 "+traveler.name+(withFox?"，与松尾狐同行":""));
}

function renderWardrobe(equipped) {
  const list = el("traveler-gear");
  const focusKey = document.activeElement?.dataset.gearAction;
  list.replaceChildren(...wearableItems.map(id => {
    const item = goodsById.get(id);
    const held = owned(id) > 0;
    const wearing = equipped.includes(id);
    const trying = fittingItem === id;
    const row = node("div","","gear-row");
    const info = node("div","","gear-label");
    const status = wearing ? "已穿戴" : "已持有";
    row.dataset.ownership = wearing ? "worn" : held ? "owned" : "unowned";
    info.append(node("strong",item.name),node("small",held ? status+" · Lv."+forgeLevel(id) : "未持有 · "+item.price+" 积分"));
    const action = node("button",held ? (wearing ? "取下" : "穿上") : (trying ? "结束试穿" : "试穿"));
    action.dataset.gearAction = id;
    action.setAttribute("aria-label",action.textContent+item.name);
    action.onclick = () => {
      if (!held) {
        fittingItem = trying ? null : id;
        renderTraveler();
        return;
      }
      change(() => {
        if (!state.traveler || !owned(id)) return "请先获得这件装备";
        const next = new Set(equippedItems());
        if (wearing) next.delete(id);
        else next.add(id);
        state.traveler.equipment = [...next];
        fittingItem = null;
        return item.name+(wearing ? "已取下" : "已穿上");
      });
    };
    const actions = node("div","","gear-actions");
    actions.append(action);
    if (trying && !held) {
      const buy = node("button","兑换");
      buy.dataset.fitOrder = id;
      buy.setAttribute("aria-label","兑换"+item.name);
      buy.onclick = () => order(item);
      actions.append(buy);
    }
    row.append(art(id),info,actions);
    return row;
  }));
  // 仅安排视觉主次，兑换、强化等仍由原界面检查条件并确认。
  const forge = el("forge-entry38");
  const step = forgeLevel("traveler") >= travelerLevelCap() ? travelerBreakthroughs[breakthroughTier()] : null;
  const canGrow = step ? breakthroughBossCleared(step) && owned("rune") >= step.runes :
    forgeLevel("traveler") < travelerLevelCap() && owned("stone") > 0;
  forge.textContent = step && canGrow ? "前往突破" : "旅人强化";
  const tryRow = list.querySelector("[data-fit-order]");
  const next = tryRow ? (state.balance >= goodsById.get(fittingItem).price ? tryRow : tryRow.previousElementSibling) :
    list.querySelector('[data-ownership="owned"] button') || (canGrow ? forge : list.querySelector('[data-ownership="unowned"] button'));
  forge.classList.toggle("lead38",next===forge);
  if (next) next.classList.add("lead38");
  if (focusKey) list.querySelector('[data-gear-action="'+focusKey+'"]')?.focus({preventScroll:true});
}

function renderTraveler() {
  const saved = state.traveler;
  if (!saved && !travelerDraft) travelerDraft = {name:"",style:"sun",creating:true};
  const editing = !!travelerDraft;
  const traveler = travelerDraft || saved;
  const equipped = equippedItems();
  if (fittingItem && owned(fittingItem)) fittingItem = null;
  const shown = fittingItem && !editing ? [...equipped,fittingItem] : equipped;
  const stage = el("traveler-art");
  const outfit = shown.map(id => goodsById.get(id).name).join(" · ") || "基础装束";
  stage.src = travelerImage(traveler.style,shown,false,traveler.lookV1||null);
  stage.alt = describeLook(traveler.lookV1,traveler.style)+"，"+outfit;
  el("traveler").classList.toggle("tailor33",editing);
  el("traveler-caption").textContent = (fittingItem ? "试穿 · " : "")+outfit;
  el("traveler-heading").textContent = editing ? (saved ? "编辑旅人" : "创建旅人") : saved.name;
  el("traveler-form").hidden = !editing;
  el("traveler-profile").hidden = editing;
  if (editing) {
    const form=el('traveler-form');
    if(form.mountedDraft!==traveler){
      form.mountedDraft=traveler;
      mountCloset(form,traveler,equipped);
    }
    for (const radio of el("traveler-looks").querySelectorAll("input")) radio.checked = radio.value === traveler.style;
    if (el("traveler-name").value !== traveler.name) el("traveler-name").value = traveler.name;
    el("cancel-look").hidden = !saved;
    el("save-look").textContent = saved ? "保存修改" : "创建旅人";
  } else {
    const days = trainingDays(state.records).size;
    el("traveler-days").textContent = "Lv."+forgeLevel("traveler")+" · 累计训练 "+days+" 天";
    const power=adventurePower();
    el("traveler-damage").textContent = "每日伤害保底 "+adventureMinimumDamage+" · "+adventurePowerSummary(power);
    renderWardrobe(equipped);
    el("fitting-status").textContent = fittingItem ? "正在试穿"+goodsById.get(fittingItem).name : "";
  }
}

for (const [id,title] of Object.entries(travelerLooks)) {
  const label = node("label");
  const radio = node("input");
  radio.type = "radio"; radio.name = "traveler-style"; radio.value = id;
  const choice = node("span","","look-choice");
  const face = node("img");
  face.loading = "lazy";
  face.src = travelerImage(id,[],true,null); face.alt = "";
  choice.append(face,node("span",title));
  radio.onchange = () => {travelerDraft.style=id;renderTraveler();};
  label.append(radio,choice);
  el("traveler-looks").append(label);
}
el("traveler-name").oninput = e => {
  e.target.setCustomValidity("");
  travelerDraft.name = e.target.value;
};
el("forge-entry38").addEventListener("click",()=>{ forgeTarget="traveler"; },true);
el("edit-look").onclick = () => {
  fittingItem = null;
  travelerDraft = {name:state.traveler.name,style:state.traveler.style,lookV1:state.traveler.lookV1,stamp:travelerStamp(state.traveler),creating:false};
  renderTraveler();
  el("traveler-form").querySelector("[data-mode33][aria-pressed=true]").focus();
};
el("cancel-look").onclick = () => {resetTravelerDraft();renderTraveler();el("edit-look").focus();};
el("traveler-form").onsubmit = async e => {
  e.preventDefault();
  const draft = travelerDraft;
  if (!draft||!el("traveler-form").previewReady()) return;
  const name = draft.name.trim();
  if (!name) {
    el("traveler-name").setCustomValidity("请输入旅人名字");
    el("traveler-name").reportValidity();
    return;
  }
  const saved = await change(() => {
    if (draft.creating && state.traveler) return "已有旅人，已载入";
    
    if(!draft.creating&&draft.stamp!==travelerStamp(state.traveler))return '旅人已在另一页更新，请重新编辑';
    const traveler=state.traveler?{...state.traveler,name,style:draft.style}:{name,style:draft.style,equipment:[]};
    if(validLook(draft.lookV1))traveler.lookV1=draft.lookV1;
    else delete traveler.lookV1;
    state.traveler=traveler;
    return draft.creating ? "旅人已创建" : "旅人已更新";
  });
  if (saved && view === "traveler" && travelerDraft === draft) {
    if(draft.creating && returnToAdventure){
      openView("adventure");
      el("adventure-heading").focus({preventScroll:true});
      return;
    }
    resetTravelerDraft();
    renderTraveler();
    el("edit-look").focus({preventScroll:true});
  }
};
if(typeof window!=="undefined"&&window.dfBoot)window.dfBoot.part("traveler.js");
