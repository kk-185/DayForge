"use strict";

const setDialog=el("set-dialog");
let setSession=null;
for(const [id,unit] of [['set-reps','次数'],['set-weight','kg']]){
  const input=el(id);
  input.type='text';input.placeholder='未填';attachStepper(input,unit);
  input.oninput=()=>metricValue(input,unit);
}

function setLabel(set) {
  return set.reps+" 次"+(set.weight==null||set.weight==="" ? "" : " · "+set.weight+" kg");
}

function sessionEntry(session) {
  return state.plans[session.day]?.find(item=>item.id===session.exercise);
}

function setPosition(sets,source) {
  if(!source)return -1;
  if(source.id!==undefined)return sets.findIndex(set=>set.id===source.id);
  return source.snapshot===JSON.stringify(sets)?source.row:-1;
}
function showSetRows() {
  const entry=sessionEntry(setSession);
  if(!entry){setDialog.close();notify("训练清单已更新");return;}
  const sets=entry.sets || [];
  const snapshot=sets.some(s=>s.id===undefined)?JSON.stringify(sets):'';
  el("set-list").replaceChildren(...sets.map((set,index)=>{
    const original=set.id!==undefined?set:{...set,row:index,snapshot};
    const row=node("li");
    row.append(node("span","第 "+(index+1)+" 组"),node("strong",setLabel(set)));
    const edit=node("button","修改");
    edit.setAttribute("aria-label","修改第 "+(index+1)+" 组");
    edit.onclick=()=>{setSession.editing={...original};fillSetForm();el("set-reps").focus();};
    const remove=node("button","撤销");
    remove.setAttribute("aria-label","撤销第 "+(index+1)+" 组");
    remove.onclick=()=>writeSet("remove",original);
    row.append(edit,remove);return row;
  }));
  const index=setPosition(sets,setSession.editing);
  if(index<0)setSession.editing=null;
  el("set-next").textContent=index<0 ? "第 "+(sets.length+1)+" 组" : "修改第 "+(index+1)+" 组";
  el("set-submit").textContent=index<0 ? "记下这组" : "保存修改";
  el("set-back").textContent=index<0 ? "返回训练" : "取消修改";
}

function fillSetForm() {
  showSetRows();
  if(!setSession)return;
  const entry=sessionEntry(setSession);
  if(!entry)return;
  const source=setSession.editing || entry.sets?.slice(-1)[0];
  el("set-reps").value=source?.reps ?? entry.values["次／组"] ?? "";
  el("set-weight").value=source?.weight ?? entry.values.kg ?? "";
  el("set-reps").dataset.saved=source?.reps??entry.values["次／组"]??"";
  el("set-weight").dataset.saved=source?.weight??entry.values.kg??"";
  metricValue(el("set-reps"),"次数");
  metricValue(el("set-weight"),"kg");
}

function openSetEditor(id) {
  setSession={exercise:id,day:date(),editing:null};
  const entry=sessionEntry(setSession);
  el("set-heading").textContent=find(id).name;
  const hasSummary=hasSummaryValues(entry);
  el("set-note").textContent=!entry.sets?.length && hasSummary ? "记下第一组后，本次结算会采用逐组明细。" : "";
  fillSetForm();
  setDialog.showModal();
}

async function writeSet(action,previous) {
  const session=setSession;
  if(!session || session.busy)return;
  const reps=metricValue(el("set-reps"),"次数"), weight=metricValue(el("set-weight"),"kg");
  if(action!=="remove"&&!el("set-form").reportValidity())return;
  session.busy=true;
  let feedback="";
  const saved=await change(()=>{
    const entry=sessionEntry(session);
    if(!entry || session.day>currentDay())return;
    const sets=entry.sets ||= [];
    if(previous){
      const index=setPosition(sets,previous);
      if(index<0 || sets[index].reps!==previous.reps || sets[index].weight!==previous.weight){
        feedback="这一组已在其他页面更新，请核对明细。";return;
      }
      if(action==="remove"){
        sets.splice(index,1);
        const undoCompletion = !sets.length && entry.autoDone;
        if (undoCompletion) {
          entry.done = false;
          delete entry.autoDone;
        }
        feedback=undoCompletion ? "已撤销最后一组和自动勾选。" : "已撤销第 "+(index+1)+" 组";
      }else{
        sets[index]={...sets[index],id:previous.id??dayforgeId(),reps,weight};
        feedback="已保存第 "+(index+1)+" 组";
      }
    }else{
      const autoComplete = !sets.length && !entry.done;
      sets.push({id:dayforgeId(),reps,weight});
      if (autoComplete) {
        entry.done = true;
        entry.autoDone = true;
      }
      feedback=autoComplete ? "已记第 1 组，并标为完成。" : "已记 "+sets.length+" 组，下一组沿用本组数据。";
    }
  });
  session.busy=false;
  if(setSession!==session || !setDialog.open)return;
  session.editing=null;fillSetForm();
  el("set-note").textContent=saved ? feedback : "保存失败，请重试。";
}

el("set-form").onsubmit=event=>{
  event.preventDefault();
  writeSet("save",setSession.editing);
};
el("set-close").onclick=()=>setDialog.close();
el("set-back").onclick=()=>{
  if(setSession.editing){setSession.editing=null;fillSetForm();return;}
  setDialog.close();
};
setDialog.addEventListener("close",()=>{
  const session=setSession;
  setSession=null;
  if(view==="plan" && session)el("list").querySelector('[data-sets="'+CSS.escape(session.exercise)+'"]')?.focus({preventScroll:true});
});
if(typeof window!=="undefined"&&window.dfBoot)window.dfBoot.part("sets.js");
