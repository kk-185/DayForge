"use strict";

const encounters = [
  {id:"gate",name:"砂岩守卫",hp:6,legacyHp:8,weakness:["胸部","手臂"],counterEvery:0,stones:1,
    badge:"开路者勋章",intro:"走过日光营地的第一道山门。这一关适合熟悉训练出战。"},
  {id:"ridge",name:"苔角石鹿",hp:60,legacyHp:30,weakness:["有氧","腿部"],counterEvery:3,stones:1,
    badge:"山脊行者勋章",intro:"沿溪谷进入林间遗迹。腿部训练和有氧能更快击退石鹿。"},
  {id:"cloud-eagle",name:"云崖石鹰",hp:110,legacyHp:48,weakness:["背部","肩部"],counterEvery:2,stones:2,
    badge:"云崖守望勋章",intro:"越过林间遗迹，踏上云海边的石桥。石鹰守着通往山顶的最后一段路。"}
];
const adventureRulesVersion = 1;
const adventureMinimumDamage = 8;
const travelerMaxBattleHp = 2;
const adventureTurnLimit = 6;
let returnToAdventure = false;
let replayBattleDay = "";

function adventurePower(upgradeTarget) {
  const increase = target => forgeLevel(target)+(upgradeTarget===target ? 1 : 0);
  return {
    level:Math.floor(Math.max(0,increase("traveler")-1)/2),
    equipment:Math.min(2,equippedItems().reduce((sum,id)=>sum+increase(id),0))
  };
}

function activeEncounter(adventure=state.adventure) {
  return encounters.find(encounter=>encounter.id===adventure?.active);
}

function encounterLife(run, encounter) {
  if (!run) return encounter.hp;
  if (run.claimed || run.hp===0) return 0;
  const oldMax = run.maxHp || encounter.legacyHp;
  return Math.min(encounter.hp,Math.max(1,Math.ceil(run.hp*encounter.hp/oldMax)));
}

function migrateAdventure() {
  const adventure=state.adventure;
  if (!adventure || adventure.rulesVersion===adventureRulesVersion) return;
  for (const encounter of encounters) {
    const run=adventure.runs[encounter.id];
    if (!run) continue;
    run.hp=encounterLife(run,encounter);
    run.maxHp=encounter.hp;
  }
  adventure.rulesVersion=adventureRulesVersion;
}

function adventureMoves(records) {
  const seen=new Set(), moves=[], recordIds=[];
  for (const record of records) {
    for (const item of record.items) {
      if (item.completed===false) continue;
      const identity=rewardIdentity(item.id);
      if (seen.has(identity)) continue;
      seen.add(identity);
      moves.push(item);
      if (recordIds.at(-1)!==record.id) recordIds.push(record.id);
      if (moves.length===adventureTurnLimit) return {moves,recordIds};
    }
  }
  return {moves,recordIds};
}

function resolveAdventureBattle(encounter,hp,moves,power) {
  let bossHp=hp, travelerHp=travelerMaxBattleHp, shields=0;
  const turns=[];
  for (const [index,item] of moves.entries()) {
    const exercise=find(item.id), parts=exercise?.parts ?? [];
    const aerobic=exercise?.kind==="有氧";
    const core=!aerobic && parts.includes("核心");
    const base=core ? 1 : !aerobic && parts.includes("全身") ? 3 : 2;
    const groups=item.sets?.length || Number(item.values?.["组"]);
    const setsBonus=Number(Number.isInteger(groups) && groups>=3);
    const weaknessBonus=encounter.weakness.some(part=>part==="有氧" ? aerobic : parts.includes(part)) ? 2 : 0;
    const levelBonus=power.level, equipmentBonus=index===0 ? power.equipment : 0;
    const fatigue=travelerHp===0;
    const rawDamage=base+setsBonus+weaknessBonus+levelBonus+equipmentBonus;
    const damage=Math.min(bossHp,fatigue ? Math.max(1,Math.floor(rawDamage/2)) : rawDamage);
    bossHp-=damage;
    if (core) shields++;
    let retaliation="";
    if (bossHp && encounter.counterEvery && (index+1)%encounter.counterEvery===0) {
      if (shields) {shields--;retaliation="shield";}
      else if (travelerHp) {travelerHp--;retaliation="hit";}
    }
    turns.push({type:"attack",id:item.id,name:exercise?.name ?? "训练动作",damage,base,setsBonus,weaknessBonus,
      levelBonus,equipmentBonus,shieldGained:core,retaliation,fatigue,bossHp,travelerHp});
    if (!bossHp) break;
  }
  if (turns.length && bossHp && hp-bossHp<adventureMinimumDamage) {
    const damage=Math.min(bossHp,adventureMinimumDamage-(hp-bossHp));
    bossHp-=damage;
    turns.push({type:"floor",damage,bossHp,travelerHp});
  }
  return {turns,damage:hp-bossHp,hp:bossHp,travelerHp,maxHp:encounter.hp};
}

