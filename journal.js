"use strict";

const weekdays = ["一","二","三","四","五","六","日"];
const currentDay = () => localDate(new Date());
function dayDate(key) { return new Date(key+"T12:00:00"); }
function savedOn(key) { return state.records.filter(record => record.date === key); }
function hasCompletedAction(record) { return record.items.some(item => item.completed !== false); }
function rewardRecords(key) { return savedOn(key).filter(record => record.rewardEligible !== false && hasCompletedAction(record)); }

function pendingTraining(day) {
  return savedOn(day).find(record => !record.claimed && record.total>0);
}
function openTrainingReward(record) {
  activeRecord=record.id;
  openView("result");
}
function recordLink(record) {
  const names = record.items.map(item => find(item.id)?.name || "自建动作");
  const button = node("button",names.join("、"),"record-link");
  button.onclick = () => {
    if(el("welcome-calendar").open)el("welcome-calendar").close();
    activeRecord = record.id; openView("result");
  };
  return button;
}

const weekNumber = new Intl.NumberFormat("zh-CN", {maximumFractionDigits:2});

function renderHomeWeek(weekStart, today) {
  const monday = localDate(weekStart);
  const days = new Set(), parts = new Set(), lastTrained = new Map();
  let groups = 0, volume = null;
  for (const record of state.records) {
    if (record.date > today) continue;
    for (const item of record.items) {
      if (item.completed === false) continue;
      const exercise = find(item.id);
      const areas = exercise?.kind === "有氧" ? ["有氧"] : exercise?.parts ?? [];
      for (const area of areas) {
        if (record.date > (lastTrained.get(area) ?? "")) lastTrained.set(area, record.date);
      }
      if (record.date < monday) continue;
      days.add(record.date);
      for (const area of areas) parts.add(area);
      const sets = item.sets ?? [];
      if (sets.length) {
        groups += sets.length;
        for (const set of sets) {
          const reps = Number(set.reps), weight = Number(set.weight);
          if (reps > 0 && weight > 0 && Number.isFinite(reps * weight)) volume = (volume ?? 0) + reps * weight;
        }
      } else {
        const count = Number(item.values?.["组"]), reps = Number(item.values?.["次／组"]), weight = Number(item.values?.kg);
        if (Number.isSafeInteger(count) && count > 0) groups += count;
        if (count > 0 && reps > 0 && weight > 0 && Number.isFinite(count * reps * weight)) volume = (volume ?? 0) + count * reps * weight;
      }
    }
  }

  const strip = el("home-week-strip");
  strip.replaceChildren(...weekdays.map((label,index) => {
    const day = new Date(weekStart); day.setDate(day.getDate()+index);
    const iso = localDate(day), trained = days.has(iso);
    const cell = node("div","","week-day");
    cell.classList.toggle("trained",trained);
    cell.classList.toggle("today",iso===today);
    cell.setAttribute("aria-label",iso+(trained?"，有训练":""));
    cell.append(node("small",label),node("b",String(day.getDate())));
    return cell;
  }));
  const empty = el("home-week-empty");
  empty.hidden = days.size > 0;
  empty.textContent = state.records.some(record => record.date >= monday && record.date <= today)
    ? "本周已保存训练进度。完成一个动作后，这里会显示训练概况。"
    : "本周还没有训练记录。选一个动作开始吧。";
  el("home-week-metrics").hidden = !days.size;
  el("home-days").textContent = String(days.size);
  el("home-week-sets").textContent = groups ? weekNumber.format(groups)+" 组" : "未记录组数";
  el("home-week-volume").textContent = volume === null ? "未记录重量" : weekNumber.format(volume)+" kg";

  const partItems = [...bodyParts,"有氧"].filter(part => parts.has(part)).map(part => {
    const item = node("li"), icon = node("img");
    icon.src = "assets/exercises/"+(part === "有氧" ? "aerobic" : exerciseArtByPart[part])+".webp";
    icon.alt = "";
    icon.width = 24;
    icon.height = 24;
    item.append(icon,node("span",part));
    return item;
  });
  el("home-week-parts").replaceChildren(...partItems);
  el("home-week-body").hidden = !partItems.length;

  const available = new Set(catalog().filter(exercise => exercise.kind !== "有氧").flatMap(exercise => exercise.parts));
  const part = bodyParts.filter(part => part !== "全身" && available.has(part)).reduce((oldest,part) => {
    return !oldest || (lastTrained.get(part) ?? "") < (lastTrained.get(oldest) ?? "") ? part : oldest;
  }, "");
  el("home-next-training").hidden = !part;
  const last = lastTrained.get(part);
  const gap = last ? (Date.parse(today) - Date.parse(last)) / 86400000 : 0;
  el("home-next-reason").textContent = !last ? "还没练过"+part : gap ? part+"已 "+gap+" 天没练" : part+"上次练于今天";
  const action = el("home-next-action");
  action.textContent = "查看"+part+"动作";
  action.onclick = part ? () => startToday(false,part) : null;
}

