"use strict";

const weekdays = ["一","二","三","四","五","六","日"];
const currentDay = () => localDate(new Date());
function dayDate(key) { return new Date(key+"T12:00:00"); }
function savedOn(key) { return state.records.filter(record => record.date === key); }
function hasCompletedAction(record) { return record.items.some(item => item.completed !== false); }
// 统计与奖励分开，旧记录缺少 completed 时延续原有完成口径。
function countsAsTraining(item) { return item.completed !== false || item.historyCompleted === true; }
function trainingDays(records) {
  const days = new Set();
  for (const record of records) {
    if (record.items.some(countsAsTraining)) days.add(record.date);
  }
  return days;
}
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

function recordListItem(record) {
  const li = node("li");
  li.append(recordLink(record));
  if (!record.items.every(countsAsTraining)) {
    li.append(node("small",record.items.some(countsAsTraining) ? "含未完成动作" : "仅保存进度"));
  }
  return li;
}

const weekNumber = new Intl.NumberFormat("zh-CN", {maximumFractionDigits:2});

// 内置徒手动作按组判断。器械动作和自建动作不凭空白重量猜测为自重。
const bodyweightIds=new Set(["pullUp","crunch","legRaise","dip","backExt",
  "bulgarianSplit","squat","wallPush","kneePush","bridge","calfRaise","kneeRaise","deadBug"]);
function trainingMetrics(items) {
  let groups=0,volume=null,bodyweight=0,partial=false,hasWeight=false,minutes=0,strength=0,cardio=0,cardioMinutes=0;
  for(const item of items) {
    if(!countsAsTraining(item))continue;
    const exercise=find(item.id)??{};
    const fields=metricFields(exercise);
    if(!item.sets?.length && fields.includes("分钟")){
      // 旧版拉伸等也按分钟记，只有有氧动作同时提供公里字段。
      const aerobic=fields.includes("公里");
      if(aerobic)cardio++;
      const duration=Number(item.values?.["分钟"]);
      if(Number.isFinite(duration) && duration>0){
        minutes+=duration;
        if(aerobic)cardioMinutes+=duration;
      }
      continue;
    }
    strength++;
    const m=actionMetrics(item,exercise);
    groups+=m.groups;
    bodyweight+=m.bodyweight;
    if(m.volume!==null)volume=(volume??0)+m.volume;
    if(!m.complete)partial=true;
    if(m.hasWeight)hasWeight=true;
  }
  const onlyBodyweight=bodyweight>0 && !partial && volume===null;
  const value=volume!==null ? weekNumber.format(volume)+" kg" :
    onlyBodyweight ? "自重训练" : hasWeight ? "缺组数或次数" : "未记录重量";
  const note=bodyweight && !onlyBodyweight ? "含 "+bodyweight+" 组自重" : "";
  return {groups,value,note,minutes,strength,cardio,cardioMinutes,partial:volume!==null && partial,weighted:volume!==null};
}

function actionMetrics(item,exercise) {
  if(item.variant==='assist')return {groups:item.sets?.length||0,volume:null,bodyweight:0,hasWeight:false,complete:false};
  const allowsBodyweight=item.variant!=='load'&&(bodyweightIds.has(item.id) || (exercise.kind==="力量" && exercise.bodyweight===true));
  let groups=0, volume=null, bodyweight=0, complete=true, hasWeight=false;
  function add(count,reps,kg) {
    const total=count*reps*kg;
    const validCount=Number.isSafeInteger(count) && count>0;
    if(validCount) groups+=count;
    if(kg>0) hasWeight=true;
    if(!validCount || !(reps>0 && Number.isFinite(reps)))complete=false;
    else if(kg>0 && Number.isFinite(total)) {
      volume=(volume??0)+total;
    } else if(kg===0 && allowsBodyweight)bodyweight+=count;
    else complete=false;
  }
  if(item.sets?.length) {
    for(const set of item.sets)add(1,Number(set.reps),Number(set.weight??0));
  } else {
    const v=item.values??{};
    add(Number(v["组"]),Number(v["次／组"]),Number(v.kg??0));
  }
  return {groups,volume,bodyweight,hasWeight,complete};
}

