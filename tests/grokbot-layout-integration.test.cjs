const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../outputs/vendor/banquet-layout-engine/banquet-layout-engine.umd.js");
require("../outputs/src/grokbotLayoutAdapter.js");
const adapter = global.BANQUET_ERP_GROKBOT;
for (const [venue, layoutType, type, people] of [
  ["FESTA","CLASSROOM","school",80], ["BURANO_1","CLASSROOM","school",50],
  ["BURANO_1","ROUND","round",60], ["BURANO_1","U_SHAPE","ushape",24],
  ["BURANO_1","HOLLOW_SQUARE","oshape",30], ["BURANO_2","T_SHAPE","tshape",36]
]) test(venue + " " + type, () => {
  const raw = engine.recommendLayout({hall:venue, layoutType:type, people});
  const detail = type === "school" ? raw : raw[type];
  const plans = [type === "school" ? detail.recommended : detail.plan, ...detail.alternatives.slice(0,1)].filter(p=>p?.objects?.length);
  const result = adapter.recommend({venue,layoutType,people},engine);
  assert.equal(result.status,"GENERATED");
  assert.deepEqual(result.candidates.map(p=>p.objects),plans.map(p=>p.objects));
  assert.deepEqual(result.candidates.map(p=>p.id),plans.map(p=>p.id));
  assert.equal(result.response.engineVersion,"1.7.0");
  assert.ok(result.candidates.every(p=>p.imageUrl.startsWith("data:image/svg+xml")));
});
test("unsupported venue and conditions", () => {
  assert.equal(adapter.recommend({venue:"UNKNOWN",layoutType:"CLASSROOM",people:10},engine).status,"UNSUPPORTED_CONDITION");
  assert.equal(adapter.recommend({venue:"FESTA",layoutType:"GROUP",people:10},engine).status,"UNSUPPORTED_CONDITION");
  assert.equal(adapter.recommend({venue:"FESTA",layoutType:"ROUND",people:10,question:"다과 테이블 추가"},engine).status,"UNSUPPORTED_CONDITION");
});
