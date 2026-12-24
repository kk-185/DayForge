"use strict";

(() => {
  const source="DayForge-v2.0-growth01",version=2, previousKey=key+".beforeImport";
  let lastBackup=localStorage.getItem(previousKey);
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
  function validItem(item){
    return object(item) && text(item.id) &&
      fields(item,["done","autoDone","completed","historyCompleted"],bool) &&
      fields(item,["base","extra"],amount) &&
      optional(item.values,values=>mapping(values,metric)) &&
      optional(item.sets,sets=>Array.isArray(sets) && sets.every(s=>object(s) &&
        optional(s.id,text) && metric(s.reps) && optional(s.weight,metric)));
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
  function validate(data){
    check(object(data) && amount(data.balance) && optional(data.stones,amount),"存档或余额");
    if(data.schemaVersion!==undefined)checkVersion(data.schemaVersion,2);
    if(data.rulesVersion!==undefined)checkVersion(data.rulesVersion,trainingRulesVersion);
    const catalogIds=new Set([...exercises,...previousExercises].map(e=>e.id));
    check(Array.isArray(data.custom),"自建动作库");
    const customIds=new Set();
    for(const c of data.custom){
      check(object(c) && text(c.id) && !customIds.has(c.id) && text(c.name) &&
        list(c.parts) && c.parts.length && list(c.aliases) && list(c.env) && amount(c.bonus) &&
        optional(c.bodyweight,bool) && (!c.bodyweight || c.kind==="力量"),"自建动作");
      customIds.add(c.id);
    }
    const knownItem=i=>validItem(i) && (catalogIds.has(i.id) || customIds.has(i.id));
    check(dated(data.plans,items=>Array.isArray(items) && items.every(i=>knownItem(i) &&
      object(i.values) && bool(i.done))),"训练计划");
    check(Array.isArray(data.records),"训练记录");
    const recordIds=new Set();
    for(const r of data.records){
      check(object(r) && text(r.id) && !recordIds.has(r.id) && dateKey(r.date) &&
        Array.isArray(r.items) && r.items.length>0 && r.items.every(knownItem) &&
        amount(r.total) && bool(r.claimed) && optional(r.rewardEligible,bool) &&
        fields(r,["planned","paidTotal","balanceBeforeClaim","balanceAfterClaim"],amount) &&
        (r.paidTotal??0)<=r.total && optional(r.minutes,metric),"训练明细");
      if(r.rulesVersion!==undefined)checkVersion(r.rulesVersion,trainingRulesVersion);
      recordIds.add(r.id);
    }
    check(fields(data,["reviewDays","plannedDays","checkins","dailyClaims"],days=>dated(days,bool)) &&
      optional(data.durations,days=>dated(days,metric)) && optional(data.activityClaims,days=>dated(days,amount)),"每日记录");
    const t=data.traveler;
    if(t!==undefined)check(object(t) && text(t.name) && text(t.style) && Object.keys(travelerLooks).includes(t.style) &&
      optional(t.equipment,list) && optional(t.levels,levels=>mapping(levels,amount)) &&
      optional(t.breakthrough,n=>amount(n) && n<=travelerBreakthroughs.length),"旅人");
    check(optional(data.inventory,bag=>mapping(bag,amount)) &&
      optional(data.companion,c=>object(c) && amount(c.fed)) &&
      optional(data.recentDraws,draws=>Array.isArray(draws) && draws.every(d=>object(d) &&
        goodsById.has(d.id) && amount(d.qty) && amount(d.time))),"背包或伙伴");
    validateNotebook(data);
    if(data.adventure!==undefined)checkAdventure(data.adventure);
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
    if(restore && Object.hasOwn(file,"raw")){
      check(file.raw===null || typeof file.raw==="string","恢复点");
      let issue="";
      try{validate(file.raw===null ? blank() : JSON.parse(file.raw));}
      catch(error){
        if(error instanceof RangeError)throw error;
        issue="恢复点格式较旧或有异常，仍可原样恢复，但可能无法正常打开。";
      }
      return {file,replacement:file.raw,issue};
    }
    if(restore)validate(file.data);
    // 只转换已校验的副本，保留未知字段。旧站主键永远不读写。
    const migration=!restore&&file.version===1;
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
    const label=file.version===1?"原站 v1":file.source===source?"本地试用 v2.0-growth01":file.source==="DayForge-v0.7.1"?"本地试用 v0.7.1":file.source==="DayForge-v0.7"?"本地试用 v0.7":"试用版 v2（未标注具体版本）";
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
    el("backup-summary").textContent=recoveryOnly
      ? "当前存档无法正常打开，已暂停普通保存。请先下载原文留底，再导入有效备份或恢复上次存档。"
      : describe(localStorage.getItem(key)).join(" · ");
    el("backup-close").hidden=recoveryOnly;
    el("backup-download").textContent=recoveryOnly?"下载原文":"下载文件";
    el("backup-copy").disabled=recoveryOnly;
    const previous=localStorage.getItem(previousKey);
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
    const value=recoveryOnly ? localStorage.getItem(key) : encode(read());
    const blob=new Blob([value],{type:recoveryOnly?"text/plain":"application/json"});
    const link=node("a");
    link.href=URL.createObjectURL(blob);
    const time=new Date().toTimeString().slice(0,8).replaceAll(":","");
    link.download="DayForge-2.0-Growth01-候选-"+currentDay()+"-"+time+(recoveryOnly?"-原文.txt":".json");
    dialog.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    status(recoveryOnly?"原文仅供排查，请妥善保存。":"已请求下载。若浏览器不支持，请复制备份文字。");
  };
  el("backup-copy").onclick=async()=>{
    const raw=encode(read()), token=++reading;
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
      pending={original,previous,replacement,issue};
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
  el("backup-restore").onclick=()=>preview(localStorage.getItem(previousKey),true);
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
      el("backup-title").textContent="确认覆盖本地 v2.0-growth01 存档？";
      el("backup-warning").textContent=pending.issue+"覆盖前会自动备份当前存档。本浏览器仅保留最近一次覆盖前的备份。";
      next.classList.add("final");
      next.textContent="确认覆盖";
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
    lastBackup=localStorage.getItem(previousKey);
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
  if(recoveryOnly)offerRecovery();
  window.addEventListener("storage",event=>{
    // 恢复点先于主存档写入。在主存档提交后才清空旧视图的临时编辑状态。
    if(event.storageArea!==localStorage || (event.key!==key && event.key!==null))return;
    state=loadForDisplay();
    const latest=localStorage.getItem(previousKey);
    if(latest!==lastBackup || event.key===null)resetViews();
    lastBackup=latest;
    renderStoredView();
    if(recoveryOnly)offerRecovery();
    if(dialog.open && !pending)refreshSummary();
  });
})();

