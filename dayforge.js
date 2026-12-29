"use strict";
function dayforgeId(){
  if(typeof crypto.randomUUID==="function")return crypto.randomUUID();
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  return Array.from(bytes,(n,i)=>([4,6,8,10].includes(i)?"-":"")+n.toString(16).padStart(2,"0")).join("");
}

const el = id => document.getElementById(id);
const key = (document.baseURI.indexOf("file:")===0?"dayforge.local.rc038a.":"")+"liantu.lab.20261223.growth01";
const today = new Date();
function localDate(date) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
}
el("date").value = localDate(today);
const blank = () => ({plans:{}, records:[], custom:[], balance:0, stones:0});
// 等动作库、旅人、副本和手记的校验器全部就绪，再由 initializeStoredView 首读。
let recoveryOnly=true;
let state = blank(), activeRecord = "", toastTimer;
let taskDate = localDate(today);
let view = "home";
function dismissOldToast(){
 const msg=el('toast');
 if(msg&&msg.textContent){clearTimeout(toastTimer);msg.textContent=''}
}
document.addEventListener('pointerdown',dismissOldToast,true);
document.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key==='Tab'||e.key===' ')dismissOldToast()},true);
function notify(message) {
  clearTimeout(toastTimer);
  el("toast").textContent = message;
  toastTimer = setTimeout(() => el("toast").textContent = "", 3200);
}
function change(update, {replace=false}={}) {
  const run = () => {
    // 整档替换复用同一把锁，由导入流程负责校验、备份和唯一一次主存档写入。
    if(replace)return update(localStorage.getItem(key));
    try {
      state = read();
      const before=journeyState(state);
      const feedback = update();
      saveState();
      render();
      if (feedback) notify(feedback);
      try{journeyEffect(before,journeyState(state))}catch{ /* 动效不影响结算 */ }
      return true;
    } catch(error) {
      // 保持领取、签到等界面与实际余额一致，写入失败不显示成功。
      if(!recoveryOnly){
        state=loadForDisplay();
        renderStoredView();
      }
      throw error;
    }
  };
  return withSaveLock(run,replace);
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
const trainingRulesVersion = 1;
const basePoints = 5, baseSlots = 6, bonusSlots = 4;
const actionBonus = exercise => Math.min(15,exercise.bonus);
const receiptBase = item => item.base ?? (item.completed===false ? 0 : basePoints);
function rewardIdentity(id,card=find(id)) {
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
// 草稿只读 done，保存时转成 completed。回看更正不参与奖励分配。
function scoreTrainingItems(entries,budget,rewardEligible) {
  const seen=new Set(budget.completed);
  let {basePaid,bonuses}=budget;
  return entries.map(item=>{
    const completed=Boolean(item.done);
    const identity=rewardIdentity(item.id);
    const first=rewardEligible && completed && !seen.has(identity);
    const base=first && basePaid<basePoints*baseSlots ? basePoints : 0;
    const extra=first && bonuses<bonusSlots ? actionBonus(find(item.id)) : 0;
    if(first)seen.add(identity);
    if(extra>0)bonuses++;
    basePaid+=base;
    const recorded={...item,completed,base,extra};
    delete recorded.autoDone;
    return recorded;
  });
}
function trainingPreview(){
  const budget=dailyBudget(), today=date()===currentDay();
  const scored=scoreTrainingItems(plan(),budget,today);
  const extraCount=scored.filter(item=>item.extra>0).length;
  const total=scored.reduce((sum,item)=>sum+item.base+item.extra,0);
  const byId=new Map(scored.map(item=>[item.id,item]));
  function label(exercise,detail=false){
    if(!today)return "";
    if(budget.completed.has(rewardIdentity(exercise.id)))return "今日已结算";
    const item=byId.get(exercise.id);
    if(!item)return budget.bonuses+extraCount<bonusSlots ? "额外上限 +"+actionBonus(exercise) : "";
    if(!item.completed)return "待完成";
    if(!item.base && !item.extra)return "本次不计分";
    const points="预计 +"+(item.base+item.extra)+" 分";
    return detail ? points+" · 基础 "+item.base+" · 额外 "+item.extra : points;
  }
  return {budget,extraCount,total,byId,label};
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
  if(writeRoute&&window.dayBridge){
    if(name==="home")return window.dayBridge.goBook("home");
    if(name==="traveler"&&!state.traveler)return window.dayBridge.create();
  }
  if(view==="traveler" && name!==view){
    resetTravelerDraft();
    returnToAdventure=false;
  }
  if(name!=="plan")el("log-mode").hidden=true;
  const path=name==="result" ? "result/"+activeRecord : name==="daily" ? "daily/"+taskDate : name;
  if(writeRoute && location.hash!=="#"+path){
    window.dayBridge.pushNative(path);
  }
  const prior37=view;
  view=name;
  render();
  if(prior37!==name&&["adventure","daily"].includes(name))arrival37(el(name),false);
  if(view==="adventure")prepareAdventure();
  if(view==="history") markHistoryVisit();
  window.scrollTo(0,0);
  if(name==="companion" && writeRoute) el("companion-heading").focus({preventScroll:true});
}
function toggle(id, removeOnly=false) {
  const day=date();
  let added=false;
  return change(()=>{
    if(day!==date()||view!=="plan")return;
    const items=state.plans[day] ||= [];
    const index=items.findIndex(x=>x.id===id);
    if(index>=0){discardInputs(date(),id);items.splice(index,1);return "已移除，额外积分名额已更新";}
    if(removeOnly)return;
    const loggedAfterTraining=!el("log-mode").hidden && date()<=currentDay();
    added=true;
    items.push({id,done:loggedAfterTraining,values:{}});
    if(date()===currentDay()) (state.plannedDays ||= {})[date()]=true;
    return loggedAfterTraining?"已记为做过，保存前可以修改":"已加入训练计划";
  }).then(ok=>{
    if(!ok||!added||view!=="plan"||date()!==day||day>currentDay())return;
    const row=el("list").querySelector('[data-session-exercise="'+CSS.escape(id)+'"]');
    if(!row)return;
    const layout=row.closest(".layout");
    if(matchMedia("(max-width:750px)").matches&&layout.dataset.panel==="library"){
      row.classList.add("newRow37");
      const close=node("button","收起，继续选动作","fold37");
      close.onclick=()=>{row.classList.remove("newRow37");el("library-heading").scrollIntoView({block:"start"})};
      row.append(close);row.scrollIntoView({block:"center"});
    }else if(row.offsetHeight)row.scrollIntoView({block:"nearest"});
  });
}
// 同义词仅用于检索。不会成为奖励身份名或改写自建动作。
const searchWords37={walk:['健走','走路','快步走','步行'],wallPush:['靠墙俯卧撑','墙推','伏地挺身'],kneePush:['跪姿撑','伏地挺身'],bench:['平板卧推','卧推'],cableRow:['坐姿划船','拉背'],treadmill:['跑步','跑步机']};
const matches = (x,q) => [x.name,...x.aliases,...(searchWords37[x.id]||[]),...x.parts].some(s=>normalize(s).includes(q));
function library37(){
 const current=catalog(),taken=new Set(current.map(x=>rewardIdentity(x.id)));
 return current.concat(previousExercises.filter(x=>!taken.has(rewardIdentity(x.id))&&
  (!metricFields(x).includes("分钟")||x.id==="walk")));
}
function matchesEnvironment37(x,env){
 if(env==='全部环境')return true;
 if(env==='自重')return bodyweightIds.has(x.id)||!!x.bodyweight;
 if(env==='哑铃')return x.name.includes('哑铃');
 if(env==='杠铃')return x.name.includes('杠铃');
 if(env==='器械')return x.id==='pullUp'||/器械|史密斯|绳索|机|龙门架|滑轮/.test(x.name);
 return x.env.includes(env);
}
function showPanel(name) {
  el("list").querySelector(".newRow37")?.classList.remove("newRow37");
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
  const trained=trainingDays(state.records);
  const pending=new Set(state.records.filter(r=>r.items.some(x=>!countsAsTraining(x)&&hasTrainingData(x))).map(r=>r.date));
  week.replaceChildren();
  for(let i=0;i<7;i++){
    const day=new Date(first);day.setDate(first.getDate()+i);
    const key=localDate(day), button=node("button","","weekday");
    const logged=trained.has(key);
    button.append(node("span",["一","二","三","四","五","六","日"][i]),node("b",String(day.getDate())));
    const signed=!!state.checkins?.[key], temp=pending.has(key);
    const marks=node("i","","marks38");
    marks.setAttribute("aria-hidden","true");
    if(logged)marks.append(node("i","","dot38"));
    if(temp)marks.append(node("i","","ring38"));
    if(signed)marks.append(node("i","","tick38"));
    button.append(marks);
    button.setAttribute("aria-label",key+(logged?"，有训练记录":"")+(temp?"，有暂存":"")+(signed?"，已签到":""));
    if(key===currentDay())button.setAttribute("aria-current","date");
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
function filterCards(search,part,env){
 const q=normalize(search);
 return library37().filter(x=>(part==="全部部位"||x.parts.includes(part)||part==="有氧"&&metricFields(x).includes("公里")||part==="自定义"&&state.custom.some(card=>card.id===x.id))&&
 matchesEnvironment37(x,env)&&matches(x,q));
}
function renderCards(preview=trainingPreview()) {
  const search=el("search").value,q=normalize(search),env=el("env").value,part=el("part").value;
  const filtered=Boolean(search) || env!=="全部环境" || part!=="全部部位";
  const grid=el("cards"),previous=grid.scrollTop;
  const focused=document.activeElement?.dataset.exercise;
  grid.replaceChildren();
  const visible=filterCards(search,part,env);
  const featuredIndex=visible.findIndex(x=>x.id===featuredExercise);
  if(featuredIndex>0)visible.unshift(...visible.splice(featuredIndex,1));
  for(const x of visible){
    const added=preview.byId.has(x.id), b=node("button","","card");
    const points=preview.label(x);
    const bodyweight=bodyweightIds.has(x.id)||!!x.bodyweight;
    b.dataset.exercise=x.id;b.setAttribute("aria-pressed",added);b.setAttribute("aria-label",[x.name,bodyweight?"自重":"",points,added?"已选，点击移除":"添加"].filter(Boolean).join("，"));
    const copy=node("span","","card-copy"), meta=node("span","","card-meta");
    const icon=node("span","","selection-icon");
    icon.setAttribute("aria-hidden","true");
    const cardContent=node("span","","card-content");
    const thumbnail=node("img","","exercise-art");
    thumbnail.src="assets/exercises/"+exerciseArt(x)+".webp";
    thumbnail.alt="";
    thumbnail.width=38;
    thumbnail.height=38;
    meta.append(node("span",x.parts.join(" / ")+(bodyweight?" · 自重":""),"subtitle"));
    if(points)meta.append(node("span",points,"points"));
    copy.append(node("strong",x.name),meta);
    cardContent.append(thumbnail,copy);
    b.append(icon,cardContent);
    b.title=[x.name,preview.label(x,true)].filter(Boolean).join(" · ");
    b.onclick=()=>toggle(x.id);grid.append(b);
  }
  el("match-count").textContent=filtered ? "已筛选 · 共 "+visible.length+" 项" : visible.length;
  el("clear-filters").hidden=!filtered;
  el("clear-search").hidden=!search;
  if(!visible.length){
    const outdoor=env==="户外";
    grid.append(node("p",outdoor ? "没有匹配的户外动作，试试清除筛选或搜“快走”。" : "未找到动作"));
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
function trainingDigits(raw){
  return raw.replace(/[０-９]/g,c=>String(c.charCodeAt(0)-65296)).replace(/[,，。．]/g,'.');
}

// 数字键盘仍用 inputmode。type=number 会在读 value 前吞掉负号、逗号等未完成的输入。
function validSetReps(raw){return /^\d{1,3}$/.test(raw)&&+raw>0}
function validSetWeight(raw){return /^(?:\d{1,4}(?:\.\d{1,2})?|\.\d{1,2})$/.test(raw)&&+raw>0}
function metricValue(input,unit){
  const raw=trainingDigits(input.value), integer=['组','次／组','次数','总时长'].includes(unit);
  const positive=['次数','总时长'].includes(unit), weight=unit==='kg';
  // 原档中更精细的重量或更高的次数不抹零，不因打开计划就要求重录。新输入按手记限制。
  const retained=input.dataset.saved===input.value && raw!=='' && Number.isFinite(+raw) && +raw>=0;
  const valid=raw==='' ? unit!=='次数' :
    unit==='次数' ? validSetReps(raw) || (retained && Number.isSafeInteger(+raw) && +raw>0) :
    weight ? validSetWeight(raw) || retained :
    (integer ? /^\d+$/.test(raw)&&Number.isSafeInteger(+raw) : /^(?:\d+|\d*\.\d+)$/.test(raw)&&Number.isFinite(+raw))
    && (!positive||+raw>0);
  const message=weight?'重量可留空，或填大于 0 的数字，最多 4 位整数、2 位小数。':
    unit==='次数'?'请填写 1 至 999 的整数次数。':unit+'请填写'+(positive?'正整数':integer?'非负整数':'非负数字')+'。';
  input.setCustomValidity(valid?'':message);
  if(valid)input.removeAttribute('aria-invalid');else input.setAttribute('aria-invalid','true');
  input.style.borderColor=valid?'':'var(--red, #a43d2d)';
  return valid ? raw : null;
}

// 输入和写锁之间可能发生整页重绘。用日期、动作和字段区分待核对的原文，不写入训练数据。
const inputKey=key+'.planInputs';
const pendingInputs=new Map();
try{
  for(const [k,v] of JSON.parse(sessionStorage.getItem(inputKey)||'[]')){
    if(typeof k==='string'&&typeof v==='string')pendingInputs.set(k,{raw:v});
  }
}catch{}
function persistTrainingInputs(){
  try{
    if(pendingInputs.size)sessionStorage.setItem(inputKey,JSON.stringify([...pendingInputs].map(([k,v])=>[k,v.raw])));
    else sessionStorage.removeItem(inputKey);
  }catch{} // 无会话存储时仍能跨重绘保留。
}
function clearTrainingInputs(){
  pendingInputs.clear();persistTrainingInputs();
}
function discardInputs(day,id){
  for(const k of pendingInputs.keys()){
    const [d,x]=JSON.parse(k);
    if(day===d&&id===x)pendingInputs.delete(k);
  }
  persistTrainingInputs();
}

// Opt-in stepper. Values live in integer hundredths until the explicit confirmation.

// Opt-in stepper. Values live in integer hundredths until the explicit confirmation.
function selectMetric(input,unit){
 const doc=input.ownerDocument, dlg=doc.createElement('dialog'), win=doc.defaultView;
 if(doc.querySelector('.stepPaper[open]')||!input.isConnected||input.disabled)return;
 const weight=unit==='kg',distance=unit==='公里',fractional=weight||distance||unit==='分钟';
 const old=trainingDigits(input.value);
 const limit=unit==='相同组数'?30:unit==='次数'?999:fractional?9999.99:9999;
 const max=Math.round(limit*100);
 const allowed=fractional?validSetWeight(old):/^\d+$/.test(old);
 if(old&&!allowed||Number(old)>limit){
   input.focus();input.select();input.setAttribute('aria-invalid','true');
   input.setCustomValidity('请先手动更正或清空原值，再用步进选择。');input.reportValidity();
   input.addEventListener('input',()=>input.setCustomValidity(''),{once:true,capture:true});return;
 }
 let value=Math.round(Number(old||0)*100),step=distance?10:100;
 const increments=weight?[0.1,0.5,1,2.5,5,10]:distance?[0.1,0.5,1,5]:unit==='分钟'?[0.5,1,5,10]:[1,5,10];
 const title=unit==='kg'?(input.closest('.numberBox')?.querySelector('label')?.textContent ||'重量 · kg'):unit==='次／组'?'每组次数':unit;
 dlg.className='stepPaper';dlg.setAttribute('aria-label','选择'+title);
 dlg.innerHTML='<header class="steptop"><strong></strong><button type="button" data-cancel>取消</button></header><div class="stepvalues"><button type="button" aria-label="减少" data-less>−</button><div class="rollBox"></div><output aria-live="polite"></output><button type="button" data-more aria-label="增加">＋</button></div><div class="stepsizes" role="group" aria-label="每次增减幅度">'+increments.map(n=>'<button type="button" data-inc="'+n+'">'+n+'</button>').join('')+'</div><button type="button" data-accept>确认数值</button>';
 dlg.querySelector('strong').textContent=title;
 const accept=dlg.querySelector('[data-accept]');
 // One draft is shared by the two explicit modes. No wheel listener exists on an input.
 const box=dlg.querySelector('.rollBox'),steps=dlg.querySelector('.stepsizes'),slots=[];
 let busy=null;
 function paint(){
  for(const refresh of slots)refresh();
  const reading=dlg.querySelector('output');
  reading.textContent=value?String(value/100):'';
  reading.dataset.unit=value?({'相同组数':'组','次数':'次','次／组':'次','总时长':'分钟'}[unit]||unit):'';
  reading.dataset.length=reading.textContent.length;
  for(const btn of dlg.querySelectorAll('[data-inc]'))btn.setAttribute('aria-pressed',step===Math.round(100*btn.dataset.inc));
  dlg.querySelector('[data-less]').disabled=value-step<1;
  dlg.querySelector('[data-more]').disabled=value+step>max;
  accept.disabled=value<=0||value>max;
  accept.textContent=value?'确认数值':'滑动或点加号选数';
 }
 function adjust(sign){const next=value+sign*step;if(next>0&&next<=max)value=next;paint()}
 dlg.addEventListener('click',e=>{
   const t=e.target.closest('button');if(!t)return;
   if(t.hasAttribute('data-cancel'))return dlg.close();
   if(busy)return;
   if(t.dataset.inc){step=Math.round(+t.dataset.inc*100);paint()}
   if(t.hasAttribute('data-less'))adjust(-1);
   if(t.hasAttribute('data-more'))adjust(1);
   if(t===accept&&value>0&&value<=max&&input.isConnected){
    input.value=String(value/100);
    input.dispatchEvent(new win.Event('input',{bubbles:true}));dlg.close();
   }
 });
 dlg.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.target.closest('.roll34'))return;
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){
   e.preventDefault();adjust(['ArrowUp','ArrowRight'].includes(e.key)?1:-1)
  }
 });
 function mountRolls(){
  const ranges=fractional?[[unit+'整数部分',100,Math.floor(limit)],['十分位',10,9],['百分位',1,9]]:[[title,100,limit]];
  box.innerHTML='<div class="wheelLine"></div>';
  const line=box.querySelector('.wheelLine');
  for(const [label,power,top] of ranges){
   if(power===10){const dot=doc.createElement('i');dot.textContent='.';line.append(dot)}
   const reel=doc.createElement('div');reel.className='roll34';reel.tabIndex=0;
   reel.setAttribute('role','spinbutton');reel.setAttribute('aria-label',label);
   reel.setAttribute('aria-valuemin','0');reel.setAttribute('aria-valuemax',top);
   reel.innerHTML='<div aria-hidden="true"><b></b><b></b><b></b><b></b><b></b></div>';
   line.append(reel);
   const strip=reel.firstElementChild,digit=()=>Math.floor(value/power)%(top+1);
   const bound=n=>Math.min(top,Math.max(0,n));
   const set=n=>{value+=(bound(n)-digit())*power;paint()};
   const unitHeight=()=>reel.clientHeight/3;
   slots.push(()=>{
    const n=digit();
    reel.setAttribute('aria-valuenow',n);
    for(let i=0;i<5;i++){
     const v=n+i-2;strip.children[i].textContent=v<0||v>top?'':String(v);
    }
   });
   let start=0,at=0,drag=false,lastWheel=-100;
   const clear=()=>{busy=null;strip.style.transform='';reel.classList.remove('turning34')};
   function slide(y){
    const d=(start-y)/unitHeight();
    if(Math.abs(start-y)>5)drag=true;
    if(!drag)return;
    const v=bound(at+d);
    set(Math.round(v));strip.style.transform='translateY('+((Math.round(v)-v)*unitHeight())+'px)';
   }
   // A captured reel drag must not start a page fling or swallow the following tap.
   reel.addEventListener('touchmove',e=>{if(e.cancelable&&e.touches.length===1)e.preventDefault()},{passive:false});
   reel.addEventListener('pointerdown',e=>{
    if(e.button!==0||busy||!e.isPrimary)return;
    reel.focus({preventScroll:true});start=e.clientY;at=digit();drag=false;
    busy={id:e.pointerId,target:reel};reel.setPointerCapture(e.pointerId);reel.classList.add('turning34');
   });
   const owned=e=>busy?.target===reel&&busy.id===e.pointerId;
   reel.addEventListener('pointermove',e=>{if(owned(e))slide(e.clientY)});
   reel.addEventListener('pointerup',e=>{
    if(!owned(e))return;
    slide(e.clientY);
    if(!drag)set(at+Math.min(1,Math.max(-1,Math.floor((e.clientY-reel.getBoundingClientRect().top)/unitHeight())-1)));
    clear()
   });
   for(const evt of ['lostpointercapture','pointercancel'])reel.addEventListener(evt,e=>{if(owned(e)){set(at);clear()}});
   reel.addEventListener('wheel',e=>{
    if(e.ctrlKey||e.metaKey)return;
    e.preventDefault();
    if(busy||!e.deltaY||e.timeStamp-lastWheel<46)return;
    lastWheel=e.timeStamp;set(digit()+Math.sign(e.deltaY));
   },{passive:false});
   reel.addEventListener('keydown',e=>{
    const change={ArrowUp:1,ArrowDown:-1,PageUp:10,PageDown:-10,Home:-top,End:top}[e.key];
    if(typeof change==='number'&&!busy){e.preventDefault();set(digit()+change)}
    if(e.key==='Enter'&&!busy){e.preventDefault();accept.focus()}
   });
  }
 }
 dlg.addEventListener('close',()=>dlg.remove(),{once:true});
 doc.body.appendChild(dlg);mountRolls();paint();dlg.showModal();dlg.querySelector('[data-more]').focus({preventScroll:true});
}

function attachStepper(input,unit){
 const label=input.parentNode;
 if(!label||!input.isConnected&&label.tagName!=='LABEL'||label.querySelector('.meterKey'))return;
 const key=node('button','±','meterKey');key.type='button';
 key.setAttribute('aria-label','步进选择'+(input.getAttribute('aria-label')||unit));
 key.setAttribute('aria-haspopup','dialog');key.onclick=e=>{e.preventDefault();selectMetric(input,unit)};
 label.append(key);
}

function bindTrainingInput(input,day,id,unit,saved){
  const k=JSON.stringify([day,id,unit]);
  const prior=pendingInputs.get(k);
  input.type='text';
  input.inputMode=['组','次／组','总时长'].includes(unit)?'numeric':'decimal';
  input.value=prior?.raw??saved??'';
  input.dataset.inputKey=k;
  input.dataset.saved=saved??'';
  metricValue(input,unit);
  input.oninput=()=>{
    const value=metricValue(input,unit), edit={raw:input.value};
    pendingInputs.set(k,edit);
    persistTrainingInputs();
    updateSaveAvailability();
    if(value===null)return;
    withSaveLock(()=>{
      if(pendingInputs.get(k)!==edit)return;
      state=read();
      if(id===null){
        checkField(state.durations?.[day],input.dataset.saved);
        (state.durations ||= {})[day]=value;
      }else{
        const entry=state.plans[day]?.find(y=>y.id===id);
        if(!entry||entry.sets?.length)staleField();
        checkField(entry.values[unit],input.dataset.saved);
        entry.values[unit]=value;
      }
      saveState();
      pendingInputs.delete(k);
      persistTrainingInputs();
      if(view==='plan' && day===date()){
        const field=input.isConnected?input:el('list').querySelector('[data-input-key="'+CSS.escape(k)+'"]');
        if(field)field.dataset.saved=value;
        updateSaveAvailability();
      }
    });
  };
}
function validTrainingInputs(scope,committing=false){
  for(const field of scope.querySelectorAll('[data-input-key]')){
    const k=field.dataset.inputKey,[day,id,unit]=JSON.parse(k);
    const value=metricValue(field,unit);
    if(value!==null){
      if(!committing)continue;
      const current=id===null?state.durations?.[day]:state.plans[day]?.find(y=>y.id===id)?.values[unit];
      if(String(current??'')===value&&!pendingInputs.has(k))continue;
      field.setCustomValidity('输入尚未保存，请重新填写或刷新后核对。');
    }
    showPanel('session');
    field.focus();field.scrollIntoView({block:'center'});field.reportValidity();
    return false;
  }
  return true;
}
function updateSaveAvailability() {
  el("save").disabled = date()>currentDay() || !plan().some(item => item.done || hasTrainingData(item)) && !el('list').querySelector('.metric input:invalid');
}

// 汇总原文在 validTrainingInputs 内另行检查；此处还要核对可见的动作、勾选、顺序和逐组内容。
const rowSnapshot=day=>JSON.stringify([day,plan(day).map(x=>[x.id,x.done,x.sets||[]])]);
let displayedRows;
function renderPlan() {
  const list=el("list"), day=date(), sameDay=list.dataset.day===day;
  const scrollTop=sameDay ? list.scrollTop : 0;
  const focused=sameDay && list.contains(document.activeElement) ? document.activeElement : null;
  const focusedExercise=focused?.closest("[data-session-exercise]")?.dataset.sessionExercise;
  const focusedControl=focused?.dataset.sessionControl;
  const rows=document.createDocumentFragment();
  renderWeek();
  renderPickedActions();
  const preview=trainingPreview();
  renderCards(preview);
  const {budget,extraCount,total}=preview;
  const used=budget.bonuses, number=plan().length, done=plan().filter(x=>x.done).length;
  el("session-start").hidden=!number;
  el("session-start").textContent=date()>currentDay() ? "查看训练安排" : !el("log-mode").hidden || date()<currentDay() ? "填写训练记录" : done ? "继续记录训练" : "开始训练";
  const postTraining=!el("log-mode").hidden;
  el("session-hint").hidden=!number || date()>currentDay() || postTraining;
  el("session-hint").textContent="逐组自动勾选，汇总需手动勾选。";
  el("save").textContent=date()>currentDay() ? "训练当天可结算" : !postTraining && done && date()===currentDay() ? "结束训练，查看结算" : "保存训练记录";
  el("selected-count").textContent=number;
  el("hero-status").textContent=number ? postTraining ? "已选 "+number+" 项 · 待保存" : "已完成 "+done+" / "+number+" 项" : "";
  const isToday=date()===currentDay();
  el("save").hidden=!number;
  el("quota").hidden=!number || (isToday&&!done&&!total);
  el("quota").replaceChildren(node("strong",isToday?(total?"预计 +"+total+" 分":"本次 0 分 · 已结算或达到上限"):date()<currentDay()?"历史补记不发积分":"训练当天结算"));
  el("rules38").hidden=!isToday || !number;
  el("extra38").textContent="额外名额 "+bonusSlots+" 项 · 已结算 "+used+" · 本次 "+extraCount;
  el("slots").replaceChildren(...Array.from({length:bonusSlots},(_,i)=>node("i","",i<used?"used":i<used+extraCount?"filled":"")));
  el("base-quota").textContent=isToday ? "基础分每项 +5 · 已结算 "+Math.min(baseSlots,budget.basePaid/basePoints)+"/6。额外分按完成项递补，同批按计划顺序。" : date()<currentDay() ? "历史补记只保存训练数据。" : "训练当天按实际完成情况结算。";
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
    head.append(label,remove);row.append(head,node("small",preview.label(x,true)||"常规记录"));
    const fields=node("div","","metric");
    for(const unit of metricFields(x)){
      const l=node("label"),input=node("input");
      input.dataset.sessionControl="metric-"+unit;
      input.setAttribute("aria-label",x.name+" "+unit);
      bindTrainingInput(input,day,x.id,unit,item.values[unit]);
      l.append(node('span',unit==='kg'&&(bodyweightIds.has(x.id)||x.bodyweight)?'自重 · 加重 kg 选填':unit),input);attachStepper(input,unit);fields.append(l);
    }
    if(!item.sets?.length) row.append(fields);
    if(metricFields(x).includes("次／组")) {
      const button=node("button",item.sets?.length ? "查看 "+item.sets.length+" 组" : "逐组记录","set-entry");
      button.dataset.sets=x.id;
      button.dataset.sessionControl="sets";
      button.disabled=date()>localDate(new Date());
      button.setAttribute("aria-label",x.name+"，"+button.textContent);
      button.onclick=()=>{if(validTrainingInputs(row,true))openSetEditor(x.id);};
      row.append(button);
    }
    rows.append(row);
  }
  list.replaceChildren(rows);
  list.dataset.day=day;
  displayedRows=rowSnapshot(day);
  el("partial-note").hidden=!plan().some(x=>x.sets?.length && !x.done);
  updateSaveAvailability();
  el("duration-label").hidden=!plan().length;
  if(document.activeElement!==el("elapsed")||el("elapsed").dataset.day!==date()){
    const field=el("elapsed");
    field.dataset.day=date();
    attachStepper(field,'总时长');bindTrainingInput(field,day,null,'总时长',state.durations?.[day]);
  }
  list.scrollTop=scrollTop;
  if(focusedExercise && focusedControl){
    const row=list.querySelector('[data-session-exercise="'+CSS.escape(focusedExercise)+'"]');
    row?.querySelector('[data-session-control="'+CSS.escape(focusedControl)+'"]')?.focus({preventScroll:true});
  }
}
const paidTrainingPoints = record => record.paidTotal ?? (record.claimed ? record.total : 0);
const dueTrainingPoints = record => record.total - paidTrainingPoints(record);
const canMarkComplete = item => !countsAsTraining(item) && hasTrainingData(item);
const canCompleteReceipt = record => record.date===currentDay() && record.rewardEligible!==false &&
  record.items.some(canMarkComplete);

// historyCompleted 缺省为未选择，false 表示已选择保持进度，true 表示已补标。
function needsLegacyReview(record,item,today) {
  return record.date<today && !Object.prototype.hasOwnProperty.call(record,"rulesVersion") &&
    item.completed===false && item.historyCompleted===undefined &&
    Array.isArray(item.sets) && item.sets.length>0;
}

// 只更正统计。副本补算仍会读取原动作的 completed，不能改写它或整笔奖励资格。
function correctHistoricalItem(recordId, day, index, exerciseId, choice="manual") {
  return change(()=>{
    const record=state.records.find(r=>r.id===recordId);
    const item=record?.items[index];
    const today=currentDay();
    if(!record || record.date!==day || day>=today || !item ||
       item.id!==exerciseId || !canMarkComplete(item) ||
       (choice!=="manual" && !needsLegacyReview(record,item,today))) return "记录已更新，请重新查看。";
    if(choice==="keep"){
      item.historyCompleted=false;
      return "已保留进度，不再提醒。仍可在明细中补标。";
    }
    item.historyCompleted=true;
    return "已补标完成，训练统计已更新。";
  });
}

const correctionDialog=el("history-correction");
el("correction-cancel").onclick=()=>correctionDialog.close();
function showCorrection(target,onConfirm,keep=false){
  el("correction-heading").textContent=keep ? "全部保持仅进度？" : "补标为已完成？";
  el("correction-target").textContent=target;
  el("correction-note").textContent=keep ? "这些动作不计入训练统计，也不再提醒。以后仍可在明细中补标。" :
    "只更新训练记录和统计，不补发奖励，也不影响副本出战。";
  const confirmButton=el("correction-confirm");
  confirmButton.textContent=keep ? "确认保留" : "确认补标";
  confirmButton.onclick=()=>{
    correctionDialog.close();
    onConfirm();
  };
  correctionDialog.showModal();
}
function askHistoryCorrection(record,index,name,reviewButton){
  const item=record.items[index];
  showCorrection(record.date+" · "+name,async()=>{
    if(reviewButton) return resolveLegacyReview(record,index,"complete",reviewButton);
    await correctHistoricalItem(record.id,record.date,index,item.id);
    if(view==="result" && activeRecord===record.id){
      el("breakdown").children[index]?.querySelector("strong")?.focus();
    }
  });
}

function recordResult(){
  const r=state.records.find(x=>x.id===activeRecord);
  if(!r){openView("history");return;}
  const past=r.date<currentDay();
  const partial=r.items.filter(item=>!countsAsTraining(item)).length;
  const completed=r.items.length-partial;
  el("result-heading").textContent=completed?"训练已保存":"仅保存进度";
  const corrected=r.items.filter(item=>item.historyCompleted===true).length;
  const note=corrected ? (corrected===completed ? "（补标，不计分）" : "（其中 "+corrected+" 项补标，不计分）") : "";
  const summary=el("summary");
  summary.textContent="已完成 "+completed+" 项"+note+(partial?" · "+partial+" 项仅保存进度":"")+(r.minutes?" · "+r.minutes+" 分钟":"");
  summary.prepend(node("time",r.date));
  showTrainingFacts(r);
  document.querySelector(".result-rewards").hidden=!completed;
  el("complete-receipt").hidden=!canCompleteReceipt(r);
  const dest=el("breakdown");dest.replaceChildren();
  for(const [index,item] of r.items.entries()){
    const vals=item.sets?.length ? item.sets.length+" 组" : Object.entries(item.values ?? {}).filter(([,v])=>v!=="" && v!=null).map(([k,v])=>v+" "+k).join(" · ");
    const line=node("div","","line receipt"), info=node("div","","receipt-info"), icon=node("img","","receipt-art");
    const exercise=find(item.id);
    icon.src="assets/exercises/"+exerciseArt(exercise)+".webp";
    icon.alt="";
    icon.width=32;icon.height=32;
    const status=item.historyCompleted ? "已补标完成" : countsAsTraining(item) ? "已完成" : "仅保存进度";
    const split=Number.isSafeInteger(item.base)&&Number.isSafeInteger(item.extra);
    const base=split?item.base:0, points=split?base+item.extra:0;
    const title=node("strong",exercise?.name ?? "训练动作");
    title.tabIndex=-1;
    info.append(title,node("small",[vals,base?"基础 +"+base:status,split&&item.extra?"额外 +"+item.extra:""].filter(Boolean).join(" · ")));
    if(item.sets?.length){
      const details=node("details","","set-receipt"), rows=node("ol");
      rows.append(...item.sets.map(set=>node("li",setLabel(set))));
      details.append(node("summary","逐组明细"),rows);info.append(details);
    }
    if(past && canMarkComplete(item)){
      const button=node("button","补标为已完成","correct-history");
      button.type="button";
      button.setAttribute("aria-label","补标为已完成 · "+title.textContent);
      button.onclick=()=>askHistoryCorrection(r,index,title.textContent);
      info.append(button);
    }
    line.append(icon,info,node("b",!split?"无分项":points?"+"+points+" 分":"未计分",points?"":"receipt-unscored"));dest.append(line);
  }
  const paid=paidTrainingPoints(r), due=dueTrainingPoints(r);
  const pointsText=due ? "待领取" : paid ? "已到账" : "本次获得";
  el("receipt-stamp").hidden=!completed;
  const total=el("total");
  total.replaceChildren(document.createTextNode(pointsText+" "),node("strong",String(due || paid)),document.createTextNode(" 积分"));
  if (due && paid) total.append(node("small","已到账 "+paid+" 积分"));
  el("claim").textContent="领取 "+due+" 积分";
  el("claim").hidden=!due;el("visit").hidden=Boolean(due);
  const balance=el("result-balance");
  balance.hidden=due>0 || !Number.isFinite(r.balanceBeforeClaim);
  balance.textContent=balance.hidden ? "" : "领取时余额 "+r.balanceBeforeClaim+" → "+(r.balanceAfterClaim ?? r.balanceBeforeClaim+paid)+" 积分";
  const daily=el("daily-link");
  const dailyRewardReady=r.claimed && rewardRecords(r.date).length>0 && !state.dailyClaims?.[r.date];
  daily.textContent=dailyRewardReady ? "另领当日首次训练奖励 · 10 积分" : "查看每日任务";
  daily.classList.toggle("primary",dailyRewardReady);
  renderAdventureReceipt(r);
  renderResultTraveler();
}
async function resolveLegacyReview(record,index,choice,button){
  const buttons=()=>el("legacy-items").querySelectorAll(".legacy-complete");
  const position=[...buttons()].indexOf(button);
  await correctHistoricalItem(record.id,record.date,index,record.items[index].id,choice);
  if(view!=="history")return;
  const remaining=buttons();
  (remaining[Math.min(position,remaining.length-1)] ?? el("period")).focus();
}

function legacyGroups(today){
  const groups=new Map();
  for(const record of state.records){
    record.items.forEach((item,index)=>{
      if(!needsLegacyReview(record,item,today))return;
      if(!groups.has(record.date))groups.set(record.date,[]);
      groups.get(record.date).push({record,index,item});
    });
  }
  return groups;
}
function askLegacyDay(day,group,completed){
  const description=day+" · "+group.length+" 项待确认动作";
  showCorrection(description,async()=>{
    await change(()=>{
      // 只处理确认框打开时看到的那一批，跨标签有改动时整批取消。
      const current=legacyGroups(currentDay()).get(day);
      if(current?.length!==group.length || current.some(({record,index,item},i)=>
        record.id!==group[i].record.id || index!==group[i].index || item.id!==group[i].item.id
      ))return "待确认动作已变化，请重新查看。";
      for(const {item} of current)item.historyCompleted=completed;
      return day+" · "+current.length+" 项"+(completed?"已补标完成":"已保留进度");
    });
    if(view==="history")(el("legacy-review").hidden ? el("period") : el("legacy-summary")).focus();
  },!completed);
}
function renderLegacyReview(today){
  const list=el("legacy-items"), groups=legacyGroups(today);
  list.replaceChildren();
  el("legacy-review").hidden=!groups.size;
  if(!groups.size)return;
  let count=0;
  for(const day of [...groups.keys()].sort().reverse()){
    const group=groups.get(day), heading=node("div","","legacy-day"),items=node("ul");
    count+=group.length;
    heading.append(node("h3",day+" · "+group.length+" 项"));
    if(group.length>1){
      const actions=node("div","","legacy-actions");
      for(const complete of [true,false]){
        const button=node("button",complete?"全部确实练过":"全部保持仅进度");
        button.setAttribute("aria-label",button.textContent+" · "+day);
        button.onclick=()=>askLegacyDay(day,group,complete);
        actions.append(button);
      }
      heading.append(actions);
    }
    list.append(heading,items);
    for(const candidate of group)items.append(legacyReviewRow(candidate));
  }
  el("legacy-summary").textContent="旧记录待确认 · "+count+" 项";
}
function legacyReviewRow({record,index,item}){
    const name=find(item.id)?.name ?? "自建动作";
    const row=node("li"),info=node("div"),actions=node("div","","legacy-actions");
    const label=record.date+" · "+name+" · "+item.sets.length+" 组";
    info.append(node("strong",name+" · "+item.sets.length+" 组"));
    const complete=node("button","确实练过","legacy-complete");
    const keep=node("button","保持仅进度");
    complete.setAttribute("aria-label","确实练过 · "+label);
    keep.setAttribute("aria-label","保持仅进度 · "+label);
    complete.onclick=()=>askHistoryCorrection(record,index,name,complete);
    keep.onclick=()=>resolveLegacyReview(record,index,"keep",complete);
    actions.append(complete,keep);
    row.append(info,actions);
    return row;
}

function renderHistory() {
  const period=el("period").value, now=new Date(), start=new Date(now);
  if(period==="本周")start.setDate(now.getDate()-(now.getDay()+6)%7);
  if(period==="本月")start.setDate(1);
  if(period==="今年")start.setMonth(0,1);
  const from=localDate(start), today=localDate(now);
  renderLegacyReview(today);
  // 先反转筛选副本，再稳定排序，同日保持最近保存的在前。
  const rows=state.records.filter(r=>period==="累计"||(r.date>=from&&r.date<=today))
    .reverse().sort((a,b)=>b.date.localeCompare(a.date));
  el("history-range").textContent=period+" · 训练天数";
  el("history-days").textContent=trainingDays(rows).size;
  el("history-plan").textContent=rows.length ? "回到训练计划" : "去训练计划";
  const list=el("records");
  list.replaceChildren();
  if(!rows.length)list.append(node("p","这一页还空着，去写下第一次训练吧。","history-empty"));
  let monthKey="";
  let lastDate="",dayIndex=0;
  for(const r of rows){
    const entry=node("article","","history-entry");
    entry.classList.toggle("history-progress",!r.items.some(countsAsTraining));
    const [year,month,day]=r.date.split("-");
    if(monthKey!==r.date.slice(0,7)){
      monthKey=r.date.slice(0,7);
      list.append(node("h2",year+" 年 "+Number(month)+" 月","history-month"));
    }
    const time=node("time","","history-date");
    time.dateTime=r.date;
    time.append(node("span",month+"."+day),node("small",dayDate(r.date).toLocaleDateString("zh-CN",{weekday:"short"})));
    const info=node("div","","history-body");
    const names=node("p",r.items.map(i=>find(i.id)?.name??"自建动作").join("、"),"history-exercises");
    const metrics=node("p","","history-metrics");
    for(const text of historyMetrics(r.items))metrics.append(node("span",text));
    info.append(names,metrics);
    const button=node("button",r.claimed?"查看结算":"领取奖励","history-action");
    dayIndex=r.date===lastDate ? dayIndex+1 : 1;
    lastDate=r.date;
    button.setAttribute("aria-label",button.textContent+"，"+year+" 年 "+Number(month)+" 月 "+Number(day)+" 日，第 "+dayIndex+" 条，"+names.textContent);
    button.type="button";
    if(!r.claimed){
      const stamp=node("span","领","history-stamp");
      stamp.setAttribute("aria-hidden","true");
      button.prepend(stamp);
    }
    button.onclick=()=>{activeRecord=r.id;openView("result");};
    entry.append(time,info,button);
    list.append(entry);
  }
}
const pageTitles={home:"今日训练",plan:"日期计划",calendar:"签到月历",history:"运动记录",result:"训练结算",
  shop:"积分商城",draw:"补给抽取",traveler:"日光旅人",daily:"每日任务",companion:"伙伴",forge:"旅人强化",adventure:"旅人副本"};
function render(){
  if(recoveryOnly)return;
  document.title="炼途 DayForge 2.0 RC03.8a · "+(pageTitles[view]??pageTitles.home);
  for(const id of ["home","plan","history","result","shop","daily","traveler","companion","calendar","forge","adventure"])el(id).hidden=id!==view;
  el("draw-page").hidden=view!=="draw";
  document.body.dataset.cover=state.notebook?.theme||'B';
  const wallet=el("bookWallet");wallet.textContent='';wallet.append(node('b',String(state.balance)),document.createTextNode('积分'));
  const navParent={draw:"shop",calendar:"home",daily:"home",forge:"traveler",adventure:"traveler",companion:"traveler"};
  document.querySelectorAll("nav button").forEach(b=>{if(b.dataset.book===({plan:"plan",history:"history",result:"history",daily:window.history.state?.fromCamp?"player":"home",calendar:"home"}[view]||"player"))b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});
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
function renderStoredView(){
  try{render();}
  catch(error){
    console.error("存档视图加载失败",error.name);
    recoveryOnly=true;
  }
}
const saveConfirm = el("save-confirm");
let shownSummary = null;
async function saveTraining(choice,previous) {
  const day=previous?.day ?? date();
  if(view!=="plan" || date()!==day || !validTrainingInputs(el("save").closest(".session"))) return;
  let recordId, prompt;
  const saved=await change(()=>{
    if(view!=="plan"||date()!==day)return;
    if(displayedRows!==rowSnapshot(day))staleField();
    if(!validTrainingInputs(el("save").closest(".session"),true))return;
    if(day>currentDay())return "未来的训练计划已保存，完成后再来记录。";
    const entries=plan(day), chosen=entries.filter(item=>item.done || hasTrainingData(item));
    const checked=JSON.stringify([entries,state.durations?.[day]]);
    if(previous && checked!==previous.checked)staleField();
    if(!chosen.length)return;
    const summaries=chosen.filter(item=>!item.done && !item.sets?.length);
    const signature=JSON.stringify(summaries.map(item=>[item.id,item.values]));
    if(summaries.length && (!previous || previous.signature!==signature)){
      prompt={day,signature,checked,count:summaries.length};
      return;
    }
    if(choice==="complete")for(const item of summaries)item.done=true;
    const rewardEligible=day===currentDay(), budget=dailyBudget(day);
    const items=scoreTrainingItems(chosen,budget,rewardEligible);
    const total=items.reduce((sum,x)=>sum+x.base+x.extra,0);
    const r={id:dayforgeId(),rulesVersion:trainingRulesVersion,date:day,minutes:state.durations?.[day]??"",planned:entries.length,items,total,rewardEligible,claimed:total===0};
    if(state.durations)delete state.durations[day];
    state.records.push(r);
    if(state.notebook&&r.date===currentDay())state.notebook.viewIndex=state.records.length-1;
    state.plans[day]=entries.filter(item=>!chosen.includes(item));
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
    const pending=receipt.items.filter(canMarkComplete);
    const budget=dailyBudget(receipt.date);
    const scored=scoreTrainingItems(pending.map(item=>({...item,done:true})),budget,true);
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
const bodyParts=["肩部","背部","胸部","核心","手臂","腿部","全身"];
const filterChoices={env:["全部环境","室内","户外","自重","哑铃","杠铃","器械"],part:["全部部位",...bodyParts,"有氧","自定义"]};
const filterPanel=el("filter-options");
let openFilter=null;
function filterText(value) {return value==="全部环境"?"全部条件":value;}
function setFilter(button,value) {
  button.value=value;
  button.textContent=filterText(value);
  button.setAttribute("aria-label",button.dataset.label+"，"+filterText(value));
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
    const option=node("button",filterText(value));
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
function syncBodyweightOption(){
  const cardio=el("custom").elements.namedItem("kind").value==="有氧";
  el("bodyweight-option").hidden=cardio;
  el("custom-bodyweight").disabled=cardio;
}
el("custom").addEventListener("change",event=>{
  if(event.target.name==="kind")syncBodyweightOption();
});
editor.addEventListener("cancel",event=>{
  if(!partOptions.hidden){event.preventDefault();showEditorParts(false);editorPart.focus();}
});
el("new-exercise").onclick=()=>{
  el("custom").reset();el("custom-name").setCustomValidity("");
  syncBodyweightOption();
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
  const bodyweight=kind==="力量" && el("custom-bodyweight").checked;
  let card;
  const saved=await change(()=>{
    card=catalog().find(x=>sameName(x,name));
    if(card)return "已有同名动作";
    const previous=previousExercises.find(x=>sameName(x,name));
    card={id:previous?.id??dayforgeId(),name,kind,parts:[part],aliases:previous?[previous.name,...previous.aliases]:[],env:["室内","户外"],bonus:previous?.bonus??10};
    if(bodyweight)card.bodyweight=true;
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
el("date").onchange=renderPlan;el("search").oninput=()=>renderCards();
el("period").onchange=renderHistory;document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>openView(b.dataset.view));
if(typeof window!=="undefined"&&window.dfBoot)window.dfBoot.part("dayforge.js");
