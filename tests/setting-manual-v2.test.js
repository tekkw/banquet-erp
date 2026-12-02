const assert = require("node:assert/strict");
const fs = require("node:fs");

const edge = fs.readFileSync("supabase/functions/event-order-ai-chat/index.ts", "utf8");
const assistant = fs.readFileSync("outputs/src/aiAssistant.js", "utf8");
const board = fs.readFileSync("outputs/src/operationBoardPage.js", "utf8");
const manager = fs.readFileSync("outputs/src/settingManualManager.js", "utf8");
const migration = fs.readFileSync("supabase/migrations/20261202090000_add_setting_manual_applicability.sql", "utf8");

assert(edge.includes('type: "setting_manual_choices"'), "Edge must return multiple manual choices");
assert(edge.includes("manualPeopleRule") && edge.includes("peopleFromManualQuestion"), "people conditions must be evaluated structurally");
assert(edge.includes("selectedManualIds"), "manual ID selection must bypass a repeated search");
assert(edge.includes("등록된 세팅 기준이 없습니다"), "people-range gaps must not be guessed");
assert(assistant.includes("createSettingManualChoiceCard") && assistant.includes("data-manual-choice-all"), "ERP choice renderer missing");
assert(board.includes("renderSettingManualChoices") && board.includes("selectedManualIds"), "board choice renderer missing");
assert(manager.includes('name="minPeople"') && manager.includes('name="maxPeople"'), "admin people inputs missing");
assert(manager.includes("inferredPeopleRule") && manager.includes("확인 후 인원 조건을 입력"), "legacy title suggestion missing");
assert(migration.includes("applicability jsonb") && migration.includes("minPeople") && migration.includes("maxPeople"), "extensible applicability migration missing");

console.log("setting manual V2 tests passed");