function renderHome() {
  const traveler=state.traveler;
  el("home-portrait").src=travelerImage(traveler?.style || "sun",equippedItems(),true);
  const profileLabel=traveler ? "查看旅人 "+traveler.name : "创建我的旅人";
  el("home-avatar").setAttribute("aria-label",profileLabel);
  el("home-avatar").title=profileLabel;
  const now = new Date(), key = localDate(now);
  const draft = state.plans[key] || [];
  const records = savedOn(key);
  el("home-date").textContent = now.toLocaleDateString("zh-CN",{month:"long",day:"numeric",weekday:"long"});
  el("home-plan-summary").textContent = draft.length
    ? "已勾选 "+draft.filter(item => item.done).length+" / "+draft.length+" 项 · "+draft.slice(0,2).map(item => find(item.id)?.name).join("、")+(draft.length>2?" 等":"")
    : records.length ? "今天已保存 "+records.length+" 次训练" : "今天想练些什么？";
  const pending=pendingTraining(key);
  el("home-pending").hidden=!pending;
  el("home-pending").onclick=pending ? ()=>openTrainingReward(pending) : null;
  el("home-start").classList.toggle("primary",!pending);
  el("home-start").textContent = draft.length ? "继续本次训练" : "选训练动作";
  el("home-check-status").textContent = state.checkins?.[key] ? "今日已盖章" : "今天可以盖章";
  el("home-stones").textContent = "强化石 × "+owned("stone");
  el("home-activity").textContent = "今日活跃 "+activityScore(key)+" / 500";
  el("home-adventure").textContent = adventureHomeStatus();
  const weekStart = dayDate(key);
  weekStart.setDate(weekStart.getDate()-(weekStart.getDay()+6)%7);
  renderHomeWeek(weekStart,key);
  const sessions = el("home-sessions");
  sessions.replaceChildren(...records.slice(-2).reverse().map(record => {
    const li = node("li");
    li.append(recordLink(record));
    if (record.items.some(item => item.completed === false)) {
      const anyCompleted = record.items.some(item => item.completed !== false);
      li.append(node("small",anyCompleted ? "含未完成动作" : "仅保存进度"));
    }
    return li;
  }));
  el("home-today-training").hidden = !records.length;
}

function startToday(afterTraining, part) {
  const key = currentDay();
  el("date").value = key;
  const hasDraft = Boolean(state.plans[key]?.length);
  showPanel(hasDraft && !part ? "session" : "library");
  if (part) {
    closeFilter();
    el("search").value = "";
    setFilter(el("env"),filterChoices.env[0]);
    setFilter(el("part"),part);
  }
  el("log-mode").hidden = !afterTraining;
  openView("plan");
  if (part) el("plan").querySelector("h1").focus({preventScroll:true});
  if(afterTraining) el("log-mode").textContent = hasDraft
    ? "练后补记 · 填好实际训练量，勾选完成的动作后保存。"
    : "练后补记 · 点选做过的动作，再到「本次训练」填写并保存。";
}
el("home-start").onclick = () => startToday(false);
el("home-log").onclick = () => startToday(true);

