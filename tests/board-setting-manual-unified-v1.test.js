const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("outputs/board/index.html", "utf8");
const page = fs.readFileSync("outputs/src/operationBoardPage.js", "utf8");
const css = fs.readFileSync("outputs/src/styles/operationBoardPage.css", "utf8");
const edge = fs.readFileSync("supabase/functions/event-order-ai-chat/index.ts", "utf8");

assert(html.includes('id="boardVoiceSettingsDialog"'), "voice settings bottom sheet missing");
assert(html.includes('id="boardVoiceSettingsButton"'), "compact voice settings button missing");
assert(!html.includes("data-board-ai-quick="), "quick question buttons must be removed");
assert(!html.includes("data-mobile-briefing-open"), "briefing quick button must be removed");
assert(page.includes('mobileBriefingButton?.addEventListener'), "removed briefing button must not break board initialization");
assert(html.includes('aria-label="음성 입력"'), "speech input must remain distinct from voice reply settings");

assert(page.includes("settingManualIntent(text)"), "manual intent must run before legacy board routes");
assert(page.indexOf("settingManualIntent(text)") < page.indexOf("answerEventOrderAnalytics(text)"), "manual query must precede event analytics fast path");
assert(page.includes("/functions/v1/event-order-ai-chat"), "board must reuse the common Edge Function");
assert(page.includes('action.type === "setting_manual_card"'), "board rich manual renderer missing");
assert(page.includes("manualContext: lastSettingManualContext"), "manual follow-up context missing");

assert(css.includes("grid-template-columns: auto minmax(0,1fr) auto auto auto"), "input width guard missing");
assert(css.includes("max-height: 112px") && css.includes("resize: none"), "auto-growing textarea bounds missing");
assert(css.includes(".ai-setting-manual-gallery img") && css.includes("height: auto"), "responsive manual images missing");
assert(edge.includes('category === "커피브레이크" && /커피|coffee/'), "coffee setup alias scoring missing");
assert(edge.includes("const explicitCategory") && edge.includes("const candidates = explicitCategory"), "explicit unpublished categories must not fall back to another manual");

console.log("board setting manual unified V1 tests passed");
