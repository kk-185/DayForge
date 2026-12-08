"use strict";
const el = id => document.getElementById(id);
const key = "dayforge.course.v1";
const today = new Date();
function localDate(date) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
}
el("date").value = localDate(today);
const blank = () => ({plans:{}, records:[], custom:[], balance:0, stones:0});
function read() {
  const raw = localStorage.getItem(key);
  return raw ? JSON.parse(raw) : blank();
}
let state = read(), activeRecord = "", toastTimer;
let taskDate = localDate(today);
let view = routeFromHash();
function notify(message) {
  clearTimeout(toastTimer);
  el("toast").textContent = message;
  toastTimer = setTimeout(() => el("toast").textContent = "", 3200);
}
function change(update) {
  const run = () => {
    try {
      state = read();
      const feedback = update();
      localStorage.setItem(key, JSON.stringify(state));
      render();
      if (feedback) notify(feedback);
      return true;
    } catch {
      state = read();
      render();
      notify("保存失败，请确认浏览器允许本地存储后重试。");
      return false;
    }
  };
  if (navigator.locks) return navigator.locks.request(key,run);
  return run();
}
function node(tag,text="",cls="") {
  const n=document.createElement(tag);
  n.textContent=text;
  if(cls)n.className=cls;
  return n;
}
const normalize = s => s.normalize("NFKC").toLowerCase().replace(/\s/g,"");
const sameName = (exercise,name) => [exercise.name,...exercise.aliases].some(n=>normalize(n)===normalize(name));
function catalog() {
  // A saved custom card may have become a starter card in a later release.
  const personal=state.custom.slice();
  const starters=exercises.map(exercise=>{
    const index=personal.findIndex(card=>sameName(exercise,card.name));
    if(index<0)return exercise;
    const [card]=personal.splice(index,1);
    return {...card,aliases:[...new Set([...card.aliases,exercise.name,...exercise.aliases])]};
  });
  return [...starters,...personal];
}
const find = id => state.custom.find(x=>x.id===id) ?? exercises.find(x=>x.id===id) ?? previousExercises.find(x=>x.id===id);
const date = () => el("date").value || localDate(today);
const plan = (day=date()) => state.plans[day] || [];
const basePoints = 5, baseSlots = 6, bonusSlots = 4;
const actionBonus = exercise => Math.min(15,exercise.bonus);
const receiptBase = item => item.base ?? (item.completed===false ? 0 : basePoints);
function rewardIdentity(id) {
  const card=find(id);
  if(!card)return id;
  return exercises.find(x=>x.id===id || sameName(x,card.name))?.id ?? id;
}
function dailyBudget(day=date()) {
  const completed=new Set();
  let basePaid=0, bonuses=0;
  for(const receipt of savedOn(day)){
    for(const item of receipt.items){
      if(item.completed===false)continue;
      completed.add(rewardIdentity(item.id));
      basePaid+=receiptBase(item);
      if(item.extra>0)bonuses++;
    }
  }
  return {completed,basePaid,bonuses};
}
function bonusIds(budget=dailyBudget(), entries=plan(), day=date()) {
  if(day<currentDay())return [];
  const seen=new Set(budget.completed), ids=[];
  for(const item of entries){
    if(ids.length+budget.bonuses>=bonusSlots)break;
    const identity=rewardIdentity(item.id);
    if(seen.has(identity))continue;
    seen.add(identity);
    ids.push(item.id);
  }
  return ids;
}
function exerciseArt(exercise) {
  return exercise?.kind === "有氧" ? "aerobic" : exerciseArtByPart[exercise?.parts?.[0]] ?? "full";
}
function routeFromHash() {
  const [name,value]=location.hash.slice(1).split("/");
  if(name==="result"){
    activeRecord=value || "";
    return state.records.some(record=>record.id===activeRecord) ? "result" : "history";
  }
  if(name==="daily") taskDate=value && state.records.some(record=>record.date===value) ? value : localDate(new Date());
  return ["home","plan","shop","draw","history","traveler","companion","calendar","forge","daily","adventure"].includes(name) ? name : "home";
}
function openView(name, writeRoute=true) {
  if(view==="traveler" && name!==view){
    resetTravelerDraft();
    returnToAdventure=false;
  }
  if(name!=="plan")el("log-mode").hidden=true;
  const path=name==="result" ? "result/"+activeRecord : name==="daily" ? "daily/"+taskDate : name;
  if(writeRoute && location.hash!=="#"+path){
    window.history.pushState(null,"","#"+path);
  }
  view=name;
  render();
  if(view==="adventure")prepareAdventure();
  if(view==="history") markHistoryVisit();
  window.scrollTo(0,0);
  if(name==="companion" && writeRoute) el("companion-heading").focus({preventScroll:true});
}
function toggle(id, removeOnly=false) {
  change(()=>{
    const items=state.plans[date()] ||= [];
    const index=items.findIndex(x=>x.id===id);
    if(index>=0){items.splice(index,1);return "已移除，额外积分名额已更新";}
    if(removeOnly)return;
    const loggedAfterTraining=!el("log-mode").hidden && date()<=currentDay();
    items.push({id,done:loggedAfterTraining,values:{}});
    if(date()===currentDay()) (state.plannedDays ||= {})[date()]=true;
    const budget=dailyBudget(), eligible=bonusIds(budget);
    if(eligible.includes(id) && budget.bonuses+eligible.length===bonusSlots)
      return "当天前 4 个所选动作，完成后可获额外积分。你可以继续添加动作。";
    return loggedAfterTraining?"已记为做过，保存前可以修改":"已加入训练计划";
  });
}
const matches = (x,q) => [x.name,...x.aliases].some(s=>normalize(s).includes(q));
function showPanel(name) {
  document.querySelector(".layout").dataset.panel=name;
  document.querySelectorAll(".mobile-switch button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.panel===name));
}
document.querySelectorAll(".mobile-switch button").forEach(b=>b.onclick=()=>showPanel(b.dataset.panel));
el("session-start").onclick=()=>{
  showPanel("session");
  el("session-heading").focus({preventScroll:true});
  el("session-heading").scrollIntoView({block:"center"});
};
function renderWeek() {
  const selected=new Date(date()+"T12:00:00");
  const first=new Date(selected);
  first.setDate(first.getDate()-(first.getDay()+6)%7);
  el("plan-date").textContent=selected.toLocaleDateString("zh-CN",{year:"numeric",month:"long",day:"numeric",weekday:"long"});
  const week=el("week");
  week.replaceChildren();
  for(let i=0;i<7;i++){
    const day=new Date(first);day.setDate(first.getDate()+i);
    const key=localDate(day), button=node("button","","weekday");
    const logged=state.records.some(r=>r.date===key);
    button.append(node("span",["一","二","三","四","五","六","日"][i]),node("b",String(day.getDate())));
    button.setAttribute("aria-label",key+(logged?"，有训练记录":""));
    button.setAttribute("aria-pressed",key===date());
    button.classList.toggle("logged",logged);
    button.onclick=()=>{el("date").value=key;renderPlan();week.children[i].focus({preventScroll:true});};
    week.append(button);
  }
}
function renderPickedActions() {
  const group=el("picked-actions"), items=plan();
  const previousButtons=Array.from(group.children);
  const focusIndex=previousButtons.indexOf(document.activeElement);
  const focusedId=document.activeElement?.dataset.picked;
  const previousScroll=group.scrollTop;
  group.closest(".selection-summary").hidden=!items.length;
  el("picked-count").textContent=items.length+" 项";
  group.replaceChildren(...items.map(item=>{
    const name=find(item.id).name, button=node("button");
    button.dataset.picked=item.id;
    button.setAttribute("aria-label","移除"+name);
    const cross=node("span","×");
    cross.setAttribute("aria-hidden","true");
    button.append(node("span",name),cross);
    button.onclick=()=>toggle(item.id,true);
    return button;
  }));
  group.scrollTop=previousScroll;
  if(focusIndex>=0){
    const next=Array.from(group.children).find(button=>button.dataset.picked===focusedId)
      ?? group.children[Math.min(focusIndex,items.length-1)] ?? el("search");
    next.focus({preventScroll:true});
  }
}
const exerciseArtByPart = {
  肩部:"shoulder", 背部:"back", 胸部:"chest", 核心:"core", 手臂:"arms", 腿部:"legs", 全身:"full"
};
let featuredExercise = "";
function renderCards() {
  const search=el("search").value,q=normalize(search),env=el("env").value,part=el("part").value;
  const filtered=Boolean(search) || env!=="全部环境" || part!=="全部部位";
  const grid=el("cards"),previous=grid.scrollTop;
  const focused=document.activeElement?.dataset.exercise;
  const budget=dailyBudget();
  grid.replaceChildren();
  const visible=catalog().filter(x=>{
    const inPart=part==="全部部位" || x.parts.includes(part) || (part==="有氧" && x.kind==="有氧") || (part==="自定义" && state.custom.some(card=>card.id===x.id));
    return inPart && (env==="全部环境" || x.env.includes(env)) && matches(x,q);
  });
  const featuredIndex=visible.findIndex(x=>x.id===featuredExercise);
  if(featuredIndex>0)visible.unshift(...visible.splice(featuredIndex,1));
  for(const x of visible){
    const added=plan().some(i=>i.id===x.id), b=node("button","","card");
    const canEarn=date()>=currentDay() && budget.bonuses<bonusSlots && !budget.completed.has(rewardIdentity(x.id));
    const points=canEarn ? "+"+actionBonus(x)+" 积分" : "";
    b.dataset.exercise=x.id;b.setAttribute("aria-pressed",added);b.setAttribute("aria-label",x.name+"，"+points+(added?"，已选，点击移除":"，添加"));
    const copy=node("span","","card-copy"), meta=node("span","","card-meta");
    const icon=node("span","","selection-icon");
    icon.setAttribute("aria-hidden","true");
    const cardContent=node("span","","card-content");
    const thumbnail=node("img","","exercise-art");
    thumbnail.src="assets/exercises/"+exerciseArt(x)+".webp";
    thumbnail.alt="";
    thumbnail.width=38;
    thumbnail.height=38;
    meta.append(node("span",x.parts.join(" / "),"subtitle"));
    if(points)meta.append(node("span",points,"points"));
    copy.append(node("strong",x.name),meta);
    cardContent.append(thumbnail,copy);
    b.append(icon,cardContent);
    b.title=canEarn ? "进入每日前四个奖励名额且完成时，额外获得 "+actionBonus(x)+" 积分" : x.name;
    b.onclick=()=>toggle(x.id);grid.append(b);
  }
  el("match-count").textContent=filtered ? "已筛选 · 共 "+visible.length+" 项" : visible.length;
  el("clear-filters").hidden=!filtered;
  el("clear-search").hidden=!search;
  if(!visible.length){
    const outdoor=env==="户外" && !exercises.some(x=>x.env.includes("户外"));
    grid.append(node("p",outdoor ? "没有符合当前筛选的动作。默认动作都在健身房完成，户外可以自建动作。" : "未找到动作"));
  }
  grid.scrollTop=previous;
  if(focused)grid.querySelector('[data-exercise="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});
}
function metricFields(x) {
  if(x.kind==="力量")return ["组","次／组","kg"];
  if(x.kind==="有氧"||["jog","walk","march","stepUp","walkingSwing","coreWalk"].includes(x.id))return ["分钟","公里"];
  if(x.minutes&&!["squat","wallPush","kneePush","curl","bridge","calfRaise","kneeRaise","deadBug"].includes(x.id))return ["分钟"];
  return ["组","次／组","kg"];
}
const hasSummaryValues = item => Object.values(item.values ?? {}).some(value => value !== "" && value != null);
const hasTrainingData = item => Boolean(item.sets?.length || hasSummaryValues(item));
function updateSaveAvailability() {
  el("save").disabled = date()>currentDay() || !plan().some(item => item.done || hasTrainingData(item));
}

function renderPlan() {
  const list=el("list"), day=date(), sameDay=list.dataset.day===day;
  const scrollTop=sameDay ? list.scrollTop : 0;
  const focused=sameDay && list.contains(document.activeElement) ? document.activeElement : null;
  const focusedExercise=focused?.closest("[data-session-exercise]")?.dataset.sessionExercise;
  const focusedControl=focused?.dataset.sessionControl;
  const rows=document.createDocumentFragment();
  renderWeek();
  renderPickedActions();
  renderCards();
  const budget=dailyBudget(), eligible=bonusIds(budget);
  const used=budget.bonuses, number=plan().length, done=plan().filter(x=>x.done).length;
  el("session-start").hidden=!number;
  el("session-start").textContent=date()>currentDay() ? "查看训练安排" : !el("log-mode").hidden || date()<currentDay() ? "填写训练记录" : done ? "继续记录训练" : "开始训练";
  const postTraining=!el("log-mode").hidden;
  el("session-hint").hidden=!number || date()>currentDay();
  el("session-hint").textContent=postTraining ? "填写实际训练数据，确认后保存。" : "记下第一组会自动勾选。只填汇总时，练完请勾选。";
  el("save").textContent=date()>currentDay() ? "训练当天可结算" : !postTraining && done && date()===currentDay() ? "结束训练，查看结算" : "保存训练记录";
  el("selected-count").textContent=number;
  el("hero-status").textContent=number ? postTraining ? "已选 "+number+" 项 · 待保存" : "已完成 "+done+" / "+number+" 项" : "";
  el("quota").textContent="每日前四项奖励 · "+(used+eligible.length)+" / 4"+(used?"（已结算 "+used+"）":"");
  el("slots").replaceChildren(...Array.from({length:4},(_,i)=>node("i","",i<used?"used":i<used+eligible.length?"filled":"")));
  el("base-quota").textContent=date()<currentDay() ? "历史补记只保存训练数据。" : "基础分每个动作每天 +5，最多 6 项 · 已结算 "+Math.min(baseSlots,budget.basePaid/basePoints)+"/6";
  if(!number){
    const empty=node("div","","session-empty");
    const choose=node("button","去选动作");
    choose.onclick=()=>{showPanel("library");el("search").focus();};
    empty.append(choose);rows.append(empty);
  }
  for(const item of plan()){
    const x=find(item.id),row=node("div","","item"),head=node("div","","item-head");
    row.dataset.sessionExercise=x.id;
    const label=node("label"),check=node("input");check.type="checkbox";check.checked=item.done;check.dataset.done=x.id;
    check.dataset.sessionControl="complete";
    check.onchange=()=>{
      const day=date(), checked=check.checked;
      change(()=>{
        const entry=plan(day).find(item=>item.id===x.id);
        if(entry){entry.done=checked;delete entry.autoDone;}
      });
    };
    label.append(check,document.createTextNode(" "+x.name));
    const remove=node("button","移除");remove.setAttribute("aria-label","移除"+x.name);remove.onclick=()=>toggle(x.id,true);
    remove.dataset.sessionControl="remove";
    row.classList.toggle("done",item.done);
    head.append(label,remove);row.append(head,node("small",eligible.includes(x.id)?"+"+actionBonus(x)+" 积分":"常规记录"));
    const fields=node("div","","metric");
    for(const unit of metricFields(x)){
      const l=node("label"),input=node("input");input.type="number";input.min="0";input.step=["组","次／组"].includes(unit)?"1":"any";
      input.dataset.sessionControl="metric-"+unit;
      input.value=item.values[unit]??"";input.setAttribute("aria-label",x.name+" "+unit);
      input.oninput=()=>{
        if(!input.checkValidity()){input.reportValidity();return;}
        const day=date(), value=input.value;
        const update=()=>{
          state=read();
          const entry=state.plans[day]?.find(y=>y.id===x.id);
          if(entry){
            entry.values[unit]=value;
            localStorage.setItem(key,JSON.stringify(state));
            if(view==="plan" && day===date())updateSaveAvailability();
            if(!input.isConnected && day===date()){
              const replacement=el("list").querySelector('[aria-label="'+CSS.escape(input.getAttribute("aria-label"))+'"]');
              if(replacement && replacement!==document.activeElement)replacement.value=value;
            }
          }
        };
        if(navigator.locks)navigator.locks.request(key,update);else update();
      };
      l.append(input,document.createTextNode(unit));fields.append(l);
    }
    if(!item.sets?.length) row.append(fields);
    if(metricFields(x).includes("次／组")) {
      const button=node("button",item.sets?.length ? "查看 "+item.sets.length+" 组" : "逐组记录","set-entry");
      button.dataset.sets=x.id;
      button.dataset.sessionControl="sets";
      button.disabled=date()>localDate(new Date());
      button.setAttribute("aria-label",x.name+"，"+button.textContent);
      button.onclick=()=>openSetEditor(x.id);
      row.append(button);
    }
    rows.append(row);
  }
  list.replaceChildren(rows);
  list.dataset.day=day;
  el("partial-note").hidden=!plan().some(x=>x.sets?.length && !x.done);
  updateSaveAvailability();
  el("duration-label").hidden=!plan().length;
  if(document.activeElement!==el("elapsed"))el("elapsed").value=state.durations?.[date()]??"";
  list.scrollTop=scrollTop;
  if(focusedExercise && focusedControl){
    const row=list.querySelector('[data-session-exercise="'+CSS.escape(focusedExercise)+'"]');
    row?.querySelector('[data-session-control="'+CSS.escape(focusedControl)+'"]')?.focus({preventScroll:true});
  }
}
const paidTrainingPoints = record => record.paidTotal ?? (record.claimed ? record.total : 0);
const dueTrainingPoints = record => record.total - paidTrainingPoints(record);
const canCompleteReceipt = record => record.date===currentDay() && record.rewardEligible!==false &&
  record.items.some(item => item.completed===false && hasTrainingData(item));

function recordResult(){
  const r=state.records.find(x=>x.id===activeRecord);
  if(!r){openView("history");return;}
  const partial=r.items.filter(item=>item.completed===false).length;
  el("summary").textContent="已完成 "+(r.items.length-partial)+" 项"+(partial?" · "+partial+" 项仅保存进度":"")+(r.minutes?" · "+r.minutes+" 分钟":"");
  el("complete-receipt").hidden=!canCompleteReceipt(r);
  const dest=el("breakdown");dest.replaceChildren();
  for(const item of r.items){
    const vals=item.sets?.length ? item.sets.length+" 组" : Object.entries(item.values ?? {}).filter(([,v])=>v!=="" && v!=null).map(([k,v])=>v+" "+k).join(" · ");
    const line=node("div","","line receipt"), info=node("div","","receipt-info"), icon=node("img","","receipt-art");
    const exercise=find(item.id);
    icon.src="assets/exercises/"+exerciseArt(exercise)+".webp";
    icon.alt="";
    icon.width=32;icon.height=32;
    const complete=item.completed!==false;
    const base=receiptBase(item), points=base+(item.extra ?? 0);
    info.append(node("strong",exercise?.name ?? "训练动作"),node("small",[vals,base?"基础 +"+base:complete?"已完成":"仅保存进度",item.extra?"额外 +"+item.extra:""].filter(Boolean).join(" · ")));
    if(item.sets?.length){
      const details=node("details","","set-receipt"), rows=node("ol");
      rows.append(...item.sets.map(set=>node("li",setLabel(set))));
      details.append(node("summary","逐组明细"),rows);info.append(details);
    }
    line.append(icon,info,node("b",points?"+"+points+" 分":"未计分",points?"":"receipt-unscored"));dest.append(line);
  }
  const paid=paidTrainingPoints(r), due=dueTrainingPoints(r);
  const pointsText=due ? "待领取" : paid ? "已到账" : "本次获得";
  el("receipt-stamp").hidden=!r.total;
  const total=el("total");
  total.replaceChildren(document.createTextNode(pointsText+" "),node("strong",String(due || paid)),document.createTextNode(" 积分"));
  if (due && paid) total.append(node("small","已到账 "+paid+" 积分"));
  el("claim").textContent="领取 "+due+" 积分";
  el("claim").hidden=!due;el("visit").hidden=Boolean(due);
  const balance=el("result-balance");
  balance.hidden=!Number.isFinite(r.balanceBeforeClaim);
  balance.textContent=balance.hidden ? "" : "领取时余额 "+r.balanceBeforeClaim+" → "+(r.balanceAfterClaim ?? r.balanceBeforeClaim+paid)+" 积分";
  const daily=el("daily-link");
  const dailyRewardReady=r.claimed && rewardRecords(r.date).length>0 && !state.dailyClaims?.[r.date];
  daily.textContent=dailyRewardReady ? "去领首次训练奖励 · 10 积分" : "查看每日任务";
  daily.classList.toggle("primary",dailyRewardReady);
  renderAdventureReceipt(r);
  renderResultTraveler();
}
function renderHistory() {
  const period=el("period").value, now=new Date(), start=new Date(now);
  if(period==="本周")start.setDate(now.getDate()-(now.getDay()+6)%7);
  if(period==="本月")start.setDate(1);
  if(period==="今年")start.setMonth(0,1);
  const rows=state.records.filter(r=>period==="累计"||(r.date>=localDate(start)&&r.date<=localDate(now))).slice().reverse();
  el("count").textContent=new Set(rows.map(r=>r.date)).size+" 天";
  const list=el("records");list.replaceChildren();if(!rows.length)list.append(node("p","这段时间还没有训练记录。"));
  for(const r of rows){const line=node("div","","line"), b=node("button",r.claimed?"查看结算":"领取奖励");b.onclick=()=>{activeRecord=r.id;openView("result")};line.append(document.createTextNode(r.date+" · "+r.items.map(i=>find(i.id).name).join("、")+"　"),b);list.append(line);}
}
function render(){
  for(const id of ["home","plan","history","result","shop","daily","traveler","companion","calendar","forge","adventure"])el(id).hidden=id!==view;
  el("draw-page").hidden=view!=="draw";
  const navParent={draw:"shop",calendar:"home",daily:"home",forge:"traveler",adventure:"traveler",companion:"traveler"};
  document.querySelectorAll("nav button").forEach(b=>{if(b.dataset.view===(navParent[view]||view))b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});
  if(view==="home")renderHome();
  if(view==="calendar" || el("welcome-calendar").open)renderCalendar();
  if(view==="forge")renderForge();
  if(view==="plan")renderPlan();
  if(view==="result")recordResult();
  if(view==="daily")renderActivity();
  if(view==="history")renderHistory();
  if(view==="shop")renderShop();
  if(view==="draw")renderDraw();
  if(view==="traveler")renderTraveler();
  if(view==="companion")renderCompanion();
  if(view==="adventure")renderAdventure();
}
function scoreTrainingItems(entries,budget,bonus,rewardEligible) {
  return entries.map(item=>{
    const identity=rewardIdentity(item.id);
    const first=rewardEligible && item.done && !budget.completed.has(identity);
    const base=first && budget.basePaid<basePoints*baseSlots ? basePoints : 0;
    const extra=first && bonus.includes(item.id) ? actionBonus(find(item.id)) : 0;
    if(item.done)budget.completed.add(identity);
    budget.basePaid+=base;
    const recorded={...item,completed:Boolean(item.done),base,extra};
    delete recorded.autoDone;
    return recorded;
  });
}

const saveConfirm = el("save-confirm");
let shownSummary = null;
async function saveTraining(choice,previous) {
  const day=previous?.day ?? date();
  if(view!=="plan" || date()!==day || !el("elapsed").reportValidity()) return;
  let recordId, prompt;
  const saved=await change(()=>{
    if(day>currentDay())return "未来的训练计划已保存，完成后再来记录。";
    const entries=plan(day), chosen=entries.filter(item=>item.done || hasTrainingData(item));
    if(!chosen.length)return;
    const summaries=chosen.filter(item=>!item.done && !item.sets?.length);
    const signature=JSON.stringify(summaries.map(item=>[item.id,item.values]));
    if(summaries.length && (!previous || previous.signature!==signature)){
      prompt={day,signature,count:summaries.length};
      return;
    }
    if(choice==="complete")for(const item of summaries)item.done=true;
    const rewardEligible=day===currentDay(), budget=dailyBudget(day);
    const items=scoreTrainingItems(chosen,budget,bonusIds(budget,entries,day),rewardEligible);
    const total=items.reduce((sum,x)=>sum+x.base+x.extra,0);
    const r={id:crypto.randomUUID(),date:day,minutes:state.durations?.[day]??"",planned:entries.length,items,total,rewardEligible,claimed:total===0};
    if(state.durations)delete state.durations[day];
    state.records.push(r);state.plans[day]=entries.filter(item=>!chosen.includes(item));
    applyAdventureTraining(r);
    recordId=r.id;
  });
  if(!saved)return;
  if(recordId){notify("");activeRecord=recordId;openView("result");return;}
  if(prompt && view==="plan" && date()===day){
    notify("");
    shownSummary=prompt;
    el("save-confirm-note").textContent="有 "+prompt.count+" 项填写了汇总数据，还没勾选完成。只保存进度会保留填写的数据。";
    if(!saveConfirm.open)saveConfirm.showModal();
  }
}
el("save").onclick=()=>saveTraining();
function confirmTrainingSave(choice) {
  const prompt=shownSummary;
  if(!saveConfirm.open || !prompt)return;
  shownSummary=null;
  saveConfirm.close();
  saveTraining(choice,prompt);
}
el("confirm-done").onclick=()=>confirmTrainingSave("complete");
el("confirm-progress").onclick=()=>confirmTrainingSave("progress");
el("confirm-back").onclick=()=>saveConfirm.close();
el("complete-receipt").onclick=async()=>{
  const id=activeRecord;
  const saved=await change(()=>{
    const receipt=state.records.find(record=>record.id===id);
    if(!receipt || !canCompleteReceipt(receipt))return;
    const pending=receipt.items.filter(item=>item.completed===false && hasTrainingData(item));
    const budget=dailyBudget(receipt.date);
    const scored=scoreTrainingItems(pending.map(item=>({...item,done:true})),budget,bonusIds(budget,pending,receipt.date),true);
    for(const [index,item] of pending.entries())Object.assign(item,scored[index]);
    const earned=scored.reduce((sum,item)=>sum+item.base+item.extra,0);
    if(earned){
      receipt.paidTotal=paidTrainingPoints(receipt);
      receipt.total+=earned;
      receipt.claimed=false;
    }
    applyAdventureTraining(receipt);
    return earned ? "已标为完成，可领取 "+earned+" 积分。" : "已标为完成。";
  });
  if(saved && view==="result" && activeRecord===id && el("complete-receipt").hidden){
    (el("claim").hidden ? el("daily-link") : el("claim")).focus();
  }
};
el("claim").onclick=async()=>{
  const id=activeRecord;
  const saved=await change(()=>{
    const record=state.records.find(x=>x.id===id);
    if(!record || record.claimed)return;
    const due=dueTrainingPoints(record);
    if(due<=0)return;
    record.balanceBeforeClaim=state.balance;
    record.claimed=true;
    record.paidTotal=record.total;
    state.balance+=due;
    record.balanceAfterClaim=state.balance;
    return "奖励已到账";
  });
  if(saved && view==="result" && activeRecord===id && el("claim").hidden)el("daily-link").focus();
};
el("daily-link").onclick=()=>{
  const jumpToReward=el("daily-link").classList.contains("primary");
  taskDate=state.records.find(r=>r.id===activeRecord).date;
  openView("daily");
  if(jumpToReward){
    el("daily-heading").focus({preventScroll:true});
    el("first-training-reward").scrollIntoView({block:"start"});
  }
};
el("daily-claim").onclick=()=>change(()=>{
  const claims=state.dailyClaims ||= {};
  if(claims[taskDate]||!rewardRecords(taskDate).length)return;
  claims[taskDate]=true;state.balance+=10;return "每日奖励已到账";
});
el("elapsed").oninput=()=>{
  const val=el("elapsed").value, day=date();
  if(!el("elapsed").checkValidity()){el("elapsed").reportValidity();return;}
  const run=()=>{state=read();(state.durations ||= {})[day]=val;localStorage.setItem(key,JSON.stringify(state));};
  if(navigator.locks)navigator.locks.request(key,run);else run();
};
const bodyParts=["肩部","背部","胸部","核心","手臂","腿部","全身"];
const filterChoices={env:["全部环境","室内","户外"],part:["全部部位",...bodyParts,"有氧","自定义"]};
const filterPanel=el("filter-options");
let openFilter=null;
function setFilter(button,value) {
  button.value=value;
  button.textContent=value;
  button.setAttribute("aria-label",button.dataset.label+"，"+value);
  button.classList.toggle("active",value!==filterChoices[button.id][0]);
}
function closeFilter(returnFocus=false) {
  if(!openFilter)return;
  const trigger=openFilter;
  openFilter=null;
  trigger.setAttribute("aria-expanded","false");
  filterPanel.hidden=true;
  if(returnFocus)trigger.focus({preventScroll:true});
}
function resetLibraryFilters() {
  closeFilter();
  for(const [id,choices] of Object.entries(filterChoices))setFilter(el(id),choices[0]);
  el("search").value="";
}
el("clear-filters").onclick=()=>{
  resetLibraryFilters();
  renderCards();
  el("library-heading").focus({preventScroll:true});
};
el("clear-search").onclick=()=>{
  el("search").value="";
  renderCards();
  el("search").focus({preventScroll:true});
};
function toggleFilter(trigger) {
  const wasOpen=openFilter===trigger;
  closeFilter();
  if(wasOpen)return;
  openFilter=trigger;
  trigger.setAttribute("aria-expanded","true");
  filterPanel.setAttribute("aria-label",trigger.dataset.label);
  filterPanel.replaceChildren(...filterChoices[trigger.id].map(value=>{
    const option=node("button",value);
    option.type="button";
    option.setAttribute("aria-pressed",value===trigger.value);
    option.onclick=()=>{
      setFilter(trigger,value);
      closeFilter(true);
      renderCards();
    };
    return option;
  }));
  filterPanel.hidden=false;
  filterPanel.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
}
for(const id of Object.keys(filterChoices))el(id).onclick=e=>toggleFilter(e.currentTarget);
function dismissOutsideFilter(e) {
  if(openFilter && !e.target.closest(".filter-toggle,#filter-options"))closeFilter();
}
document.addEventListener("click",dismissOutsideFilter);
document.addEventListener("keydown",e=>{
  if(e.key==="Escape" && openFilter){e.preventDefault();closeFilter(true);}
});
const editor=el("exercise-editor");
const editorPart=el("custom-part"), partOptions=el("editor-parts");
function setEditorPart(value) {
  editorPart.value=value;
  for(const button of partOptions.children){
    const selected=button.value===value;
    button.setAttribute("aria-pressed",selected);
    if(selected)el("custom-part-value").textContent=button.textContent;
  }
}
function showEditorParts(open) {
  editorPart.setAttribute("aria-expanded",open);
  partOptions.hidden=!open;
  if(open)partOptions.querySelector('[aria-pressed="true"]').focus();
}
for(const value of ["自定义",...bodyParts]){
  const button=node("button",value==="自定义"?"未指定":value);
  button.type="button";button.value=value;
  button.onclick=()=>{setEditorPart(value);showEditorParts(false);editorPart.focus();};
  partOptions.append(button);
}
editorPart.onclick=()=>showEditorParts(partOptions.hidden);
editor.addEventListener("cancel",event=>{
  if(!partOptions.hidden){event.preventDefault();showEditorParts(false);editorPart.focus();}
});
el("new-exercise").onclick=()=>{
  el("custom").reset();el("custom-name").setCustomValidity("");
  setEditorPart("自定义");showEditorParts(false);
  editor.showModal();
};
el("close-editor").onclick=()=>editor.close();
el("custom-name").oninput=e=>e.target.setCustomValidity("");
el("custom").onsubmit=async e=>{
  e.preventDefault();
  const input=el("custom-name"), name=input.value.trim();
  if(!name){input.setCustomValidity("请输入动作名称");input.reportValidity();return;}
  const kind=el("custom").elements.namedItem("kind").value, part=editorPart.value;
  let card;
  const saved=await change(()=>{
    card=catalog().find(x=>sameName(x,name));
    if(card)return "已有同名动作";
    const previous=previousExercises.find(x=>sameName(x,name));
    card={id:previous?.id??crypto.randomUUID(),name,kind,parts:[part],aliases:previous?[previous.name,...previous.aliases]:[],env:["室内","户外"],bonus:previous?.bonus??10};
    state.custom.push(card);
    return "卡片已保存";
  });
  if(!saved || !card)return;
  resetLibraryFilters();
  featuredExercise=card.id;
  editor.close();
  renderCards();
  const firstCard=el("cards").firstElementChild;
  firstCard?.focus({preventScroll:true});
  firstCard?.scrollIntoView({block:"nearest"});
};
el("date").onchange=renderPlan;el("search").oninput=renderCards;
el("period").onchange=renderHistory;document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>openView(b.dataset.view));
window.addEventListener("storage",()=>{state=read();render()});
window.addEventListener("hashchange",()=>{
  for(const dialog of document.querySelectorAll("dialog[open]"))dialog.close();
  openView(routeFromHash(),false);
});