const guide=el("dayforge-guide");
el("home-help").onclick=()=>guide.showModal();
el("close-guide").onclick=()=>guide.close();
function useGuide(action, heading) {
  guide.close();
  action();
  heading().focus({preventScroll:true});
}
el("guide-plan").onclick=()=>useGuide(()=>startToday(false),()=>el("plan").querySelector("h1"));
el("guide-log").onclick=()=>useGuide(()=>startToday(true),()=>el("plan").querySelector("h1"));
el("guide-rewards").onclick=()=>useGuide(()=>el("home-tasks").click(),()=>el("daily").querySelector("h1"));
el("guide-traveler").onclick=()=>useGuide(()=>openView("traveler"),()=>el("traveler-heading"));
for(const id of ["plan","daily","traveler"])el(id).querySelector("h1").tabIndex=-1;

let selectedDay = currentDay();
function renderCalendar() {
  const now = currentDay(), selected = dayDate(selectedDay);
  const year = selected.getFullYear(), month = selected.getMonth();
  const first = new Date(year,month,1,12), length = new Date(year,month+1,0,12).getDate();
  const prefix = selectedDay.slice(0,7);
  const signed = state.checkins || {};
  const trained = new Set(state.records.map(record => record.date));
  el("calendar-month").textContent = year+" 年 "+(month+1)+" 月";
  const cells = [];
  for(let i=0;i<(first.getDay()+6)%7;i++) cells.push(node("span"));
  for(let number=1;number<=length;number++){
    const key = localDate(new Date(year,month,number,12));
    const button = node("button","","calendar-day");
    button.dataset.date = key;
    button.setAttribute("aria-pressed",String(key===selectedDay));
    if(key===now) button.setAttribute("aria-current","date");
    const signState = signed[key] ? "已签到" : key>now ? "未到" : key===now ? "待签到" : "未签到";
    button.setAttribute("aria-label",key+"，"+signState+(trained.has(key)?"，有训练":""));
    button.classList.toggle("future",key>now);
    button.classList.toggle("stamped",Boolean(signed[key]));
    button.append(node("span",String(number)));
    if(signed[key]) button.append(node("i","☼","day-stamp"));
    if(trained.has(key)) button.append(node("i","","training-dot"));
    button.onclick = () => { selectedDay=key; renderCalendar(); el("calendar-days").querySelector('[aria-pressed=true]').focus({preventScroll:true}); };
    cells.push(button);
  }
  el("calendar-days").replaceChildren(...cells);
  el("calendar-count").textContent = "本月已签到 "+Object.keys(signed).filter(key => key.startsWith(prefix)).length+" 天";
  el("day-heading").textContent = selected.toLocaleDateString("zh-CN",{month:"long",day:"numeric",weekday:"long"});
  const records = savedOn(selectedDay);
  const signText = signed[selectedDay] ? "已盖日光印章" : selectedDay>now ? "还没到这一天" : selectedDay===now ? "今日待签到" : "当天未签到";
  el("day-state").textContent = signText+(records.length?" · "+records.length+" 次训练":"");
  el("day-records").replaceChildren(...records.map(record => {const li=node("li");li.append(recordLink(record));return li;}));
  el("sign-today").hidden = selectedDay!==now;
  el("sign-today").disabled = Boolean(signed[now]);
  el("sign-today").textContent = signed[now] ? "已盖章 · 5 积分已到账" : "领取 5 积分并盖章";
  el("close-welcome").textContent = signed[now] ? "返回今日" : "稍后签到";
  el("close-welcome").classList.toggle("primary",Boolean(signed[now]));
}
function moveMonth(offset) {
  const day = dayDate(selectedDay);
  day.setDate(1); day.setMonth(day.getMonth()+offset);
  selectedDay = localDate(day);
  if(selectedDay.slice(0,7)===currentDay().slice(0,7)) selectedDay=currentDay();
  renderCalendar();
}
el("prev-month").onclick = () => moveMonth(-1);
el("next-month").onclick = () => moveMonth(1);
el("this-month").onclick = () => {selectedDay=currentDay();renderCalendar();};
el("sign-today").onclick = async () => {
  const key=selectedDay;
  const saved=await change(() => {
    if(key!==currentDay() || state.checkins?.[key]) return;
    (state.checkins ||= {})[key]=true;
    state.balance+=5;
    return "已盖章，5 积分已到账";
  });
  if(saved && welcome.open && state.checkins?.[key])el("close-welcome").focus();
};

