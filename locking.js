"use strict";
// 每个回调必须在拿到锁后同步读取最新存档、校验并一次写回。
// 同一来源固定优先使用 Web Locks。已选中的锁若报错，不能换队列或重放回调。
const lockMessage="未能锁定存档，本次没有保存。请先记下输入，关闭其他炼途页面，在允许本地存储的浏览器中重试。";
function lockError(){return Object.assign(new Error(lockMessage),{code:"SAVE_LOCK"});}
function idbQueue(run,webHeld=false){
  return new Promise((resolve,reject)=>{
    let finished=false,request;
    const fail=()=>{
      if(finished)return;
      finished=true;
      clearTimeout(timer);
      if(webHeld){
        // 尚未进入写回调，外层 Web Lock 仍持有。跨任务读取以接收其他渲染进程的存储事件。
        setTimeout(()=>{try{resolve(run());}catch(error){reject(error);}},0);
      }else reject(lockError());
    };
    const timer=setTimeout(fail,6000);
    try{request=indexedDB.open(key+".lock",1);}
    catch{return fail();}
    request.onerror=request.onblocked=fail;
    request.onupgradeneeded=()=>{
      if(finished)return request.transaction.abort();
      request.result.createObjectStore("writes");
    };
    request.onsuccess=()=>{
      const db=request.result;
      try{
        if(finished)return;
        const tx=db.transaction("writes","readwrite");
        tx.onabort=tx.onerror=fail;
        tx.objectStore("writes").get(key).onsuccess=()=>{
          if(finished)return;
          finished=true;
          clearTimeout(timer);
          try{resolve(run());}catch(error){reject(error);}
        };
      }catch{fail();}
      finally{db.close();}
    };
  });
}
async function serializedSave(run){
  let locks;
  try{locks=navigator.locks;}catch{throw lockError();}
  if(!locks?.request)return idbQueue(run);
  const waiting=new AbortController();
  const timer=setTimeout(()=>waiting.abort(),6000);
  let started=false;
  try{
    return await locks.request(key,{signal:waiting.signal},async()=>{
      if(waiting.signal.aborted)throw lockError();
      started=true;
      // Edge 的两个页面可能已经交接 Web Lock，但后一页仍看到旧的本地存档。
      // 让两条路径共用同一事务队列，释放外锁前再给存储事件一个任务轮次。
      const result=await idbQueue(run,true);
      await new Promise(resolve=>setTimeout(resolve,0));
      return result;
    });
  }catch(error){throw started?error:lockError();}
  finally{clearTimeout(timer);}
}
async function withSaveLock(operation,propagate=false){
  try{
    return await serializedSave(()=>{
      if(recoveryOnly&&!propagate)return false;
      const result=operation();
      if(result!==false)el("save-alert").hidden=true;
      return result;
    });
  }catch(error){
    if(propagate || recoveryOnly){
      if(propagate)throw error;
      return false;
    }
    const alert=el("save-alert");
    alert.textContent=error.code==="SAVE_LOCK"||error.code==="STALE_FIELD"?error.message:
      "保存失败。请先记下输入，检查浏览器存储空间和权限后重新读取。";
    alert.hidden=false;
    return false;
  }
}
function staleField(){
  throw Object.assign(
    new Error("另一页面已修改此项，本次输入没有保存。请记下输入，刷新后核对。"),{code:"STALE_FIELD"});
}

function checkField(current,expected){
  if(String(current??"")!==String(expected??""))staleField();
}
if(typeof window!=="undefined"&&window.dfBoot)window.dfBoot.part("locking.js");