// Saving an eligible workout enrolls today's challenge. Only the battle transaction changes HP.
function applyAdventureTraining(record) {
  if (record.date!==currentDay() || record.rewardEligible===false || !hasCompletedAction(record)) return;
  queueAdventureDay(record.date);
}

function queueAdventureDay(day) {
  migrateAdventure();
  const adventure=state.adventure, encounter=activeEncounter(adventure);
  if (!state.traveler || !encounter || !adventure.runs[encounter.id].hp || adventure.attacks[day]) return;
  (adventure.pending ||= {})[day]={encounterId:encounter.id,power:adventurePower()};
}

function settleAdventureDay(day, backfilled) {
  const adventure=state.adventure, encounter=activeEncounter(adventure);
  const entry=adventure?.pending?.[day];
  if (!state.traveler || !entry || !encounter || entry.encounterId!==encounter.id || adventure.attacks[day]) return;
  const run=adventure.runs[encounter.id];
  if (!run.hp) return;
  const {moves,recordIds}=adventureMoves(rewardRecords(day));
  if (!moves.length) return;
  const battle=resolveAdventureBattle(encounter,run.hp,moves,backfilled ? entry.power : adventurePower());
  run.hp=battle.hp;
  adventure.attacks[day]={...battle,encounterId:encounter.id,recordIds,backfilled};
  delete adventure.pending[day];
  replayBattleDay=day;
  return battle;
}

function settlePreviousAdventure(today) {
  const adventure=state.adventure;
  if (!adventure?.pending) return;
  const earlier=Object.keys(adventure.pending).filter(day=>day<today).sort().reverse();
  let result;
  for (const day of earlier) {
    if (!result) {
      const battle=settleAdventureDay(day,true);
      if (battle) result={day,damage:battle.damage};
    }
    delete adventure.pending[day];
  }
  return result;
}

function backfillMessage(day) {
  const date=dayDate(day);
  return "已补结算 "+(date.getMonth()+1)+" 月 "+date.getDate()+" 日的出战";
}

function prepareAdventure() {
  const adventure=state.adventure;
  if (!adventure) return;
  const today=currentDay();
  const isOpen=view==="adventure";
  const queuedEarlier=isOpen && Object.keys(adventure.pending ?? {}).some(day=>day<today);
  const needsToday=isOpen && state.traveler && adventure.runs[adventure.active]?.hp && !adventure.attacks[today] &&
    adventure.pending?.[today]?.encounterId!==adventure.active && rewardRecords(today).length;
  if (adventure.rulesVersion===adventureRulesVersion && !queuedEarlier && !needsToday) return;
  return change(()=>{
    migrateAdventure();
    if (view!=="adventure") return;
    const day=currentDay();
    const battle=settlePreviousAdventure(day);
    if (rewardRecords(day).length && !state.adventure?.pending?.[day]) queueAdventureDay(day);
    if (battle) return backfillMessage(battle.day)+" · 造成 "+battle.damage+" 点伤害";
  });
}

function fightToday() {
  return change(()=>{
    const today=currentDay();
    migrateAdventure();
    const previous=settlePreviousAdventure(today);
    if (rewardRecords(today).length && !state.adventure?.pending?.[today]) queueAdventureDay(today);
    const battle=settleAdventureDay(today,false);
    if (battle) return (previous ? backfillMessage(previous.day)+"。今日" : "")+"出战已结算 · 造成 "+battle.damage+" 点伤害";
    if (previous) return backfillMessage(previous.day)+" · 造成 "+previous.damage+" 点伤害";
  });
}

function takeEncounter(encounter, previous) {
  return change(()=>{
    if(!state.traveler || state.adventure?.active!==previous) return;
    const adventure=state.adventure ||= {rulesVersion:adventureRulesVersion,runs:{},attacks:{}};
    migrateAdventure();
    if(adventure.runs[encounter.id] || (previous && !adventure.runs[previous]?.claimed)) return;
    adventure.active=encounter.id;
    adventure.runs[encounter.id]={hp:encounter.hp,maxHp:encounter.hp,claimed:false};
    if(rewardRecords(currentDay()).length) queueAdventureDay(currentDay());
    return "已接取"+encounter.name;
  });
}