const calendarLayout = document.querySelector(".calendar-layout");
const welcome = el("welcome-calendar");
function welcomeToday() {
  const key=currentDay();
  if(welcome.open || document.querySelector("dialog[open]") || state.checkins?.[key] || localStorage.getItem("dayforge.lastWelcome")===key) return;
  selectedDay=key;
  el("welcome-body").append(calendarLayout);
  renderCalendar();
  welcome.showModal();
  localStorage.setItem("dayforge.lastWelcome",key);
}
el("close-welcome").onclick=()=>{
  welcome.close();
  if(state.checkins?.[currentDay()]){
    openView("home");
    (pendingTraining(currentDay()) ? el("home-pending") : el("home-start")).focus({preventScroll:true});
  }
};
welcome.addEventListener("close",()=>{
  el("calendar").append(calendarLayout);
  if(view==="calendar")renderCalendar();
});

function markHistoryVisit() {
  const key=currentDay();
  if(!state.reviewDays?.[key]) change(()=>{(state.reviewDays ||= {})[key]=true;});
}
function dailyActions(key) {
  const records=rewardRecords(key);
  return [
    ["领取签到印章",Boolean(state.checkins?.[key])],
    ["安排当天动作",Boolean(state.plannedDays?.[key] || (key===currentDay() && state.plans[key]?.length) || records.length)],
    ["保存一次训练",Boolean(records.length)],
    ["领取训练积分",records.some(record=>record.claimed && record.total>0)],
    ["查看运动记录",Boolean(state.reviewDays?.[key])]
  ];
}
function activityScore(key) { return Math.min(500,dailyActions(key).filter(([,done])=>done).length*125); }
const stages=[{points:1},{points:1},{points:2},{points:2},{stone:1}];
function renderActivity() {
  const actions=dailyActions(taskDate), score=activityScore(taskDate);
  const earned=Math.floor(score/100), collected=state.activityClaims?.[taskDate] || 0;
  el("activity-date").textContent=dayDate(taskDate).toLocaleDateString("zh-CN",{month:"long",day:"numeric",weekday:"long"});
  el("activity-value").textContent=score;
  el("activity-meter").value=score;
  el("activity-milestones").replaceChildren(...stages.map((stage,i)=>{
    const status=i<collected?"已领":i<earned?"可领取":"待达成";
    const cell=node("div","","milestone");
    cell.dataset.status=status;
    const icon=node("span",stage.stone?"◆":"✦");
    icon.setAttribute("aria-hidden","true");
    cell.append(icon,node("b",String((i+1)*100)),node("small",stage.stone?"强化石×1":"+"+stage.points+"分"),node("small",status));
    return cell;
  }));
  el("stage-claim").disabled=earned<=collected;
  el("stage-claim").textContent=earned>collected?"领取 "+(earned-collected)+" 档奖励":collected===5?"阶段奖励已领完":"暂无待领奖励";
  el("activity-list").replaceChildren(...actions.map(([name,done])=>{
    const li=node("li");li.classList.toggle("complete",done);
    li.append(node("span",name),node("small",done?"✓ 已达成":"+125 活跃"));
    return li;
  }));
  const recorded=rewardRecords(taskDate).length>0, received=Boolean(state.dailyClaims?.[taskDate]);
  const pending=pendingTraining(taskDate), training=el("daily-training");
  training.hidden=!pending && (taskDate!==currentDay() || (recorded && !state.plans[taskDate]?.length));
  training.textContent=pending ? "去领取训练积分" : state.plans[taskDate]?.length ? "进入本次训练" : "去选训练动作";
  training.onclick=pending ? ()=>openTrainingReward(pending) : ()=>startToday(false);
  el("daily-info").textContent=received?"10 积分已到账":taskDate<currentDay() && !recorded?"历史补记已保存，仅当天记录可获得首次训练奖励。":"当天首次保存训练，可领 10 积分。";
  el("daily-claim").textContent="领取首次训练奖励 · 10 积分";
  el("daily-claim").hidden=received;
  el("daily-claim").disabled=!recorded;
  el("daily-shop").hidden=!received && !collected;
}
el("home-tasks").onclick=()=>{taskDate=currentDay();openView("daily");};
el("stage-claim").onclick=()=>{
  const key=taskDate;
  change(()=>{
    const earned=Math.floor(activityScore(key)/100), collected=state.activityClaims?.[key] || 0;
    if(earned<=collected)return;
    for(const reward of stages.slice(collected,earned)){
      if(reward.points)state.balance+=reward.points;
      if(reward.stone)putInBag("stone",reward.stone);
    }
    (state.activityClaims ||= {})[key]=earned;
    return "阶段奖励已入账";
  });
};

