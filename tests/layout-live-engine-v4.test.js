const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const window = {
  BANQUET_ERP_VENUE_UTILS: { normalizeVenue: (v) => /BURANO_1|부라노/.test(v) ? "BURANO_1" : v, normalizeVenueList: (v) => /부라노|BURANO_1/.test(v) ? ["BURANO_1"] : [] },
  BANQUET_ERP_LAYOUT_GUIDANCE: {
    normalizeLayoutType: (v) => /round/i.test(v) ? "ROUND" : "CLASSROOM",
    setupRules: () => [{ venue: "BURANO_1", layoutType: "CLASSROOM", columns: 3, extraTables: 0, allowedRows: [7, 8], allowedSeatsPerTable: [2, 3] }],
    generateSetupCandidates: (rule) => rule.allowedRows.flatMap((rows) => rule.allowedSeatsPerTable.map((seatsPerTable) => ({ columns: rule.columns, rows, seatsPerTable, baseTableCount: rule.columns * rows, tableCount: rule.columns * rows, capacity: rule.columns * rows * seatsPerTable }))).sort((a,b)=>a.capacity-b.capacity),
  },
  BANQUET_ERP_FLOORPLAN_EDITOR: {
    frontDirection: () => "top",
    generateSchoolLayout: (plan) => Array.from({ length: plan.tableCount }, (_, i) => ({ objectType: "seminar_table", label: `T${i}`, x: 1000 + i % 3 * 2000, y: 1500 + Math.floor(i / 3) * 1000, widthM: 1.8, heightM: .45, rotation: 0, metadata: { generatedBy: "layout_ai" } })).concat(Array.from({ length: plan.totalSeats }, (_, i) => ({ objectType: "chair", label: `C${i}`, x: 500, y: 500, widthM: .45, heightM: .45, rotation: 0, metadata: { generatedBy: "layout_ai" } }))),
    generateRoundLayout: (plan) => Array.from({ length: plan.tableCount }, (_, i) => ({ objectType: "round_table", label: `R${i}`, x: 1000, y: 1000, widthM: 1.8, heightM: 1.8, rotation: 0, metadata: { generatedBy: "layout_ai" } })),
    validateGeneratedLayout: (objects, room, fixed, plan) => ({ valid: !fixed.some(o=>o.objectType==="hall_outline") && objects.filter(o=>["seminar_table","round_table"].includes(o.objectType)).length === plan.tableCount, errors: [], warnings: [] }),
    resolveSchoolTargetPlan: (plan) => ({ ...plan, columns: 3, rows: 6, seatsPerTable: 3, tableCount: 17, totalSeats: 51 }),
    calculateSchoolSpacingProfile: () => null,
    mergeSchoolSpacingProfiles: () => null,
    applySchoolSpacingProfile: (plan) => plan,
  },
};
vm.runInNewContext(fs.readFileSync("outputs/src/layoutLiveEngine.js", "utf8"), { window, console, encodeURIComponent });
const data = { spaces:[{id:"b1",space_code:"BURANO_1",space_name:"3F 부라노 I"}], layouts:[], floorplans:[{id:"fp",space_id:"b1",actual_width:20,actual_height:20,is_active:true}], floorplanObjects:[{floorplan_id:"fp",object_type:"hall_outline",label:"부라노1",x:0,y:0,width:1,height:1,is_active:true}], objectTypes:[], knowledge:[] };
const generated = window.BANQUET_ERP_LAYOUT_LIVE_ENGINE.generate({venue:"BURANO_1",people:50,layoutType:"CLASSROOM"}, data);
assert.equal(generated.status,"GENERATED");
assert.equal(generated.autoSaved,false);
assert.ok(generated.candidates[0].geometry.objects.length > 0);
assert.match(generated.candidates[0].imageUrl,/^data:image\/svg\+xml/);
assert.equal(data.layouts.length,0,"실시간 계산은 저장 레이아웃을 생성하지 않는다");
const anchorData = { ...data, layouts: [{ id:"stored",space_id:"b1",layout_name:"3X7",layout_type:"school",setup_capacity:63,seats_per_table:null,is_active:true }] };
window.BANQUET_ERP_LAYOUT_GUIDANCE.setupRules = () => [];
const inferred = window.BANQUET_ERP_LAYOUT_LIVE_ENGINE.generate({venue:"BURANO_1",people:50,layoutType:"CLASSROOM"}, anchorData);
assert.equal(inferred.status,"GENERATED","null seats_per_table은 grid와 capacity로 추론한다");
const roundData = { ...data, layouts: [{ id:"round",space_id:"b1",layout_name:"라운드 6T",layout_type:"round",setup_capacity:60,seats_per_table:null,is_active:true }], objects:[{layout_id:"round",object_type:"round_table"},{layout_id:"round",object_type:"round_table"},{layout_id:"round",object_type:"round_table"},{layout_id:"round",object_type:"round_table"},{layout_id:"round",object_type:"round_table"},{layout_id:"round",object_type:"round_table"}] };
const roundGenerated = window.BANQUET_ERP_LAYOUT_LIVE_ENGINE.generate({venue:"BURANO_1",people:50,layoutType:"ROUND"}, roundData);
assert.equal(roundGenerated.status,"GENERATED","라운드 이름과 객체에서 테이블·좌석 anchor를 추론한다");
const unsupported = window.BANQUET_ERP_LAYOUT_LIVE_ENGINE.generate({venue:"BURANO_1",people:50,layoutType:"CLASSROOM"}, data, {question:"다과테이블도 넣어줘"});
assert.equal(unsupported.status,"UNSUPPORTED_CONDITION");
console.log("layout live engine v4 tests passed");
