"use strict";

const encounters = [
  {id:"gate",name:"砂岩守卫",hp:8,stones:1,badge:"开路者勋章",intro:"走过日光营地的第一道山门。保存一次训练即可击败守卫。"},
  {id:"ridge",name:"苔角石鹿",hp:30,stones:1,badge:"山脊行者勋章",intro:"沿溪谷进入林间遗迹，用几天的训练逐步击退石鹿。"},
  {id:"cloud-eagle",name:"云崖石鹰",hp:48,stones:2,badge:"云崖守望勋章",intro:"越过林间遗迹，踏上云海边的石桥。石鹰守着通往山顶的最后一段路。"}
];
let returnToAdventure = false;

function adventurePower(upgradeTarget) {
  const base = 8;
  const increase = target => forgeLevel(target)+(upgradeTarget===target ? 1 : 0);
  const level = Math.min(2,increase("traveler")-1);
  const equipment = Math.min(2,equippedItems().reduce((sum,id)=>sum+increase(id),0));
  return {base,level,equipment,total:base+level+equipment};
}

function applyAdventureTraining(record) {
  const adventure = state.adventure;
  const run = adventure?.runs[adventure.active];
  const eligible = record.date===currentDay() && record.rewardEligible!==false &&
    record.items.some(item=>item.completed!==false);
  if(!state.traveler || !eligible || !run?.hp || adventure.attacks[record.date]) return;
  const damage = Math.min(adventurePower().total,run.hp);
  run.hp -= damage;
  adventure.attacks[record.date] = {encounterId:adventure.active,recordId:record.id,damage,hp:run.hp};
}

function takeEncounter(encounter, previous) {
  return change(()=>{
    if(!state.traveler || state.adventure?.active!==previous) return;
    const adventure = state.adventure ||= {runs:{},attacks:{}};
    if(adventure.runs[encounter.id] || (previous && !adventure.runs[previous]?.claimed)) return;
    adventure.active = encounter.id;
    adventure.runs[encounter.id] = {hp:encounter.hp,claimed:false};
    const training = rewardRecords(currentDay()).find(record=>record.items.some(item=>item.completed!==false));
    if(training) applyAdventureTraining(training);
    return adventure.runs[encounter.id].hp===0 ? "已用今天的训练通关，可领取首通奖励。" : "已接取"+encounter.name;
  });
}

function claimEncounter(encounter) {
  return change(()=>{
    const adventure = state.adventure;
    const id = encounter.id;
    const run = adventure?.runs[id];
    if(adventure?.active!==id || !run || run.hp!==0 || run.claimed) return;
    run.claimed = true;
    putInBag("stone",encounter.stones);
    return "首通奖励已领取 · 强化石 × "+encounter.stones+" · "+encounter.badge;
  });
}

function adventureHomeStatus() {
  const adventure = state.adventure;
  const encounter = encounters.find(item=>item.id===adventure?.active);
  if(!encounter) return "用训练推进挑战";
  const run = adventure.runs[encounter.id];
  if(run.hp) return encounter.name+" · 生命 "+run.hp+" / "+encounter.hp;
  return run.claimed ? encounter.name+" · 已通关" : "首通奖励待领取";
}

