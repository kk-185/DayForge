"use strict";

const goods = [
  {id:"stone", name:"强化石", category:"养成材料", price:10, detail:"一簇琥珀色的基础强化矿石。"},
  {id:"rune", name:"突破符石", category:"养成材料", price:30, detail:"刻有旅人印记的进阶材料。"},
  {id:"dew", name:"晨露精华", category:"养成材料", price:18, detail:"封存在玻璃瓶中的金色晨露。"},
  {id:"seed", name:"伙伴口粮", category:"养成材料", price:12, detail:"为同行伙伴准备的一袋谷物。"},
  {id:"wrap", name:"训练护腕", category:"旅人装备", price:25, detail:"一对缝有蜡线的皮革护腕。"},
  {id:"cloak", name:"林地短斗篷", category:"旅人装备", price:60, detail:"黄铜环扣系住的苔绿色斗篷。"},
  {id:"compass", name:"寻路罗盘", category:"纪念收藏", price:35, detail:"旅人随身携带的黄铜指北针。"},
  {id:"medal", name:"日光勋章", category:"纪念收藏", price:50, detail:"系着墨绿绶带的太阳纹纪念章。"}
];
const goodsById = new Map(goods.map(item=>[item.id,item]));
const pool = [
  {id:"stone",qty:1,chance:45}, {id:"seed",qty:1,chance:25},
  {id:"dew",qty:1,chance:15}, {id:"stone",qty:3,chance:10},
  {id:"rune",qty:2,chance:5}
];
const drawCost=15;
let category="全部", pendingOrder=null, revealed=null;
function art(id) {
  const img=node("img");
  img.src="assets/market/"+id+".webp";
  img.alt="";
  img.decoding="async";
  return img;
}
function owned(id) {
  return id==="stone" ? state.stones??0 : state.inventory?.[id]??0;
}
function putInBag(id,qty) {
  if(id==="stone")state.stones=owned(id)+qty;
  else (state.inventory ||= {})[id]=owned(id)+qty;
}
function uniqueItem(item) {return item.category!=="养成材料";}
function renderShop() {
  el("wallet").textContent=state.balance+" 分";
  if(!el("shop-filters").childElementCount){
    for(const c of ["全部","养成材料","旅人装备","纪念收藏"]){
      const b=node("button",c);
      b.onclick=()=>{category=c;renderShop();};
      el("shop-filters").append(b);
    }
  }
  for(const b of el("shop-filters").children)b.setAttribute("aria-pressed",b.textContent===category);
  const shelf=goods.filter(x=>category==="全部"||x.category===category);
  el("stock-count").textContent=shelf.length+" 件商品";
  el("stock-list").replaceChildren(...shelf.map(item=>{
    const b=node("button","","stock-item");
    b.dataset.item=item.id;
    b.setAttribute("aria-label","查看"+item.name+"，"+item.price+"积分");
    const photo=node("div","","stock-art");photo.append(art(item.id));
    const body=node("div","","stock-body");
    body.append(node("small",item.category),node("strong",item.name));
    const foot=node("div","","stock-foot");
    foot.append(node("b",item.price+" 积分"),node("span",uniqueItem(item)&&owned(item.id)?"已收藏":"持有 "+owned(item.id)));
    b.append(photo,body,foot);
    b.onclick=()=>order(item);
    return b;
  }));
  const held=goods.filter(x=>owned(x.id)>0);
  el("bag-list").replaceChildren(...held.map(item=>{
    const row=node("div","","bag-row");
    row.append(art(item.id),node("span",item.name),node("b","× "+owned(item.id)));
    return row;
  }));
  if(!held.length)el("bag-list").append(node("p","背包是空的。完成训练领取积分后，就能兑换第一件物品。"));
}
function renderDraw() {
  el("draw-balance").textContent=state.balance+" 分";
  el("draw").disabled=state.balance<drawCost;
  el("draw-shortfall").textContent=state.balance<drawCost?"还差 "+(drawCost-state.balance)+" 积分":"";
  el("draw-art").src="assets/market/"+(revealed?.id??"chest")+".webp";
  el("draw-title").textContent=revealed?"抽得"+goodsById.get(revealed.id).name+" × "+revealed.qty:"日光补给箱";
  el("draw-meta").textContent=revealed?"已存入背包，目前持有 "+owned(revealed.id)+" 件。":"每次抽取一份材料，直接存入背包。";
  el("prize-list").replaceChildren(...pool.map(prize=>{
    const row=node("div","","prize-row");
    row.append(art(prize.id),node("span",goodsById.get(prize.id).name+" × "+prize.qty),node("b",prize.chance+"%"));
    return row;
  }));
  const recent=state.recentDraws??[];
  el("draw-log").replaceChildren(...recent.map(entry=>{
    const row=node("div","","draw-entry");
    row.append(node("span",goodsById.get(entry.id).name+" × "+entry.qty),node("small",new Date(entry.time).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})));
    return row;
  }));
  if(!recent.length)el("draw-log").append(node("p","抽取后，可在这里查看最近 5 次结果。"));
}
function order(item) {
  const isDraw=!item;
  pendingOrder=isDraw?"draw":item.id;
  const price=isDraw?drawCost:item.price;
  const alreadyOwned=item&&uniqueItem(item)&&owned(item.id)>0;
  el("order-art").src="assets/market/"+(isDraw?"chest":item.id)+".webp";
  el("order-title").textContent=isDraw?"打开日光补给箱":item.name;
  const description=isDraw?"随机获得本页奖池中的一份材料。":item.detail;
  el("order-cost").textContent=description+" 本次消耗 "+price+" 积分，当前余额 "+state.balance+" 积分。";
  el("confirm").textContent=alreadyOwned?"已收藏":state.balance<price?"还差 "+(price-state.balance)+" 积分":isDraw?"确认抽取":"确认兑换";
  el("confirm").disabled=alreadyOwned||state.balance<price;
  el("order").showModal();
}
function rollPrize() {
  const roll=Math.random()*100;
  let end=0;
  return pool.find(p=>{end+=p.chance;return roll<end;});
}
el("draw").onclick=()=>order(null);
el("cancel").onclick=()=>el("order").close();
el("confirm").onclick=()=>{
  const id=pendingOrder;
  if(!id)return;
  pendingOrder=null;
  el("order").close();
  change(()=>{
    const isDraw=id==="draw";
    const item=goodsById.get(id);
    const cost=isDraw?drawCost:item.price;
    if(!isDraw&&uniqueItem(item)&&owned(id)>0)return "这件藏品已在背包中";
    if(state.balance<cost)return "积分不足，余额已更新";
    const reward=isDraw?rollPrize():{id,qty:1};
    state.balance-=cost;
    putInBag(reward.id,reward.qty);
    if(isDraw){
      revealed={id:reward.id,qty:reward.qty};
      state.recentDraws=[{...revealed,time:Date.now()},...(state.recentDraws??[])].slice(0,5);
    }else{
      el("shop-status").textContent=item.name+" × 1 已存入背包。";
    }
    return isDraw?"抽得"+goodsById.get(reward.id).name+" × "+reward.qty:item.name+"已兑换";
  });
};
render();
