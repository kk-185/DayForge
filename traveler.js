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

function travelerImage(style, equipment, portrait=false) {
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
    const status = wearing ? "已穿戴" : "已拥有";
    info.append(node("strong",item.name),node("small",held ? status+" · Lv."+forgeLevel(id) : item.price+" 积分"));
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
      buy.className = "primary";
      buy.setAttribute("aria-label","兑换"+item.name);
      buy.onclick = () => order(item);
      actions.append(buy);
    }
    row.append(art(id),info,actions);
    return row;
  }));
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
  stage.src = travelerImage(traveler.style,shown);
  stage.alt = travelerLooks[traveler.style]+"旅人，"+outfit;
  el("traveler-caption").textContent = (fittingItem ? "试穿 · " : "")+outfit;
  el("traveler-heading").textContent = editing ? (saved ? "编辑旅人" : "创建旅人") : saved.name;
  el("traveler-form").hidden = !editing;
  el("traveler-profile").hidden = editing;
  if (editing) {
    for (const radio of el("traveler-looks").querySelectorAll("input")) radio.checked = radio.value === traveler.style;
    if (el("traveler-name").value !== traveler.name) el("traveler-name").value = traveler.name;
    el("cancel-look").hidden = !saved;
    el("save-look").textContent = saved ? "保存修改" : "创建旅人";
  } else {
    const days = trainingDays(state.records).size;
    el("traveler-days").textContent = "旅人 Lv."+forgeLevel("traveler")+" · 累计训练 "+days+" 天";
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
  face.src = travelerImage(id,[],true); face.alt = "";
  choice.append(face,node("span",title));
  radio.onchange = () => {travelerDraft.style=id;renderTraveler();};
  label.append(radio,choice);
  el("traveler-looks").append(label);
}
el("traveler-name").oninput = e => {
  e.target.setCustomValidity("");
  travelerDraft.name = e.target.value;
};
el("edit-look").onclick = () => {
  fittingItem = null;
  travelerDraft = {name:state.traveler.name,style:state.traveler.style,creating:false};
  renderTraveler();
  el("traveler-name").focus();
};
el("cancel-look").onclick = () => {resetTravelerDraft();renderTraveler();el("edit-look").focus();};
el("traveler-form").onsubmit = async e => {
  e.preventDefault();
  const draft = travelerDraft;
  if (!draft) return;
  const name = draft.name.trim();
  if (!name) {
    el("traveler-name").setCustomValidity("请输入旅人名字");
    el("traveler-name").reportValidity();
    return;
  }
  const saved = await change(() => {
    if (draft.creating && state.traveler) return "已有旅人，已载入";
    state.traveler = {...state.traveler,name,style:draft.style,equipment:equippedItems()};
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
