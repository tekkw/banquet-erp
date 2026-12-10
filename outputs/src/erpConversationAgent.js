(function (global) {
  "use strict";

  const DEFAULT_CONTEXT = { event: null, setting: null, asset: null, venue: null, lastDomain: "", lastResults: [] };
  const ORDINALS = { "첫": 0, "첫째": 0, "첫번째": 0, "두": 1, "둘째": 1, "두번째": 1, "세": 2, "셋째": 2, "세번째": 2, "네": 3, "넷째": 3, "네번째": 3 };

  function compact(value) { return String(value || "").replace(/\s+/g, ""); }
  const HOTEL_VENUE_ALIASES = Object.freeze({ "브라노": "부라노", "부리노": "부라노", "불라노": "부라노", "카브리": "카프리", "카플이": "카프리", "컨벤선": "컨벤션", "컨벤숀": "컨벤션", "컨벤션 센타": "컨벤션센터", "컨벤션센타": "컨벤션센터" });
  function editDistance(left, right) {
    const a = String(left || ""); const b = String(right || ""); const row = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i += 1) { let previous = row[0]; row[0] = i; for (let j = 1; j <= b.length; j += 1) { const current = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1)); previous = current; } }
    return row[b.length];
  }
  function venueSimilarity(left, right) { const a = compact(left); const b = compact(right); return !a || !b ? 0 : 1 - editDistance(a, b) / Math.max(a.length, b.length); }
  function normalizeSpeechTranscript(text, venueAliases = []) {
    let normalized = String(text || "").trim(); let matchedVenue = ""; let confidence = 0;
    const candidates = [...new Map([...Object.entries(HOTEL_VENUE_ALIASES).map(([alias, canonical]) => ({ alias, canonical })), ...(venueAliases || []).map((row) => ({ alias: row.alias || row.alias_name || row.venueName || row.venue_name || "", canonical: row.canonical || row.venueName || row.venue_name || "" }))].filter((row) => compact(row.alias).length >= 2 && row.canonical).map((row) => [`${row.alias}:${compact(row.canonical)}`, row])).values()];
    candidates.sort((a, b) => compact(b.alias).length - compact(a.alias).length).some((candidate) => { const pattern = new RegExp(candidate.alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*"), "i"); if (!pattern.test(normalized)) return false; normalized = normalized.replace(pattern, candidate.canonical); matchedVenue = candidate.canonical; confidence = 1; return true; });
    if (!matchedVenue) {
      const tokens = normalized.match(/[가-힣A-Za-z]{3,}/g) || []; let best = null; let second = null;
      tokens.forEach((token) => candidates.forEach((candidate) => { const score = venueSimilarity(token, candidate.alias); const match = { token, candidate, score }; if (!best || score > best.score) { second = best; best = match; } else if (!second || score > second.score) second = match; }));
      if (best && best.score >= 0.78 && best.score - Number(second?.score || 0) >= 0.12) { normalized = normalized.replace(best.token, best.candidate.canonical); matchedVenue = best.candidate.canonical; confidence = Number(best.score.toFixed(2)); }
    }
    normalized = normalized
      .replace(/요번\s*주/gi, "이번주")
      .replace(/이벤트\s*오더|이벤\s*오더|이벤트오더/gi, "이벤오더")
      .replace(/레이\s+아웃/gi, "레이아웃")
      .replace(/커피\s+브레이크/gi, "커피브레이크")
      .replace(/부라노\s*(?:일|원|1)(?=\s|$)/gi, "부라노1").replace(/부라노\s*(?:이|2)(?=\s|$)/gi, "부라노2").replace(/부라노\s*(?:삼|3)(?=\s|$)/gi, "부라노3")
      .replace(/카프리\s*(?:일|원|1)(?=\s|$)/gi, "카프리1").replace(/카프리\s*(?:이|2)(?=\s|$)/gi, "카프리2").replace(/카프리\s*(?:삼|3)(?=\s|$)/gi, "카프리3")
      .replace(/컨벤션\s*에이\s*비/gi, "컨벤션AB").replace(/컨벤션\s*에이/gi, "컨벤션A").replace(/컨벤션\s*비/gi, "컨벤션B")
      .replace(/\s+/g, " ");
    return { text: normalized, matchedVenue, confidence };
  }
  function normalizeTranscript(text) { return normalizeSpeechTranscript(text).text; }
  function seoulTodayKey(now = new Date()) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value])); return `${values.year}-${values.month}-${values.day}`;
  }
  function shiftDateKey(key, days) { const date = new Date(`${key}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); }
  function resolveDateReference(text, options = {}) {
    const value = String(text || ""); const today = options.today || seoulTodayKey(options.now); const selected = /^\d{4}-\d{2}-\d{2}$/.test(options.selectedBoardDate || "") ? options.selectedBoardDate : today;
    if (/오늘/.test(value)) return { date: today, source: "today" };
    if (/내일/.test(value)) return { date: shiftDateKey(today, 1), source: "tomorrow" };
    if (/어제/.test(value)) return { date: shiftDateKey(today, -1), source: "yesterday" };
    if (/이\s*날짜|선택한\s*날짜|운영\s*보드\s*날짜|운영보드\s*날짜/.test(value)) return { date: selected, source: "selectedBoardDate" };
    return { date: "", source: "none" };
  }
  function questionWithResolvedDate(text, options = {}) {
    const resolved = resolveDateReference(text, options); if (!resolved.date) return String(text || "");
    return `${text}\n[확정 날짜 기준: ${resolved.date}, ${resolved.source}]`;
  }
  function hasRecentReference(text) { return /그럼|그\s*(?:행사|거|세팅)|이\s*행사|다음\s*세팅|이벤\s*오더에|해당\s*행사|아까\s*(?:거|것)|아까(?:\s*\S+){0,2}\s*행사|거기|그\s*곳/.test(String(text || "")); }
  function isSettingManualQuestion(text, manualContext = null) {
    const value = String(text || "").toLowerCase().replace(/\s+/g, "").replace(/[^0-9a-z가-힣]/g, "");
    const hasContext = Boolean(manualContext?.manualId || (Array.isArray(manualContext?.manualIds) && manualContext.manualIds.length));
    if (hasContext && /다른사진|추가사진|주의사항|방법|설명|다시보여|둘다|모두|첫번째|두번째|작은인원|큰인원|이하|이상/.test(value)) return true;
    const hasVenue = Boolean(global.BANQUET_ERP_VENUE_UTILS?.normalizeVenueList?.(text)?.length);
    if (hasVenue && /\d+명/.test(value) && /세팅|배치|레이아웃/.test(value)) return false;
    if (/스쿨식|라운드식|u자|t자|ㅁ자|몇열|몇줄|몇테이블|배치도|레이아웃/.test(value)) return false;
    if (/어디|위치|재고|수량|몇개/.test(value) && !/방법|사용법|매뉴얼/.test(value)) return false;
    if (/몇명|인원|몇시|몇건|행사일정|행사몇|스케줄/.test(value)) return false;
    return /세팅|준비(?:방법)?|매뉴얼|방법|사진|이미지|어떻게|사용법|주의사항|하는법/.test(value);
  }
  function ordinalIndex(text, length) {
    const value = compact(text); if (/마지막(?:거|행사)?/.test(value)) return length ? length - 1 : -1;
    const numeric = value.match(/(\d+)(?:번째|번)/); if (numeric) return Number(numeric[1]) - 1;
    const word = Object.keys(ORDINALS).find((key) => value.includes(key)); return word ? ORDINALS[word] : -1;
  }
  function venueIn(text) { const utils = global.BANQUET_ERP_VENUE_UTILS; if (utils?.normalizeVenueList) { const codes = utils.normalizeVenueList(text); return codes.length ? codes.map((code) => utils.venueLabel(code)).join("+") : compact(text).match(/(?:포이어)/i)?.[0] || ""; } return compact(text).match(/(?:컨벤션(?:A|B|C|[123])?|부라노(?:[123])?|카프리(?:[123](?:\+[123])*)?|페스타|포이어)/i)?.[0] || ""; }
  function eventDocumentTool(text) { const value = String(text || ""); if (/(?:점심|중식|런치|lunch)|커피\s*브레이크|커피브레이크/i.test(value)) return "getEventSchedule"; if (/(?:첨부|별도\s*파일|레이아웃\s*파일).*(?:있|보여|열어|목록)|(?:보여|열어).*(?:첨부|파일)/i.test(value)) return "getEventAttachments"; if (/(?:요청\s*사항|요청사항|비고|others?|다른\s*요청|특이\s*사항|이벤\s*오더.*(?:뭐라고|써\s*있|적혀))/i.test(value)) return "getEventRequests"; if (/(?:레이아웃|lay\s*&?\s*out|재인폼|re-?inform|세팅.*어떻게.*(?:해달|하래)|음료|bev(?:erage)?|마이크|단상|장비|품목)/i.test(value)) return "getEventDocumentSection"; return ""; }
  function createToolRegistry(tools) {
    const registry = { ...tools };
    return Object.freeze({ has: (name) => typeof registry[name] === "function", run: (name, input) => { if (typeof registry[name] !== "function") throw new Error(`ERP tool not registered: ${name}`); return registry[name](input); }, names: () => Object.keys(registry) });
  }
  const RESPONSE_MODES = new Set(["count", "list", "grouped_list", "detail", "aggregate"]);
  const GROUP_BY = new Set(["venue", "date"]);
  function inferPlannerResponseIntent(question, proposed = {}) {
    const text = String(question || "").replace(/\s+/g, " ");
    const currentGroupBy = /(?:행사장|홀|장소)\s*별/.test(text) ? "venue" : /(?:날짜|요일)\s*별/.test(text) ? "date" : ""; const groupBy = currentGroupBy || (GROUP_BY.has(proposed.groupBy) ? proposed.groupBy : "");
    const asksList = /알려\s*줘|뭐가\s*있|목록|전부|어디|어떤\s*행사/.test(text);
    const asksPeople = /몇\s*명|인원/.test(text);
    const asksCount = /몇\s*(?:개|건)|건수/.test(text);
    let responseMode = RESPONSE_MODES.has(proposed.responseMode) ? proposed.responseMode : "list";
    if (currentGroupBy) responseMode = "grouped_list";
    else if (asksPeople) responseMode = "aggregate";
    else if (asksList) responseMode = "list";
    else if (asksCount) responseMode = "count";
    return { responseMode, groupBy, includeCount: Boolean(proposed.includeCount || asksCount || responseMode === "count" || responseMode === "grouped_list"), includePeople: Boolean(proposed.includePeople || asksPeople || /커피\s*브레이크|커피브레이크/.test(text)) };
  }
  function plannerActionAllowed(action, registry) { const definition = registry?.getAction?.(action); return Boolean(definition && definition.type === "query" && definition.status === "active" && !definition.requiresApproval); }
  function validatePlannerPlan(rawPlan, registry, maxSteps = 4) {
    const source = rawPlan?.plan && typeof rawPlan.plan === "object" ? rawPlan.plan : rawPlan;
    const steps = Array.isArray(source?.steps) ? source.steps.slice(0, Math.min(4, Math.max(1, Number(maxSteps) || 4))) : [];
    const normalized = steps.map((step) => ({ action: String(step?.action || ""), arguments: step?.arguments && typeof step.arguments === "object" && !Array.isArray(step.arguments) ? step.arguments : {}, reason: String(step?.reason || "") })).filter((step) => plannerActionAllowed(step.action, registry));
    if (!normalized.length) throw new Error("안전하게 실행할 수 있는 조회 계획이 없습니다.");
    if (normalized.length !== steps.length) throw new Error("등록되지 않은 ERP 조회 action이 포함됐습니다.");
    return { goal: String(source?.goal || "ERP 조회"), steps: normalized, ...inferPlannerResponseIntent(source?.question || "", source || {}) };
  }
  async function requestPlanner({ question, context = {}, registry, request, maxSteps = 4 } = {}) {
    if (typeof request !== "function") throw new Error("ERP planner 요청 경로가 없습니다.");
    const actions = registry?.listPlannerActions?.() || [];
    const raw = await request({ mode: "erp_action_plan", question: String(question || ""), context, actions, maxSteps: Math.min(4, Math.max(1, Number(maxSteps) || 4)) });
    const safe = validatePlannerPlan(raw, registry, maxSteps); return { ...safe, ...inferPlannerResponseIntent(question, safe) };
  }
  async function executePlannerPlan(plan, registry, context = {}) {
    const safePlan = validatePlannerPlan(plan, registry, 4); const results = []; const failures = [];
    for (let index = 0; index < safePlan.steps.length; index += 1) {
      const step = safePlan.steps[index];
      const result = await registry.executeAction(step.action, { ...step.arguments, question: context.question || "", plannerContext: context, previousResults: results.map((entry) => entry.data), lastResult: results.at(-1)?.data ?? null });
      if (!result?.ok) { failures.push({ step: index + 1, action: step.action, message: result?.message || "조회 실패" }); continue; }
      results.push({ step: index + 1, action: step.action, reason: step.reason, data: result.data, replyHint: result.replyHint || "" });
    }
    return { plan: safePlan, results, failures, partial: failures.length > 0 && results.length > 0, ok: results.length > 0 };
  }
  function shouldUsePlanner(text, fastRoute = "", context = {}) {
    const value = String(text || "");
    if (/(추가|변경|수정|등록|완료\s*처리|삭제|옮겨|사용했)/.test(value)) return false;
    const explicitTarget = Boolean(venueIn(value) || resolveDateReference(value).date || /이번\s*주|다음\s*주|이번\s*달|\d{4}-\d{2}-\d{2}/.test(value));
    if (hasRecentReference(value) && context?.event?.eventOrderId && !explicitTarget) return false;
    return !fastRoute || fastRoute === "conversation_agent" || ["event_query", "setting_advisor", "hall_state_query"].includes(fastRoute);
  }
  function create(options = {}) {
    const storage = options.storage || global.sessionStorage; const key = options.storageKey || "banquetBoard.conversationContext.v1"; const maxSteps = Math.min(4, Math.max(1, Number(options.maxSteps) || 4));
    function load() { try { return { ...DEFAULT_CONTEXT, ...JSON.parse(storage?.getItem(key) || "{}") }; } catch { return { ...DEFAULT_CONTEXT }; } }
    function save(context) { const next = { ...DEFAULT_CONTEXT, ...context, lastResults: Array.isArray(context?.lastResults) ? context.lastResults.slice(0, 100) : [] }; try { storage?.setItem(key, JSON.stringify(next)); } catch { /* storage unavailable */ } return next; }
    function plan(text, fastRoute = "") {
      const context = load(); const value = String(text || "").trim(); const results = context.lastResults || []; const ordinal = ordinalIndex(value, results.length); const venue = venueIn(value); const referencesRecent = hasRecentReference(value) || /(?:\d+(?:번째|번)|첫째|첫번째|둘째|두번째|셋째|세번째|넷째|네번째|마지막)/.test(value); const explicitRoute = fastRoute && fastRoute !== "conversation_agent";
      const contextVenue = venueIn(context.event?.venue || ""); const venueMatchesContext = global.BANQUET_ERP_VENUE_UTILS?.normalizeVenueSet(venue).size && global.BANQUET_ERP_VENUE_UTILS?.normalizeVenueSet(contextVenue).size ? global.BANQUET_ERP_VENUE_UTILS.spacesOverlap(venue, contextVenue) : compact(contextVenue).includes(compact(venue)) || compact(venue).includes(compact(contextVenue)); const eventReference = referencesRecent && context.event && (context.lastDomain === "event" || /행사|이벤\s*오더|이벤트\s*오더/.test(value)) && (!venue || !contextVenue || venueMatchesContext);
      const explicitEventTarget = Boolean(venue || /(?:오늘|내일|어제|이번|다음|지난)\s*(?:주|달)?|\d{1,2}\s*월|\d{4}[-./년]/.test(value));
      const selectedEventQuery = context.event?.eventOrderId && !explicitEventTarget && !/(추가|변경|수정|등록|메모\s*남겨)/.test(value);
      if (selectedEventQuery && /(?:원본|원본\s*엑셀|엑셀|이벤\s*오더|원본\s*파일|파일).*(?:보여|띄워|열어)|(?:보여|띄워|열어).*(?:원본|엑셀|이벤\s*오더|파일)/.test(value)) return { route: "event_query", tool: "openEventOriginal", selectedResultId: context.event.eventOrderId, text: value, usesContext: true, actions: [{ type: "open_event_original", eventOrderId: context.event.eventOrderId, storagePath: context.event.storagePath || "" }], maxSteps };
      if (selectedEventQuery && /몇\s*명|인원/.test(value)) return { route: "event_query", tool: "getEventDetail", selectedResultId: context.event.eventOrderId, text: value, usesContext: true, maxSteps };
      if (selectedEventQuery && !/커피\s*브레이크|커피브레이크/.test(value) && /몇\s*시|일정|스케줄/.test(value)) return { route: "event_query", tool: "getEventSchedule", selectedResultId: context.event.eventOrderId, text: value, usesContext: true, maxSteps };
      const selectedDocumentTool = selectedEventQuery ? eventDocumentTool(value) : "";
      if (selectedDocumentTool) return { route: "event_query", tool: selectedDocumentTool, selectedResultId: context.event.eventOrderId, text: value, usesContext: true, maxSteps };
      if (venue && context.event?.period && /(?:은|는)?\??$/.test(value) && !/세팅|현재/.test(value)) return { route: "event_query", tool: "findEvents", text: `${context.event.period.label || "이번 주"} ${venue} 행사 뭐 있어?`, maxSteps };
      if (context.lastDomain === "asset" && context.asset?.assetId && /몇\s*개|수량|얼마나|어디/.test(value)) return { route: "asset_query", tool: "getAssetQuantity", assetId: context.asset.assetId, text: value, usesContext: true, maxSteps };
      if (explicitRoute && !referencesRecent) return { route: fastRoute, tool: "", text: value, usesContext: false, maxSteps };
      if (/(?:이번|다음|지난)\s*(?:주|달).*(?:뭐|행사|일정).*(?:있|하지)|(?:뭐|행사|일정).*(?:이번|다음|지난)\s*(?:주|달)/.test(value)) return { route: "event_query", tool: "findEvents", text: value.includes("행사") ? value : `${value} 행사`, maxSteps };
      if (ordinal >= 0 && results[ordinal]?.id) return { route: "event_query", tool: /원본|엑셀/.test(value) ? "openEventOriginal" : /몇\s*명|인원/.test(value) ? "getEventDetail" : "getEventDetail", selectedResultId: results[ordinal].id, text: value, maxSteps };
      if (eventReference && /원본|엑셀/.test(value)) return { route: "event_query", tool: "openEventOriginal", selectedResultId: context.event.eventOrderId, text: value, usesContext: true, actions: [{ type: "open_event_original", eventOrderId: context.event.eventOrderId, storagePath: context.event.storagePath || "" }], maxSteps };
      const documentTool = eventDocumentTool(value);
      if (documentTool) { const explicitTarget = Boolean(venue || /(?:오늘|내일|모레|이번|다음|지난)\s*(?:주|달)?|\d{1,2}\s*월|\d{4}[-./년]/.test(value)); return { route: "event_query", tool: documentTool, selectedResultId: explicitTarget ? "" : context.event?.eventOrderId || "", text: value, usesContext: !explicitTarget && Boolean(context.event), maxSteps }; }
      if (eventReference && /몇\s*명|인원/.test(value)) return { route: "event_query", tool: "getEventDetail", selectedResultId: context.event.eventOrderId, text: value, usesContext: true, maxSteps };
      if (context.lastDomain === "setting" && context.setting && /(?:다|전부).*(?:했어|끝냈어|완료했어)/.test(value)) return { route: "confirm_current_setup", tool: "proposeCurrentSetupUpdate", text: value, usesContext: true, maxSteps };
      if (referencesRecent && context.lastDomain === "setting" && context.setting && /오늘.*해야|뭐.*해야/.test(value)) return { route: "setting_advisor", tool: "getSettingCandidates", text: value, usesContext: true, maxSteps };
      if (venue && /세팅.*끝났.*다음|다음.*뭐\s*(?:하지|해)/.test(value)) return { route: "setting_execution_plan", tool: "getSettingExecutionPlan", text: value, maxSteps };
      if (fastRoute && fastRoute !== "conversation_agent") return { route: fastRoute, tool: "", text: value, maxSteps };
      return { route: "board_command", tool: "proposeScheduleChange", text: value, needsLlm: true, maxSteps };
    }
    function submit(text, options = {}) { const normalizedText = options.normalizeSpeech ? normalizeTranscript(text) : String(text || "").trim(); return plan(normalizedText, options.fastRoute || ""); }
    return Object.freeze({ load, save, plan, submit, ordinalIndex: (text) => ordinalIndex(text, load().lastResults.length), maxSteps });
  }

  global.erpConversationAgent = Object.freeze({ create, createToolRegistry, validatePlannerPlan, requestPlanner, executePlannerPlan, shouldUsePlanner, inferPlannerResponseIntent, ordinalIndex, hasRecentReference, isSettingManualQuestion, eventDocumentTool, normalizeTranscript, normalizeSpeechTranscript, venueSimilarity, seoulTodayKey, shiftDateKey, resolveDateReference, questionWithResolvedDate });
})(window);
