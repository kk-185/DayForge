"use strict";

const companionStages = [
  {fed:0, name:"待招募", description:"用 1 份伙伴口粮，邀请松尾狐加入营地。"},
  {fed:1, name:"初识", description:"松尾狐在营地安下了家，开始熟悉你的脚步声。"},
  {fed:3, name:"亲近", description:"松尾狐听见你回来，会跑到营地入口迎接。"},
  {fed:6, name:"默契", description:"松尾狐已经习惯陪你出发，会在收拾好装备后等你。"}
];
const companionFinalStage = companionStages.slice(-1)[0];

function renderCompanion() {
  const fed = state.companion?.fed ?? 0;
  const stock = owned("seed");
  const upcoming = companionStages.findIndex(stage => stage.fed > fed);
  const next = companionStages[upcoming];
  const stage = next ? companionStages[upcoming - 1] : companionFinalStage;
  const feed = el("companion-feed");

  el("companion").dataset.growth = stage.fed;
  el("companion-stage").textContent = stage.name;
  el("companion-description").textContent = stage.description;
  el("companion-stock").textContent = "伙伴口粮 × " + stock;
  const progress = el("companion-progress");
  progress.max = companionFinalStage.fed;
  progress.value = fed;
  el("companion-count").textContent = fed + " / " + companionFinalStage.fed;
  el("companion-next").textContent = next
    ? "再用 " + (next.fed - fed) + " 份口粮，达到「" + next.name + "」。"
    : "已达到最高阶段。余下的口粮留在背包。";
  feed.textContent = !next ? "成长已满" : fed ? "喂养 · 1 份口粮" : "招募 · 1 份口粮";
  feed.disabled = !next || stock < 1;
  el("companion-kit").hidden = !next || stock > 0;
}

el("companion-feed").onclick = () => {
  const previous = state.companion?.fed ?? 0;
  change(() => {
    const fed = state.companion?.fed ?? 0;
    if (fed >= companionFinalStage.fed) return "松尾狐的成长已满，口粮已保留。";
    if (fed !== previous) return "伙伴进度已更新，请查看后继续。";
    if (owned("seed") < 1) return "口粮不足，可以去商城兑换。";

    const progress = fed + 1;
    putInBag("seed", -1);
    state.companion = {fed:progress};
    const stage = companionStages.find(entry => entry.fed === progress);
    if (!fed) return "已招募松尾狐 · 初识";
    if (stage) return "松尾狐达到了「" + stage.name + "」";
    return "已喂养松尾狐 · 成长进度 +1";
  });
};
if(typeof window!=="undefined"&&window.dfBoot)window.dfBoot.part("companion.js");
