const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("outputs/board/index.html", "utf8");
const page = fs.readFileSync("outputs/src/operationBoardPage.js", "utf8");
const css = fs.readFileSync("outputs/src/styles/operationBoardPage.css", "utf8");
const edge = fs.readFileSync("supabase/functions/event-order-ai-chat/index.ts", "utf8");
const agent = fs.readFileSync("outputs/src/erpConversationAgent.js", "utf8");
const assistant = fs.readFileSync("outputs/src/aiAssistant.js", "utf8");

assert(html.includes('id="boardVoiceSettingsDialog"'), "voice settings bottom sheet missing");
assert(html.includes('id="boardVoiceSettingsButton"'), "compact voice settings button missing");
assert(!html.includes("data-board-ai-quick="), "quick question buttons must be removed");
assert(!html.includes("data-mobile-briefing-open"), "briefing quick button must be removed");
assert(page.includes('mobileBriefingButton?.addEventListener'), "removed briefing button must not break board initialization");
assert(page.includes("if (mobileBriefingBadge)") && page.includes('mobileBriefingButton?.setAttribute'), "removed briefing badge must not break board refresh");
assert(html.includes('aria-label="음성 입력"'), "speech input must remain distinct from voice reply settings");

assert(page.includes("settingManualIntent(text)"), "manual intent must run before legacy board routes");
assert(page.indexOf("settingManualIntent(text)") < page.indexOf("answerEventOrderAnalytics(text)"), "manual query must precede event analytics fast path");
assert(page.includes("/functions/v1/event-order-ai-chat"), "board must reuse the common Edge Function");
assert(page.includes('action.type === "setting_manual_card"'), "board rich manual renderer missing");
assert(page.includes("contextOverride || lastSettingManualContext"), "manual follow-up context missing");
assert(agent.includes("function isSettingManualQuestion") && agent.includes("isSettingManualQuestion,"), "shared manual intent classifier missing");
assert(page.includes("erpConversationAgent.isSettingManualQuestion"), "board must reuse shared manual intent classification");
assert(assistant.includes("const manualQuestion = window.erpConversationAgent.isSettingManualQuestion"), "PC/mobile ERP must bypass local event fast paths for manuals");

assert(css.includes("grid-template-columns: auto minmax(0,1fr) auto auto auto"), "input width guard missing");
assert(css.includes("max-height: 112px") && css.includes("resize: none"), "auto-growing textarea bounds missing");
assert(css.includes(".ai-setting-manual-gallery img") && css.includes("height: auto"), "responsive manual images missing");
assert(edge.includes("manualSearchTokens") && edge.includes("manual.keywords"), "dynamic DB manual scoring missing");
assert(!edge.includes('category === "커피브레이크"'), "manual categories must not be hardcoded");
assert(edge.includes("const explicitCategory") && edge.includes("topCategoryId"), "manual category isolation missing");
assert(edge.includes("setting_manual_choices") && edge.includes("selectedManualIds"), "multiple manual selection flow missing");

const context = { window: {} }; vm.runInNewContext(agent, context);
const isManual = context.window.erpConversationAgent.isSettingManualQuestion;
for (const question of ["커피브레이크는 어떻게 세팅해?", "커피세팅 어떻게 해?", "커피 브레이크 세팅방법 알려줘.", "커피브레이크 사진 보여줘"]) assert.equal(isManual(question), true, question);
for (const question of ["일정식 세팅 어떻게 해?", "무전기 충전 방법 알려줘", "배터리 사용법 보여줘"]) assert.equal(isManual(question), true, question);
for (const question of ["오늘 커피브레이크 몇 명이야?", "다음주 커피브레이크 몇 건이야?", "커피잔 어디 있어?", "페스타 스쿨식 80명 어떻게 배치해?"]) assert.equal(isManual(question), false, question);

console.log("board setting manual unified V1 tests passed");