function renderAdventure() {
  const adventure = state.adventure;
  const active = adventure?.active;
  const encounter = encounters.find(item=>item.id===active) || encounters[0];
  const run = adventure?.runs[encounter.id];
  const next = encounters[encounters.indexOf(encounter)+1];
  const remaining = run?.hp ?? encounter.hp;
  const power = adventurePower();
  const todayAttack = adventure?.attacks[currentDay()];
  const todayTraining = rewardRecords(currentDay()).some(record=>record.items.some(item=>item.completed!==false));
  const art = el("encounter-image");
  art.src = "assets/adventure/"+encounter.id+".webp";
  el("encounter-name").textContent = encounter.name;
  el("encounter-intro").textContent = encounter.intro;
  el("encounter-state").textContent = run?.claimed ? "奖励已领" : !run ? "待接取" : remaining ? "挑战中" : "已通关";
  el("encounter-life").textContent = remaining+" / "+encounter.hp;
  const health = el("encounter-health");
  health.max = encounter.hp;
  health.value = remaining;
  const estimate = el("encounter-eta");
  estimate.hidden = !state.traveler || !remaining;
  estimate.textContent = estimate.hidden ? "" : "按当前伤害，预计还需 "+Math.ceil(remaining/power.total)+" 次出战。";
  el("encounter-power").textContent = state.traveler ? state.traveler.name+" · 每次攻击 "+power.total+" 点" : "创建旅人后即可接取副本。";
  el("encounter-power-detail").hidden = !state.traveler;
  el("encounter-power-detail").textContent = "基础 "+power.base+" · 等级 +"+power.level+" · 装备 +"+power.equipment;
  const prize = "强化石 × "+encounter.stones+" · "+encounter.badge;
  el("encounter-prize").textContent = run?.claimed ? "已领取 · "+prize : prize;
  el("encounter-route").replaceChildren(...encounters.map(item=>{
    const saved = adventure?.runs[item.id];
    const row = node("li",item.name);
    if(item===encounter) row.setAttribute("aria-current","step");
    const status = saved?.claimed ? "已获得"+item.badge
      : item===encounter ? "当前关卡" : item===next && run?.claimed ? "可接取" : "待解锁";
    row.append(node("small",status));
    return row;
  }));

  const feedback = el("encounter-feedback");
  const action = el("encounter-action");
  const log = el("encounter-log");
  action.hidden = false;
  log.hidden = true;
  if(!state.traveler) {
    feedback.textContent = "接取副本免费。";
    action.textContent = "创建旅人";
    action.onclick = ()=>{ returnToAdventure = true; openView("traveler"); el("traveler-name").focus(); };
  } else if(!run) {
    feedback.textContent = todayTraining && !todayAttack ? "接取后，会结算今天已保存的训练。" : "接取后，保存当天训练即可出战。";
    action.textContent = "接取副本";
    action.onclick = ()=>takeEncounter(encounter,active);
  } else if(!remaining && !run.claimed) {
    feedback.textContent = "首领已击败，可领取首通奖励。";
    action.textContent = "领取首通奖励";
    action.onclick = ()=>claimEncounter(encounter);
  } else if(run.claimed) {
    feedback.textContent = next ? (todayAttack ? "今天的出战次数已用完。可先接取下一关。" : "可接取下一关。") : "全部首领已通关。已获得的勋章可在这里查看。";
    action.hidden = !next;
    action.textContent = "接取下一关";
    action.onclick = next ? ()=>takeEncounter(next,active) : null;
  } else if(todayAttack) {
    feedback.textContent = todayAttack.encounterId===active
      ? "今天已造成 "+todayAttack.damage+" 点伤害。下个训练日可继续。"
      : "今天已在上一关出战。下个训练日可继续。";
    action.hidden = true;
  } else {
    feedback.textContent = "等待今天的训练记录。";
    action.textContent = state.plans[currentDay()]?.length ? "继续本次训练" : "去选训练动作";
    action.onclick = ()=>startToday(false);
    log.hidden = false;
  }
}

function renderAdventureReceipt(record) {
  const adventure = state.adventure;
  const attack = adventure?.attacks[record.date];
  const used = attack?.recordId===record.id;
  const allCleared = adventure?.runs[encounters.at(-1).id]?.claimed;
  const canStart = !attack && !allCleared && record.rewardEligible!==false && record.date===currentDay() &&
    record.items.some(item=>item.completed!==false);
  el("result-adventure").hidden = !used && !canStart;
  if(used){
    const encounter = encounters.find(item=>item.id===attack.encounterId);
    el("result-attack").textContent = "对"+encounter.name+"造成 "+attack.damage+" 点伤害 · "+(attack.hp ? "剩余 "+attack.hp+" / "+encounter.hp+" 生命" : "已击败首领");
  }else if(canStart){
    el("result-attack").textContent = "今天的训练还可用于副本出战。";
  }
}

el("encounter-log").onclick = ()=>startToday(true);
