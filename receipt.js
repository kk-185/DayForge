// 两个录入入口共用的只读结算规则。入参来自同一份已保存的记录投影。
// 同日按保存顺序，跨日按日期。续记和历史补标不会虚构新的训练日。
function trainingComparison(records, index, x, library) {
  const neutral = text => ({text, score:0});
  if (!x.ok) return neutral('仅暂存，不做比较');
  if (x.summary || !x.sets.length) return neutral(x.summary ? '汇总记录，没有逐组明细' : '已完成，未填写组次');
  const kind = library[x.id]?.[2], body = kind === '自重';
  if (!['重量','自重','助力','负重'].includes(kind)) return neutral('保留原始记录，本次不做比较');
  if (!body && !x.verified) return neutral('器械未确认，保留原始组次');
  let prior = -1, p;
  for (let i=0;i<index;i++) {
    const r=records[i];
    if (r.date>records[index].date || (prior>=0 && r.date<records[prior].date)) continue;
    const candidate=r.items.find(y=>y.ok && y.id===x.id && y.sets.length &&
      (body || (y.verified && y.eq===x.eq)));
    if (candidate) {prior=i;p=candidate}
  }
  if (!p) return neutral(body ? '首次记录' : '这台器械的首次记录');
  const compare=(label,a,b)=>({
    text:label+'，'+(b>a?'多做了 '+(b-a)+' 次（'+a+' → '+b+'）':b===a?'仍是 '+b+' 次':a+' → '+b+' 次'),
    score:b>a?3:1
  });
  const best=(sets,w)=>sets.reduce((reps,s)=>body||s[1]===w?Math.max(reps,s[0]):reps,0);
  if(body) return {...compare('自重',best(p.sets),best(x.sets)),prior};
  if([...x.sets,...p.sets].some(a=>!(a[1]>0)))return {...neutral('重量未记全，查看原始组次'),prior};
  const weights=sets=>[...new Set(sets.map(a=>a[1]))].sort((a,b)=>x.id==='assist'?a-b:b-a);
  const list=weights(x.sets), now=list[0], before=weights(p.sets)[0];
  const changes=[];
  for(const kg of list){
    const previous=best(p.sets,kg);
    if(previous) changes.push(compare((kind==='重量'?'':kind)+kg+' kg',previous,best(x.sets,kg)));
  }
  if(before!==now) changes.push({text:(kind==='助力'?'最少助力':kind==='负重'?'最大负重':'最重一组')+' '+before+' → '+now+' kg',score:1});
  changes.sort((a,b)=>b.score-a.score);
  return {...changes[0],prior,more:changes.slice(1).map(c=>c.text)};
}
function trainingFacts(records,index,library){
  const h=records[index], done=h.items.filter(x=>x.ok);
  const days=new Set(records.filter(r=>r.date<=h.date&&r.items.some(x=>x.ok)).map(r=>r.date)).size;
  const focus=done.filter(x=>x.sets.length).map(x=>({x,...trainingComparison(records,index,x,library)})).sort((a,b)=>b.score-a.score)[0];
  const encouragement=!done.length?'':days===1&&records.slice(0,index).every(r=>r.date!==h.date||!r.items.some(x=>x.ok))?'新的开始。':'每一次训练，都在积累。';
  const siblings=records.flatMap((r,i)=>i!==index&&r.date===h.date&&r.eligible!==false
    ? r.items.filter(x=>x.ok&&!x.corrected&&(i<index||x.base>0||x.extra>0)):[]);
  const already=new Set(siblings.map(x=>x.identity));
  let reason='';
  if(!done.length) reason='仅保存进度，不计入训练天数和积分。';
  else if(!h.total){
    if(h.eligible===false||done.every(x=>x.corrected)) reason='往日补记或补标只更新记录，不补发积分。';
    else if(done.every(x=>x.corrected||already.has(x.identity))) reason='当天已记录过同一动作，这次保留记录，不重复计分。';
    else if(h.maxBase>0&&siblings.reduce((n,x)=>n+(x.base||0),0)>=h.maxBase) reason='当天的训练积分已达上限，这次训练已记下。';
    else reason='本次没有新增积分，训练记录已保留。';
  }
  return {count:done.length,days,focus,encouragement,reason};
}
function showTrainingFacts(r){
  const target=el("receipt-facts");target.replaceChildren();
  if(!window.dayBridge)return;
  const {count,days,focus,encouragement,reason}=window.dayBridge.forResult(r.id);
  if(count){
    const tally=node("p","","fact-tally");
    tally.append("累计训练 ",node("strong",String(days))," 天",node("small",encouragement));
    target.append(tally);
    if(focus){
      const action=find(focus.x.original)?.name||'训练动作';
      target.append(node('span',action,'fact-action'),node("p",focus.text.replace(/(\d+(?:\.\d+)?) (kg|次)/g,'$1\u00a0$2'),focus.score===3?'fact-up':'fact-detail'));
      if(focus.more?.length)target.append(node("small",focus.more[0]));
    }
  }
  if(reason)target.append(node('p',reason,'receipt-explanation'));
}
if(typeof window!=="undefined"&&window.dfBoot)window.dfBoot.part("receipt.js");
