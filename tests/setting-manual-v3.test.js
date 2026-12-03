const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const edge = fs.readFileSync("supabase/functions/event-order-ai-chat/index.ts", "utf8");
const agent = fs.readFileSync("outputs/src/erpConversationAgent.js", "utf8");

assert(edge.includes("manual.title") && edge.includes("categoryName") && edge.includes("manual.keywords"), "title/category/keywords must be searched");
assert(edge.includes("manual.description") && edge.includes("manual.instructions") && edge.includes("manual.applicable_venues") && edge.includes("manual.applicability"), "all registered manual fields must participate in search");
assert(!edge.includes('category === "커피브레이크"'), "individual manual categories must not be hardcoded");
assert(edge.includes('status=eq.PUBLISHED') && !edge.includes("manualSearchCache"), "published manuals must be read fresh from Supabase");
assert(edge.includes('answer: "등록된 세팅 매뉴얼이 없습니다."'), "missing manual response must not fall through to event search");

const context = { window: {} }; vm.runInNewContext(agent, context);
const isManual = context.window.erpConversationAgent.isSettingManualQuestion;
for (const question of ["일정식 세팅 어떻게 해?", "일식 세팅 사진 보여줘", "무전기 충전 어떻게 해?", "배터리 충전 매뉴얼 보여줘", "새 업무 사용법 알려줘"]) assert.equal(isManual(question), true, question);
for (const question of ["오늘 일식 행사 몇 명이야?", "화이트보드 어디 있어?", "페스타 스쿨식 80명 어떻게 배치해?"]) assert.equal(isManual(question), false, question);

console.log("setting manual V3 tests passed");
