"use strict";

const {read,loadForDisplay,saveState,initializeStoredView}=(() => {
  const source="DayForge-v2.0-growth01",version=2, previousKey=key+".beforeImport";
  let lastBackup=null, recoveryReason="";
  const dialog=el("backup"), input=el("backup-input"), next=el("backup-next");
  let pending=null, reading=0;

  // 与主存档分开保存封套，导入时不通过字段白名单重建存档。
  function encode(data){
    return JSON.stringify({key:"dayforge.course.v1",version,source,exportedAt:new Date().toISOString(),data});
  }
  const object=x=>x!==null && typeof x==="object" && !Array.isArray(x);
  const text=x=>typeof x==="string" && x.trim().length>0;
  const list=x=>Array.isArray(x) && x.every(text);
  const amount=x=>Number.isSafeInteger(x) && x>=0;
  const metric=x=>(typeof x==="number" || typeof x==="string") && Number.isFinite(Number(x)) && Number(x)>=0;
  const bool=x=>typeof x==="boolean";
  const dateKey=x=>text(x) && /^\d{4}-\d\d-\d\d$/.test(x) && localDate(dayDate(x))===x;
  const optional=(x,test)=>x===undefined || test(x);
  const fields=(x,keys,test)=>keys.every(k=>optional(x[k],test));
  const mapping=(x,test)=>object(x) && Object.entries(x).every(([k,v])=>test(v,k));
  const dated=(x,test)=>mapping(x,(v,k)=>dateKey(k) && test(v));
  function check(valid,part){
    if(!valid)throw new Error(part+"格式不正确，请使用完整的 DayForge 备份。");
  }
  function checkVersion(v,max){
    if(Number.isInteger(v) && v>max)throw new RangeError("备份来自更新版本，请先升级 DayForge。");
    check(amount(v) && v>0,"版本号");
  }
  // 历史数量可以是数字或整数文本。不得把空白、指数、非整数当成有效的逐组次数。
  const count=x=>metric(x) && /^\d+(?:\.0+)?$/.test(String(x)) && Number.isSafeInteger(+x);
  const measurement=x=>x==='' || metric(x) && String(x).trim()!=='';
  function validSets(sets){
    const seen=new Set();
    return Array.isArray(sets) && sets.every(s=>{
      if(!object(s) || !count(s.reps) || +s.reps<1 || !optional(s.weight,measurement))return false;
      if(s.id===undefined)return true;
      if(!text(s.id)||seen.has(s.id))return false;
      seen.add(s.id);return true;
    });
  }
  function validItem(item){
    return object(item) && text(item.id) &&
      fields(item,["done","autoDone","completed","historyCompleted"],bool) &&
      fields(item,["base","extra"],amount) &&
      optional(item.values,values=>mapping(values,(v,k)=>v==='' || (['组','次／组'].includes(k)?count(v):measurement(v)))) &&
      optional(item.sets,validSets);
  }
  function checkAdventure(a){
    check(object(a),"副本");
    if(a.rulesVersion!==undefined)checkVersion(a.rulesVersion,adventureRulesVersion);
    const known=id=>encounters.some(e=>e.id===id);
    check(mapping(a.runs,(run,id)=>known(id) && object(run) && amount(run.hp) &&
      optional(run.maxHp,amount) && optional(run.claimed,bool)) &&
      optional(a.active,id=>known(id) && !!a.runs[id]),"副本进度");
    check(optional(a.pending,days=>dated(days,p=>object(p) && known(p.encounterId) &&
      object(p.power) && amount(p.power.level) && amount(p.power.equipment) &&
      fields(p.power,["cloakBlocks","maxHp"],amount))),"待出战记录");
    check(dated(a.attacks,b=>object(b) && known(b.encounterId) && amount(b.damage) && amount(b.hp) &&
      optional(b.recordIds,list) && optional(b.recordId,text) &&
      fields(b,["maxHp","travelerHp","travelerMaxHp"],amount) && optional(b.backfilled,bool) &&
      optional(b.turns,turns=>Array.isArray(turns) && turns.every(t=>object(t) &&
        ["attack","floor"].includes(t.type) && amount(t.damage) &&
        fields(t,["base","bossHp","travelerHp","setsBonus","weaknessBonus","levelBonus","equipmentBonus","dewBonus"],amount)
      ))),"副本战报");
  }
  // 旧数据允许缺少逐项分数、completed 和 paidTotal，不给历史动作重算奖励。
  // 当前规则校验已生成的分项与日上限，不按数组顺序重跑分配（允许补标和续记）。
  function checkRewards(record,cards,identities,days){
    const paid=paidTrainingPoints(record), current=record.rulesVersion!==undefined;
    check(paid<=record.total && record.claimed===(paid===record.total),"领取标记与已领金额");
    const before=record.balanceBeforeClaim, after=record.balanceAfterClaim;
    if(before!==undefined||after!==undefined)
      check(paid>0 && (after===undefined || after>0),"领取记录与已领金额");
    if(before!==undefined && after!==undefined)
      check(after>before && after-before<=paid,"领取前后余额与已领金额");
    if(current)check(bool(record.rewardEligible),"训练奖励资格");
    if(record.total)check(record.rewardEligible!==false && hasCompletedAction(record),"训练完成状态与奖励资格");
    let sum=0;
    for(const item of record.items){
      if(current){
        check(bool(item.completed) && (item.done===undefined || item.done===item.completed) &&
          amount(item.base) && amount(item.extra),"训练完成状态与分项积分");
      }
      if(item.historyCompleted!==undefined)check(item.completed===false,"补标与原始完成状态");
      const points=(item.base??0)+(item.extra??0);
      if(points)check(item.completed!==false && record.rewardEligible!==false,"未完成动作或无资格动作的积分");
      sum+=points;
      if(!points)continue;
      const identity=identities.get(item.id);
      if(!days.has(record.date))days.set(record.date,{seen:new Map(),base:0,bonus:0});
      const day=days.get(record.date);
      // 只比较有明确分项的记录。无规则版本的旧档不自行重新算分。
      check(!day.seen.has(identity) || (!current && !day.seen.get(identity)),"同日重复计分");
      day.seen.set(identity,current);
      if(!current)continue;
      const card=cards.get(item.id);
      check((item.base===0 || item.base===basePoints) && item.extra<=actionBonus(card),"动作积分上限");
      day.base+=item.base;
      if(item.extra)day.bonus++;
      check(day.base<=basePoints*baseSlots && day.bonus<=bonusSlots,"当日积分名额");
    }
    if(current || record.items.every(i=>i.base!==undefined && i.extra!==undefined))
      check(sum===record.total,"分项积分与总额");
  }
  function validate(data){
    check(object(data) && amount(data.balance) && optional(data.stones,amount),"存档或余额");
    if(data.schemaVersion!==undefined)checkVersion(data.schemaVersion,2);
    if(data.rulesVersion!==undefined)checkVersion(data.rulesVersion,trainingRulesVersion);
    const cards=new Map([...previousExercises,...exercises].map(e=>[e.id,e]));
    check(Array.isArray(data.custom),"自建动作库");
    const customIds=new Set();
    for(const c of data.custom){
      check(object(c) && text(c.id) && !customIds.has(c.id) && text(c.name) &&
        list(c.parts) && c.parts.length && list(c.aliases) && list(c.env) && amount(c.bonus) &&
        optional(c.bodyweight,bool) && (!c.bodyweight || c.kind==="力量"),"自建动作");
      // 旧动作按原名或别名重新自建时沿用 previousExercises 的编号。
      const previous=previousExercises.find(x=>x.id===c.id);
      check(!exercises.some(x=>x.id===c.id) && (!previous || sameName(previous,c.name)),"自建动作编号");
      customIds.add(c.id);
      cards.set(c.id,c);
    }
    // 身份映射基于待校验的档案生成，预览时不借用当前档的自建卡片。
    const identities=new Map();
    for(const [id,card] of cards)identities.set(id,rewardIdentity(id,card));
    const knownItem=i=>validItem(i) && cards.has(i.id);
    check(dated(data.plans,items=>Array.isArray(items) && items.every(i=>knownItem(i) &&
      object(i.values) && bool(i.done))),"训练计划");
    check(Array.isArray(data.records),"训练记录");
    const recordIds=new Set(), rewardDays=new Map(), knownDays=new Set(), possibleFirst=new Set();
    for(const r of data.records){
      check(object(r) && text(r.id) && !recordIds.has(r.id) && dateKey(r.date) &&
        Array.isArray(r.items) && r.items.length>0 && r.items.every(knownItem) &&
        amount(r.total) && bool(r.claimed) && optional(r.rewardEligible,bool) &&
        fields(r,["planned","paidTotal","balanceBeforeClaim","balanceAfterClaim"],amount) &&
        (r.paidTotal??0)<=r.total && optional(r.minutes,metric),"训练明细");
      if(r.rulesVersion!==undefined)checkVersion(r.rulesVersion,trainingRulesVersion);
      checkRewards(r,cards,identities,rewardDays);
      knownDays.add(r.date);
      if(r.rulesVersion===undefined || (r.rewardEligible && hasCompletedAction(r)))possibleFirst.add(r.date);
      recordIds.add(r.id);
    }
    check(fields(data,["reviewDays","plannedDays","checkins","dailyClaims"],days=>dated(days,bool)) &&
      optional(data.durations,days=>dated(days,metric)) && optional(data.activityClaims,days=>dated(days,amount)),"每日记录");
    for(const [day,claimed] of Object.entries(data.dailyClaims||{})){
      if(claimed && knownDays.has(day))check(possibleFirst.has(day),"首次训练奖励与当日记录");
    }
    const t=data.traveler;
    if(t!==undefined)check(object(t) && text(t.name) && text(t.style) && Object.keys(travelerLooks).includes(t.style) &&
      optional(t.lookV1,validLook) && optional(t.equipment,list) && optional(t.levels,levels=>mapping(levels,amount)) &&
      optional(t.breakthrough,n=>amount(n) && n<=travelerBreakthroughs.length),"旅人");
    check(optional(data.inventory,bag=>mapping(bag,amount)) &&
      optional(data.companion,c=>object(c) && amount(c.fed)) &&
      optional(data.recentDraws,draws=>Array.isArray(draws) && draws.every(d=>object(d) &&
        goodsById.has(d.id) && amount(d.qty) && amount(d.time))),"背包或伙伴");
    if(t?.equipment)check(new Set(t.equipment).size===t.equipment.length &&
      t.equipment.every(id=>wearableItems.includes(id) && data.inventory?.[id]>0),"已穿装备与背包库存");
    validateNotebook(data,identities);
    if(data.adventure!==undefined)checkAdventure(data.adventure);
  }
  // 读到损坏的主档时立即切到恢复对话框，异常会中止当前持锁操作。
  // 只有存储明确返回 null 才按首次使用处理。拒绝读取不能当作空档。
  // 仅旧正式来源可以探测 1.0。文件预览、分支别名和其他域不读取真实旧键。
  const onOriginal=location.origin==="https://dayforge-fitness.pages.dev";
  const v1Key="dayforge.course.v1",review=el("v1-review"),confirmV1=el("v1-confirm");
  let shown=null,allowBlank=null,busy=false,completed=false;
  const conflictNote="两份存档分别保留，不会合并。新版记录不会写回 1.0，退回旧站只能看到旧记录。";
  const warnChange="存档已变化，未执行复制。请关闭旧版页面，刷新后重新核对。";
  const unavailable="浏览器无法读取旧档。请允许本站使用本地存储后刷新。";
  function legacyData(data){
    check(object(data)&&(!Object.prototype.hasOwnProperty.call(data,"schemaVersion")||data.schemaVersion===1),"1.0 版本");
    validate(data);
    // 只承接旧站已有的结算事实，不重跑奖励分配，也不把未知器械推断成 A。
    for(const r of data.records){
      for(const x of r.items){
        check(x.done===undefined||x.completed===undefined||x.done===x.completed,"旧档完成标记");
      }
    }
    check(!data.activityClaims||Object.values(data.activityClaims).every(n=>n<=5),"旧档活动奖励");
    check(!Object.prototype.hasOwnProperty.call(data,"legacyCopyV1"),"旧档来源");
    return data;
  }
  function legacyFile(raw){
    const data=legacyData(JSON.parse(raw));
    return {key:v1Key,version:1,source:"DayForge-1.0",exportedAt:new Date().toISOString(),data};
  }
  function onlyBlank(raw){
    if(raw===null)return true;
    try{
      const d=legacyData(JSON.parse(raw));
      return !d.records.length&&!d.custom.length&&!d.balance&&!d.stones&&
        !Object.keys(d.plans).length&&Object.keys(d).every(k=>["records","plans","balance","stones","custom"].includes(k));
    }catch{return false;}
  }
  async function digestV1(raw){
    const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw));
    return Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
  }
  function legacyButton(){
    const button=el("v1-open");
    button.hidden=true;
    if(!onOriginal)return;
    try{button.hidden=localStorage.getItem(v1Key)===null;}
    catch{button.hidden=false;}
  }
  function staleV1(message=warnChange){
    shown=null;
    el("v1-msg").textContent=message;
    confirmV1.hidden=el("v1-export").hidden=el("v1-skip").hidden=true;
    el("v1-later").textContent="关闭";
  }
  function reviewV1(message=""){
    if(!onOriginal||busy||completed)return;
    let raw,current,file;
    try{current=localStorage.getItem(key);raw=localStorage.getItem(v1Key);}
    catch{current=raw=undefined;}
    if(raw!==undefined&&raw!==null){
      try{file=legacyFile(raw);}catch{ /* 只允许原文留底 */ }
    }
    const both=current!==null,available=typeof raw==="string";
    shown={raw,current,file};
    const counts=el("v1-counts");
    counts.hidden=!file;counts.replaceChildren();
    if(file){
      const data=file.data;
      for(const [label,value] of [["旧记录",data.records.length],["训练日",trainingDays(data.records).size],["积分",data.balance]]){
        const cell=node("div");cell.append(node("dt",label),node("dd",String(value)));counts.append(cell);
      }
    }
    el("v1-title").textContent=!available?"核对 1.0 存档":!file?"旧档未通过检查":both?"已保留 1.0 存档":"发现 1.0 存档";
    el("v1-intro").textContent=!available?(raw===null?"此浏览器没有旧档。":unavailable):
      !file?"原文保持不变，无法安全复制。请先下载原文留底，不要清理浏览器数据。":
      both?"本机已有新版存档，不能再次迁移。":"复制记录和余额，保留旧档。已领积分不会重发。";
    const planned=file&&Object.values(file.data.plans).reduce((n,x)=>n+x.length,0);
    el("v1-location").textContent=available?
      (planned&&!both?"旧计划 "+planned+" 项，见「日期计划」。":"")+
      (both?conflictNote:"取消不写入，可从「备份与恢复」重开。"):"";
    el("v1-privacy").hidden=!available;
    confirmV1.hidden=!file||both;confirmV1.disabled=false;
    el("v1-export").hidden=!available;
    el("v1-export").textContent=file?"下载 1.0 备份":"下载旧档原文";
    el("v1-later").textContent=available&&!both?"暂不迁移":"关闭";
    el("v1-skip").hidden=both||!available;
    el("v1-skip").open=false;
    el("v1-msg").textContent=message;
    el("v1-notice").hidden=true;
    if(!review.open)review.showModal();
    review.scrollTop=0;el("v1-title").focus({preventScroll:true});
  }
  function waitForV1(message){
    reviewV1(message);
    throw Object.assign(Error(message||unavailable),{code:"STALE_FIELD",awaitingV1:true});
  }
  function checkFirstWrite(){
    if(!onOriginal||localStorage.getItem(key)!==null)return;
    let raw;
    try{raw=localStorage.getItem(v1Key);}
    catch{waitForV1("");}
    if(raw===allowBlank||onlyBlank(raw))return;
    waitForV1("刚才的操作未保存。请先复制旧档或从空白开始，再重试。");
  }
  function discoverV1(){
    if(!onOriginal||recoveryOnly)return;
    let current,raw;
    const stamp=state.legacyCopyV1;
    try{
      current=localStorage.getItem(key);
      if(current!==null&&!stamp)return;
      raw=localStorage.getItem(v1Key);
    }catch{if(current===null)reviewV1();return;}
    if(current===null){if(!onlyBlank(raw))reviewV1();return;}
    if(typeof stamp==="string"&&raw!==null){
      digestV1(raw).then(x=>{if(x!==stamp)el("v1-notice").hidden=false;}).catch(()=>{});
    }
  }
  const closeReview=()=>{if(!busy&&!(completed&&el("v1-later").disabled))review.close();};
  el("v1-later").onclick=el("v1-close").onclick=closeReview;
  review.oncancel=e=>{if(busy||(completed&&el("v1-later").disabled))e.preventDefault();};
  review.onclose=()=>{
    shown=null;
    if(completed)window.dayBridge.restart();
    else if(dialog.open)refreshSummary();
  };
  el("v1-open").onclick=el("v1-check").onclick=()=>reviewV1();
  el("v1-dismiss").onclick=()=>el("v1-notice").hidden=true;
  el("v1-fresh").onclick=()=>{
    if(!shown||busy||shown.current!==null||typeof shown.raw!=="string")return;
    try{
      if(localStorage.getItem(key)!==null||localStorage.getItem(v1Key)!==shown.raw)return staleV1();
      allowBlank=shown.raw;
      closeReview();
    }catch{staleV1(unavailable);}
  };
  el("v1-export").onclick=()=>{
    if(!shown||busy||typeof shown.raw!=="string")return;
    try{
      if(localStorage.getItem(v1Key)!==shown.raw)return staleV1();
      const valid=!!shown.file;
      const blob=new Blob([valid?JSON.stringify(legacyFile(shown.raw)):shown.raw],{type:valid?"application/json":"text/plain"});
      const link=node("a");link.href=URL.createObjectURL(blob);
      link.download="DayForge-1.0-"+currentDay()+(valid?".json":"-原文.txt");
      review.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      el("v1-msg").textContent="已请求下载，请核对文件。备份含个人训练数据，请妥善保管。";
    }catch{el("v1-msg").textContent="下载失败，原存档未更改。请检查浏览器存储和下载权限。";}
  };
  confirmV1.onclick=async()=>{
    const req=shown;
    if(!onOriginal||busy||completed||!review.open||!req?.file||req.current!==null)return;
    busy=true;confirmV1.disabled=true;
    el("v1-msg").textContent="正在核对旧档…";
    let written=false;
    try{
      const stamp=await digestV1(req.raw);
      const copy=()=>change(current=>{
        if(!review.open||shown!==req||current!==null||localStorage.getItem(v1Key)!==req.raw)return false;
        const data=legacyFile(req.raw).data;
        const replacement=JSON.stringify({...data,schemaVersion:2,legacyCopyV1:stamp});
        validate(JSON.parse(replacement));
        if(localStorage.getItem(key)!==null||localStorage.getItem(v1Key)!==req.raw)return false;
        localStorage.setItem(key,replacement);
        written=true;
        if(localStorage.getItem(key)!==replacement)throw Error("核验失败");
        return true;
      },{replace:true});
      // 旧站同一把锁，新站沿用全局写锁。不支持旧锁时仍需在新档写锁内重读两份原文。
      const ok=navigator.locks?.request?
        await navigator.locks.request(v1Key,{mode:"shared",ifAvailable:true},lock=>lock?copy():"busy"):await copy();
      if(ok==="busy"){el("v1-msg").textContent="旧页正在保存。请先关闭旧页，刷新后重新核对。";return;}
      if(!ok){staleV1(warnChange);return;}
      completed=true;shown=null;
      el("v1-title").textContent="已复制到新版";
      el("v1-intro").textContent=conflictNote;
      el("v1-msg").textContent="";
      if(localStorage.getItem(v1Key)!==req.raw)el("v1-msg").textContent="复制后旧档有新写入，请分别核对。";
      el("v1-location").hidden=el("v1-privacy").hidden=true;
      confirmV1.hidden=el("v1-export").hidden=el("v1-skip").hidden=true;
      const done=el("v1-later");done.textContent="进入训练手记";done.classList.add("primary");
      // 结果页比核对页短，避免快速第二击落到移位后的“进入训练手记”上。
      done.disabled=true;el("v1-title").focus({preventScroll:true});
      review.scrollTop=0;
      setTimeout(()=>{done.disabled=false;},400);
    }catch{
      if(written){
        completed=true;staleV1("已写入但未能核实。请刷新核对两份存档，不要重复迁移。");
      }else if(shown===req){
        el("v1-msg").textContent="无法复制，旧档未更改。请检查存储权限、剩余空间并关闭旧版页面，刷新后重试。";
      }
    }finally{busy=false;confirmV1.disabled=false;}
  };
  window.addEventListener("storage",e=>{
    if(!onOriginal||![v1Key,key,null].includes(e.key))return;
    try{if(e.storageArea!==localStorage)return;}catch{return;}
    if(dialog.open)legacyButton();
    if(review.open&&shown&&(e.key!==key||e.newValue!==shown.current))staleV1();
    if(e.key===v1Key){
      allowBlank=null;
      el("v1-notice").hidden=false;
      if(completed)el("v1-msg").textContent="旧版又写入了记录，两份存档未合并。请关闭旧版页面。";
    }
  });
  function read(){
    try{
      const raw=localStorage.getItem(key);
      const data=raw===null ? blank() : JSON.parse(raw);
      validate(data);
      return data;
    }catch(error){
      recoveryOnly=true;
      recoveryReason=error instanceof RangeError?"存档来自更新版本，请先升级炼途。":
        error instanceof SyntaxError?"存档不是完整的 JSON。":"当前存档未通过完整性检查。";
      offerRecovery();
      throw error;
    }
  }
  function loadForDisplay(){
    try{
      const data=read();
      recoveryOnly=false;
      recoveryReason="";
      return data;
    }catch{return blank();}
  }
  function saveState(){
    if(recoveryOnly)throw Error("当前存档仅可恢复。");
    // 校验实际写入的结构，避免 undefined 被省略或异常数值被序列化成 null。
    try{
      const raw=JSON.stringify(state);
      validate(JSON.parse(raw));
      checkFirstWrite();
      localStorage.setItem(key,raw);
    }catch(error){
      // 手记和原生字段编辑也会直接写入，失败后丢弃未提交的内存余额。
      state=loadForDisplay();
      throw error;
    }
  }
  function initializeStoredView(){
    state=loadForDisplay();
    view=routeFromHash();
    // 首页始终由手记呈现，不在背后再绘制一次已隐藏的旧版首页。
    if(view!=="home")renderStoredView();
    try{lastBackup=localStorage.getItem(previousKey);}catch{ /* 恢复窗口另行提示 */ }
    if(recoveryOnly)offerRecovery();
    else discoverV1();
  }
  function envelope(raw){
    let file;
    try{file=JSON.parse(raw.trim());}
    catch{throw new Error("无法读取 JSON，请检查备份文字是否完整。");}
    check(object(file),"备份");
    if(file.key!=="dayforge.course.v1")throw new Error("存档键名不匹配，请选择 DayForge 导出的备份。");
    checkVersion(file.version,version);
    check(text(file.exportedAt) && Number.isFinite(Date.parse(file.exportedAt)) &&
      new Date(file.exportedAt).toISOString()===file.exportedAt,"导出时间");
    return file;
  }
  // 外部文件、粘贴文字及旧式 data 恢复点始终执行完整校验。
  function decode(raw){
    const file=envelope(raw);
    validate(file.data);
    return file;
  }
  function candidate(raw,restore){
    const file=restore ? envelope(raw) : decode(raw);
    if(restore && Object.prototype.hasOwnProperty.call(file,"raw")){
      check(file.raw===null || typeof file.raw==="string","恢复点");
      let data;
      try{data=file.raw===null ? blank() : JSON.parse(file.raw);}
      catch{throw Error("恢复点不是完整的 JSON，请导入有效备份。");}
      validate(data);
      return {file,replacement:file.raw,issue:""};
    }
    if(restore)validate(file.data);
    // 文件导入只转换校验过的副本，永不写入旧键。
    const migration=!restore&&file.version===1;
    if(onOriginal&&migration){
      if(localStorage.getItem(key)!==null)throw Error("已有新版存档，不能用 1.0 备份重复迁移或覆盖。");
      legacyData(file.data);
    }
    const data=migration?{...file.data,schemaVersion:2}:file.data;
    if(migration)validate(data);
    return {file,replacement:JSON.stringify(data),issue:migration?"原站 v1 将复制为本版格式 v2，原站数据保持不变。":""};
  }

  function status(message="",error=false){
    const note=el("backup-status");
    note.classList.toggle("error",error);
    note.textContent=message;
    if(message)note.scrollIntoView({block:"nearest"});
  }
  function showTime(file){
    const label=file.version===1?"原站 v1":file.source===source?"本地试用 v2.0":file.source==="DayForge-v0.7.1"?"本地试用 v0.7.1":file.source==="DayForge-v0.7"?"本地试用 v0.7":"试用版 v2（未标注具体版本）";
    return label+" · "+new Date(file.exportedAt).toLocaleString("zh-CN",{hour12:false});
  }
  function stats(data){
    return [data.records.length+" 条",trainingDays(data.records).size+" 天",amount(data.balance)?data.balance+" 分":"无法读取",data.traveler?.name??"未创建"];
  }
  function describe(raw){
    try{return stats(raw===null ? blank() : JSON.parse(raw));}
    catch{return Array(4).fill("无法读取");}
  }
  function refreshSummary(){
    let raw,previous;
    try{raw=localStorage.getItem(key);previous=localStorage.getItem(previousKey);}
    catch{recoveryOnly=true;}
    legacyButton();
    const blocked=raw===undefined || previous===undefined;
    el("backup-summary").textContent=blocked
      ? "浏览器不允许访问本地存储，无法保存、导入或恢复。请允许此站点使用本地存储后刷新页面。"
      : recoveryOnly
        ? (recoveryReason || "当前存档无法正常打开。")+"已暂停普通保存。请先下载原文留底，再导入有效备份或恢复上次存档。"
        : describe(raw).join(" · ");
    el("backup-close").hidden=recoveryOnly;
    el("backup-download").textContent=recoveryOnly?"下载原文":"下载文件";
    el("backup-copy").disabled=recoveryOnly;
    el("backup-download").disabled=raw===undefined || (recoveryOnly && raw===null);
    input.disabled=el("backup-select").disabled=blocked;
    el("backup-preview").disabled=blocked || !input.value.trim();
    el("backup-previous").hidden=!previous;
    if(previous){
      try{el("backup-time").textContent=showTime(envelope(previous));}
      catch{el("backup-time").textContent="无法读取上次备份。";}
    }
  }
  function start(){
    pending=null;
    reading++;
    status();
    el("backup-start").hidden=false;
    el("backup-review").hidden=true;
    el("backup-title").textContent="存档备份与恢复";
    el("backup-manual").hidden=true;
    el("backup-output").value="";
    refreshSummary();
    dialog.scrollTop=0;
  }
  document.querySelectorAll(".backup-open").forEach(button=>button.onclick=()=>{
    start();
    dialog.showModal();
    el("backup-title").focus();
  });
  el("backup-close").onclick=()=>dialog.close();
  dialog.oncancel=event=>{if(recoveryOnly)event.preventDefault();};
  dialog.onclose=()=>{
    reading++;
    pending=null;
    input.value=el("backup-output").value="";
    el("backup-preview").disabled=true;
  };
  el("backup-download").onclick=()=>{
    let value;
    try{value=recoveryOnly ? localStorage.getItem(key) : encode(read());}
    catch{refreshSummary();return;}
    if(value===null){refreshSummary();return;}
    const blob=new Blob([value],{type:recoveryOnly?"text/plain":"application/json"});
    const link=node("a");
    link.href=URL.createObjectURL(blob);
    const time=new Date().toTimeString().slice(0,8).replace(/:/g,"");
    link.download="DayForge-2.0-RC03.8b-候选-"+currentDay()+"-"+time+(recoveryOnly?"-原文.txt":".json");
    dialog.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    status(recoveryOnly?"原文仅供排查，请妥善保存。":"已请求下载。若浏览器不支持，请复制备份文字。");
  };
  el("backup-copy").onclick=async()=>{
    let raw;
    try{raw=encode(read());}catch{return;}
    const token=++reading;
    try{
      await navigator.clipboard.writeText(raw);
      if(token===reading)status("备份文字已复制，请保存到安全的位置。");
    }catch{
      if(token!==reading)return;
      const output=el("backup-output");
      el("backup-manual").hidden=false;
      output.value=raw;
      output.focus();
      output.select();
      status("浏览器未允许自动复制，请手动复制上方文字。");
    }
  };

  function preview(raw,restore=false){
    reading++;
    status();
    try{
      const {file,replacement,issue}=candidate(raw,restore);
      const original=localStorage.getItem(key);
      const before=describe(original), after=describe(replacement);
      const previous=localStorage.getItem(previousKey);
      const oldFile=onOriginal&&!restore&&file.version===1;
      const v1Before=oldFile?localStorage.getItem(v1Key):null;
      if(oldFile&&v1Before!==null&&comparable(v1Before)!==JSON.stringify(file.data))
        throw Error("此 1.0 备份与本机旧档不同，请先核对本机旧档，未写入。");
      pending={original,previous,replacement,issue,oldFile,v1Before};
      el("backup-compare").replaceChildren(...["记录条数","训练天数","积分余额","旅人名字"].map((label,i)=>{
        const row=node("tr");
        row.append(node("th",label),node("td",before[i]),node("td",after[i]));
        return row;
      }));
      el("backup-source").textContent=(restore?"自动备份 · ":"来源 · ")+showTime(file);
      el("backup-warning").textContent=issue+"导入会替换全部存档，两个存档不会合并。请核对后继续。";
      el("backup-title").textContent=restore?"恢复预览":"导入预览";
      el("backup-start").hidden=true;
      el("backup-review").hidden=false;
      next.classList.remove("final");
      next.textContent=restore?"继续恢复":"继续导入";
      dialog.scrollTop=0;
      el("backup-cancel").focus();
    }catch(error){status(error.message,true);}
  }
  input.oninput=()=>{
    reading++;
    status();
    el("backup-preview").disabled=!input.value.trim();
  };
  el("backup-preview").onclick=()=>preview(input.value);
  el("backup-restore").onclick=()=>{
    try{preview(localStorage.getItem(previousKey),true);}catch{refreshSummary();}
  };
  el("backup-select").onclick=()=>el("backup-file").click();
  el("backup-file").onchange=async event=>{
    const file=event.target.files[0];
    if(!file)return;
    event.target.value="";
    const token=++reading;
    try{
      const raw=await file.text();
      if(token===reading)preview(raw);
    }catch{if(token===reading)status("无法读取文件，请改用备份文字。",true);}
  };
  el("backup-cancel").onclick=()=>{
    start();
    el("backup-select").focus({preventScroll:true});
  };

  function comparable(raw){
    try{return JSON.stringify(raw===null ? blank() : JSON.parse(raw));}
    catch{return raw;}
  }
  // 只在 change 的锁内调用。恢复点保留原始字符串，包括空白、坏 JSON 和缺失键。
  function commit(current,request){
    const {original,previous,replacement}=request;
    if(request.oldFile&&(current!==null||localStorage.getItem(v1Key)!==request.v1Before))
      throw Error(warnChange);
    if(current!==original || localStorage.getItem(previousKey)!==previous)
      throw new Error("存档已在其他页面变化，请重新预览后再导入。");
    if(comparable(replacement)===comparable(current))throw new Error("与当前存档完全相同，无需导入。原有自动备份已保留。");
    localStorage.setItem(previousKey,JSON.stringify({key:"dayforge.course.v1",version,source,exportedAt:new Date().toISOString(),raw:current}));
    try{
      if(replacement===null)localStorage.removeItem(key);
      else localStorage.setItem(key,replacement);
    }catch(error){
      if(previous===null)localStorage.removeItem(previousKey);
      else localStorage.setItem(previousKey,previous);
      throw error;
    }
  }
  function resetViews(){
    clearTrainingInputs();
    resetTravelerDraft();
    revealed=null;
    replayBattleDay="";
    for(const modal of document.querySelectorAll("dialog[open]")){
      if(modal!==dialog)modal.close();
    }
    if(view==="plan")el("elapsed").blur();
    if(view==="result" && !state.records.some(r=>r.id===activeRecord)){
      view="history";
      window.history.replaceState(null,"","#history");
    }
  }
  next.onclick=async()=>{
    if(!pending)return;
    if(!next.classList.contains("final")){
      el("backup-title").textContent=pending.oldFile?"确认复制 1.0 备份？":"确认覆盖本地 2.0 RC03.8b 存档？";
      el("backup-warning").textContent=pending.issue+"覆盖前会自动备份当前存档。本浏览器仅保留最近一次覆盖前的备份。";
      next.classList.add("final");
      if(pending.oldFile)el("backup-warning").textContent=conflictNote;
      next.textContent=pending.oldFile?"确认复制":"确认覆盖";
      el("backup-cancel").focus();
      return;
    }
    const request=pending;
    next.disabled=true;
    try{
      const committed=await change(current=>{
        if(pending!==request || !dialog.open)return false;
        commit(current,request);
        return true;
      },{replace:true});
      if(!committed)return;
    }catch(error){
      start();
      status(error.name==="Error" ? error.message : "导入失败，当前存档未更改。请检查浏览器存储权限和剩余空间。",true);
      return;
    }finally{next.disabled=false;}
    if(pending!==request)return;
    try{lastBackup=localStorage.getItem(previousKey);}catch{lastBackup=null;}
    state=loadForDisplay();
    resetViews();
    renderStoredView();
    if(recoveryOnly){
      start();
      status("已原样恢复。当前存档无法打开，可再次恢复到覆盖前。",true);
      return;
    }
    dialog.close();
    notify("已导入。仅保留上一次恢复点，建议下载备份留底。");
  };

  function offerRecovery(){
    if(!dialog.open){
      start();
      dialog.showModal();
    }
    refreshSummary();
  }
  window.addEventListener("storage",event=>{
    // 恢复点先于主存档写入。在主存档提交后才清空旧视图的临时编辑状态。
    if(event.key!==key && event.key!==null)return;
    try{if(event.storageArea!==localStorage)return;}catch{offerRecovery();return;}
    state=loadForDisplay();
    let latest;
    try{latest=localStorage.getItem(previousKey);}catch{offerRecovery();return;}
    if(latest!==lastBackup || event.key===null)resetViews();
    lastBackup=latest;
    renderStoredView();
    if(recoveryOnly)offerRecovery();
    if(dialog.open && !pending)refreshSummary();
  });
  return {read,loadForDisplay,saveState,initializeStoredView};
})();
if(typeof window!=="undefined"&&window.dfBoot)window.dfBoot.part("backup.js");