function historyMetrics(items) {
  const done=items.filter(countsAsTraining);
  if(!done.length)return ["仅保存进度","未计入训练"];
  const parts=["完成 "+done.length+" 项"];
  const metrics=trainingMetrics(done);
  if(metrics.groups)parts.push(weekNumber.format(metrics.groups)+" 组");
  if(metrics.strength) {
    const label=metrics.partial?"部分训练量 ":"训练量 ";
    parts.push(metrics.weighted ? label+metrics.value : metrics.value);
    if(metrics.note)parts.push(metrics.note);
  }
  if(metrics.minutes)parts.push(weekNumber.format(metrics.minutes)+" 分钟");
  const corrected=done.filter(i=>i.historyCompleted===true).length;
  if(corrected)parts.push("含 "+corrected+" 项补标");
  if(items.length>done.length)parts.push((items.length-done.length)+" 项仅保存进度");
  return parts;
}

function renderHomeWeek(weekStart, today) {
  const monday = localDate(weekStart);
  const days = trainingDays(state.records.filter(r => r.date >= monday && r.date <= today));
  const parts = new Set(), lastTrained = new Map();
  const weekItems=[];
  for (const record of state.records) {
    if (record.date > today) continue;
    for (const item of record.items) {
      if (!countsAsTraining(item)) continue;
      const exercise = find(item.id);
      const areas = exercise?.kind === "有氧" ? ["有氧"] : exercise?.parts ?? [];
      for (const area of areas) {
        if (record.date > (lastTrained.get(area) ?? "")) lastTrained.set(area, record.date);
      }
      if (record.date < monday) continue;
      for (const area of areas) parts.add(area);
      weekItems.push(item);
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
  const metrics=trainingMetrics(weekItems);
  const showTime=metrics.cardio>0 || !metrics.strength;
  const duration=metrics.cardio ? metrics.cardioMinutes : metrics.minutes;
  el("home-week-metrics").classList.toggle("with-cardio",showTime);
  el("home-week-metrics").classList.toggle("mixed",metrics.cardio>0 && metrics.strength>0);
  el("home-strength-sets").hidden=el("home-strength-volume").hidden=!metrics.strength;
  el("home-cardio").hidden=!showTime;
  el("home-cardio").querySelector("dt").textContent=metrics.cardio?"有氧时长":"动作时长";
  el("home-week-minutes").textContent=duration ? weekNumber.format(duration)+" 分钟" : "未记录时长";
  el("home-week-sets").textContent = metrics.groups ? weekNumber.format(metrics.groups)+" 组" : "未记录组数";
  el("home-week-volume-label").textContent=metrics.partial?"部分训练量":"总训练量";
  el("home-week-volume").textContent=metrics.value;
  el("home-week-bodyweight").hidden=!metrics.note;
  el("home-week-bodyweight").textContent=metrics.note;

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

// 首页只摘录单动作的笔记。多项记录保留完整动作名，点整行查看结算。
function homeNote(item) {
  if (!countsAsTraining(item)) return "仅保存进度";
  const v = item.values ?? {};
  const exercise = find(item.id);
  if (metricFields(exercise ?? {}).includes("分钟") && !item.sets?.length) {
    return Number(v["分钟"]) > 0 ? v["分钟"]+" 分钟" : "未记录时长";
  }
  const weight = kg => item.variant==="assist" ? (Number(kg)>0 ? "助力 "+kg+" kg" : "未填助力") : item.variant==="load" ? (Number(kg)>0 ? "负重 "+kg+" kg" : "未填负重") : Number(kg)>0 ? kg+" kg" :
    bodyweightIds.has(item.id) || exercise?.bodyweight ? "自重" : "未填重量";
  if (item.sets?.length) {
    const sets=item.sets, first=sets[0];
    if (sets.every(s=>s.reps===first.reps && weight(s.weight)===weight(first.weight))) {
      return sets.length+" 组 × "+first.reps+" 次　"+weight(first.weight);
    }
    const lines=sets.slice(0,3).map((s,i)=>"①②③"[i]+" "+s.reps+" 次　"+weight(s.weight));
    if(sets.length>3) lines.push("共 "+sets.length+" 组");
    return lines.join("\n");
  }
  const count=[v["组"] && v["组"]+" 组",v["次／组"] && v["次／组"]+" 次"].filter(Boolean).join(" × ");
  return count || v.kg ? [count,weight(v.kg)].filter(Boolean).join("　") : "";
}

function homeSession(record) {
  const li=node("li"), link=recordLink(record);
  const name=node("span",link.textContent || "训练记录");
  const note=record.items.length===1 ? homeNote(record.items[0]) :
    record.items.every(countsAsTraining) ? "" : record.items.some(countsAsTraining) ? "含未完成动作" : "仅保存进度";
  link.replaceChildren(name);
  if(note) link.append(node("span",note,"home-note"));
  if(record.items.some(item=>item.historyCompleted)) name.append(node("small","补标"));
  li.append(link);
  return li;
}

function renderHome() {
  const traveler=state.traveler;
  el("home-portrait").hidden=!traveler;
  if(traveler)el("home-portrait").src=travelerImage(traveler.style,equippedItems(),true);
  el("home-player").textContent=traveler ? traveler.name : "创建角色";
  el("home-role-hint").hidden=Boolean(traveler);
  const profileLabel=traveler ? "查看日光旅人 "+traveler.name : "创建角色，成为日光旅人";
  el("home-avatar").setAttribute("aria-label",profileLabel);
  el("home-avatar").title=profileLabel;
  const now = new Date(), key = localDate(now);
  const draft = state.plans[key] || [];
  const records = savedOn(key);
  el("home-date").textContent = (now.getMonth()+1)+" 月 "+now.getDate()+" 日　星期"+weekdays[(now.getDay()+6)%7];
  const summary=el("home-plan-summary");
  if(draft.length) {
    const names=draft.slice(0,2).map(item=>find(item.id)?.name || "自建动作");
    summary.replaceChildren("已勾选 "+draft.filter(item=>item.done).length+" / "+draft.length+" 项",
      node("span",names.join("、")+(draft.length>2?" 等":"")));
  } else {
    summary.textContent=records.length ? "今天已保存 "+records.length+" 条记录" : "今天想练些什么？";
  }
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
  sessions.replaceChildren(...records.slice(-2).reverse().map(homeSession));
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
  const trained = trainingDays(state.records);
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
  el("day-state").textContent = signText+(records.length?" · "+records.length+" 条记录":"");
  el("day-records").replaceChildren(...records.map(recordListItem));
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
  if(welcome.open || document.querySelector("dialog[open]") || state.checkins?.[key]) return;
  try{if(localStorage.getItem((document.baseURI.indexOf("file:")===0?"dayforge.local.rc038b.":"")+"liantu.lab.growth01.welcome")===key)return;}catch{return;}
  selectedDay=key;
  el("welcome-body").append(calendarLayout);
  renderCalendar();
  welcome.showModal();
  try{localStorage.setItem((document.baseURI.indexOf("file:")===0?"dayforge.local.rc038b.":"")+"liantu.lab.growth01.welcome",key);}catch{ /* 不影响实际签到 */ }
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
  el("stage-caption").textContent="已达成 "+actions.filter(pair=>pair[1]).length+" / "+actions.length+" 项 · 任意 4 项满档";
  el("stage-total").textContent="满档共 "+stages.reduce((total,x)=>total+(x.points||0),0)+" 积分和 1 枚强化石";
  el("activity-milestones").replaceChildren(...stages.map((stage,i)=>{
    const status=i<collected?"已领":i<earned?"可领取":"待达成";
    const cell=node("div","","milestone");
    cell.dataset.status=status;
    cell.style.setProperty("--at",100*(i+1)*100/el("activity-meter").max+"%");
    const icon=node("span",i<collected?"✓":i<earned?"✦":"");
    icon.setAttribute("aria-hidden","true");
    cell.append(icon,node("b",String((i+1)*100)),node("small",stage.stone?"强化石×1":"+"+stage.points+"分"),node("small",status));
    return cell;
  }));
  el("stage-claim").disabled=earned<=collected;
  el("stage-claim").textContent=earned>collected?"领取 "+(earned-collected)+" 档奖励":collected===5?"阶段奖励已领完":"暂无待领奖励";
  const rows=[];
  for(const done of [false,true]){
    const group=actions.filter(pair=>pair[1]===done);
    if(!group.length)continue;
    const title=node("li",done?"已达成":"待达成","taskBand");
    title.append(node("span",group.length+" 项"));
    rows.push(title);
    for(const [name] of group){
      const li=node("li");li.classList.toggle("complete",done);
      li.append(node("span",name),node("small",done?"✓ 已达成":score>=500?"活跃已满":"+125 活跃"));
      rows.push(li);
    }
  }
  el("activity-list").replaceChildren(...rows);
  const recorded=rewardRecords(taskDate).length>0, received=Boolean(state.dailyClaims?.[taskDate]);
  const pending=pendingTraining(taskDate), training=el("daily-training");
  training.hidden=!pending && (taskDate!==currentDay() || (recorded && !state.plans[taskDate]?.length));
  training.textContent=pending ? "去领取训练积分" : state.plans[taskDate]?.length ? "进入本次训练" : "去选训练动作";
  if(!pending&&!state.plans[taskDate]?.length)training.textContent="回到今日训练";training.onclick=pending?()=>openTrainingReward(pending):()=>state.plans[taskDate]?.length?startToday(false):window.dayBridge.goBook('home');
  el("daily-info").textContent=received?"10 积分已到账":taskDate<currentDay() && !recorded?"历史补记已保存，仅当天记录可获得首次训练奖励。":"每天首次完成训练可另领 10 积分，与各场训练积分分开计算。";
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
    const prizes=stages.slice(collected,earned);
    return "已领取 "+prizes.length+" 档 · "+[prizes.some(x=>x.points)?"积分 +"+prizes.reduce((n,x)=>n+(x.points||0),0):"",prizes.some(x=>x.stone)?"强化石 ×1":""].filter(Boolean).join(" · ");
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
  el("forge-art").src = isPerson ? (traveler ? travelerImage(traveler.style,equippedItems()) : gearIcon("stone")) : gearIcon(forgeTarget);
  el("forge-art").alt = isPerson&&!traveler?"强化石":name;
  el("forge-art").classList.toggle("equipment",!isPerson||!traveler);
  el("forge-caption").textContent = isPerson&&!traveler?"尚未创建旅人":name+(canUpgrade?" · Lv."+level:"");
  el("forge-targets").replaceChildren(...["traveler",...wearableItems].map(id => {
    const button=node("button",id==="traveler"?"旅人":goodsById.get(id).name);
    button.setAttribute("aria-pressed",String(id===forgeTarget));
    button.dataset.target=id;
    button.onclick=()=>{forgeTarget=id;renderForge();el("forge-targets").querySelector('[aria-pressed=true]').focus({preventScroll:true});};
    return button;
  }));
  el("forge-cost-art").src=gearIcon(step ? "rune" : "stone");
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
  if(recoveryOnly)return;
  const key=currentDay();
  if(key===lastOpenDay) return;
  if(selectedDay===lastOpenDay) selectedDay=key;
  if(taskDate===lastOpenDay) taskDate=key;
  const entering=view==="plan" && (el("set-dialog").open || el("save-confirm").open ||
    plan(lastOpenDay).some(item=>item.done||hasTrainingData(item)) || state.durations?.[lastOpenDay] ||
    el("list").querySelector("input:invalid") || el("elapsed").value);
  if(date()===lastOpenDay&&!entering) el("date").value=key;
  lastOpenDay=key;
  render();
  if(view==="adventure")prepareAdventure();
  
}
window.addEventListener("focus",refreshDay);
document.addEventListener("visibilitychange",()=>{if(!document.hidden) refreshDay();});
setInterval(refreshDay,60000);
window.addEventListener("dayforge-view-ready",()=>{
  if(recoveryOnly)return;
  if(view==="history")markHistoryVisit();
  // 1.0 副本在实际进入或推进时依原规则换算，单纯浏览手记不二次写入。
  if(!state.legacyCopyV1||view==='adventure')prepareAdventure();

});
if(typeof window!=="undefined"&&window.dfBoot)window.dfBoot.part("journal.js");