function claimEncounter(encounter) {
  return change(()=>{
    const adventure=state.adventure, run=adventure?.runs[encounter.id];
    if(adventure?.active!==encounter.id || !run || run.hp!==0 || run.claimed) return;
    run.claimed=true;
    putInBag("stone",encounter.stones);
    return "首通奖励已领取 · 强化石 × "+encounter.stones+" · "+encounter.badge;
  });
}

function adventureHomeStatus() {
  const adventure=state.adventure, encounter=activeEncounter(adventure);
  if(!encounter) return "用训练推进挑战";
  const run=adventure.runs[encounter.id], hp=encounterLife(run,encounter);
  if(hp) return encounter.name+" · 生命 "+hp+" / "+encounter.hp;
  return run.claimed ? encounter.name+" · 已通关" : "首通奖励待领取";
}

function renderBattleReport(entry, play=false) {
  el("battle-report").hidden=!entry;
  if (!entry) return;
  const [day,battle]=entry;
  el("battle-report-date").textContent=(battle.backfilled ? backfillMessage(day) : day)+" · 造成 "+battle.damage+" 点伤害";
  const rows=battle.turns.map((turn,index)=>{
    const row=node("li","","battle-turn");
    row.style.setProperty("--turn-index",String(index));
    const heading=node("div","","battle-turn-heading");
    const floor=turn.type==="floor";
    heading.append(node("strong",floor ? "每日保底" : "第 "+(index+1)+" 回合 · "+turn.name),node("b","−"+turn.damage));
    const details=floor ? ["补足有效出战的保底伤害"] : [
      "基础 "+turn.base,turn.setsBonus ? "组数 +"+turn.setsBonus : "",
      turn.weaknessBonus ? "弱点 +"+turn.weaknessBonus : "",turn.levelBonus ? "等级 +"+turn.levelBonus : "",
      turn.equipmentBonus ? "装备 +"+turn.equipmentBonus : "",turn.fatigue ? "疲惫减伤" : "",
      turn.shieldGained ? "获得 1 层护盾" : "",
      turn.retaliation==="shield" ? "护盾挡住反击" : turn.retaliation==="hit" ? "首领反击 · 旅人生命 −1" : ""
    ].filter(Boolean);
    row.append(heading,node("p",details.join(" · ")));
    return row;
  });
  const list=el("battle-turns");
  list.classList.toggle("play-rounds",play);
  list.replaceChildren(...rows);
  el("replay-battle").onclick=()=>renderBattleReport(entry,true);
}