const forgeLevel = target => state.traveler?.levels?.[target] ?? 1;
const equipmentEffectLevelCap = 3;
let forgeTarget = "traveler";
function forgeAvailable(target) { return Boolean(state.traveler) && (target==="traveler" || owned(target)>0); }
function breakthroughBossCleared(step) { return state.adventure?.runs[step.boss]?.hp===0; }

function renderForge() {
  const traveler = state.traveler;
  const isPerson = forgeTarget==="traveler";
  const name = isPerson ? traveler?.name || "旅人" : goodsById.get(forgeTarget).name;
  const level = forgeLevel(forgeTarget);
  const canUpgrade = forgeAvailable(forgeTarget);
  const tier=breakthroughTier();
  const cap=travelerLevelCap();
  const atCap=isPerson && canUpgrade && level>=cap;
  const equipmentAtCap=!isPerson && canUpgrade && level>=equipmentEffectLevelCap;
  const step=atCap ? travelerBreakthroughs[tier] : null;
  el("forge-art").src = isPerson ? travelerImage(traveler?.style || "sun",equippedItems()) : "assets/market/"+forgeTarget+".webp";
  el("forge-art").alt = name;
  el("forge-art").classList.toggle("equipment",!isPerson);
  el("forge-caption").textContent = name+(canUpgrade?" · Lv."+level:"");
  el("forge-targets").replaceChildren(...["traveler",...wearableItems].map(id => {
    const button=node("button",id==="traveler"?"旅人":goodsById.get(id).name);
    button.setAttribute("aria-pressed",String(id===forgeTarget));
    button.dataset.target=id;
    button.onclick=()=>{forgeTarget=id;renderForge();el("forge-targets").querySelector('[aria-pressed=true]').focus({preventScroll:true});};
    return button;
  }));
  el("forge-cost-art").src="assets/market/"+(step ? "rune" : "stone")+".webp";
  el("forge-cost").hidden=equipmentAtCap || (atCap && !step);
  el("forge-cost-name").textContent=step ? "突破符石 × "+step.runes : "强化石 × 1";
  el("forge-stock").textContent="背包持有 "+owned(step ? "rune" : "stone")+" 枚";
  el("forge-state").textContent = !traveler ? "创建旅人后即可使用强化石。" : !canUpgrade ? "这件装备还未收入背包。" :
    atCap ? "当前强化上限 Lv."+cap : equipmentAtCap ? "当前 Lv."+level :
      "Lv."+level+" → Lv."+(level+1)+(isPerson ? " · 上限 Lv."+cap : "");
  const impact=el("forge-impact");
  impact.hidden=!canUpgrade;
  if(canUpgrade){
    const before=adventurePower(), after=adventurePower(forgeTarget);
    impact.textContent = step ? "击败"+encounters.find(encounter=>encounter.id===step.boss).name+
      "后可突破至上限 Lv."+step.nextCap+"，每场旅人生命 +1。" :
      atCap ? "已完成二阶突破。" : isPerson ? (
      after.level>before.level ? "等级每回合加成 +"+before.level+" → +"+after.level
        : "当前每回合等级加成 +"+before.level+"，提升到下一个奇数等级后再增加。"
    ) : forgeTarget==="wrap" ? (
      equipmentAtCap ? "穿戴效果：首回合伤害 +4（已满）" : "穿戴后首回合伤害 +"+(level+1)+"，最高 +4。"
    ) : equipmentAtCap ? "穿戴效果：每场抵挡 2 次反击（已满）" : "穿戴后每场抵挡 1 次反击，Lv.3 起可抵挡两次。";
  }
  const action=el("forge-action");
  action.hidden=atCap && !step;
  action.disabled = canUpgrade && (equipmentAtCap || owned("stone")<1);
  action.textContent = !traveler ? "创建旅人" : !canUpgrade ? "查看装备" : equipmentAtCap ? "已达效果上限" :
    owned("stone")<1 ? "还差 1 枚强化石" : "使用 1 枚强化石";
  const target=forgeTarget;
  if (step) {
    const cleared=breakthroughBossCleared(step);
    const shortfall=Math.max(0,step.runes-owned("rune"));
    action.disabled=!cleared || shortfall>0;
    action.textContent=!cleared ? "先击败首领" : shortfall ? "还差 "+shortfall+" 枚突破符石" : "突破至"+(tier===0 ? "一阶" : "二阶");
    action.onclick=()=>change(()=>{
      if (!state.traveler || breakthroughTier()!==tier || forgeLevel("traveler")<step.level ||
          !breakthroughBossCleared(step) || owned("rune")<step.runes) return "突破条件已更新。";
      putInBag("rune",-step.runes);
      state.traveler.breakthrough=tier+1;
      return "突破成功 · 强化上限 Lv."+step.nextCap+" · 旅人生命 +1";
    });
    return;
  }
  action.onclick=()=>{
    if(!traveler){openView("traveler");return;}
    if(!canUpgrade){order(goodsById.get(target));return;}
    change(()=>{
      if(!forgeAvailable(target)) return "库存或等级已更新";
      const currentLevel=forgeLevel(target);
      if(target!=="traveler" && currentLevel>=equipmentEffectLevelCap) return "已达效果上限";
      if(target==="traveler" && currentLevel>=travelerLevelCap()) return "已达到当前强化上限。";
      if(owned("stone")<1 || currentLevel!==level) return "库存或等级已更新";
      putInBag("stone",-1);
      (state.traveler.levels ||= {})[target]=level+1;
      return name+" 已升到 Lv."+(level+1);
    });
  };
}

let lastOpenDay=currentDay();
function refreshDay() {
  const key=currentDay();
  if(key===lastOpenDay) return;
  if(selectedDay===lastOpenDay) selectedDay=key;
  if(taskDate===lastOpenDay) taskDate=key;
  if(date()===lastOpenDay) el("date").value=key;
  lastOpenDay=key;
  render();
  if(view==="adventure")prepareAdventure();
  if(!document.hidden)welcomeToday();
}
window.addEventListener("focus",refreshDay);
document.addEventListener("visibilitychange",()=>{if(!document.hidden) refreshDay();});
setInterval(refreshDay,60000);
window.addEventListener("DOMContentLoaded",()=>{
  if(view==="history")markHistoryVisit();
  prepareAdventure();
  welcomeToday();
});
