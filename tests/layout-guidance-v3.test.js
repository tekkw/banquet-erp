const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const window = {};
vm.runInNewContext(fs.readFileSync("outputs/src/venueUtils.js", "utf8"), { window, console });
vm.runInNewContext(fs.readFileSync("outputs/src/layoutGuidance.js", "utf8"), { window, console });
const api = window.BANQUET_ERP_LAYOUT_GUIDANCE;

const rules = [
  { knowledgeType: "SETUP_RULE", source: "AI_CHAT_MANUAL", status: "CONFIRMED", canonicalVenue: "BURANO_1", layoutType: "CLASSROOM", columns: 3, allowedRows: [7, 8, 9], extraTables: 1, allowedSeatsPerTable: [2, 3] },
  { knowledgeType: "SETUP_RULE", source: "AI_CHAT_MANUAL", status: "CONFIRMED", canonicalVenue: "BURANO_1", layoutType: "ROUND", columns: 2, allowedRows: [3, 4], extraTables: 0, allowedSeatsPerTable: [8] },
];
const data = {
  knowledge: rules.map((rule, index) => ({ id: `rule-${index}`, status: "approved", original_answer: JSON.stringify(rule) })),
  spaces: [{ id: "b1", space_code: "BURANO_1", space_name: "부라노1" }],
  files: [{ id: "ref", public_url: "https://example.com/reference.png" }, { id: "verified", public_url: "https://example.com/verified.png" }],
  images: [{ id: "verified-row", space_id: "b1", layout_type: "school", is_active: true, is_verified: true, table_count: 22, setup_capacity: 63, file_id: "verified" }],
  layouts: [{ id: "reference", space_id: "b1", layout_name: "3X7", layout_type: "school", is_active: true, table_count: 22, setup_capacity: 42, preview_file_id: "ref" }],
  objects: Array.from({ length: 21 }, (_, index) => ({ layout_id: "reference", object_type: "classroom_table", seat_count: 2, index })).concat({ layout_id: "reference", object_type: "registration_table", seat_count: 0 }),
};

const stored = api.manuals(data).find((manual) => manual.layoutId === "reference");
assert.equal(stored.columns, 3);
assert.equal(stored.rows, 7);
assert.equal(stored.tableCount, 21, "착석용 테이블만 계산해야 함");
assert.equal(stored.operationalTableCount, 1, "명시된 운영용 테이블은 별도로 계산해야 함");
const storedAnswer = api.answer("부라노1 스쿨식 50명 세팅 어떻게 해?", { ...data, knowledge: [] });
assert.equal(storedAnswer.manual.tableCount, 21, "검증 이미지의 오래된 22T보다 구조화된 저장 레이아웃을 우선해야 함");
assert.equal(storedAnswer.manual.additionalTableCount, 0);

let result = api.answer("부라노1 50명 세팅 어떻게 해?", data);
assert.equal(result.intent, "LAYOUT_TYPE_CHOICES");
assert.deepEqual(Array.from(result.choices, (choice) => choice.layoutType), ["CLASSROOM", "ROUND"]);

result = api.answer("스쿨식", data, result.context);
assert.equal(result.intent, "LAYOUT_GUIDANCE");
assert.equal(result.manual.baseTableCount, result.manual.columns * result.manual.rows);
assert.equal(result.manual.tableCount, result.manual.baseTableCount + result.manual.extraTables);
assert(result.manual.totalSeats >= 50);
assert.equal(result.manual.imageMatch, "reference");
assert(result.manual.imageDifference.includes("테이블"));

result = api.answer("라운드로 바꿔줘", data, result.context);
assert.equal(result.manual.layoutType, "ROUND");
assert.equal(result.context.people, 50);
result = api.answer("60명이면?", data, result.context);
assert.equal(result.context.layoutType, "ROUND");
assert.equal(result.context.people, 60);
assert(result.manual.totalSeats >= 60);

const board = fs.readFileSync("outputs/src/operationBoardPage.js", "utf8");
assert(board.includes("renderLayoutTypeChoices") && board.includes("data-board-layout-type"), "board type selection UI missing");
assert(board.includes("seatingTableObject") && board.includes("operationalTables"), "operational tables must be separated");
assert(board.includes("capacity(layout) >= parsed.people"), "insufficient layouts must be excluded");
const boardRoute = board.slice(board.indexOf("function boardAiRoute"), board.indexOf("function settingLayoutLabel"));
assert(boardRoute.indexOf('if (isLayoutRecommendationRequest(text)) return "recommend_layouts";') < boardRoute.indexOf('pendingEventQuery &&'), "explicit layout questions must override stale event context");
const boardSubmit = board.slice(board.indexOf('aiForm.addEventListener("submit"'));
assert(board.includes("function isDirectLayoutGuideRequest"), "board needs a load-independent venue + people + layout intent guard");
assert(board.includes("requestedCodes.length === 1") && board.includes("canonicalMatches"), "board must match canonical venue codes to stored space names");
assert(boardSubmit.indexOf('isDirectLayoutGuideRequest(text)') < boardSubmit.indexOf('settingManualIntent(text)'), "layout action must run before manual and event analytics fast paths");

console.log("layout guidance V3 tests passed");