function renderAdventure() {
  const adventure=state.adventure, active=adventure?.active;
  const encounter=activeEncounter(adventure) ?? encounters[0];
  const run=adventure?.runs[encounter.id], next=encounters[encounters.indexOf(encounter)+1];
  const remaining=encounterLife(run,encounter), power=adventurePower(), today=currentDay();
  const todayAttack=adventure?.attacks[today], todayTraining=rewardRecords(today).length>0;
  const lastBattle=Object.entries(adventure?.attacks ?? {}).sort(([a],[b])=>b.localeCompare(a))
    .find(([,battle])=>battle.encounterId===encounter.id && battle.turns?.length);

  el("encounter-image").src="assets/adventure/"+encounter.id+".webp";
  el("encounter-name").textContent=encounter.name;
  el("encounter-intro").textContent=encounter.intro;
  el("encounter-weakness").textContent="弱点 · "+encounter.weakness.join(" / ");
  el("encounter-state").textContent=run?.claimed ? "奖励已领" : !run ? "待接取" : remaining ? "挑战中" : "已通关";
  el("encounter-life").textContent=remaining+" / "+encounter.hp;
  el("encounter-health").max=encounter.hp;
  el("encounter-health").value=remaining;
  const foughtCurrentEncounter=todayAttack?.encounterId===encounter.id && todayAttack.travelerHp!=null;
  const travelerHp=foughtCurrentEncounter ? todayAttack.travelerHp : travelerMaxBattleHp;
  el("traveler-health-panel").hidden=!state.traveler;
  el("traveler-battle-label").textContent=foughtCurrentEncounter ? "旅人生命 · 本场结果" : "旅人生命 · 每场回满";
  el("traveler-battle-life").textContent=travelerHp+" / "+travelerMaxBattleHp;
  el("traveler-battle-health").value=travelerHp;
  el("encounter-eta").hidden=!state.traveler || !remaining;
  el("encounter-eta").textContent="按每日保底，最多还需 "+Math.ceil(remaining/adventureMinimumDamage)+" 个出战日。";
  el("encounter-power").textContent=state.traveler ? state.traveler.name+" · 每日伤害保底 "+adventureMinimumDamage : "创建旅人后即可接取副本。";
  el("encounter-power-detail").hidden=!state.traveler;
  el("encounter-power-detail").textContent="等级每回合 +"+power.level+" · 装备首回合 +"+power.equipment;
  const prize="强化石 × "+encounter.stones+" · "+encounter.badge;
  el("encounter-prize").textContent=run?.claimed ? "已领取 · "+prize : prize;
  el("encounter-route").replaceChildren(...encounters.map(item=>{
    const saved=adventure?.runs[item.id], row=node("li",item.name);
    if(item===encounter) row.setAttribute("aria-current","step");
    const status=saved?.claimed ? "已获得"+item.badge
      : item===encounter ? "当前关卡" : item===next && run?.claimed ? "可接取" : "待解锁";
    row.append(node("small",status));
    return row;
  }));
  renderBattleReport(lastBattle,Boolean(replayBattleDay && lastBattle?.[0]===replayBattleDay));
  replayBattleDay="";

  const feedback=el("encounter-feedback"), action=el("encounter-action"), log=el("encounter-log");
  action.hidden=false;
  log.hidden=true;
  if(!state.traveler){
    feedback.textContent="接取副本免费。";
    action.textContent="创建旅人";
    action.onclick=()=>{returnToAdventure=true;openView("traveler");el("traveler-name").focus();};
  }else if(!run){
    feedback.textContent=todayTraining && !todayAttack ? "接取后，可以用今天已保存的训练出战。" : "接取后，完成并保存当天的训练即可出战。";
    action.textContent="接取副本";
    action.onclick=()=>takeEncounter(encounter,active);
  }else if(!remaining && !run.claimed){
    feedback.textContent="首领已击败，可领取首通奖励。";
    action.textContent="领取首通奖励";
    action.onclick=()=>claimEncounter(encounter);
  }else if(run.claimed){
    feedback.textContent=next ? (todayAttack ? "今日已出战。可先接取下一关。" : "可接取下一关。") : "全部首领已通关。已获得的勋章可在这里查看。";
    action.hidden=!next;
    action.textContent="接取下一关";
    action.onclick=next ? ()=>takeEncounter(next,active) : null;
  }else if(todayAttack){
    feedback.textContent=todayAttack.encounterId===active ? "今日已出战，造成 "+todayAttack.damage+" 点伤害。"
      : "今日已在上一关出战。下个训练日可继续。";
    action.hidden=true;
  }else if(todayTraining){
    feedback.textContent="今天的训练可用于出战。最多计入 6 个不同的已完成动作。";
    action.textContent="出战";
    action.onclick=fightToday;
  }else{
    feedback.textContent="完成并保存当天的训练后可出战。";
    action.textContent=state.plans[today]?.length ? "继续本次训练" : "去选训练动作";
    action.onclick=()=>startToday(false);
    log.hidden=false;
  }
}

function renderAdventureReceipt(record) {
  const adventure=state.adventure, attack=adventure?.attacks[record.date];
  const used=attack?.recordId===record.id || attack?.recordIds?.includes(record.id);
  const allCleared=adventure?.runs[encounters.at(-1).id]?.claimed;
  const canStart=!attack && !allCleared && record.rewardEligible!==false && record.date===currentDay() && hasCompletedAction(record);
  el("result-adventure").hidden=!used && !canStart;
  if(used){
    const encounter=encounters.find(item=>item.id===attack.encounterId);
    const max=attack.maxHp ?? encounter.legacyHp;
    el("result-attack").textContent="对"+encounter.name+"造成 "+attack.damage+" 点伤害 · "+(attack.hp ? "剩余 "+attack.hp+" / "+max+" 生命" : "已击败首领");
  }else if(canStart){
    el("result-attack").textContent="今日训练待出战 · 前往副本结算。";
  }
}

el("encounter-log").onclick=()=>startToday(true);
