(function initializeOperationBoardPage() {
  const constants = window.BANQUET_ERP_CONSTANTS;
  const board = window.BANQUET_ERP_OPERATION_BOARD;
  const settingAdvisor = window.BANQUET_ERP_SETTING_ADVISOR;
  const cacheKey = "banquet-erp-events-cache-v6";
  const layoutRecommendations = window.BANQUET_ERP_BOARD_LAYOUT_RECOMMENDATIONS;
  const correctionLogKey = "banquetErp.eventOrderCorrections.v1";
  const app = document.getElementById("boardApp");
  const login = document.getElementById("boardLogin");
  const status = document.getElementById("boardSyncStatus");
  const dateLabel = document.getElementById("boardDateLabel");
  const aiForm = document.getElementById("boardAiForm");
  const aiInput = document.getElementById("boardAiInput");
  const aiResult = document.getElementById("boardAiResult");
  const mobileBriefingButton = document.querySelector("[data-mobile-briefing-open]");
  const mobileBriefingBadge = document.querySelector("[data-mobile-ai-briefing-badge]");
  const aiContextLabel = document.getElementById("boardAiContext");
  const aiContextText = document.getElementById("boardAiContextText");
  const aiContextClearButton = document.getElementById("boardAiContextClear");
  const aiPlusButton = document.getElementById("boardAiPlusButton");
  const aiPlusMenu = document.getElementById("boardAiPlusMenu");
  const assetPhotoButton = document.getElementById("boardAssetPhotoButton");
  const assetPhotoInput = document.getElementById("boardAssetPhotoInput");
  const visualCamera = document.getElementById("boardVisualCamera");
  const visualVideo = document.getElementById("boardVisualVideo");
  const visualCanvas = document.getElementById("boardVisualCanvas");
  const visualCameraButton = document.getElementById("boardVisualCameraButton");
  const visualCaptureButton = document.getElementById("boardVisualCaptureButton");
  const visualCloseButton = document.getElementById("boardVisualCloseButton");
  const speechButton = document.getElementById("boardSpeechButton");
  const speechStatus = document.getElementById("boardSpeechStatus");
  const voiceReplyButton = document.getElementById("boardVoiceReplyButton");
  const voiceReplyStatus = document.getElementById("boardVoiceReplyStatus");
  const ttsQualitySelect = document.getElementById("boardTtsQuality");
  const browserVoiceSelect = document.getElementById("boardBrowserVoice");
  const ttsRateSelect = document.getElementById("boardTtsRate");
  const voiceTestButton = document.getElementById("boardVoiceTestButton");
  const voiceSettingsButton = document.getElementById("boardVoiceSettingsButton");
  const voiceSettingsDialog = document.getElementById("boardVoiceSettingsDialog");
  const voiceSettingsClose = document.getElementById("boardVoiceSettingsClose");
  const SpeechRecognitionApi = window.SpeechRecognition || window.webkitSpeechRecognition;
  const voiceReplyStorageKey = "banquetBoard.voiceReplyEnabled";
  const ttsSettingsStorageKey = "banquetBoard.ttsSettings.v1";
  const activeEventContextKey = "banquetBoard.activeEventContext.v1";
  const settingAdvisorContextKey = "banquetBoard.settingAdvisorContext.v1";
  const conversationContextKey = "banquetBoard.conversationContext.v1";
  const speechSynthesisApi = window.speechSynthesis;
  const SpeechSynthesisUtteranceApi = window.SpeechSynthesisUtterance;
  let events = [];
  let pendingProposal = null;
  let pendingHallStateProposal = null;
  let pendingTtsSettingsProposal = null;
  let pendingLayoutRecommendation = null;
  let layoutGuideContext = null;
  let pendingAssetProposal = null;
  let pendingAssetContext = null;
  let pendingAssetQuery = null;
  let selectedAssetImageFile = null;
  let uploadedAssetImage = null;
  let selectedAssetPreviewUrl = "";
  let selectedAssetFileDataUrl = "";
  let visualStream = null;
  let visualSession = null;
  let recentConversation = [];
  let activeEventContexts = loadActiveEventContexts();
  let settingAdvisorContext = loadSettingAdvisorContext();
  let conversationContext = loadConversationContext();
  let lastSettingManualContext = null;
  const conversationAgent = window.erpConversationAgent.create({ storage: sessionStorage, storageKey: conversationContextKey, maxSteps: 4 });
  const erpTools = window.erpConversationAgent.createToolRegistry({
    findEvents: ({ text, event = null, queryType = "" }) => handleEventQuery(text, event, queryType),
    getEventDetail: ({ text, event, queryType = "" }) => handleEventQuery(text, event, queryType),
    getNextEvent: ({ text }) => handleSettingAdvisor(text),
    getEventSchedule: ({ text, event }) => handleEventQuery(text, event, "get_event_schedule"),
    getEventLayout: ({ text, event }) => handleEventQuery(text, event, "get_event_layout"),
    getEventDocumentSection: ({ text, event }) => handleEventQuery(text, event, "get_event_document_section"),
    getEventRequests: ({ text, event }) => handleEventQuery(text, event, "get_event_requests"),
    getEventAttachments: ({ text, event }) => handleEventQuery(text, event, "get_event_attachments"),
    openEventOriginal: ({ text, event }) => handleEventQuery(text, event, "open_event_original"),
    getSettingCandidates: ({ text }) => handleSettingAdvisor(text),
    getSettingExecutionPlan: ({ text }) => handleSettingExecutionPlan(text),
    getCurrentHallState: ({ text }) => showHallStateQuery(text),
    proposeCurrentSetupUpdate: ({ text }) => buildConfirmCurrentSetupProposal(text),
    proposeFieldSetupObservation: ({ text }) => buildFieldSetupProposal(text),
    findAsset: ({ text, selection = null }) => handleAssetQuery(text, selection),
    getAssetQuantity: ({ text, selection = null }) => handleAssetQuery(text, selection),
    getAssetMovement: ({ text, selection = null }) => handleAssetQuery(text, selection),
    recommendLayouts: ({ text }) => handleLayoutRecommendation(text),
    proposeScheduleChange: ({ text }) => interpret(text),
    proposeGuestCountChange: ({ text }) => interpret(text),
    proposeManualTask: ({ text }) => interpret(text),
    proposeAssetChange: ({ text, selection = null, context = null }) => interpretAsset(text, selection, context),
  });
  const actionRegistry = window.erpActionRegistry.create({
    get_venue_transition: plannerVenueTransition, get_upcoming_transitions: plannerUpcomingTransitions,
    get_venue_timeline: plannerVenueTimeline, get_previous_venue_event: (args) => plannerVenueEvent("previous", args), get_current_venue_event: (args) => plannerVenueEvent("current", args), get_next_venue_event: (args) => plannerVenueEvent("next", args),
    get_event_structured_data: plannerEventStructuredData,
    search_events: (args) => erpTools.run("findEvents", args), query_events: plannerQueryEvents, get_event_detail: plannerEventDetail, get_event_guest_count: (args) => erpTools.run("getEventDetail", { ...args, queryType: "get_event_guest_count" }), get_event_schedule: plannerEventSchedule, get_event_items: plannerEventItems, get_event_notes: plannerEventNotes, get_event_layout: (args) => erpTools.run("getEventLayout", args), get_event_document_section: (args) => erpTools.run("getEventDocumentSection", args), get_event_requests: (args) => erpTools.run("getEventRequests", args), get_event_attachments: plannerEventAttachments, resolve_next_event: plannerResolveNextEvent, open_event_original: (args) => erpTools.run("openEventOriginal", args),
    search_assets: (args) => erpTools.run("findAsset", args), get_asset_quantity: (args) => erpTools.run("getAssetQuantity", args), get_asset_location: (args) => erpTools.run("findAsset", args), get_asset_movement: (args) => erpTools.run("getAssetMovement", args), create_asset: (args) => erpTools.run("proposeAssetChange", args), increase_asset_quantity: (args) => erpTools.run("proposeAssetChange", args), decrease_asset_quantity: (args) => erpTools.run("proposeAssetChange", args), update_asset_location: (args) => erpTools.run("proposeAssetChange", args),
    get_current_setup: (args) => erpTools.run("getCurrentHallState", args), get_current_setup_state: plannerCurrentSetupState, get_next_setup_tasks: plannerNextSetupTasks, confirm_current_setup: (args) => erpTools.run("proposeCurrentSetupUpdate", args), record_field_setup: (args) => erpTools.run("proposeFieldSetupObservation", args), recommend_layouts: (args) => erpTools.run("recommendLayouts", args), search_layouts: (args) => erpTools.run("recommendLayouts", args), get_layout_info: plannerLayoutInfo,
    add_schedule: (args) => erpTools.run("proposeScheduleChange", args), update_schedule_time: (args) => erpTools.run("proposeScheduleChange", args), add_manual_task: (args) => erpTools.run("proposeManualTask", args),
    get_beverage_inventory_status: ({ question }) => window.BANQUET_ERP_BEVERAGE_INVENTORY?.answerQuestion(question, events), get_beverage_inventory: ({ question }) => window.BANQUET_ERP_BEVERAGE_INVENTORY?.answerQuestion(question, events), get_asset_status: plannerAssetStatus,
    "event.query": ({ question, previous, options }) => window.BANQUET_ERP_EVENT_ORDER_ANALYTICS?.answerQuestion(question, events, previous, options),
    "event.items.query": (args) => window.BANQUET_ERP_EVENT_ORDER_ANALYTICS?.queryEventOrderItems({ events, ...args }),
    "event.items.aggregate": (args) => window.BANQUET_ERP_EVENT_ORDER_ANALYTICS?.aggregateEventOrderItems({ events, ...args }),
  });
  function actionResultValue(result) { if (!result?.ok) throw new Error(result?.message || "ERP 작업을 실행하지 못했습니다."); return result.requiresApproval ? result.proposal : result.data; }
  function settingManualIntent(text) {
    return window.erpConversationAgent.isSettingManualQuestion(text, lastSettingManualContext);
  }
  function renderSettingManualCard(action) {
    const images = Array.isArray(action.images) ? action.images : [];
    const gallery = images.length ? `<div class="ai-setting-manual-gallery">${images.map((image) => `<button type="button" data-manual-image="${escapeHtml(image.url || "")}" aria-label="${escapeHtml(image.description || image.original_filename || action.title || "매뉴얼 이미지")}"><img src="${escapeHtml(image.url || "")}" alt="${escapeHtml(image.description || image.original_filename || action.title || "매뉴얼 이미지")}" loading="lazy"><small>${escapeHtml(image.description || image.original_filename || "")}</small></button>`).join("")}</div>` : "";
    return `<article class="ai-setting-manual-card"><header><span>세팅 매뉴얼${action.peopleLabel ? ` · ${escapeHtml(action.peopleLabel)}` : ""}</span><strong>${escapeHtml(action.title || "매뉴얼")}</strong></header>${action.description || action.instructions ? `<p>${escapeHtml(action.description || action.instructions)}</p>` : images.length ? `<p>아래 사진과 같이 세팅하면 됩니다.</p>` : ""}${gallery}${action.precautions ? `<details><summary>주의사항</summary><p>${escapeHtml(action.precautions)}</p></details>` : ""}</article>`;
  }
  function renderSettingManualChoices(action) {
    const choices = Array.isArray(action.choices) ? action.choices : [];
    return `<article class="ai-setting-manual-choices">${choices.map((choice) => `<button type="button" data-manual-choice="${escapeHtml(choice.manualId || "")}">${choice.thumbnail?.url ? `<img src="${escapeHtml(choice.thumbnail.url)}" alt="" loading="lazy">` : ""}<span><strong>${escapeHtml(choice.title || "매뉴얼")}</strong><small>${escapeHtml(choice.peopleLabel || choice.description || "상세 보기")}</small></span><b aria-hidden="true">›</b></button>`).join("")}<button type="button" class="all" data-manual-choice-all>모두 보기</button></article>`;
  }
  async function answerSettingManual(text, contextOverride = null) {
    showTransientMessage("등록된 세팅 매뉴얼을 확인하고 있습니다…");
    const response = await fetch(`${constants.supabaseConfig.url}/functions/v1/event-order-ai-chat`, { method: "POST", headers: { apikey: constants.supabaseConfig.anonKey, Authorization: `Bearer ${constants.supabaseConfig.anonKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ question: text, manualContext: contextOverride || lastSettingManualContext }) });
    const body = await response.json().catch(() => ({})); if (!response.ok) throw new Error(body.message || "세팅 매뉴얼을 조회하지 못했습니다.");
    if (body.manualContext?.manualId || body.manualContext?.manualIds?.length) lastSettingManualContext = body.manualContext;
    const cards = (Array.isArray(body.uiActions) ? body.uiActions : []).map((action) => action.type === "setting_manual_card" ? renderSettingManualCard(action) : action.type === "setting_manual_choices" ? renderSettingManualChoices(action) : "").join("");
    aiResult.innerHTML = `<p class="board-ai-status">${escapeHtml(body.answer || "등록된 세팅 매뉴얼이 없습니다.")}</p>${cards}`;
    aiResult.querySelectorAll("[data-manual-choice]").forEach((button) => button.onclick = () => answerSettingManual("선택한 매뉴얼 보여줘", { ...(lastSettingManualContext || {}), selectedManualIds: [button.dataset.manualChoice] }));
    aiResult.querySelector("[data-manual-choice-all]")?.addEventListener("click", () => answerSettingManual("선택한 매뉴얼 모두 보여줘", { ...(lastSettingManualContext || {}), selectedManualIds: lastSettingManualContext?.manualIds || [] }));
    aiInput.value = ""; speakBoardReply(body.answer || ""); finishFieldAiAnswer();
  }
  function plannerDateRange(value) {
    const today = board.getActualTodaySeoul();
    if (value === "tomorrow") return { start: window.erpConversationAgent.shiftDateKey(today, 1), end: window.erpConversationAgent.shiftDateKey(today, 1) };
    if (value === "this_week") { const day = new Date(`${today}T00:00:00Z`).getUTCDay(); const start = window.erpConversationAgent.shiftDateKey(today, day === 0 ? -6 : 1 - day); return { start, end: window.erpConversationAgent.shiftDateKey(start, 6) }; }
    if (value === "next_week") { const day = new Date(`${today}T00:00:00Z`).getUTCDay(); const thisMonday = window.erpConversationAgent.shiftDateKey(today, day === 0 ? -6 : 1 - day); const start = window.erpConversationAgent.shiftDateKey(thisMonday, 7); return { start, end: window.erpConversationAgent.shiftDateKey(start, 6) }; }
    if (/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return { start: value, end: value };
    return { start: today, end: today };
  }
  function plannerEventsFromArgs(args = {}) {
    const sources = [args.lastResult, ...(args.previousResults || []).slice().reverse()];
    for (const source of sources) if (Array.isArray(source?.events)) return source.events;
    return [];
  }
  function plannerQueryEvents(args = {}) {
    const range = plannerDateRange(args.dateRange || args.date || "today"); const venue = String(args.venue || "");
    const matched = events.filter((event) => eventDateKeys(event).some((date) => date >= range.start && date <= range.end) && (!venue || eventVenueMatches(event, venue)));
    return { events: matched, range, venue };
  }
  function plannerEventDetail(args = {}) { const selected = plannerEventsFromArgs(args); return { events: selected.map((event) => ({ id: event.id, venue: eventVenue(event), organizer: event.companyName || event.eventName, eventName: event.eventName, guestCount: event.guestCount, dates: eventDateKeys(event), eventType: event.eventType })) }; }
  function plannerEventStructuredData(args = {}) { const selected = args.event ? [args.event] : plannerEventsFromArgs(args); return { events: selected.map((event) => window.BANQUET_ERP_EVENT_STRUCTURED_DATA.buildEventStructuredData(event)) }; }
  function plannerVenueTimeline() { return window.BANQUET_ERP_VENUE_TIMELINE.buildVenueTimeline(events); }
  function plannerVenueEvent(direction, args = {}) { const timeline = plannerVenueTimeline(); const venue = args.venue || ""; const at = args.atDateTime || args.beforeDateTime || args.afterDateTime || new Date().toISOString(); const resolver = direction === "previous" ? "getPreviousVenueEvent" : direction === "current" ? "getCurrentVenueEvent" : "getNextVenueEvent"; const dateKey = direction === "previous" ? "beforeDateTime" : direction === "current" ? "atDateTime" : "afterDateTime"; return { venue, atDateTime: at, event: window.BANQUET_ERP_VENUE_TIMELINE[resolver]({ timeline, venue, [dateKey]: at }) }; }
  async function plannerVenueTransitions() { const hallCurrentStates = await request("hall_current_states?select=*&order=updated_at.desc&limit=100"); return window.BANQUET_ERP_VENUE_TRANSITION.buildVenueTransitions(events, { hallCurrentStates }); }
  async function plannerVenueTransition(args = {}) { const result = await plannerVenueTransitions(); return { transition: window.BANQUET_ERP_VENUE_TRANSITION.getVenueTransition({ transitions: result.transitions, venue: args.venue, fromEventOrderId: args.fromEventOrderId, toEventOrderId: args.toEventOrderId }) }; }
  async function plannerUpcomingTransitions(args = {}) { const result = await plannerVenueTransitions(); return { transitions: window.BANQUET_ERP_VENUE_TRANSITION.getUpcomingTransitions({ transitions: result.transitions, startDate: args.startDate, endDate: args.endDate }) }; }
  function plannerEventSchedule(args = {}) { const selected = plannerEventsFromArgs(args); const pattern = args.filter === "coffee_break" ? /커피\s*브레이크|커피브레이크|coffee\s*break/i : args.filter === "meal" ? /중식|석식|식사|뷔페|lunch|dinner/i : null; const seen = new Set(); const items = selected.flatMap((event) => (event.schedule || []).filter((row) => !pattern || pattern.test([row.content, row.type, row.scheduleType].join(" "))).map((row) => { const date = String(row.date || row.scheduleDate || row.schedule_date || eventDateKeys(event)[0] || "").slice(0, 10); const time = String(row.time || row.startTime || row.start_time || "").slice(0, 5); const venue = row.venue || row.location || eventVenue(event); const explicitPeople = Number(row.people ?? row.pax ?? row.guestCount); return { ...row, eventOrderId: event.id, date, time, venue, venueLabel: window.BANQUET_ERP_VENUE_UTILS?.formatVenueShort(venue) || venue, organizer: event.companyName || event.organizer || event.eventName, people: Number.isFinite(explicitPeople) && explicitPeople > 0 ? explicitPeople : Number(event.guestCount) || null, peopleSource: Number.isFinite(explicitPeople) && explicitPeople > 0 ? "schedule" : Number(event.guestCount) > 0 ? "event" : "unknown", guestCount: event.guestCount }; })).filter((row) => { const key = `${row.eventOrderId}|${row.date}|${row.time}|${args.filter || row.content || "schedule"}`; if (seen.has(key)) return false; seen.add(key); return true; }); return { resultType: "schedule_occurrences", category: args.filter || "schedule", count: items.length, items, schedules: items, events: selected }; }
  function plannerEventItems(args = {}) { const selected = plannerEventsFromArgs(args); const pattern = args.filter === "coffee_break" ? /커피|coffee|다과|쿠키|차\b/i : null; return { events: selected, items: selected.flatMap((event) => (event.items || []).filter((row) => !pattern || pattern.test([row.item_name, row.name, row.description].join(" "))).map((row) => ({ ...row, eventOrderId: event.id, organizer: event.companyName || event.eventName }))) }; }
  function plannerEventNotes(args = {}) { const selected = plannerEventsFromArgs(args); const reinformOnly = args.filter === "reinform"; return { events: selected, notes: selected.map((event) => ({ eventOrderId: event.id, venue: eventVenue(event), organizer: event.companyName || event.eventName, layout: event.layoutText || "", others: event.othersText || event.internalMemo || "", notes: (event.notes || []).map((row) => row.content).filter(Boolean) })).map((row) => reinformOnly ? { ...row, layout: /re-?inform|재인폼/i.test(row.layout) ? row.layout : "", others: /re-?inform|재인폼/i.test(row.others) ? row.others : "", notes: row.notes.filter((value) => /re-?inform|재인폼/i.test(value)) } : row).filter((row) => row.layout || row.others || row.notes.length) }; }
  function plannerEventAttachments(args = {}) { const selected = plannerEventsFromArgs(args); return { events: selected, attachments: selected.flatMap((event) => (event.attachments || []).map((row) => ({ ...row, eventOrderId: event.id }))) }; }
  function plannerNextSetupTasks(args = {}) { const today = board.getActualTodaySeoul(); const tasks = (board.getPersistentSetupTasks?.() || []).filter((task) => task.completed !== true && (!args.scheduledOnOrBeforeToday || String(task.scheduledDate || task.metadata?.scheduledDate || "") <= today)).sort((left, right) => String(left.scheduledDate || "").localeCompare(String(right.scheduledDate || "")) || String(left.scheduledTime || "").localeCompare(String(right.scheduledTime || ""))); return { today, tasks }; }
  async function plannerCurrentSetupState() { return { states: await request("hall_current_states?select=*&order=updated_at.desc&limit=100") }; }
  function plannerResolveNextEvent(args = {}) { const selected = plannerEventsFromArgs(args); const pairs = selected.map((event) => { const date = eventDateKeys(event).at(-1) || board.getActualTodaySeoul(); const time = (event.schedule || []).map((row) => row.time).filter(Boolean).sort().at(-1) || "23:59"; const next = board.resolveNextEventForVenue({ venue: eventVenue(event), afterDateTime: `${date}T${time}`, events, excludeEventOrderId: event.id }); return { current: event, next: next?.event || null, nextDate: next?.date || "", nextTime: next?.time || "", venue: eventVenue(event) }; }).filter((row) => row.next); return { events: selected, pairs }; }
  function plannerLayoutInfo(args = {}) { const source = args.lastResult?.pairs ? args.lastResult : (args.previousResults || []).slice().reverse().find((row) => row?.pairs) || {}; return { pairs: (source.pairs || []).map((pair) => ({ ...pair, currentLayout: pair.current?.layoutText || "", nextLayout: pair.next?.layoutText || "", changed: String(pair.current?.layoutText || "").trim() !== String(pair.next?.layoutText || "").trim() })) }; }
  async function plannerAssetStatus(args = {}) { const term = encodeURIComponent(`*${String(args.asset || args.term || "").replace(/[,*()]/g, "") }*`); return { assets: await request(`banquet_assets?select=id,asset_name,quantity,location&asset_name=ilike.${term}&limit=100`) }; }
  function plannerResult(execution, action) { return execution.results.slice().reverse().find((row) => row.action === action)?.data || null; }
  function plannerNumber(row) { return Number(row?.quantity ?? row?.item_quantity ?? row?.qty ?? row?.metadata?.quantity); }
  function plannerDateLabel(value) { const match = String(value || "").match(/\d{4}-(\d{2})-(\d{2})/); return match ? `${Number(match[1])}/${String(Number(match[2])).padStart(2, "0")}` : "날짜 미정"; }
  function plannerOccurrenceLine(row) { return `${plannerDateLabel(row.date)} ${row.venueLabel || row.venue || "장소 미정"} · ${row.organizer || "주최 미정"}${row.time ? ` · ${row.time}` : ""} · ${Number(row.people) > 0 ? `${Number(row.people)}명` : "인원 미확인"}`; }
  function renderScheduleOccurrences(data, plan) {
    const items = Array.isArray(data?.items) ? data.items : []; const known = items.filter((row) => Number(row.people) > 0); const totalPeople = known.reduce((sum, row) => sum + Number(row.people), 0); const unknown = items.length - known.length;
    if (plan.responseMode === "count") return { answer: `조건에 맞는 일정은 ${items.length}건입니다.`, ttsText: `조건에 맞는 일정은 ${items.length}건이에요.` };
    const title = `커피브레이크는 총 ${items.length}건입니다.`; let body = "";
    if (plan.responseMode === "grouped_list") { const groups = new Map(); items.forEach((row) => { const key = plan.groupBy === "date" ? plannerDateLabel(row.date) : row.venueLabel || row.venue || "장소 미정"; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(row); }); body = [...groups].map(([label, rows]) => `${label}\n${rows.map((row) => `- ${plannerOccurrenceLine(row)}`).join("\n")}`).join("\n\n"); }
    else body = items.map((row) => `- ${plannerOccurrenceLine(row)}`).join("\n");
    const people = plan.includePeople ? `\n\n확인된 총 인원: ${totalPeople}명${unknown ? `\n${unknown}건은 이벤오더에 인원이 명시되어 있지 않습니다.` : ""}` : "";
    return { answer: `${title}${body ? `\n\n${body}` : ""}${people}`, ttsText: `커피브레이크는 ${items.length}건${known.length ? `, 확인된 인원은 ${totalPeople}명` : ""}이에요.` };
  }
  function tryRenderPlannerFollowup(text) {
    const prior = conversationContext.planner?.structuredResult; if (prior?.resultType !== "schedule_occurrences" || !Array.isArray(prior.items) || !prior.items.length) return false;
    const isFollowup = /그중|그\s*중|몇\s*명|인원|(?:행사장|홀|장소|날짜|요일)\s*별|부라노|카프리|컨벤션|페스타|올리비아/.test(text); if (!isFollowup) return false;
    const venueQuery = String(text).match(/부라노(?:\s*(?:전체|all|[123]))?|카프리(?:\s*(?:전체|all|[123]))?|컨벤션(?:\s*(?:ab|a|b))?|페스타|올리비아/i)?.[0] || "";
    const items = venueQuery ? prior.items.filter((row) => window.BANQUET_ERP_VENUE_UTILS?.spacesOverlap?.(row.venue, venueQuery) || String(row.venueLabel || row.venue).includes(venueQuery)) : prior.items;
    const intent = window.erpConversationAgent.inferPlannerResponseIntent(text, { responseMode: /몇\s*명|인원/.test(text) ? "aggregate" : conversationContext.planner.responseMode, groupBy: conversationContext.planner.groupBy, includePeople: true });
    if (intent.responseMode === "aggregate") { const known = items.filter((row) => Number(row.people) > 0); const total = known.reduce((sum, row) => sum + Number(row.people), 0); const unknown = items.length - known.length; showMessage(`확인된 인원은 총 ${total}명입니다.${unknown ? `\n${unknown}건은 인원이 명시되어 있지 않습니다.` : ""}`, true, `확인된 인원은 총 ${total}명이에요.`); }
    else { const rendered = renderScheduleOccurrences({ ...prior, items, count: items.length }, intent); showMessage(rendered.answer, true, rendered.ttsText); }
    saveConversationContext({ ...conversationContext, lastDomain: "planner", lastResults: items.slice(0, 100), planner: { ...conversationContext.planner, responseMode: intent.responseMode, groupBy: intent.groupBy || "", structuredResult: { ...prior, items, count: items.length } } }); renderAiContext(); aiInput.value = ""; return true;
  }
  function formatPlannerExecution(execution, question) {
    const actions = new Set(execution.results.map((row) => row.action)); const eventData = plannerResult(execution, "query_events") || {}; const matchedEvents = eventData.events || [];
    let answer = ""; let ttsText = "";
    if (actions.has("get_event_schedule") && /커피|coffee/i.test(question)) {
      const scheduleData = plannerResult(execution, "get_event_schedule") || {}; const schedules = scheduleData.schedules || []; const items = plannerResult(execution, "get_event_items")?.items || [];
      const explicit = items.map(plannerNumber).filter(Number.isFinite); const people = [...new Map(matchedEvents.map((event) => [String(event.id), Number(event.guestCount) || 0])).values()].reduce((sum, value) => sum + value, 0);
      const rendered = renderScheduleOccurrences(scheduleData, execution.plan); answer = rendered.answer; ttsText = rendered.ttsText;
      if (explicit.length && execution.plan.responseMode === "count") { answer += ` 이벤오더에 명시된 수량은 총 ${explicit.reduce((sum, value) => sum + value, 0)}개입니다.`; ttsText += ` 명시 수량은 ${explicit.reduce((sum, value) => sum + value, 0)}개예요.`; }
    } else if (actions.has("get_event_schedule") && /식사|중식|석식|몇\s*명/i.test(question)) {
      const schedules = plannerResult(execution, "get_event_schedule")?.schedules || []; const people = schedules.reduce((sum, row) => sum + (Number(row.people) || Number(row.guestCount) || 0), 0);
      answer = `${schedules.length}건의 식사 일정이 있으며 준비 인원은 총 ${people}명입니다.\n${schedules.map((row) => `${row.venue} · ${row.organizer} · ${row.time || "시간 미정"} · ${Number(row.people) || Number(row.guestCount) || 0}명`).join("\n")}`;
      ttsText = `식사 일정은 ${schedules.length}건, 총 ${people}명이에요.`;
    } else if (actions.has("get_next_setup_tasks")) {
      const data = plannerResult(execution, "get_next_setup_tasks") || {}; const tasks = data.tasks || [];
      answer = tasks.length ? tasks.map((task, index) => { const linked = events.find((event) => String(event.id) === String(task.eventOrderId)); const date = task.scheduledDate || task.metadata?.scheduledDate || "날짜 미정"; const timing = date < data.today ? "지연" : "오늘"; return `${index + 1}. [${timing}] ${task.venue} · ${linked?.companyName || task.title || "행사"}${task.scheduledTime ? ` · ${task.scheduledTime}` : ""}`; }).join("\n") : "오늘까지 해야 할 미완료 다음 세팅은 없습니다.";
      ttsText = tasks.length ? `남은 다음 세팅은 ${tasks.length}건이에요. 가장 먼저 ${tasks[0].venue} 세팅을 확인해 주세요.` : "오늘까지 남은 다음 세팅은 없어요.";
    } else if (actions.has("get_event_notes")) {
      const notes = plannerResult(execution, "get_event_notes")?.notes || [];
      answer = notes.length ? notes.map((row) => `${row.venue} · ${row.organizer}\n${[row.layout, row.others, ...(row.notes || [])].filter(Boolean).join(" / ")}`).join("\n\n") : "조건에 맞는 행사에서 별도 특이사항을 찾지 못했습니다.";
      ttsText = notes.length ? `특이사항이 있는 행사는 ${notes.length}건이에요. ${notes.map((row) => `${row.venue} ${row.organizer}`).join(", ")}입니다.` : "별도 특이사항은 없어요.";
    } else if (actions.has("get_layout_info")) {
      const pairs = (plannerResult(execution, "get_layout_info")?.pairs || []).filter((row) => row.changed);
      answer = pairs.length ? pairs.map((row) => `${row.venue} · ${row.current.companyName || row.current.eventName} → ${row.next.companyName || row.next.eventName}\n${row.currentLayout || "현재 세팅 미등록"} → ${row.nextLayout || "다음 세팅 미등록"}`).join("\n\n") : "오늘 행사 종료 후 레이아웃 변경이 확인되는 홀은 없습니다.";
      ttsText = pairs.length ? `행사 종료 후 세팅을 바꿔야 하는 홀은 ${pairs.length}곳이에요. ${pairs.map((row) => row.venue).join(", ")}입니다.` : "행사 종료 후 세팅 변경이 확인되는 홀은 없어요.";
    } else if (actions.has("get_beverage_inventory")) {
      const data = plannerResult(execution, "get_beverage_inventory"); answer = data?.text || data?.answer || "음주류 재고 결과를 확인하지 못했습니다."; ttsText = data?.ttsText || answer.split("\n")[0];
    } else if (actions.has("get_asset_status")) {
      const assets = plannerResult(execution, "get_asset_status")?.assets || []; answer = assets.length ? assets.map((row) => `${row.asset_name} · ${row.quantity ?? "수량 미입력"}${row.location ? ` · ${row.location}` : ""}`).join("\n") : "조건에 맞는 자산을 찾지 못했습니다."; ttsText = assets.length ? `조건에 맞는 자산은 ${assets.length}건이에요.` : answer;
    } else if (actions.has("get_current_setup_state")) {
      const states = plannerResult(execution, "get_current_setup_state")?.states || []; answer = states.length ? states.map((row) => `${row.venue_name || row.space_name || "홀"} · ${row.layout_type || row.setup_summary || row.status || "상태 미입력"}`).join("\n") : "저장된 현재 세팅 상태가 없습니다."; ttsText = states.length ? `현재 세팅 상태는 ${states.length}곳에 저장돼 있어요.` : answer;
    } else if (actions.has("get_event_attachments")) {
      const attachments = plannerResult(execution, "get_event_attachments")?.attachments || []; answer = attachments.length ? `첨부자료 ${attachments.length}건이 있습니다.\n${attachments.map((row) => row.original_name || row.file_name || "첨부파일").join("\n")}` : "조건에 맞는 첨부자료가 없습니다."; ttsText = attachments.length ? `첨부자료는 ${attachments.length}건이에요.` : answer;
    } else if (matchedEvents.length) {
      answer = matchedEvents.map((event) => `${eventVenue(event)} · ${event.companyName || event.eventName} · ${event.guestCount || "인원 미정"}명`).join("\n");
      ttsText = `조건에 맞는 행사는 ${matchedEvents.length}건이에요.`;
    } else answer = "조건에 맞는 저장 데이터를 찾지 못했습니다.";
    if (execution.failures.length) answer += `\n\n일부 조회 실패: ${execution.failures.map((failure) => `${failure.action} (${failure.message})`).join(", ")}`;
    return { answer, ttsText: ttsText || answer.split("\n")[0], structuredResult: plannerResult(execution, "get_event_schedule")?.resultType ? plannerResult(execution, "get_event_schedule") : null };
  }
  async function tryRunReadPlanner(text, fastRoute) {
    if (tryRenderPlannerFollowup(text)) return true;
    if (!window.erpConversationAgent.shouldUsePlanner(text, fastRoute, conversationContext)) return false;
    try {
      const plan = await window.erpConversationAgent.requestPlanner({ question: text, context: { actualToday: board.getActualTodaySeoul(), selectedDate: board.getSelectedBoardDate(), lastDomain: conversationContext.lastDomain, lastResults: conversationContext.lastResults || [] }, registry: actionRegistry, maxSteps: 4, request: async (payload) => { const response = await fetch(`${constants.supabaseConfig.url}/functions/v1/event-order-ai-chat`, { method: "POST", headers: { apikey: constants.supabaseConfig.anonKey, Authorization: `Bearer ${constants.supabaseConfig.anonKey}`, "Content-Type": "application/json" }, body: JSON.stringify(payload) }); const body = await response.json().catch(() => ({})); if (!response.ok) throw new Error(body.message || "ERP 조회 계획을 만들지 못했습니다."); return body.plan || body; } });
      const execution = await window.erpConversationAgent.executePlannerPlan(plan, actionRegistry, { question: text, actualToday: board.getActualTodaySeoul(), selectedDate: board.getSelectedBoardDate() });
      if (!execution.ok) return false;
      const formatted = formatPlannerExecution(execution, text); showMessage(formatted.answer, true, formatted.ttsText);
      const lastEvents = plannerResult(execution, "query_events")?.events || []; const rawResults = formatted.structuredResult?.items || lastEvents.map(eventContext); saveConversationContext({ ...conversationContext, lastDomain: "planner", lastResults: rawResults.slice(0, 100), planner: { goal: plan.goal, responseMode: plan.responseMode, groupBy: plan.groupBy || "", structuredResult: formatted.structuredResult || null } }); renderAiContext(); aiInput.value = ""; return true;
    } catch (error) { console.warn("ERP read planner fallback", error); return false; }
  }
  let settingAdvisorRows = [];
  let pendingEventQuery = null;
  let pendingSettingExecutionPlan = null;
  let speechRecognition = null;
  let speechListening = false;
  let speechBaseText = "";
  let speechFinalText = "";
  let speechErrorMessage = "";
  let speechRawTranscript = "";
  let speechSubmitPending = false;
  let voiceConversationEnabled = false;
  let voiceRequestProcessing = false;
  let voiceTtsSpeaking = false;
  let speechStartPending = false;
  let voiceRestartTimer = null;
  let voiceStartFailures = 0;
  let speechVenueAliases = [];
  let speechNormalization = { matchedVenue: "", confidence: 0 };
  let fieldAiAutoSubmit = false;
  let fieldAiAwaitingAnswer = false;
  let briefingActionInProgress = false;
  let voiceReplyEnabled = false;
  let lastSpokenText = "";
  let ttsSettings = loadTtsSettings();
  let highQualityAudio = null;
  let highQualityAudioUrl = "";
  let ttsPlaybackId = 0;
  let cachedKoreanVoices = [];
  let selectedBrowserVoice = null;

  function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char])); }
  function storedUser() { try { const value = JSON.parse(localStorage.getItem(constants.authStorageKey) || "null"); return constants.loginAccounts.find((account) => account.id === value?.id && account.role === value?.role) || null; } catch { return null; } }
  function cachedEvents() { try { const value = JSON.parse(localStorage.getItem(cacheKey) || "null"); return Array.isArray(value?.events) ? value.events : []; } catch { return []; } }
  function formatDate(value) { return new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "long" }).format(new Date(`${value}T00:00:00`)); }
  function render() { window.BANQUET_ERP_BEVERAGE_INVENTORY?.setEvents(events); board.render({ events }); dateLabel.textContent = formatDate(board.getSelectedDate()); }
  function localDateKey(date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
  function moveBoardDate(step) {
    const current = board.getSelectedDate();
    const date = new Date(`${current}T12:00:00`);
    date.setDate(date.getDate() + step);
    const next = localDateKey(date);
    console.debug("board date move", { step, current, next });
    board.setSelectedDate(next);
    render();
  }
  async function request(path, options = {}) {
    const method = String(options.method || "GET").toUpperCase();
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) constants.assertSafeSupabaseWriteTarget?.(constants.supabaseConfig.url);
    const response = await fetch(`${constants.supabaseConfig.url}/rest/v1/${path}`, { ...options, headers: { apikey: constants.supabaseConfig.anonKey, Authorization: `Bearer ${constants.supabaseConfig.anonKey}`, "Content-Type": "application/json", ...(options.headers || {}) } });
    const text = await response.text();
    if (!response.ok) {
      const error = new Error(`Supabase ${response.status}`); error.status = response.status; error.body = text;
      throw error;
    }
    return text ? JSON.parse(text) : null;
  }
  async function loadSpeechVenueAliases() {
    try {
      const [aliases, venues] = await Promise.all([request("venue_aliases?select=alias_name,venue_id&is_active=eq.true"), request("venues?select=id,venue_name&is_active=eq.true")]);
      const venueNames = new Map((venues || []).map((venue) => [String(venue.id), venue.venue_name]));
      speechVenueAliases = [...(aliases || []).map((row) => ({ alias: row.alias_name, canonical: venueNames.get(String(row.venue_id)) || "" })), ...(venues || []).map((row) => ({ alias: row.venue_name, canonical: row.venue_name }))].filter((row) => row.alias && row.canonical);
    } catch (error) { console.debug("speech venue aliases unavailable", error); speechVenueAliases = []; }
  }
  async function childRows(table, ids, order) {
    const result = []; const pageSize = 1000; const batchSize = 50;
    for (let start = 0; start < ids.length; start += batchSize) {
      const filter = `in.(${ids.slice(start, start + batchSize).join(",")})`;
      for (let offset = 0; ; offset += pageSize) { const page = await request(`${table}?select=*&event_order_id=${filter}&order=${order}&limit=${pageSize}&offset=${offset}`); result.push(...page); if (page.length < pageSize) break; }
    }
    return result;
  }
  async function approvedEventAttachments(ids) {
    if (!ids.length) return {};
    try {
      const links = await request(`file_links?select=entity_id,file_id,link_type&entity_type=eq.event_order&entity_id=in.(${ids.map(encodeURIComponent).join(",")})&order=sort_order.asc,created_at.asc`);
      const fileIds = [...new Set((links || []).map((row) => row.file_id).filter(Boolean))]; if (!fileIds.length) return {};
      const files = await request(`files?select=id,bucket,storage_path,original_filename,file_type,mime_type,description&id=in.(${fileIds.map(encodeURIComponent).join(",")})`); const byId = new Map((files || []).map((file) => [String(file.id), file]));
      return (links || []).reduce((result, link) => { const file = byId.get(String(link.file_id)); if (file) (result[link.entity_id] ||= []).push({ ...file, linkType: link.link_type || "attachment", approved: true }); return result; }, {});
    } catch (error) { console.debug("event attachment analytics unavailable", error); return {}; }
  }
  function grouped(rows) { return rows.reduce((map, row) => { (map[row.event_order_id] ||= []).push(row); return map; }, {}); }
  function rememberConversation(user, answer) { recentConversation.push({ user, answer }); recentConversation = recentConversation.slice(-3); }
  function loadActiveEventContexts() { try { const value = JSON.parse(sessionStorage.getItem(activeEventContextKey) || "[]"); return Array.isArray(value) ? value.slice(0, 3) : []; } catch { return []; } }
  function loadSettingAdvisorContext() { try { return JSON.parse(sessionStorage.getItem(settingAdvisorContextKey) || "null"); } catch { return null; } }
  function loadConversationContext() { try { return { event: null, setting: null, asset: null, venue: null, lastDomain: "", lastResults: [], ...JSON.parse(sessionStorage.getItem(conversationContextKey) || "{}") }; } catch { return { event: null, setting: null, asset: null, venue: null, lastDomain: "", lastResults: [] }; } }
  function saveConversationContext(next) { conversationContext = conversationAgent.save(next); }
  function rememberDomainContext(domain, value) { saveConversationContext({ ...conversationContext, [domain]: value, lastDomain: domain }); renderAiContext(); }
  function answerEventOrderAnalytics(question) {
    const result = window.BANQUET_ERP_EVENT_ORDER_ANALYTICS?.answerQuestion(question, events, conversationContext.analytics || null);
    if (!result) return null;
    saveConversationContext({ ...conversationContext, analytics: result.context, lastDomain: "eventAnalytics" });
    return result;
  }
  function rememberSettingAdvisor(row) {
    settingAdvisorContext = { space: row.space, currentEventOrderId: row.currentEvent?.id || null, nextEventOrderId: row.nextEvent.id, anchorDate: row.anchorDate };
    try { sessionStorage.setItem(settingAdvisorContextKey, JSON.stringify(settingAdvisorContext)); } catch { /* session storage unavailable */ }
    row.nextEvent.sourceLayoutId ||= row.nextLayout?.sourceLayoutId || row.savedLayout?.id || null;
    rememberActiveEvent(row.nextEvent);
    rememberDomainContext("venue", { name: row.space });
    rememberDomainContext("setting", { ...settingAdvisorContext, nextLayout: row.nextLayout, nextDate: row.nextDate, nextStart: row.nextStart });
    renderAiContext();
  }
  function renderAiContext() {
    if (!aiContextLabel || !aiContextText) return;
    const domain = conversationContext.lastDomain; const recent = domain === "setting" ? conversationContext.setting : domain === "event" ? conversationContext.event : domain === "asset" ? conversationContext.asset : null;
    const label = domain === "setting" ? recent?.space : domain === "event" ? recent?.venue || recent?.eventName : domain === "asset" ? recent?.assetName || recent?.query : "";
    if (!label) { aiContextLabel.hidden = true; aiContextText.textContent = ""; return; }
    aiContextText.textContent = `컨텍스트: ${label}`;
    aiContextLabel.hidden = false;
  }
  function clearRecentEventSettingContext() {
    activeEventContexts = []; settingAdvisorContext = null; settingAdvisorRows = []; pendingEventQuery = null;
    try { sessionStorage.removeItem(activeEventContextKey); sessionStorage.removeItem(settingAdvisorContextKey); } catch { /* session storage unavailable */ }
    saveConversationContext({ ...conversationContext, event: null, setting: null, venue: null, lastDomain: "", lastResults: (conversationContext.lastResults || []).filter((item) => item.domain !== "event") });
    renderAiContext();
  }
  function rememberActiveEvent(event) {
    const context = { eventOrderId: event.id, eventName: event.eventName, venue: event.venue || event.schedule?.map((row) => row.venue).find(Boolean) || "", eventDate: eventDateKeys(event)[0] || "", guestCount: event.guestCount ?? "", storagePath: event.storagePath || "", originalFilename: event.originalFilename || "", sourceLayoutId: event.sourceLayoutId || null };
    activeEventContexts = [context, ...activeEventContexts.filter((item) => item.eventOrderId !== context.eventOrderId)].slice(0, 3);
    try { sessionStorage.setItem(activeEventContextKey, JSON.stringify(activeEventContexts)); } catch { /* session storage unavailable */ }
    rememberDomainContext("event", { ...conversationContext.event, ...context });
    renderAiContext();
  }
  async function refresh() {
    status.textContent = "최신 일정 동기화 중";
    try {
      const rows = await request("event_orders?select=*&order=created_at.desc"); const ids = rows.map((row) => row.id);
      if (!ids.length) { events = []; render(); return { ok: true }; }
      const [dates, schedules, items, notes, attachmentMap] = await Promise.all([childRows("event_calendar_dates", ids, "calendar_date.asc,id.asc"), childRows("event_schedules", ids, "created_at.asc,id.asc"), childRows("event_items", ids, "created_at.asc,id.asc"), childRows("event_notes", ids, "created_at.asc,id.asc"), approvedEventAttachments(ids)]);
      const byDate = grouped(dates); const bySchedule = grouped(schedules); const byItem = grouped(items); const byNote = grouped(notes);
      events = rows.map((row) => ({ ...row, id: row.id, eventName: row.event_name || "", companyName: row.company_name || row.organizer || "", startDate: row.start_date || "", endDate: row.end_date || "", eventDateTime: row.event_datetime || "", venue: row.venue || "", guestCount: row.guest_count ?? "", eventType: row.event_type || "", mealTypes: row.meal_types || [], internalMemo: row.internal_memo || "", storagePath: row.storage_path || "", originalFilename: row.original_filename || "", layoutText: row.layout_text || row.layout_eqp || row.layout_type || row.layout || "", beveragesText: row.beverages_text || row.beverage || row.bev || "", othersText: row.others_text || row.others || row.special_requests || "", calendarDates: (byDate[row.id] || []).map((item) => item.calendar_date), schedule: (bySchedule[row.id] || []).map((item) => ({ ...item, id: item.id, date: item.schedule_date || "", time: item.schedule_time || "", endTime: item.end_time || item.schedule_end_time || "", content: item.content || "", venue: item.venue || "", people: item.people ?? "" })), items: byItem[row.id] || [], notes: byNote[row.id] || [], attachments: attachmentMap[row.id] || [] }));
      localStorage.setItem(cacheKey, JSON.stringify({ version: 6, savedAt: Date.now(), events })); render(); status.textContent = "최신 일정 동기화 완료"; return { ok: true };
    } catch (error) { console.error(error); status.textContent = events.length ? "저장된 일정 표시 중 · 동기화 재시도 필요" : "일정을 불러오지 못했습니다"; return { ok: false, error }; }
  }
  function selectedEvents(date = board.getSelectedDate()) { return events.filter((event) => eventDateKeys(event).includes(date)); }
  function boardCommandDate(text) { if (/내일/.test(text)) return shiftDateKey(seoulTodayKey(), 1); if (/오늘/.test(text)) return seoulTodayKey(); return board.getSelectedDate(); }
  function commandVenueMatches(event, text) {
    const generic = venueTerm(text); return generic ? eventVenueMatches(event, generic) : true;
  }
  function aiContext(question = "") {
    const selectedDate = boardCommandDate(question); const candidates = selectedEvents(selectedDate).filter((event) => commandVenueMatches(event, question));
    return { selectedDate, expandedSpaceGroups: [...document.querySelectorAll("[data-space-group-toggle][aria-expanded=true]")].map((node) => node.dataset.spaceGroupToggle), events: candidates.map((event) => ({ eventOrderId: event.id, eventName: event.eventName, venue: event.venue || eventVenue(event), guestCount: event.guestCount, schedules: event.schedule.map((row) => ({ scheduleId: row.id, date: row.date, time: row.time, content: row.content, venue: row.venue, people: row.people })) })), recentConversation: recentConversation.slice(-3) };
  }
  function scheduleTimeFromText(text) {
    const match = String(text).match(/(?:(오전|오후)\s*)?(\d{1,2})\s*시(?:\s*(?:(\d{1,2})\s*분|(반)))?/); if (!match) return "";
    let hour = Number(match[2]); const minute = match[4] ? 30 : Number(match[3] || 0); if (match[1] === "오후" && hour < 12) hour += 12; if (match[1] === "오전" && hour === 12) hour = 0;
    return hour <= 23 && minute <= 59 ? `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}` : "";
  }
  async function interpret(userText, selection = null) {
    const boardContext = aiContext(userText); const response = await fetch(`${constants.supabaseConfig.url}/functions/v1/event-order-ai-chat`, { method: "POST", headers: { apikey: constants.supabaseConfig.anonKey, Authorization: `Bearer ${constants.supabaseConfig.anonKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ mode: "board_command", question: userText, boardContext, selection }) });
    const body = await response.json(); if (!response.ok) throw new Error(body.message || "AI 해석 실패"); const proposal = body.proposal || {};
    if (proposal.intent === "add_schedule") { proposal.change ||= {}; proposal.change.date = boardContext.selectedDate; proposal.change.time = scheduleTimeFromText(userText); if (!proposal.change.time) { proposal.needsClarification = true; proposal.question = "몇 시 일정인가요?"; } }
    return proposal;
  }
  function seoulTodayKey() {
    return window.erpConversationAgent.seoulTodayKey();
  }
  function shiftDateKey(key, days) { return window.erpConversationAgent.shiftDateKey(key, days); }
  function queryPeriod(text, anchorDate = board.getSelectedDate()) {
    const today = seoulTodayKey(); const resolved = window.erpConversationAgent.resolveDateReference(text, { selectedBoardDate: anchorDate, today }); const anchor = resolved.source === "selectedBoardDate" ? resolved.date : today; const weekday = new Date(`${anchor}T00:00:00Z`).getUTCDay(); const mondayOffset = weekday === 0 ? -6 : 1 - weekday; const weekStart = shiftDateKey(anchor, mondayOffset);
    if (/지난\s*주/.test(text)) { const start = shiftDateKey(weekStart, -7); return { start, end: shiftDateKey(start, 6), label: "지난 주" }; }
    if (/다음\s*주/.test(text)) { const start = shiftDateKey(weekStart, 7); return { start, end: shiftDateKey(start, 6), label: "다음 주" }; }
    if (/이번\s*주/.test(text)) return { start: weekStart, end: shiftDateKey(weekStart, 6), label: "이번 주" };
    if (/다음\s*달/.test(text)) { const next = new Date(`${anchor.slice(0, 7)}-01T00:00:00Z`); next.setUTCMonth(next.getUTCMonth() + 1); const start = next.toISOString().slice(0, 10); next.setUTCMonth(next.getUTCMonth() + 1); return { start, end: shiftDateKey(next.toISOString().slice(0, 10), -1), label: "다음 달" }; }
    if (/이번\s*달/.test(text)) { const start = `${anchor.slice(0, 7)}-01`; const next = new Date(`${start}T00:00:00Z`); next.setUTCMonth(next.getUTCMonth() + 1); return { start, end: shiftDateKey(next.toISOString().slice(0, 10), -1), label: "이번 달" }; }
    if (/내일/.test(text)) { const key = shiftDateKey(today, 1); return { start: key, end: key, label: "내일" }; }
    if (/어제/.test(text)) { const key = shiftDateKey(today, -1); return { start: key, end: key, label: "어제" }; }
    if (/오늘/.test(text)) return { start: today, end: today, label: "오늘" };
    if (resolved.source === "selectedBoardDate") return { start: resolved.date, end: resolved.date, label: "선택한 날짜" };
    const direct = text.match(/(?:(\d{4})\s*(?:년|[.\/-]))?\s*(\d{1,2})\s*(?:월|[.\/-])\s*(\d{1,2})\s*(?:일)?/);
    if (direct) { const key = `${direct[1] || today.slice(0, 4)}-${String(direct[2]).padStart(2, "0")}-${String(direct[3]).padStart(2, "0")}`; return { start: key, end: key, label: `${Number(direct[2])}/${Number(direct[3])}` }; }
    return null;
  }
  function normalizedVenue(value) { const codes = window.BANQUET_ERP_VENUE_UTILS?.normalizeVenueList(value) || []; return codes.length ? codes.join("+") : String(value || "").toUpperCase().replace(/\s+/g, ""); }
  function venueTerm(text) { const utils = window.BANQUET_ERP_VENUE_UTILS; const codes = utils?.normalizeVenueList(text) || []; if (codes.length) return codes.map((code) => utils.venueLabel(code)).join(" + "); const normalized = normalizedVenue(text); return normalized.includes("포이어") ? "포이어" : ""; }
  function eventVenueMatches(event, term) { if (!term) return true; const values = [event.venue, ...(event.schedule || []).map((row) => row.venue)]; const core = window.BANQUET_ERP_CORE_RULES; const termSet = core?.normalizeVenueSet(term); if (termSet?.size) return values.some((value) => core.venueMatchRank(value, term) > 0); return values.map(normalizedVenue).some((value) => value.includes(normalizedVenue(term))); }
  function eventDateKeys(event) { return [...new Set([...(event.calendarDates || []), event.startDate, event.endDate, String(event.eventDateTime || "").slice(0, 10), ...(event.schedule || []).map((row) => row.date)].filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)))].sort(); }
  function eventInPeriod(event, period) {
    if (!period) return true;
    const calendarDates = (event.calendarDates || []).filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key));
    if (calendarDates.some((key) => key >= period.start && key <= period.end)) return true;
    const start = /^\d{4}-\d{2}-\d{2}$/.test(event.startDate || "") ? event.startDate : String(event.eventDateTime || "").slice(0, 10);
    const end = /^\d{4}-\d{2}-\d{2}$/.test(event.endDate || "") ? event.endDate : start;
    if (/^\d{4}-\d{2}-\d{2}$/.test(start) && start <= period.end && (end || start) >= period.start) return true;
    return (event.schedule || []).some((row) => row.date >= period.start && row.date <= period.end);
  }
  function eventQueryType(text) { if (/(원본|엑셀).*(띄워|열어|보여|보기)|(?:띄워|열어|보여).*(원본|엑셀)/i.test(text)) return "open_event_original"; if (/(?:첨부|별도\s*파일|레이아웃\s*파일).*(?:있|보여|열어|목록)|(?:보여|열어).*(?:첨부|파일)/i.test(text)) return "get_event_attachments"; if (/실제.*(?:세팅|배치)|현장.*(?:세팅|기록)/i.test(text)) return "get_field_setup_observation"; if (/요청\s*사항|요청사항|비고|others?|다른\s*요청|특이\s*사항/i.test(text)) return "get_event_requests"; if (/레이아웃|배치|스쿨식|극장식|라운드|재인폼|re-?inform|음료|bev(?:erage)?|마이크|단상|장비|품목|아이템|식음/i.test(text)) return "get_event_document_section"; if (/인원|몇\s*명|guest/i.test(text)) return "get_event_guest_count"; if (/일정|스케줄|몇\s*시|점심|중식|런치|lunch|커피\s*브레이크|커피브레이크/i.test(text)) return "get_event_schedule"; return "find_events_by_period_space"; }
  function noteTexts(event, types) { const wanted = new Set(types); return (event.notes || []).filter((row) => wanted.has(String(row.note_type || "").toLowerCase())).map((row) => String(row.content || "").trim()).filter(Boolean); }
  function matchingItems(event, pattern) { return (event.items || []).filter((row) => pattern.test(`${row.item_name || ""} ${row.description || ""}`)); }
  function itemText(row) { return [row.item_name, row.quantity != null && row.quantity !== "" ? row.quantity : "", row.unit || ""].filter((value) => value !== "").join(" · "); }
  function eventDocumentView(event) { return { order: event, calendarDates: event.calendarDates || [], schedules: event.schedule || [], items: event.items || [], notes: event.notes || [], layoutEqp: event.layoutText || "", others: event.othersText || "", beverage: event.beveragesText || "", original: { storagePath: event.storagePath || "", originalFilename: event.originalFilename || "" } }; }
  function eventDocumentSection(text) { if (/레이아웃|배치|스쿨식|극장식|라운드|재인폼|re-?inform|lay\s*&?\s*out/i.test(text)) return "layout"; if (/음료|bev(?:erage)?|맥주|소주|와인|커피|차\b/i.test(text)) return "beverage"; if (/마이크|단상|장비|equipment|품목|아이템/i.test(text)) return "equipment"; if (/몇\s*시|일정|스케줄|점심|중식|런치|lunch|커피\s*브레이크|커피브레이크/i.test(text)) return "schedule"; return "requests"; }
  function sectionAnswer(event, text, forcedSection = "") { const document = eventDocumentView(event); const section = forcedSection || eventDocumentSection(text); if (section === "layout") { const values = extractedLayoutTexts(event); const fallback = fallbackLayoutTexts(event); const selected = values.length ? values : fallback; if (!selected.length) return { answer: "등록된 이벤오더에서 구체적인 레이아웃 요청은 확인되지 않습니다.", details: "" }; const joined = selected.join(" / "); return { answer: /re[- ]?inform|재인폼/i.test(joined) ? "레이아웃은 재인폼 예정으로 기재되어 있습니다." : `${values.length ? "LAY & OUT" : "OTHERS/비고"}에는 ${joined}으로 적혀 있습니다.`, details: "" }; } if (section === "beverage") { const values = [...new Set([document.beverage, ...noteTexts(event, ["bev", "beverage", "beverages", "fnb"]), ...matchingItems(event, /음료|bev(?:erage)?|맥주|소주|와인|콜라|사이다|커피|주스|생수/i).map(itemText)].map((value) => String(value || "").trim()).filter(Boolean))]; return { answer: values.length ? `BEV에는 ${values.join(" / ")}으로 기재되어 있습니다.` : "등록된 이벤오더에서 음료 요청은 확인되지 않습니다.", details: "" }; } if (section === "schedule") { const coffeeOnly = /커피\s*브레이크|커피브레이크/i.test(text); const lunchOnly = /점심|중식|런치|lunch/i.test(text); const rows = document.schedules.filter((row) => (!coffeeOnly || /커피\s*브레이크|커피브레이크|coffee\s*break/i.test(row.content)) && (!lunchOnly || /점심|중식|런치|lunch/i.test(row.content))); const label = coffeeOnly ? "커피브레이크" : lunchOnly ? "점심" : "일정"; return { answer: rows.length ? rows.map((row) => scheduleAnswerText(row)).join("\n") : `등록된 이벤오더에서 ${label} 정보는 확인되지 않습니다.`, details: "" }; } if (section === "equipment") { const term = /마이크/i.test(text) ? /마이크|mic/i : /단상/i.test(text) ? /단상|podium/i : /마이크|mic|단상|podium|장비|equipment|스크린|빔|프로젝터|태극기/i; const values = [...matchingItems(event, term).map(itemText), document.others, ...noteTexts(event, ["others", "equipment", "special_requests"])].filter((value) => value && term.test(value)); return { answer: values.length ? [...new Set(values)].join(" / ") : "등록된 이벤오더에서 해당 장비 요청은 확인되지 않습니다.", details: "" }; } const values = [...new Set([document.others, event.internalMemo, ...noteTexts(event, ["others", "internal_memo", "special_requests"])].map((value) => String(value || "").trim()).filter((value) => value && !value.startsWith("[field_setup_observation]")))]; return { answer: values.length ? `OTHERS에는 ${values.join(" / ")}으로 기재되어 있습니다.` : "등록된 이벤오더에서 별도 요청사항은 확인되지 않습니다.", details: "" }; }
  function spokenTime(value) { const match = String(value || "").match(/^(\d{1,2}):(\d{2})$/); if (!match) return String(value || ""); return `${Number(match[1])}시${match[2] === "00" ? "" : ` ${Number(match[2])}분`}`; }
  function scheduleAnswerText(row) { if (row.time && row.endTime) return `${spokenTime(row.time)}부터 ${spokenTime(row.endTime)}까지입니다.`; return [row.time ? `${spokenTime(row.time)}입니다.` : "", row.content].filter(Boolean).join(" "); }
  async function eventAttachments(event) { try { const links = await request(`file_links?select=file_id,link_type&entity_type=eq.event_order&entity_id=eq.${encodeURIComponent(event.id)}&order=sort_order.asc,created_at.asc`); const ids = [...new Set((links || []).map((row) => row.file_id).filter(Boolean))]; if (!ids.length) return []; const files = await request(`files?select=id,bucket,storage_path,original_filename,file_type,mime_type,description&id=in.(${ids.map(encodeURIComponent).join(",")})`); return ids.map((id) => ({ ...(files || []).find((file) => file.id === id), linkType: links.find((link) => link.file_id === id)?.link_type || "attachment" })).filter((file) => file.id); } catch (error) { console.warn("event attachment lookup skipped", error); return []; } }
  function isEventQueryRequest(text) { if (/(바꿔|변경|수정)/.test(text)) return false; if (/(추가|넣어|생겼|등록해)/.test(text) && /(일정|커피\s*브레이크|커피브레이크|체크인|중식|석식|프리미팅|리허설|행사\s*(?:시작|종료))/.test(text)) return false; const hasContextReference = window.erpConversationAgent.hasRecentReference(text) && activeEventContexts.length > 0 && (conversationContext.lastDomain === "event" || conversationContext.lastDomain === "setting" || /행사|이벤\s*오더|이벤트\s*오더|다음\s*세팅/.test(text)); const explicitEventData = /행사|이벤\s*오더|이벤트\s*오더|원본|엑셀|실제\s*세팅|현장\s*기록|몇\s*명|인원|점심|중식|런치|lunch|음료|마이크|장비|비고|요청|커피\s*브레이크|커피브레이크/.test(text); return Boolean(hasContextReference || ((explicitEventData || (queryPeriod(text) && (venueTerm(text) || /레이아웃|배치/.test(text)))) && (queryPeriod(text) || venueTerm(text)))); }
  function referencedRecentEvent(text) { if (!window.erpConversationAgent.hasRecentReference(text)) return null; const venue = venueTerm(text); const context = venue ? activeEventContexts.find((item) => eventVenueMatches({ venue: item.venue, schedule: [] }, venue)) : activeEventContexts[0]; return context ? events.find((event) => String(event.id) === String(context.eventOrderId)) || null : null; }
  function displayEventDate(event, period = null) { const keys = eventDateKeys(event); const key = (period ? keys.find((value) => value >= period.start && value <= period.end) : "") || keys[0] || "날짜 미등록"; return /^\d{4}-/.test(key) ? `${Number(key.slice(5, 7))}/${Number(key.slice(8, 10))}` : key; }
  function eventOrganizer(event) { return String(event.companyName || event.organizer || event.eventName || "주최 미등록").trim(); }
  function buildEventSelectionTts(event, period = null) { const key = (period ? eventDateKeys(event).find((value) => value >= period.start && value <= period.end) : "") || eventDateKeys(event)[0] || ""; const date = /^\d{4}-\d{2}-\d{2}$/.test(key) ? `${Number(key.slice(5, 7))}월 ${Number(key.slice(8, 10))}일` : "날짜 미등록"; return { text: `${date}, ${window.BANQUET_ERP_VENUE_UTILS?.formatVenueShort(eventVenue(event)) || eventVenue(event)}, ${eventOrganizer(event)}.` }; }
  function eventVenue(event) { return event.venue || event.schedule?.map((row) => row.venue).find(Boolean) || "장소 미등록"; }
  function eventChoiceLabel(event, period = null) { return `${displayEventDate(event, period)} ${eventVenue(event)} ${event.eventName || "행사명 미등록"}`; }
  function eventVoiceLabel(event) { return `${window.BANQUET_ERP_VENUE_UTILS?.formatVenueShort(eventVenue(event)) || eventVenue(event)} ${eventOrganizer(event)}`; }
  function eventReferenceMatches(text) {
    const compact = String(text || "").replace(/\s+/g, "").replace(/(?:행사|자세히|알려줘?|보여줘?|원본|엑셀|열어줘?|그거|그것)/g, "").replace(/[?.!,]/g, "");
    if (compact.length < 2) return [];
    return events.filter((event) => [event.companyName, event.organizer, event.eventName].filter(Boolean).some((value) => { const name = String(value).replace(/\s+/g, ""); return name.includes(compact) || compact.includes(name); }));
  }
  function isCompactEventListQuestion(text) { return /오늘.*(?:행사|일정).*(?:뭐|알려|있어|보여)|오늘.*(?:뭐|어떤).*(?:행사|일정)/.test(String(text || "")); }
  function showEventList(result, userText) {
    pendingEventQuery = null; const answer = `${result.period?.label || "오늘"} 행사는 ${result.events.length}건입니다.`;
    saveConversationContext({ ...conversationContext, event: { period: result.period ? { start: result.period.start, end: result.period.end, label: result.period.label } : null, venue: result.venue || "" }, lastDomain: "event", lastResults: result.events.map((event) => ({ id: event.id, domain: "event", label: eventChoiceLabel(event, result.period), venue: eventVenue(event), organizer: eventOrganizer(event) })) });
    renderAiContext(); aiResult.innerHTML = `<div class="board-event-query-result"><h3>${escapeHtml(result.period?.label || "오늘")} 행사</h3><p>${escapeHtml(answer)}</p><ul>${result.events.map((event) => `<li>${escapeHtml(eventVoiceLabel(event))}</li>`).join("")}</ul></div>`;
    const eventListTts = result.events.map((event) => `${window.BANQUET_ERP_VENUE_UTILS?.formatVenueShort(eventVenue(event)) || eventVenue(event)}, ${eventOrganizer(event)}.`).join(" ");
    rememberConversation(userText, answer); speakBoardReply(`${answer} ${eventListTts}`); finishFieldAiAnswer();
  }
  function textValues(row) { return Object.values(row || {}).filter((value) => ["string", "number"].includes(typeof value)).map(String); }
  function explicitLayoutTexts(event) {
    const pattern = /(레이아웃|배치|스쿨식|극장식|라운드|U\s*자|좌석|테이블)/i;
    return [...new Set([event.layoutText, ...(event.notes || []).filter((row) => row.note_type === "layout_eqp" || pattern.test(row.content || "")).map((row) => row.content), ...(event.items || []).map((row) => row.item_name).filter((value) => pattern.test(value || "")), ...(event.schedule || []).map((row) => row.content).filter((value) => pattern.test(value || ""))].map((value) => String(value || "").trim()).filter(Boolean))].slice(0, 8);
  }
  function extractedLayoutTexts(event) { return [...new Set([event.layoutText, ...(event.notes || []).filter((row) => row.note_type === "layout_eqp").map((row) => row.content)].map((value) => String(value || "").trim()).filter(Boolean))]; }
  function fallbackLayoutTexts(event) { const pattern = /(레이아웃|배치|스쿨식|극장식|라운드|class\s*type|school|theater|round|U\s*자|좌석|테이블)/i; return [...new Set([...(event.notes || []).filter((row) => row.note_type !== "layout_eqp" && pattern.test(row.content || "")).map((row) => row.content), ...(event.items || []).map((row) => row.item_name).filter((value) => pattern.test(value || "")), ...(event.schedule || []).map((row) => row.content).filter((value) => pattern.test(value || ""))].map((value) => String(value || "").trim()).filter(Boolean))]; }
  async function savedEventLayout(event) {
    try { let layoutId = event.sourceLayoutId || event.source_layout_id || ""; if (!layoutId) { const states = await request(`hall_current_states?select=source_layout_id&source_event_order_id=eq.${encodeURIComponent(event.id)}&source_layout_id=not.is.null&order=updated_at.desc&limit=1`); layoutId = states?.[0]?.source_layout_id || ""; } if (!layoutId) return null; const layouts = await request(`venue_layouts?select=id,layout_name,layout_type,table_type,table_count,min_people,max_people,layout_notes&id=eq.${encodeURIComponent(layoutId)}&is_active=eq.true&limit=1`); return layouts?.[0] || null; } catch (error) { console.warn("saved event layout lookup skipped", error); return null; }
  }
  function showEventChoices(result, userText) {
    pendingEventQuery = { result, userText }; const label = [result.period?.label, result.venue, "행사"].filter(Boolean).join(" "); const answer = `${label || "조건에 맞는 행사"}는 ${result.events.length}건입니다.`;
    saveConversationContext({ ...conversationContext, event: { period: result.period ? { start: result.period.start, end: result.period.end, label: result.period.label } : null, venue: result.venue || "" }, lastDomain: "event", lastResults: result.events.map((event) => ({ id: event.id, domain: "event", label: eventChoiceLabel(event, result.period) })) });
    renderAiContext();
    aiResult.innerHTML = `<div class="board-event-query-result"><h3>${escapeHtml(label || "등록 행사 검색")}</h3><p>${escapeHtml(answer)} 하나를 선택해주세요.</p><div class="board-ai-choices">${result.events.map((event, index) => `<button class="board-ai-choice" type="button" data-event-query-choice="${index}">${escapeHtml(eventChoiceLabel(event, result.period))}</button>`).join("")}</div></div>`;
    const choicesTts = result.events.map((event, index) => `${index + 1}번은 ${eventVoiceLabel(event)}`).join(", ");
    rememberConversation(userText, answer); speakBoardReply(`${answer} ${choicesTts}입니다. 어느 행사인가요?`); finishFieldAiAnswer();
  }
  async function showEventAnswer(event, queryType, userText, period = null) {
    rememberActiveEvent(event); pendingEventQuery = null; let answer = ""; let details = ""; let sourceBadge = ""; let attachmentActions = "";
    if (queryType === "open_event_original") { if (!event.storagePath && event.id) { const rows = await request(`event_orders?select=id,storage_path,original_filename&id=eq.${encodeURIComponent(event.id)}&limit=1`); event.storagePath = rows?.[0]?.storage_path || ""; event.originalFilename = rows?.[0]?.original_filename || event.originalFilename || ""; if (event.storagePath) rememberActiveEvent(event); } if (!event.storagePath) answer = "등록된 원본 파일이 없습니다."; else { answer = `${event.eventName || "선택한 행사"}의 원본 엑셀을 열었습니다.`; window.openStoredExcel(event.storagePath, { eventOrderId: event.id, originalFilename: event.originalFilename || "" }); } }
    else if (queryType === "get_event_guest_count") answer = event.guestCount !== "" && event.guestCount != null ? `${event.eventName || "선택한 행사"}의 등록 인원은 ${event.guestCount}명입니다.` : "등록된 이벤오더에서 인원 정보를 찾지 못했습니다.";
    else if (queryType === "get_event_schedule") { const focused = /점심|중식|런치|lunch|커피\s*브레이크|커피브레이크/i.test(userText); if (focused) ({ answer, details } = sectionAnswer(event, userText, "schedule")); else { const rows = eventDocumentView(event).schedules; answer = rows.length ? `${event.eventName || "선택한 행사"}의 등록 일정입니다.` : "등록된 이벤오더에서 일정 정보를 찾지 못했습니다."; details = rows.map((row) => [row.date, row.time, row.content, row.venue].filter(Boolean).join(" · ")).join("\n"); } }
    else if (queryType === "get_event_items") { const rows = event.items || []; answer = rows.length ? `${event.eventName || "선택한 행사"}의 등록 품목입니다.` : "등록된 이벤오더에서 품목 정보를 찾지 못했습니다."; details = rows.slice(0, 20).map((row) => [row.item_name, row.quantity, row.amount].filter((value) => value !== "" && value != null).join(" · ")).join("\n"); }
    else if (queryType === "get_event_document_section") { const section = eventDocumentSection(userText); const saved = section === "layout" ? await savedEventLayout(event) : null; if (saved) { sourceBadge = "저장 레이아웃"; answer = `저장 레이아웃은 ${saved.layout_name || saved.layout_type}입니다.`; details = [saved.layout_type, saved.table_type, saved.table_count != null ? `${saved.table_count}T` : "", saved.layout_notes].filter(Boolean).join(" · "); } else { ({ answer, details } = sectionAnswer(event, userText, section)); sourceBadge = "원본 이벤오더 기준"; } }
    else if (queryType === "get_event_requests") { ({ answer, details } = sectionAnswer(event, userText, "requests")); sourceBadge = "원본 이벤오더 기준"; }
    else if (queryType === "get_event_attachments") { const files = await eventAttachments(event); answer = files.length ? `이 행사에 연결된 첨부파일이 ${files.length}개 있습니다.` : "이 행사에 연결된 별도 첨부파일은 확인되지 않습니다."; attachmentActions = files.map((file) => `<button type="button" data-event-attachment-bucket="${escapeHtml(file.bucket || "")}" data-event-attachment-path="${escapeHtml(file.storage_path || "")}">${escapeHtml(file.description || file.original_filename || file.linkType || "첨부파일")}</button>`).join(""); sourceBadge = files.length ? "행사 첨부자료" : ""; }
    else if (queryType === "get_field_setup_observation") { const observations = (event.notes || []).filter((row) => String(row.content || "").startsWith("[field_setup_observation]")); answer = observations.length ? observations.at(-1).content.replace(/^\[field_setup_observation\]\s*/, "") : "이 행사에 등록된 실제 현장 세팅 기록이 없습니다."; sourceBadge = observations.length ? "현장 확인 기록" : ""; }
    else if (queryType === "get_event_layout") { const saved = await savedEventLayout(event); const extracted = extractedLayoutTexts(event); const fallback = fallbackLayoutTexts(event); if (saved) { sourceBadge = "저장 레이아웃"; answer = `${event.eventName || "선택한 행사"}의 저장 레이아웃은 ${saved.layout_name || saved.layout_type}입니다.`; details = [saved.layout_type, saved.table_type, saved.table_count != null ? `${saved.table_count}T` : "", saved.layout_notes].filter(Boolean).join(" · "); } else if (extracted.length) { sourceBadge = "원본 이벤오더 기준"; answer = `원본 이벤오더에는 ${extracted.join(", ")}으로 기재되어 있습니다.`; details = extracted.join("\n"); } else if (fallback.length) { sourceBadge = "등록 운영 데이터"; answer = `${event.eventName || "선택한 행사"}의 등록 데이터에서 레이아웃 정보를 찾았습니다.`; details = fallback.join("\n"); } else answer = "등록된 이벤오더에서 레이아웃 정보를 찾지 못했습니다."; }
    else answer = `${displayEventDate(event, period)} · ${eventVenue(event)}\n${event.eventName || "행사명 미등록"}${event.guestCount !== "" ? `\n${event.guestCount}명` : ""}`;
    const actions = `<div class="board-ai-actions">${attachmentActions}${event.storagePath ? '<button type="button" data-event-query-action="open_event_original">원본 엑셀 보기</button>' : ""}<button type="button" data-event-query-action="get_event_schedule">일정 보기</button><button type="button" data-event-query-action="get_event_layout">레이아웃 보기</button></div>`;
    aiResult.innerHTML = `<article class="board-event-query-card" data-event-order-id="${escapeHtml(event.id)}"><h3>${escapeHtml(displayEventDate(event, period))} · ${escapeHtml(eventVenue(event))}</h3><strong>${escapeHtml(event.eventName || "행사명 미등록")}</strong>${sourceBadge ? `<small class="board-event-source-badge">${escapeHtml(sourceBadge)}</small>` : ""}<p>${escapeHtml(answer).replace(/\n/g, "<br>")}</p>${details ? `<pre>${escapeHtml(details)}</pre>` : ""}${actions}</article>`;
    const ttsText = queryType === "find_events_by_period_space" ? buildEventSelectionTts(event, period).text : queryType === "open_event_original" && event.storagePath ? "원본 이벤오더를 열었습니다." : answer;
    rememberConversation(userText, answer); speakBoardReply(ttsText); finishFieldAiAnswer();
  }
  async function handleEventQuery(text, selectedEvent = null, forcedType = "") {
    if (pendingEventQuery && !selectedEvent) {
      const candidates = pendingEventQuery.result.events; const ordinal = window.erpConversationAgent.ordinalIndex(text, candidates.length); const pendingVenue = venueTerm(text);
      const pendingSelected = ordinal >= 0 ? candidates[ordinal] : pendingVenue ? candidates.find((event) => eventVenueMatches(event, pendingVenue)) : null;
      if (pendingSelected) { await showEventAnswer(pendingSelected, pendingEventQuery.result.queryType, text, pendingEventQuery.result.period); return; }
    }
    const queryType = forcedType || eventQueryType(text); const anchorDate = board.getSelectedDate(); const hasRelativePeriod = /(이번|다음|지난)\s*(?:주|달)/.test(text); let period = queryPeriod(text, anchorDate); const venue = venueTerm(text); const allowAll = /전체\s*(?:보여|알려|검색)?/.test(text); let matches = [];
    if (hasRelativePeriod && !period) { showMessage("요청한 기간을 해석하지 못했습니다. 이번 주, 다음 주처럼 다시 말씀해주세요.", true); return; }
    if (!period && venue && !allowAll) period = queryPeriod("이번 주", anchorDate);
    const namedMatches = eventReferenceMatches(text);
    if (selectedEvent && !namedMatches.length) matches = [selectedEvent]; else if (namedMatches.length) matches = namedMatches; else if (!period && !venue && activeEventContexts[0]) matches = events.filter((event) => event.id === activeEventContexts[0].eventOrderId); else matches = events.filter((event) => eventInPeriod(event, period) && eventVenueMatches(event, venue));
    matches.sort((left, right) => { const leftDate = eventDateKeys(left).find((key) => !period || (key >= period.start && key <= period.end)) || eventDateKeys(left)[0] || "9999-99-99"; const rightDate = eventDateKeys(right).find((key) => !period || (key >= period.start && key <= period.end)) || eventDateKeys(right)[0] || "9999-99-99"; return leftDate.localeCompare(rightDate) || String(left.eventName).localeCompare(String(right.eventName), "ko"); });
    console.debug("event query debug", { inputText: text, anchorDate, resolvedPeriod: period, venueTerm: venue, totalEvents: events.length, periodMatched: events.filter((event) => eventInPeriod(event, period)).length, venueMatched: events.filter((event) => eventVenueMatches(event, venue)).length, finalMatched: matches.length });
    if (!matches.length) { const answer = "등록된 이벤오더에서 조건에 맞는 행사를 찾지 못했습니다."; rememberConversation(text, answer); showMessage(answer, true); return; }
    const queryResult = { queryType, resolvedPeriod: period ? { start: period.start, end: period.end } : null, matchedCount: matches.length, period, venue, events: matches };
    if (matches.length > 1 && queryType === "find_events_by_period_space" && isCompactEventListQuestion(text)) { showEventList(queryResult, text); return; }
    if (matches.length > 1) { showEventChoices(queryResult, text); return; }
    await showEventAnswer(matches[0], queryType, text, period);
  }
  function isAssetAnalyticsRequest(text) { return /(재고.*(?:이하|부족|낮은|적은)|(?:오늘|어제|이번\s*주|지난\s*주|이번\s*달|지난\s*달|최근\s*(?:7|30)일).*(?:썼|사용|소모|들어온|입고|추가된|옮|이동|자산\s*현황)|(?:가장|많이|순위|top).*(?:사용|썼|소모|옮|이동)|자산.*(?:현황|요약|활동))/i.test(text); }
  function isAssetQueryRequest(text) { return isAssetAnalyticsRequest(text) || /(어디|어느\s*위치|위치.*(?:알려|보여|뭐)|몇\s*(?:개|장|박스|세트|대|병|롤|팩)?\s*(?:있|남)|뭐\s*(?:있|있지|보여)|목록|사진\s*(?:보여|있)|찾아\s*줘|검색\s*해|보유\s*(?:수량|현황)|이동\s*이력|최근\s*이동|마지막.*옮)/i.test(text); }
  function isAssetDecreaseRequest(text) { return /(?:\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*(?:개|ea|box|박스|세트|대|병|롤|팩)/i.test(text) && /(썼|사용(?:했|해|함|\s*$)|소모|가져갔|가져감|출고|나갔|꺼냈|소비)/i.test(text); }
  function isAssetMoveRequest(text) { return /(창고|사무실|선반|린넨|부라노|컨벤션|\d+\s*(?:층|f))/i.test(text) && /(옮겼|옮겨|이동(?:했|해|함)?|위치\s*변경)/i.test(text); }
  function isAssetIntakeRequest(text) { const explicitMutation = isAssetDecreaseRequest(text) || isAssetMoveRequest(text) || (/(자산|비품|소모품|장비|서무|종이컵|멀티탭|수량|위치|보관)/i.test(text) && /(?:등록해|등록했|넣었|추가해|추가했|입고했|늘려|증가시켜|옮겼|옮겨|이동했|위치\s*바꿔|위치\s*변경해|보관했|발견했)/i.test(text)); if (!explicitMutation) return false; return !/(?:알려\s*줘?|뭐야|어디\s*(?:있어|야)|몇\s*(?:개|장|명|박스|세트|대|병|롤|팩)?|보여\s*줘?|추천해\s*줘?)/i.test(text) || isAssetDecreaseRequest(text) || isAssetMoveRequest(text); }
  function isBoardCommandRequest(text) { return /(일정|스케줄|커피\s*브레이크|커피브레이크|체크인|중식|석식|프리미팅|리허설|행사\s*(?:시작|종료)|인원|게스트|메모)/i.test(text) && /(추가|넣어|수정|변경|바꿔|등록|남겨|적어)/i.test(text); }
  function isVisualQueryRequest(text) { return /(이거|이것|사진|화면|보이|몇\s*개|자산에|등록돼|세팅|장면|다시.*(?:봐|보)|이상한|문제)/i.test(text); }
  function isDeicticVisualQuery(text) { return /(?:이거|이것|저거|저것|이\s*물건|지금\s*보이는|앞에\s*있는|이\s*세팅)/i.test(text); }
  function isHallStateQueryRequest(text) { return /(부라노|컨벤션|카프리|페스타|포이어|foyer)/i.test(text) && /(?:지금|현재).*(?:(?:세팅|상태).*(?:보여|알려|뭐|어떻게)|어떻게\s*돼)|(?:세팅|상태).*(?:보여|알려)/i.test(text); }
  function isHallStateConfirmationRequest(text) { return /(스쿨식|라운드|극장식|u자|세팅|좌석|테이블|\d+\s*(?:석|t)|비어\s*있|철수)/i.test(text) && /(그대로|현재|지금|확인|세팅|상태|변경|바꿨|바꿨어|비어\s*있|철수)/i.test(text); }
  function hallStateLayout(text) { return /비어\s*있|철수|empty/i.test(text) ? "empty" : /스쿨|school/i.test(text) ? "스쿨식" : /라운드|round|원형/i.test(text) ? "라운드" : /극장|theater/i.test(text) ? "극장식" : /u\s*자|u[- ]?shape/i.test(text) ? "U자" : ""; }
  function fieldSetupFacts(text) {
    const value = String(text || ""); const correction = value.match(/(\d+)\s*(?:t|테이블|개)\s*아니고\s*(\d+)\s*(?:t|테이블|개)/i);
    const tables = correction ? Number(correction[2]) : value.match(/(\d+)\s*(?:t|테이블)/i)?.[1] || (/라운드|테이블|세팅|들어가|들어가더라/.test(value) ? value.match(/(\d+)\s*개/i)?.[1] : null);
    const seats = value.match(/(\d+)\s*석/i)?.[1]; const rows = value.match(/(\d+)\s*줄/i)?.[1]; const columns = value.match(/(\d+)\s*(?:열|컬럼|column)/i)?.[1]; const seatsPerTable = value.match(/(?:테이블당|한\s*테이블에)\s*(\d+)\s*석/i)?.[1];
    return { layoutType: hallStateLayout(value) || null, tables: tables == null ? null : Number(tables), seats: seats == null ? null : Number(seats), rows: rows == null ? null : Number(rows), columns: columns == null ? null : Number(columns), seatsPerTable: seatsPerTable == null ? null : Number(seatsPerTable), isCorrection: Boolean(correction || /아니고|정정|수정/.test(value)) };
  }
  function fieldSetupObservationText(space, facts) { return `현장 확인: ${[space, facts.layoutType, facts.tables != null ? `${facts.tables}T` : "", facts.seats != null ? `${facts.seats}석` : "", facts.rows != null ? `${facts.rows}줄` : "", facts.columns != null ? `${facts.columns}열` : "", facts.seatsPerTable != null ? `테이블당 ${facts.seatsPerTable}석` : ""].filter(Boolean).join(" / ")}`; }
  function normalizeHallName(text) { return normalizedVenue(text); }
  function currentStateConventionUnit(value) { const code = window.BANQUET_ERP_VENUE_UTILS?.normalizeVenue(value); if (code === "CONVENTION_AB") return "AB"; if (code === "CONVENTION_A") return "A"; if (code === "CONVENTION_B") return "B"; return ""; }
  function operationalHallMatches(spaces, text) {
    const unit = currentStateConventionUnit(text); if (unit) {
      const convention = spaces.filter((space) => /^컨벤션(?:센터)?\s*[123]$/i.test(String(space.space_name || "").replace(/\s+/g, ""))); const member = (number) => convention.find((space) => new RegExp(`${number}$`).test(String(space.space_name || ""))); const one = member(1); const two = member(2); const three = member(3);
      if (!one || !two || !three) return [];
      return [{ ...(unit === "B" ? three : one), space_name: `컨벤션 ${unit}`, space_code: `CONV_${unit}`, memberSpaceIds: unit === "A" ? [one.id, two.id] : unit === "B" ? [three.id] : [one.id, two.id, three.id], conventionUnit: unit }];
    }
    const normalized = normalizeHallName(text); return spaces.filter((space) => normalized.includes(normalizeHallName(space.space_name)));
  }
  async function currentHallState(space) {
    const ids = space.memberSpaceIds || [space.id]; const rows = await request(`hall_current_states?select=*&space_id=in.(${ids.join(",")})&order=updated_at.desc`);
    if (!space.conventionUnit) return rows?.[0] || null;
    if (space.conventionUnit === "AB") return rows.find((row) => row.space_key === "CONV_AB" || currentStateConventionUnit(row.venue_name) === "AB") || null;
    return rows.find((row) => row.space_key !== "CONV_AB" && currentStateConventionUnit(row.venue_name) !== "AB") || null;
  }
  async function interpretHallState(text) {
    const spaces = await request("venue_spaces?select=id,space_name,space_code,floor&is_active=eq.true&order=space_name.asc");
    const matches = operationalHallMatches(spaces, text);
    if (matches.length !== 1) throw new Error(matches.length ? "확인할 연회장을 하나만 입력해주세요." : "연회장 이름을 함께 입력해주세요. 예: 부라노1 30석 스쿨식 그대로야");
    const seats = text.match(/(\d+)\s*석/i); const tables = text.match(/(\d+)\s*(?:t|테이블)/i); const layoutType = hallStateLayout(text); const empty = layoutType === "empty";
    if (!layoutType && !seats && !tables) throw new Error("레이아웃 타입이나 좌석·테이블 수를 입력해주세요.");
    const existing = await currentHallState(matches[0]);
    return { space: matches[0], previous: existing, layoutType: layoutType || existing?.layout_type || null, seats: empty ? 0 : seats ? Number(seats[1]) : existing?.seats ?? null, tables: empty ? 0 : tables ? Number(tables[1]) : existing?.tables ?? null, userText: text };
  }
  async function showHallStateQuery(text) {
    const spaces = await request("venue_spaces?select=id,space_name,space_code&is_active=eq.true&order=space_name.asc"); const matches = operationalHallMatches(spaces, text);
    if (matches.length !== 1) throw new Error("확인할 연회장 이름을 하나만 입력해주세요.");
    const state = await currentHallState(matches[0]);
    if (!state) { const answer = `${matches[0].space_name} 현재 세팅은 아직 확인되지 않았습니다.`; rememberConversation(text, answer); showMessage(answer); return; }
    const layouts = state.source_layout_id ? await request(`venue_layouts?select=id,layout_name&id=eq.${encodeURIComponent(state.source_layout_id)}&is_active=eq.true&limit=1`) : []; const layout = layouts?.[0];
    const answer = `${matches[0].space_name}은 현재 ${[state.layout_type, state.tables != null ? `${state.tables}T` : "", state.seats != null ? `${state.seats}석` : "", String(state.note || "").match(/(\d+줄)/)?.[1] || ""].filter(Boolean).join(" · ")}으로 확인되어 있습니다.`;
    aiResult.innerHTML = `<div class="board-ai-proposal"><h3>${escapeHtml(matches[0].space_name)} 현재 세팅</h3><p>${escapeHtml(answer)}</p><p class="board-ai-status">${state.source_layout_id ? layout ? `현재 도면: ${escapeHtml(layout.layout_name)}` : "연결된 도면을 찾을 수 없습니다." : "연결된 도면 없음"}</p>${layout ? `<div class="board-ai-actions"><a class="secondary-button" href="../index.html?layoutPreview=${encodeURIComponent(layout.id)}">현재 도면 보기</a></div>` : ""}</div>`; rememberConversation(text, answer); speakBoardReply(answer); finishFieldAiAnswer();
  }
  function showHallStateProposal(proposal) {
    pendingHallStateProposal = proposal; pendingProposal = null;
    const field = proposal.intent === "record_field_setup";
    aiResult.innerHTML = `<div class="board-ai-proposal"><h3>${field ? "현장 세팅 기록" : proposal.intent === "confirm_current_setup" ? "현재 세팅으로 반영" : "현재 세팅 확인"}</h3><p><strong>${escapeHtml(proposal.space.space_name)}</strong></p><p>${escapeHtml([proposal.layoutType, proposal.tables != null ? `${proposal.tables}T` : "", proposal.seats != null ? `${proposal.seats}석` : "", proposal.rows != null ? `${proposal.rows}줄` : "", proposal.columns != null ? `${proposal.columns}열` : ""].filter(Boolean).join(" · ") || "세팅 상세 미입력")}</p><p class="board-ai-status">승인하면 현재 상태${proposal.sourceEventOrderId ? "와 해당 행사 운영 기록" : ""}에 저장합니다.</p><div class="board-ai-actions"><button type="button" class="primary-button" data-hall-state-approve>${field ? "반영" : proposal.intent === "confirm_current_setup" ? "현재 세팅으로 반영" : "현재 상태 확인"}</button><button type="button" class="secondary-button" data-hall-state-edit>수정</button><button type="button" class="secondary-button" data-hall-state-cancel>취소</button></div></div>`;
    speakBoardReply(`${proposal.space.space_name} 현재 세팅 내용을 확인해주세요.`); finishFieldAiAnswer();
  }
  async function applyHallStateProposal(proposal) {
    const user = storedUser(); const payload = { space_id: proposal.space.id, space_key: proposal.space.space_code || null, venue_name: proposal.space.space_name, layout_type: proposal.layoutType, seats: proposal.seats, tables: proposal.tables, equipment: proposal.equipment || proposal.previous?.equipment || {}, note: proposal.observation || proposal.previous?.note || null, source: "manual_confirmed", source_event_order_id: proposal.sourceEventOrderId || null, source_layout_id: proposal.sourceLayoutId || null, confidence: 1, confirmed_at: new Date().toISOString(), confirmed_by: user?.label || user?.id || "ERP 사용자", updated_at: new Date().toISOString() };
    const rows = await request("hall_current_states?on_conflict=space_id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" }, body: JSON.stringify(payload) });
    if (!rows?.[0]?.id) throw new Error("현재 세팅 저장 결과가 없습니다.");
    let observationNoteId = proposal.observationNoteId || null;
    if (proposal.intent === "record_field_setup" && proposal.sourceEventOrderId && proposal.observation) {
      const notePayload = { event_order_id: proposal.sourceEventOrderId, note_type: "others", content: `[field_setup_observation] ${proposal.observation}. 사용자 현장 확인.`, updated_at: new Date().toISOString() };
      const savedNotes = observationNoteId ? await request(`event_notes?id=eq.${encodeURIComponent(observationNoteId)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(notePayload) }) : await request("event_notes", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(notePayload) });
      observationNoteId = savedNotes?.[0]?.id || observationNoteId;
      const event = events.find((item) => String(item.id) === String(proposal.sourceEventOrderId)); if (event && savedNotes?.[0]) event.notes = [...(event.notes || []).filter((note) => String(note.id) !== String(observationNoteId)), savedNotes[0]];
    }
    if (proposal.intent === "record_field_setup") rememberDomainContext("setting", { ...(conversationContext.setting || {}), fieldSetup: { ...proposal, observationNoteId } });
    pendingHallStateProposal = null; aiInput.value = ""; showMessage(`${proposal.space.space_name} 현재 세팅을 확인 상태로 저장했습니다.`, true);
  }
  function isLayoutRecommendationRequest(text) {
    if (!layoutRecommendations || /(이|그|해당)\s*행사/.test(text)) return false;
    const parsed = layoutRecommendations.parseRequest(text);
    const knownType = ["school", "round", "u_shape", "box_shape", "t_shape", "group", "theater"].includes(parsed.layoutType);
    const currentLayoutContext = typeof layoutGuideContext === "undefined" ? null : layoutGuideContext;
    const hasVenue = /(부라노|컨벤션|카프리|페스타|포이어|foyer)/i.test(text) || Boolean(currentLayoutContext?.space);
    return hasVenue && ((knownType && /(추천|레이아웃|배치|세팅|보여|알려|바꿔)/i.test(text)) || (/\d+\s*(?:명|석)/.test(text) && /(추천|레이아웃|배치|세팅|어떻게|이면)/i.test(text)) || (Boolean(currentLayoutContext) && (knownType || /\d+\s*(?:명|석)(?:이면|은|으로|기준)?|로\s*바꿔|다과|커피\s*테이블|뷔페/.test(text))));
  }
  function isDirectLayoutGuideRequest(text) { return Boolean(venueTerm(text) && /\d+\s*(?:명|석)/.test(text) && /세팅|배치|레이아웃|어떻게/.test(text) && !/(?:오늘|내일|다음\s*주).*몇|행사.*(?:몇\s*명|몇\s*건)/.test(text)); }
  function isSettingAdvisorRequest(text) {
    if (/(다음\s*(?:세팅|행사)|오늘.*끝나고.*세팅|끝나.*(?:세팅|준비)|밤에.*세팅|내일\s*행사\s*준비|(?:뭐부터|뭘)\s*(?:준비|세팅)|세팅\s*상담|지금\s*바꿔야|오늘.*해두는\s*게|오늘.*세팅.*(?:낫|좋)|오늘.*(?:뭐|뭘).*세팅.*해야)/i.test(text)) return true;
    return Boolean((settingAdvisorContext || settingAdvisorRows.length) && (window.erpConversationAgent.hasRecentReference(text) || venueTerm(text)) && (/(컨벤션|부라노|카프리|페스타|포이어).*(?:부터\s*보자|상담)|다음\s*행사|인원|몇\s*명|몇\s*시\s*(?:시작|끝)|레이아웃\s*뭐|테이블.*(?:몇|였나)|현재\s*세팅|의자\s*몇|원본.*(?:보여|열어)|오늘\s*바로|오늘.*해야|밤에.*(?:해두|세팅)/i.test(text)));
  }
  function isSettingExecutionPlanRequest(text) { return /(어떻게\s*준비|뭐\s*바꿔야|뭐\s*해야|세팅하려면.*(?:필요|해야)|작업\s*뭐|준비할\s*거|테이블\s*몇\s*개.*필요|의자\s*몇\s*개?|레이아웃.*(?:많이\s*)?달라|왜\s*오늘\s*해야)/i.test(text); }
  function isConfirmCurrentSetupRequest(text) { return /(?:세팅|셋팅)(?:을|은|이)?\s*(?:했어|완료했어|끝냈어|완료)|이대로\s*(?:세팅\s*)?완료/i.test(text); }
  function isRecordFieldSetupRequest(text) { const facts = fieldSetupFacts(text); return Boolean(((facts.layoutType || facts.tables != null || facts.rows != null || facts.columns != null || facts.seatsPerTable != null) && /세팅|해놨|해보니|해보니까|들어가|들어가더라|실제로|완료|아니고|정정/i.test(text)) || (conversationContext.setting && /이렇게.*(?:되네|됐어)|이\s*상태로.*완료/i.test(text))); }
  function isFieldSetupHistoryQuery(text) { return /예전|이전|과거|해봤|실제\s*사례/.test(text) && /세팅|라운드|스쿨|테이블|몇\s*개/.test(text); }
  function boardAiRoute(text) {
    if (isRecordFieldSetupRequest(text)) return "record_field_setup";
    if (isFieldSetupHistoryQuery(text)) return "field_setup_history";
    if (isConfirmCurrentSetupRequest(text)) return "confirm_current_setup";
    if (isAssetIntakeRequest(text)) return "asset_intake";
    if (isLayoutRecommendationRequest(text)) return "recommend_layouts";
    if (typeof pendingEventQuery !== "undefined" && pendingEventQuery && (window.erpConversationAgent.ordinalIndex(text, pendingEventQuery.result.events.length) >= 0 || venueTerm(text))) return "event_query";
    if (typeof eventReferenceMatches === "function" && eventReferenceMatches(text).length) return "event_query";
    if (isEventQueryRequest(text) && !/(세팅|준비|뭐\s*해야)/.test(text)) return "event_query";
    if (isAssetQueryRequest(text)) return "asset_query";
    if (venueTerm(text) && /뭐\s*해야|다음\s*세팅/.test(text)) return "setting_advisor";
    if (isSettingExecutionPlanRequest(text)) return "setting_execution_plan";
    if (isSettingAdvisorRequest(text)) return "setting_advisor";
    if (isHallStateQueryRequest(text)) return "hall_state_query";
    if (isBoardCommandRequest(text)) return "board_command";
    return "conversation_agent";
  }
  function settingLayoutLabel(layout) { return layout?.layoutType ? layoutRecommendations.layoutTypeLabel(layout.layoutType) : "미확인"; }
  async function buildSettingAdvisorRows(text) {
    const anchor = settingAdvisor.anchorDate(text, board.getSelectedDate(), seoulTodayKey());
    const baseRows = settingAdvisor.buildCandidates(events, anchor, board.spacesOverlap);
    const [spaces, states] = await Promise.all([request("venue_spaces?select=id,space_name,space_code&is_active=eq.true&order=space_name.asc"), request("hall_current_states?select=*&order=updated_at.desc")]);
    const enriched = await Promise.all(baseRows.map(async (row) => {
      const matchedSpaces = operationalHallMatches(spaces, row.space); const ids = new Set(matchedSpaces.flatMap((space) => space.memberSpaceIds || [space.id]));
      const currentState = states.find((state) => ids.has(state.space_id) || normalizeHallName(state.venue_name) === normalizeHallName(row.space)) || null;
      const saved = await savedEventLayout(row.nextEvent); const currentLayout = settingAdvisor.layoutFacts(currentState || {}); const eventLayout = settingAdvisor.layoutFacts(row.nextEvent); const savedLayout = settingAdvisor.layoutFacts(saved || {}); const nextLayout = { ...eventLayout, ...savedLayout, layoutType: savedLayout.layoutType || eventLayout.layoutType, tables: savedLayout.tables ?? eventLayout.tables, seats: savedLayout.seats ?? eventLayout.seats, sourceLayoutId: savedLayout.sourceLayoutId || eventLayout.sourceLayoutId }; const change = settingAdvisor.compare(currentLayout, nextLayout);
      return { ...row, currentState, savedLayout: saved, currentLayout, nextLayout, change, advice: settingAdvisor.recommendation(row, change), taskSummary: settingAdvisor.taskSummary(currentLayout, nextLayout, change) };
    }));
    return settingAdvisor.prioritize(enriched);
  }
  function settingAdvisorCard(row, index) {
    return `<button type="button" class="board-setting-advisor-card" data-setting-advisor-select="${index}"><time>${escapeHtml(row.nextDate.slice(5).replace("-", "/"))} ${escapeHtml(row.nextStart)}</time><strong>${escapeHtml(row.space)}</strong><span>${escapeHtml(row.nextEvent.eventName || "행사명 미등록")}</span></button>`;
  }
  async function showSettingAdvisorList(text = "") {
    settingAdvisorRows = await buildSettingAdvisorRows(text); settingAdvisorContext = null; try { sessionStorage.removeItem(settingAdvisorContextKey); } catch { /* session storage unavailable */ }
    saveConversationContext({ ...conversationContext, setting: null, lastDomain: "setting" });
    renderAiContext();
    if (!settingAdvisorRows.length) { showMessage("선택 날짜 종료 후 30일 이내에 이어지는 세팅을 찾지 못했습니다."); return; }
    aiResult.innerHTML = `<section><h3>다음 행사 준비</h3><p class="board-ai-status">${escapeHtml(settingAdvisorRows[0].anchorDate)} 종료 후 준비할 다음 행사 ${settingAdvisorRows.length}건</p><div class="board-setting-advisor-list">${settingAdvisorRows.map(settingAdvisorCard).join("")}</div></section>`;
    speakBoardReply(`${Number(settingAdvisorRows[0].anchorDate.slice(8))}일 종료 후 준비할 다음 행사는 ${settingAdvisorRows.length}건입니다. 화면을 확인해주세요.`); finishFieldAiAnswer();
  }
  function currentSettingAdvisorRow() { return settingAdvisorRows.find((row) => (row.currentEvent?.id || null) === (settingAdvisorContext?.currentEventOrderId || null) && row.nextEvent.id === settingAdvisorContext?.nextEventOrderId) || null; }
  function explicitSettingAdvisorRow(text) {
    const term = venueTerm(text); if (!term) return null;
    return settingAdvisorRows.find((row) => normalizedVenue(text).includes(normalizedVenue(row.space).replace(/센터/g, "")) || normalizedVenue(row.space).includes(term)) || null;
  }
  async function showSettingAdvisorDetail(row) {
    rememberSettingAdvisor(row);
    await showEventAnswer(row.nextEvent, "find_events_by_period_space", "행사 선택", { start: row.nextDate, end: row.nextDate });
  }
  async function handleSettingAdvisor(text) {
    if (!settingAdvisorRows.length || !settingAdvisorContext) settingAdvisorRows = await buildSettingAdvisorRows(text);
    const named = explicitSettingAdvisorRow(text);
    if (named && /부터\s*보자|상담/.test(text)) { await showSettingAdvisorDetail(named); return; }
    const row = named || currentSettingAdvisorRow();
    if (!row) { await showSettingAdvisorList(text); return; }
    if (/원본|엑셀/.test(text)) { if (row.nextEvent.storagePath) { rememberActiveEvent(row.nextEvent); window.openStoredExcel(row.nextEvent.storagePath, { eventOrderId: row.nextEvent.id, originalFilename: row.nextEvent.originalFilename || "" }); showMessage(`${row.nextEvent.eventName || "다음 행사"} 원본 엑셀을 열었습니다.`, true); } else showMessage("다음 행사에 등록된 원본 파일이 없습니다."); return; }
    let answer = "";
    if (/몇\s*명|인원/.test(text)) answer = row.nextEvent.guestCount !== "" ? `다음 행사 등록 인원은 ${row.nextEvent.guestCount}명입니다.` : "등록된 데이터에서 다음 행사 인원을 확인하지 못했습니다.";
    else if (/몇\s*시.*시작/.test(text)) answer = `다음 행사는 ${row.nextDate} ${row.nextStart}에 시작합니다.`;
    else if (/몇\s*시.*끝/.test(text)) answer = row.nextEnd ? `다음 행사는 ${row.nextEnd}에 끝납니다.` : "등록된 데이터에서 다음 행사 종료 시간을 확인하지 못했습니다.";
    else if (/테이블|\d+\s*t/i.test(text)) { const claimed = text.match(/(\d+)\s*t/i); const tables = row.nextLayout.tables; answer = tables == null || (claimed && Number(claimed[1]) !== Number(tables)) ? "등록된 데이터에서 테이블 수를 확인하지 못했습니다." : `원본 이벤오더에는 등록 테이블 ${tables}T로 기재되어 있습니다.`; }
    else if (/레이아웃/.test(text)) answer = row.nextLayout.layoutType ? `다음 행사 레이아웃은 ${settingLayoutLabel(row.nextLayout)}${row.nextLayout.tables != null ? ` ${row.nextLayout.tables}T` : ""}입니다.` : "등록된 데이터에서 다음 행사 레이아웃을 확인하지 못했습니다.";
    else if (/현재\s*세팅.*(?:뭐|알려)|현재\s*세팅\s*$/.test(text)) answer = row.currentLayout.layoutType ? `현재 세팅은 ${settingLayoutLabel(row.currentLayout)}${row.currentLayout.seats != null ? ` ${row.currentLayout.seats}석` : ""}${row.currentLayout.tables != null ? ` ${row.currentLayout.tables}T` : ""}입니다.` : "현재 세팅 정보를 확인하지 못했습니다.";
    else if (/현재\s*세팅|뭐가\s*달라|차이|의자\s*몇/.test(text)) answer = `${row.advice}. ${row.taskSummary}`;
    else if (/오늘\s*바로|오늘.*해야|밤에.*(?:해두|세팅)/.test(text)) answer = `${row.advice}. ${row.taskSummary}`;
    else { await showSettingAdvisorDetail(row); return; }
    aiResult.innerHTML = `<article class="board-setting-advisor-card"><h3>${escapeHtml(row.space)} 세팅 상담</h3><p>${escapeHtml(answer)}</p><div class="board-ai-actions"><button type="button" data-setting-advisor-back>전체 목록</button></div></article>`; rememberConversation(text, answer); speakBoardReply(answer); finishFieldAiAnswer();
  }
  function addMinutes(time, minutes) { const match = String(time || "").match(/^(\d{2}):(\d{2})$/); if (!match) return ""; const total = Number(match[1]) * 60 + Number(match[2]) + minutes; return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`; }
  function executionLayoutText(layout) { return [settingLayoutLabel(layout), layout?.seats != null ? `${layout.seats}석` : "", layout?.tables != null ? `${layout.tables}T` : ""].filter(Boolean).join(" · "); }
  function renderSettingExecutionPlan(row, plan) {
    pendingSettingExecutionPlan = { row, plan, suggestedTime: addMinutes(row.currentEnd, 10) };
    const tasks = plan.tasks.length ? plan.tasks.map((task) => `<li>${escapeHtml(task.title)}</li>`).join("") : `<li>${!plan.currentKnown ? "현재 세팅 정보가 없어 정확한 변경량을 계산할 수 없습니다." : !plan.nextKnown ? "다음 행사 세팅 정보가 없어 정확한 변경량을 계산할 수 없습니다." : "수량 변경 작업 없음"}</li>`;
    aiResult.innerHTML = `<article class="board-setting-execution"><h3>${escapeHtml(row.space)} · ${escapeHtml(row.nextDate.slice(5).replace("-", "/"))} ${escapeHtml(row.nextStart)}</h3><strong>${escapeHtml(row.nextEvent.eventName || "행사명 미등록")}</strong><dl><div><dt>현재</dt><dd>${escapeHtml(plan.currentKnown ? executionLayoutText(row.currentLayout) : "미확인")}</dd></div><div><dt>다음</dt><dd>${escapeHtml(plan.nextKnown ? executionLayoutText(row.nextLayout) : "미확인")}</dd></div></dl><h3>필요 작업</h3><ul>${tasks}</ul><div class="board-ai-actions">${plan.tasks.length ? '<button type="button" data-setting-plan-propose>작업으로 추가</button>' : ""}${row.savedLayout?.id ? '<button type="button" data-setting-plan-layout>레이아웃 보기</button>' : ""}${row.nextEvent.storagePath ? '<button type="button" data-setting-plan-original>원본 보기</button>' : ""}</div></article>`;
    const spokenParts = [plan.layoutChanged ? "레이아웃 타입 변경" : "", plan.tableDelta ? `테이블 ${Math.abs(plan.tableDelta)}개 ${plan.tableDelta > 0 ? "추가" : "철수"}` : "", plan.seatDelta ? `의자 ${Math.abs(plan.seatDelta)}석 ${plan.seatDelta > 0 ? "추가" : "철수"}` : ""].filter(Boolean); const spoken = !plan.currentKnown ? "현재 세팅 정보가 없어 정확한 변경량은 계산하지 못했습니다." : !plan.nextKnown ? "다음 행사 세팅 정보가 없어 정확한 변경량은 계산하지 못했습니다." : spokenParts.length ? `${row.space}는 ${spokenParts.join("와 ")}가 필요합니다.` : `${row.space}는 큰 수량 변경이 없습니다.`; speakBoardReply(spoken); finishFieldAiAnswer();
  }
  async function handleSettingExecutionPlan(text) {
    const explicitVenue = venueTerm(text);
    if (!settingAdvisorContext && !activeEventContexts.length && !explicitVenue) { showMessage("먼저 준비할 행사를 선택해주세요."); return; }
    if (!settingAdvisorRows.length || explicitVenue) settingAdvisorRows = await buildSettingAdvisorRows(settingAdvisorContext?.anchorDate || text);
    let row = explicitSettingAdvisorRow(text) || currentSettingAdvisorRow() || settingAdvisorRows.find((item) => item.nextEvent.id === activeEventContexts[0]?.eventOrderId);
    if (!row && activeEventContexts[0]) {
      const nextEvent = events.find((item) => item.id === activeEventContexts[0].eventOrderId); if (nextEvent) {
        const space = activeEventContexts[0].venue || nextEvent.venue; const [spaces, states] = await Promise.all([request("venue_spaces?select=id,space_name,space_code&is_active=eq.true&order=space_name.asc"), request("hall_current_states?select=*&order=updated_at.desc")]); const matchedSpaces = operationalHallMatches(spaces, space); const ids = new Set(matchedSpaces.flatMap((item) => item.memberSpaceIds || [item.id])); const currentState = states.find((state) => ids.has(state.space_id) || normalizeHallName(state.venue_name) === normalizeHallName(space)) || null; const saved = await savedEventLayout(nextEvent); const currentLayout = settingAdvisor.layoutFacts(currentState || {}); const eventLayout = settingAdvisor.layoutFacts(nextEvent); const savedLayout = settingAdvisor.layoutFacts(saved || {}); const nextLayout = { ...eventLayout, ...savedLayout, layoutType: savedLayout.layoutType || eventLayout.layoutType, tables: savedLayout.tables ?? eventLayout.tables, seats: savedLayout.seats ?? eventLayout.seats, sourceLayoutId: savedLayout.sourceLayoutId || eventLayout.sourceLayoutId }; const point = settingAdvisor.schedulePoints(nextEvent).sort((left, right) => left.startAt - right.startAt)[0]; row = { space, anchorDate: board.getSelectedDate(), currentEnd: "", nextDate: point?.date || eventDateKeys(nextEvent)[0] || "", nextStart: point?.start || "", nextEvent, currentLayout, nextLayout, savedLayout: saved, change: settingAdvisor.compare(currentLayout, nextLayout), gapHours: null, advice: "" };
      }
    }
    if (!row) { showMessage("먼저 준비할 행사를 선택해주세요."); return; }
    rememberSettingAdvisor(row);
    const plan = settingAdvisor.executionPlan(row.currentLayout, row.nextLayout);
    if (/테이블\s*몇/.test(text)) { const answer = plan.tableDelta == null ? "등록된 데이터로 테이블 변경량을 계산하지 못했습니다." : `테이블 ${Math.abs(plan.tableDelta)}개 ${plan.tableDelta > 0 ? "추가" : plan.tableDelta < 0 ? "철수" : "변경 없음"}가 필요합니다.`; showMessage(answer, true); speakBoardReply(answer); return; }
    if (/의자\s*몇/.test(text)) { const answer = plan.seatDelta == null ? "등록된 데이터로 의자 변경량을 계산하지 못했습니다." : `의자 ${Math.abs(plan.seatDelta)}석 ${plan.seatDelta > 0 ? "추가" : plan.seatDelta < 0 ? "철수" : "변경 없음"}가 필요합니다.`; showMessage(answer, true); speakBoardReply(answer); return; }
    if (/레이아웃.*달라/.test(text)) { const answer = row.change === "major_change" ? "레이아웃 타입 변경이 필요합니다." : row.change === "minor_change" ? "같은 타입에서 좌석·테이블 수의 부분 변경이 필요합니다." : row.change === "same" ? "현재 세팅과 동일합니다." : "등록된 데이터로 레이아웃 차이를 확인하지 못했습니다."; showMessage(answer, true); speakBoardReply(answer); return; }
    if (/왜\s*오늘/.test(text)) { const answer = row.gapHours == null ? "등록된 데이터에서 현재 행사 종료와 다음 행사 시작 간격을 확인하지 못했습니다." : `${row.currentEnd} 종료 후 다음 행사가 ${row.nextDate} ${row.nextStart}에 시작해 간격은 ${Number(row.gapHours.toFixed(1))}시간입니다. ${row.advice}.`; showMessage(answer, true); speakBoardReply(answer); return; }
    renderSettingExecutionPlan(row, plan);
  }
  async function buildConfirmCurrentSetupProposal(text) {
    if (!settingAdvisorRows.length) settingAdvisorRows = await buildSettingAdvisorRows(settingAdvisorContext?.anchorDate || text);
    const explicitVenue = venueTerm(text);
    const row = explicitSettingAdvisorRow(text) || (!explicitVenue ? currentSettingAdvisorRow() : null);
    const spaces = await request("venue_spaces?select=id,space_name,space_code&is_active=eq.true&order=space_name.asc");
    const matched = operationalHallMatches(spaces, row?.space || text);
    const explicitLayout = hallStateLayout(text); const seatMatch = text.match(/(\d+)\s*석/i); const tableMatch = text.match(/(\d+)\s*(?:t|테이블)/i);
    if (matched.length !== 1 || (!row && !explicitLayout && !seatMatch && !tableMatch)) return null;
    const previous = await currentHallState(matched[0]);
    return { intent: "confirm_current_setup", space: matched[0], previous, layoutType: explicitLayout || (row?.nextLayout.layoutType ? settingLayoutLabel(row.nextLayout) : previous?.layout_type || null), seats: seatMatch ? Number(seatMatch[1]) : row?.nextLayout.seats ?? previous?.seats ?? null, tables: tableMatch ? Number(tableMatch[1]) : row?.nextLayout.tables ?? previous?.tables ?? null, sourceLayoutId: row?.nextLayout.sourceLayoutId || row?.savedLayout?.id || null, sourceEventOrderId: row?.nextEvent.id || null, userText: text };
  }
  async function buildFieldSetupProposal(text) {
    if (!settingAdvisorRows.length && settingAdvisorContext) settingAdvisorRows = await buildSettingAdvisorRows(settingAdvisorContext.anchorDate || text);
    const explicitVenue = venueTerm(text); const row = explicitSettingAdvisorRow(text) || (!explicitVenue ? currentSettingAdvisorRow() : null); const prior = pendingHallStateProposal?.intent === "record_field_setup" ? pendingHallStateProposal : conversationContext.setting?.fieldSetup || null; const facts = fieldSetupFacts(text);
    const spaces = await request("venue_spaces?select=id,space_name,space_code&is_active=eq.true&order=space_name.asc"); const venueText = row?.space || explicitVenue || prior?.space?.space_name || conversationContext.venue?.name || ""; const matched = operationalHallMatches(spaces, venueText);
    if (matched.length !== 1) return null;
    const previous = await currentHallState(matched[0]); const layoutType = facts.layoutType || prior?.layoutType || (row?.nextLayout.layoutType ? settingLayoutLabel(row.nextLayout) : previous?.layout_type || null);
    const merged = { layoutType, tables: facts.tables ?? prior?.tables ?? row?.nextLayout.tables ?? previous?.tables ?? null, seats: facts.seats ?? prior?.seats ?? row?.nextLayout.seats ?? previous?.seats ?? null, rows: facts.rows ?? prior?.rows ?? null, columns: facts.columns ?? prior?.columns ?? null, seatsPerTable: facts.seatsPerTable ?? prior?.seatsPerTable ?? null };
    const contextEventId = prior?.sourceEventOrderId || settingAdvisorContext?.nextEventOrderId || activeEventContexts[0]?.eventOrderId || null; const contextEvent = events.find((event) => String(event.id) === String(contextEventId)); const sourceEventOrderId = row?.nextEvent.id || (contextEvent && eventVenueMatches(contextEvent, matched[0].space_name) ? contextEvent.id : null);
    return { intent: "record_field_setup", space: matched[0], previous, ...merged, observation: fieldSetupObservationText(matched[0].space_name, merged), sourceLayoutId: row?.nextLayout.sourceLayoutId || prior?.sourceLayoutId || null, sourceEventOrderId, observationNoteId: facts.isCorrection ? prior?.observationNoteId || null : null, userText: text };
  }
  function showFieldSetupHistory(text) {
    const venue = venueTerm(text); const layout = hallStateLayout(text); const observations = events.flatMap((event) => (event.notes || []).filter((note) => String(note.content || "").startsWith("[field_setup_observation]")).map((note) => ({ event, note }))).filter(({ note }) => (!venue || normalizeHallName(note.content).includes(normalizeHallName(venue))) && (!layout || String(note.content).includes(layout))).sort((left, right) => String(right.note.updated_at || right.note.created_at || "").localeCompare(String(left.note.updated_at || left.note.created_at || "")));
    const answer = observations.length ? observations[0].note.content.replace(/^\[field_setup_observation\]\s*/, "") : "등록된 현장 세팅 기록에서는 확인되지 않습니다."; showMessage(answer, true); speakBoardReply(answer);
  }
  function showSettingTaskProposal() {
    const pending = pendingSettingExecutionPlan; if (!pending) return; const { row, plan } = pending;
    aiResult.innerHTML = `<article class="board-setting-execution"><h3>${escapeHtml(row.space)} 세팅 작업 ${plan.tasks.length}건을 추가할까요?</h3><ul>${plan.tasks.map((task) => `<li>${escapeHtml(task.title)}</li>`).join("")}</ul><label>제안 시간 <input type="time" data-setting-plan-time value="${escapeHtml(pending.suggestedTime)}"></label><div class="board-ai-actions"><button type="button" data-setting-plan-approve>추가</button><button type="button" data-setting-plan-cancel>취소</button></div></article>`;
  }
  async function approveSettingTasks() {
    const pending = pendingSettingExecutionPlan; if (!pending) return; const { row, plan } = pending; const time = aiResult.querySelector("[data-setting-plan-time]")?.value || "";
    const existing = await request(`operation_board_items?select=title,venue_name,is_completed,metadata&board_date=eq.${encodeURIComponent(row.anchorDate)}&item_kind=eq.manual`); const duplicates = new Set((existing || []).filter((item) => !item.is_completed && item.metadata?.source === "setting_execution_plan" && String(item.metadata?.next_event_order_id) === String(row.nextEvent.id) && normalizeHallName(item.venue_name) === normalizeHallName(row.space)).map((item) => item.title));
    const tasks = plan.tasks.filter((task) => !duplicates.has(task.title)).map((task) => ({ date: row.anchorDate, time, venue: row.space, eventOrderId: row.nextEvent.id, title: task.title, memo: `${row.nextDate} ${row.nextStart} ${row.nextEvent.eventName || "다음 행사"}`, metadata: { source: "setting_execution_plan", taskSource: "manual_board_task", event_order_id: row.nextEvent.id, venue: row.space, next_event_order_id: row.nextEvent.id } }));
    if (!tasks.length) { showMessage("같은 미완료 세팅 작업이 이미 등록되어 있습니다."); return; }
    await board.addManualTasks(tasks); pendingSettingExecutionPlan = null; showMessage(`${row.space} 세팅 작업 ${tasks.length}건을 추가했습니다.`, true);
  }
  function recommendationSpaceMatches(spaces, text) {
    const recommendationVenueName = (value) => normalizedVenue(value).replace(/센터/g, "");
    const normalizedText = recommendationVenueName(text);
    const convention = currentStateConventionUnit(text);
    if (convention) {
      const conventionSpaces = spaces.filter((space) => /컨벤션[123]$/.test(recommendationVenueName(space.space_name)));
      const member = (number) => conventionSpaces.find((space) => recommendationVenueName(space.space_name).endsWith(`컨벤션${number}`)); const one = member(1); const two = member(2); const three = member(3);
      if (!one || !two || !three) return [];
      return [{ ...(convention === "B" ? three : one), space_name: `컨벤션 ${convention}`, space_code: `CONV_${convention}`, memberSpaceIds: convention === "A" ? [one.id, two.id] : convention === "B" ? [three.id] : [one.id, two.id, three.id], conventionUnit: convention }];
    }
    const requestedCodes = window.BANQUET_ERP_VENUE_UTILS?.normalizeVenueList?.(text) || [];
    if (requestedCodes.length === 1) { const code = requestedCodes[0]; const canonicalMatches = spaces.filter((space) => space.space_code === code || (window.BANQUET_ERP_VENUE_UTILS?.normalizeVenueList?.(`${space.space_code || ""} ${space.space_name || ""}`) || []).includes(code)); if (canonicalMatches.length) return canonicalMatches; }
    const exactNumber = normalizedText.match(/(부라노|카프리)([123])/);
    if (exactNumber) return spaces.filter((space) => recommendationVenueName(space.space_name).endsWith(exactNumber[0]));
    const whole = normalizedText.match(/(부라노|카프리)(?:전체|전관|ALL)/);
    if (whole) return spaces.filter((space) => { const name = recommendationVenueName(space.space_name); return name === whole[1] || name === `${whole[1]}전체`; });
    const simple = normalizedText.match(/(부라노|카프리|페스타|포이어)/);
    if (!simple) return [];
    return spaces.filter((space) => recommendationVenueName(space.space_name) === simple[1]);
  }
  function layoutPreviewImage(file) {
    if (!file) return "";
    if (file.public_url) return file.public_url;
    if (!file.bucket || !file.storage_path) return "";
    return `${constants.supabaseConfig.url}/storage/v1/object/public/${encodeURIComponent(file.bucket)}/${encodeStoragePath(file.storage_path)}`;
  }
  function recommendationLabel(layout, requestData, index) {
    if (index === 0 && requestData.people != null && layout.recommendationCapacity === requestData.people) return "정원 일치";
    if (index === 0 && requestData.seatsPerTable != null && Number(layout.seats_per_table) === requestData.seatsPerTable) return "좌석 구성 일치";
    return index === 0 ? "가장 가까운 구성" : "유사 구성";
  }
  function seatingTableObject(row) { return /table/i.test(String(row.object_type || "")) && Number(row.seat_count || 0) > 0 && !/(registration|console|coffee|buffet|service|desk|등록|콘솔|다과)/i.test(String(row.object_type || "")); }
  function inferredSeatingTables(layout, info = {}) { const grid = String(layout.layout_name || "").match(/(\d+)\s*[x×]\s*(\d+)/i); const named = String(layout.layout_name || "").match(/(\d+)\s*T/i); return (grid ? Number(grid[1]) * Number(grid[2]) : Number(named?.[1] || 0)) || info.seatingTables || Number(layout.table_count || 0) || null; }
  function renderLayoutTypeChoices(result) {
    layoutGuideContext = { space: result.space, people: result.people, layoutType: "" };
    pendingLayoutRecommendation = null;
    const cards = result.choices.map((choice) => `<button type="button" class="board-layout-type-choice" data-board-layout-type="${escapeHtml(choice.layoutType)}">${choice.previewUrl ? `<img src="${escapeHtml(choice.previewUrl)}" alt="" loading="lazy">` : '<span class="board-layout-type-icon" aria-hidden="true">▦</span>'}<span><strong>${escapeHtml(choice.label)}</strong><small>${choice.capacity ? `${choice.capacity}석 수용 가능` : "수용 가능"}</small></span></button>`).join("");
    const answer = `${result.space.space_name}에서 ${result.people}명 세팅이 가능한 유형입니다.`;
    aiResult.innerHTML = `<section class="board-layout-type-choices"><p class="board-ai-status">${escapeHtml(answer)}</p><div>${cards}</div></section>`;
    rememberConversation(result.userText, answer); speakBoardReply(answer); finishFieldAiAnswer();
  }
  function renderLayoutRecommendations(result) {
    pendingLayoutRecommendation = result;
    const cards = result.layouts.map((layout, index) => {
      const image = layout.previewUrl ? `<button type="button" class="board-layout-image-button" data-layout-image="${escapeHtml(layout.previewUrl)}" aria-label="${escapeHtml(layout.layout_name || "레이아웃")} 이미지 확대"><img src="${escapeHtml(layout.previewUrl)}" alt="${escapeHtml(layout.layout_name || "레이아웃")} 썸네일"></button>` : '<div class="board-layout-placeholder">등록된 이미지 없음</div>';
      const summary = [layoutRecommendations.layoutTypeLabel(layout.layout_type), layout.recommendationCapacity != null ? `${layout.recommendationCapacity}석` : "좌석수 미입력", layout.table_count != null ? `기본 착석 ${layout.table_count}T` : "착석 테이블수 미입력", layout.additional_table_count ? `추가 ${layout.additional_table_count}T(용도 미확인)` : "", layout.operational_table_count ? `운영용 ${layout.operational_table_count}T 별도` : "", layout.seats_per_table != null ? `테이블당 ${layout.seats_per_table}석` : ""].filter(Boolean).join(" · ");
      return `<article class="board-layout-recommendation-card">${image}<div><small>${escapeHtml(recommendationLabel(layout, result.request, index))}</small><h3>${escapeHtml(layout.layout_name || "이름 없는 레이아웃")}</h3><p>${escapeHtml(summary)}</p><div class="board-ai-actions"><a class="secondary-button" href="../index.html?layoutPreview=${encodeURIComponent(layout.id)}" target="_blank" rel="noopener">미리보기</a><button type="button" data-layout-recommend-select="${escapeHtml(layout.id)}">현재 세팅으로 선택</button></div></div></article>`;
    }).join("");
    const answer = `${result.space.space_name} ${layoutRecommendations.layoutTypeLabel(result.request.layoutType)} 저장 레이아웃 ${result.layouts.length}건을 추천합니다.`;
    aiResult.innerHTML = `<section class="board-layout-recommendations"><p class="board-ai-status">${escapeHtml(answer)}</p>${cards}</section>`;
    rememberConversation(result.userText, answer); speakBoardReply(`가장 가까운 추천은 ${result.layouts[0].layout_name || "첫 번째 레이아웃"}입니다.`); finishFieldAiAnswer();
  }
  function renderLiveLayoutRecommendations(result, text) {
    pendingLayoutRecommendation = null;
    const cards = (result.candidates || []).map((candidate, index) => `<article class="board-layout-recommendation-card board-live-layout-card"><button type="button" class="board-layout-image-button" data-layout-image="${escapeHtml(candidate.imageUrl)}" data-viewer-label="${escapeHtml(candidate.variant ? `${candidate.variant}안` : `${String.fromCharCode(65 + index)}안`)}" data-viewer-title="${escapeHtml(candidate.title)}" data-viewer-venue="${escapeHtml(result.space.space_name || "")}" data-viewer-layout-type="${escapeHtml(layoutRecommendations.layoutTypeLabel(result.request.layoutType))}" data-viewer-tables="${escapeHtml(candidate.tableCount ?? "")}" data-viewer-seats="${escapeHtml(candidate.totalSeats ?? "")}" aria-label="${escapeHtml(candidate.title)} 도면 확대"><img src="${escapeHtml(candidate.imageUrl)}" alt="${escapeHtml(candidate.title)} 실시간 생성 배치도"></button><div><small>${escapeHtml(candidate.title)} · 실시간 엔진 계산</small><h3>${escapeHtml(candidate.reason)}</h3><p>${escapeHtml(window.BANQUET_ERP_GROKBOT.planSummary(candidate))}</p><p>현장 검증 전 · 임시 추천안 · 자동 저장 안 함</p></div></article>`).join("");
    const answer = `${result.space.space_name} ${layoutRecommendations.layoutTypeLabel(result.request.layoutType)} ${result.request.people}명 임시 추천안입니다.`;
    aiResult.innerHTML = `<section class="board-layout-recommendations" data-image-viewer-group="live-layout"><p class="board-ai-status">${escapeHtml(answer)}</p>${cards}</section>`;
    rememberConversation(text, answer); speakBoardReply(answer); finishFieldAiAnswer();
  }
  async function loadLiveLayoutEngineData(spaces, layouts, objects) {
    const [floorplans, floorplanObjects, objectTypes, knowledge, venues] = await Promise.all([
      request("venue_floorplans?select=*&is_active=eq.true&limit=300"), request("venue_floorplan_objects?select=*&is_active=eq.true&limit=3000"), request("layout_object_types?select=*&is_active=eq.true&limit=500"), request("ai_knowledge?select=*&status=eq.approved&order=updated_at.desc&limit=300"), request("venues?select=id,venue_name&limit=100")
    ]);
    return { spaces, layouts, floorplans, floorplanObjects, objectTypes, knowledge, venues, images: [], rules: [], objects, files: [] };
  }
  async function handleLayoutRecommendation(text) {
    const parsedInput = layoutRecommendations.parseRequest(text);
    const spaces = await request("venue_spaces?select=id,space_name,space_code,floor&is_active=eq.true&order=space_name.asc");
    const matches = recommendationSpaceMatches(spaces, text).length ? recommendationSpaceMatches(spaces, text) : layoutGuideContext?.space ? [layoutGuideContext.space] : [];
    if (matches.length !== 1) throw new Error(matches.length ? "추천할 공간을 하나만 정확히 입력해주세요." : "저장된 공간을 정확히 입력해주세요. 예: 부라노1, 카프리1, 컨벤션 A");
    const space = matches[0]; const memberIds = space.memberSpaceIds || [space.id];
    const layouts = await request(`venue_layouts?select=*&space_id=in.(${memberIds.join(",")})&is_active=eq.true&order=updated_at.desc`);
    const normalizedQuestion = String(text || "").toLowerCase().replace(/\s+/g, ""); const registeredType = (layouts || []).map((layout) => ({ raw: layout.layout_type, normalized: layoutRecommendations.normalizeLayoutType(layout.layout_type) })).find((item) => item.normalized && (normalizedQuestion.includes(item.normalized.replace(/_/g, "")) || normalizedQuestion.includes(String(item.raw || "").toLowerCase().replace(/\s+/g, ""))))?.normalized || "";
    const explicitKnownType = ["school", "round", "u_shape", "box_shape", "t_shape", "group", "theater"].includes(parsedInput.layoutType) ? parsedInput.layoutType : registeredType;
    const parsed = { ...parsedInput, layoutType: explicitKnownType || layoutGuideContext?.layoutType || "", people: parsedInput.people ?? layoutGuideContext?.people ?? null };
    const allIds = (layouts || []).map((layout) => layout.id); const allObjects = allIds.length ? await request(`venue_layout_objects?select=*&layout_id=in.(${allIds.join(",")})&is_active=eq.true`) : [];
    const objectInfo = (allObjects || []).reduce((map, row) => { const item = map[row.layout_id] ||= { seats: 0, seatingTables: 0, operationalTables: 0 }; item.seats += Number(row.seat_count || 0); if (seatingTableObject(row)) item.seatingTables += 1; else if (/table/i.test(String(row.object_type || ""))) item.operationalTables += 1; return map; }, {});
    const enrichedAll = (layouts || []).map((layout) => { const info = objectInfo[layout.id] || {}; const tableCount = inferredSeatingTables(layout, info); const operational = info.operationalTables || 0; const additional = Math.max(0, Number(layout.table_count || info.seatingTables || 0) - Number(tableCount || 0) - operational); return { ...layout, object_seats: info.seats || null, registered_table_count: layout.table_count, table_count: tableCount, additional_table_count: additional, operational_table_count: operational }; });
    if (!parsed.layoutType) {
      if (!parsed.people) throw new Error("세팅 인원을 입력해주세요.");
      const byType = new Map(); enrichedAll.forEach((layout) => { const type = layoutRecommendations.normalizeLayoutType(layout.layout_type); const capacity = layoutRecommendations.capacity(layout); if (!type || capacity == null || capacity < parsed.people) return; const current = byType.get(type); if (!current || capacity < current.capacity) byType.set(type, { layoutType: type, label: layoutRecommendations.layoutTypeLabel(layout.layout_type), capacity, previewFileId: layout.preview_file_id }); });
      const previewIds = [...new Set([...byType.values()].map((choice) => choice.previewFileId).filter(Boolean))]; const files = previewIds.length ? await request(`files?select=id,public_url,storage_path,bucket&id=in.(${previewIds.join(",")})`) : []; const fileMap = new Map((files || []).map((file) => [String(file.id), file]));
      const preferred = ["school", "round", "u_shape", "t_shape", "box_shape", "theater"]; const choices = [...byType.values()].map((choice) => ({ ...choice, previewUrl: layoutPreviewImage(fileMap.get(String(choice.previewFileId || ""))) })).sort((a, b) => (preferred.indexOf(a.layoutType) < 0 ? 99 : preferred.indexOf(a.layoutType)) - (preferred.indexOf(b.layoutType) < 0 ? 99 : preferred.indexOf(b.layoutType)));
      if (!choices.length) { showMessage(`${space.space_name}에서 ${parsed.people}명을 수용할 수 있는 검증된 배치가 없습니다.`, true); layoutGuideContext = { space, people: parsed.people, layoutType: "" }; return; }
      renderLayoutTypeChoices({ userText: text, space, people: parsed.people, choices }); return;
    }
    layoutGuideContext = { space, people: parsed.people, layoutType: parsed.layoutType };
    const sameType = enrichedAll.filter((layout) => layoutRecommendations.normalizeLayoutType(layout.layout_type) === parsed.layoutType && (parsed.people == null || layoutRecommendations.capacity(layout) != null && layoutRecommendations.capacity(layout) >= parsed.people));
    const exactStored = sameType.find((layout) => layoutRecommendations.capacity(layout) === parsed.people);
    if (!exactStored && parsed.people) {
      const engineData = await loadLiveLayoutEngineData(spaces, layouts, allObjects);
      const canonicalVenue = window.BANQUET_ERP_VENUE_UTILS?.normalizeVenueList?.(`${space.space_code || ""} ${space.space_name || ""}`)?.[0] || space.space_code || space.space_name;
      const live = window.BANQUET_ERP_LAYOUT_LIVE_ENGINE?.generate?.({ venue: canonicalVenue, people: parsed.people, layoutType: parsed.layoutType }, engineData, { question: text });
      if (live?.status === "GENERATED") { renderLiveLayoutRecommendations(live, text); return; }
      if (live?.status && live.status !== "EXACT_STORED") { console.warn("live layout engine result", live.status, JSON.stringify(live.debug || {})); showMessage(live.message || "실시간 레이아웃을 생성하지 못했습니다.", true); return; }
    }
    if (!sameType.length) { showMessage(`${space.space_name}에 저장된 ${layoutRecommendations.layoutTypeLabel(parsed.layoutType)} 레이아웃이 없고 생성 규칙도 확인되지 않았습니다.`, true); return; }
    const ranked = layoutRecommendations.rankLayouts(parsed, sameType, 3);
    const previewIds = [...new Set(ranked.map((layout) => layout.preview_file_id).filter(Boolean))];
    const files = previewIds.length ? await request(`files?select=id,public_url,storage_path,bucket&id=in.(${previewIds.join(",")})`) : [];
    const fileMap = new Map((files || []).map((file) => [String(file.id), file]));
    renderLayoutRecommendations({ queryType: "recommend_layouts", userText: text, request: parsed, space, layouts: ranked.map((layout) => ({ ...layout, previewUrl: layoutPreviewImage(fileMap.get(String(layout.preview_file_id || ""))) })) });
  }
  function showLayoutSelectionProposal(layout) {
    const result = pendingLayoutRecommendation; if (!result) return;
    const current = result.currentState || null; const changeLevel = layoutRecommendations.compareLayouts(current, layout);
    pendingLayoutRecommendation = { ...result, selectedLayout: layout, changeLevel };
    const changeText = ({ same: "현재 세팅과 동일", minor_change: "같은 타입의 좌석·테이블 변경", major_change: "레이아웃 타입 변경" })[changeLevel] || "현재 상태 미확인";
    aiResult.innerHTML = `<div class="board-ai-proposal"><h3>현재 세팅으로 선택</h3><p><strong>${escapeHtml(result.space.space_name)}</strong></p><p>${escapeHtml(layout.layout_name || "이름 없는 레이아웃")} · ${escapeHtml(changeText)}</p><p class="board-ai-status">승인하면 저장된 레이아웃을 현재 세팅에 연결합니다.</p><div class="board-ai-actions"><button type="button" class="primary-button" data-layout-recommend-approve>선택 확인</button><button type="button" class="secondary-button" data-layout-recommend-cancel>취소</button></div></div>`;
    speakBoardReply(`${layout.layout_name || "선택한 레이아웃"}을 현재 세팅으로 선택할까요?`); finishFieldAiAnswer();
  }
  async function applyLayoutRecommendation(result) {
    const layout = result.selectedLayout; const user = storedUser(); const previous = await currentHallState(result.space);
    const payload = { space_id: result.space.id, space_key: result.space.space_code || null, venue_name: result.space.space_name, layout_type: layoutRecommendations.layoutTypeLabel(layout.layout_type), seats: layout.recommendationCapacity, tables: layout.table_count ?? null, equipment: previous?.equipment || {}, note: previous?.note || null, source: "manual_confirmed", source_event_order_id: /이\s*행사에/.test(result.userText) ? activeEventContexts[0]?.eventOrderId || null : null, source_layout_id: layout.id, confidence: 1, confirmed_at: new Date().toISOString(), confirmed_by: user?.label || user?.id || "ERP 사용자", updated_at: new Date().toISOString() };
    const rows = await request("hall_current_states?on_conflict=space_id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" }, body: JSON.stringify(payload) });
    if (!rows?.[0]?.id || rows[0].source_layout_id !== layout.id) throw new Error("현재 세팅 저장 결과를 확인하지 못했습니다.");
    pendingLayoutRecommendation = null; showMessage(`${result.space.space_name} 현재 세팅을 ${layout.layout_name || "선택한 레이아웃"}으로 연결했습니다.`, true);
  }
  function requestsDetailedReview(text) { return /(사진|이미지|장면).*(다시|자세히)|다시.*(봐|보|분석)/i.test(text); }
  function encodeStoragePath(path) { return String(path).split("/").map(encodeURIComponent).join("/"); }
  async function uploadSelectedAssetImage() {
    if (uploadedAssetImage) return uploadedAssetImage;
    if (!selectedAssetImageFile) return null;
    const extension = (selectedAssetImageFile.name.split(".").pop() || selectedAssetImageFile.type.split("/").pop() || "jpg").replace(/[^a-z0-9]/gi, "").toLowerCase() || "jpg";
    const storagePath = `assets/board-intake_${crypto.randomUUID()}.${extension}`;
    const response = await fetch(`${constants.supabaseConfig.url}/storage/v1/object/asset-images/${encodeStoragePath(storagePath)}`, { method: "POST", headers: { apikey: constants.supabaseConfig.anonKey, Authorization: `Bearer ${constants.supabaseConfig.anonKey}`, "Content-Type": selectedAssetImageFile.type || "application/octet-stream", "x-upsert": "false" }, body: selectedAssetImageFile });
    const body = await response.text();
    if (!response.ok) { const error = new Error(`사진 업로드 실패 (Supabase ${response.status})`); error.status = response.status; error.body = body; throw error; }
    uploadedAssetImage = { storagePath, publicUrl: `${constants.supabaseConfig.url}/storage/v1/object/public/asset-images/${encodeStoragePath(storagePath)}` };
    return uploadedAssetImage;
  }
  async function deleteUnlinkedAssetImage() {
    if (!uploadedAssetImage?.storagePath) return;
    const image = uploadedAssetImage; uploadedAssetImage = null;
    try { await fetch(`${constants.supabaseConfig.url}/storage/v1/object/asset-images/${encodeStoragePath(image.storagePath)}`, { method: "DELETE", headers: { apikey: constants.supabaseConfig.anonKey, Authorization: `Bearer ${constants.supabaseConfig.anonKey}` } }); } catch (error) { console.warn("unlinked asset image cleanup failed", error); }
  }
  function resetAssetImage(keepStoredImage = false) {
    selectedAssetImageFile = null;
    assetPhotoInput.value = "";
    assetPhotoButton.dataset.selected = "false";
    if (selectedAssetPreviewUrl) URL.revokeObjectURL(selectedAssetPreviewUrl);
    selectedAssetPreviewUrl = "";
    selectedAssetFileDataUrl = "";
    if (keepStoredImage) uploadedAssetImage = null;
  }
  async function openVisualCamera() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("이 브라우저에서는 카메라를 사용할 수 없습니다.");
    if (visualStream) return;
    visualStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    visualVideo.srcObject = visualStream; visualCamera.hidden = false; await visualVideo.play();
  }
  function closeVisualCamera() {
    if (visualStream) visualStream.getTracks().forEach((track) => track.stop());
    visualStream = null; visualVideo.srcObject = null; visualCamera.hidden = true;
  }
  function storedVoiceReplyEnabled() { try { return localStorage.getItem(voiceReplyStorageKey) === "true"; } catch { return false; } }
  function loadTtsSettings() {
    const defaults = { provider: "qwen", voice: "Cherry", browserVoiceName: "", gender: "current", tone: "current", speed: 0.96 };
    try {
      const saved = JSON.parse(localStorage.getItem(ttsSettingsStorageKey) || "null");
      if (!saved || typeof saved !== "object") return defaults;
      const speed = [0.9, 0.96, 1.05].includes(Number(saved.speed)) ? Number(saved.speed) : defaults.speed;
      return { ...defaults, ...saved, speed, provider: saved.provider === "browser" ? "browser" : "qwen" };
    } catch { return defaults; }
  }
  function saveTtsSettings(settings) {
    ttsSettings = settings; ttsQualitySelect.value = settings.provider; browserVoiceSelect.value = settings.browserVoiceName || ""; ttsRateSelect.value = String(settings.speed);
    try { localStorage.setItem(ttsSettingsStorageKey, JSON.stringify(settings)); } catch { /* storage unavailable */ }
  }
  function updateVoiceReplyButton() { voiceReplyButton.textContent = voiceReplyEnabled ? "🔊 음성 답변 ON" : "🔊 음성 답변 OFF"; voiceReplyButton.setAttribute("aria-pressed", String(voiceReplyEnabled)); }
  function cancelBoardSpeech() {
    ttsPlaybackId += 1;
    voiceTtsSpeaking = false;
    if (speechSynthesisApi) speechSynthesisApi.cancel();
    if (highQualityAudio) { highQualityAudio.pause(); highQualityAudio = null; }
    if (highQualityAudioUrl) { URL.revokeObjectURL(highQualityAudioUrl); highQualityAudioUrl = ""; }
  }
  function spokenKoreanCount(value) { return ({ 1: "한", 2: "두", 3: "세", 4: "네", 5: "다섯", 6: "여섯", 7: "일곱", 8: "여덟", 9: "아홉", 10: "열" }[Number(value)] || value); }
  function spokenClock(hourText, minuteText) {
    const hour = Number(hourText); const minute = Number(minuteText); const period = hour < 12 ? "오전" : "오후"; const displayHour = hour % 12 || 12;
    const koreanHour = ({ 1: "한", 2: "두", 3: "세", 4: "네", 5: "다섯", 6: "여섯", 7: "일곱", 8: "여덟", 9: "아홉", 10: "열", 11: "열한", 12: "열두" }[displayHour] || displayHour);
    return `${period} ${koreanHour} 시${minute === 0 ? "" : minute === 30 ? " 반" : ` ${minute}분`}`;
  }
  function formatTtsForSpeech(text) {
    const clean = String(text || "")
      .replace(/조회 결과는 총\s*(\d+)건입니다\.?/g, (_, count) => `오늘 행사는 ${spokenKoreanCount(count)} 건이에요.`)
      .replace(/오늘 행사는\s*(\d+)건입니다\.?/g, (_, count) => `오늘 행사는 ${spokenKoreanCount(count)} 건이에요.`)
      .replace(/(?:해당 행사에 대한 데이터가 존재하지|확인되지) 않습니다\.?/g, "현재 저장된 정보에서는 찾지 못했어요.")
      .replace(/등록된 이벤오더에서 ([^.]+)을 찾지 못했습니다\.?/g, "현재 저장된 정보에서는 $1을 찾지 못했어요.")
      .replace(/선택하여 주십시오\.?/g, "어느 행사인지 말씀해 주세요.")
      .replace(/세팅 완료하셨나요\?/g, "세팅은 끝났나요?")
      .replace(/컨\s*AB/gi, "컨벤션 에이비").replace(/부\s*ALL/gi, "부라노 전체")
      .replace(/카\s*1/g, "카프리 원").replace(/카\s*2/g, "카프리 투").replace(/카\s*3/g, "카프리 쓰리")
      .replace(/(\d+)\s*EA\b/gi, (_, count) => `${spokenKoreanCount(count)} 개`)
      .replace(/(\d+)\s*T\b/g, (_, count) => `테이블 ${spokenKoreanCount(count)} 개`)
      .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, hour, minute) => spokenClock(hour, minute))
      .replace(/\b(\d{1,2})\/(\d{1,2})\b/g, (_, month, day) => `${Number(month)}월 ${Number(day)}일`)
      .replace(/\s+/g, " ").trim();
    if (clean.length <= 220) return clean;
    const firstSentence = clean.match(/^.{1,180}?(?:[.!?]|다\.|요\.|니다\.)/)?.[0] || `${clean.slice(0, 180).trim()}…`;
    return `${firstSentence} 자세한 내용은 화면을 확인해주세요.`;
  }
  function conciseBoardReply(text) { return formatTtsForSpeech(text); }
  function formatQwenTtsText(text) {
    return String(text || "")
      .replace(/컨\s*AB/gi, "컨벤션 에이비")
      .replace(/부\s*ALL/gi, "부라노 전체")
      .replace(/카\s*1/g, "카프리 원")
      .replace(/(\d+)\s*EA\b/gi, (_, count) => `${spokenKoreanCount(count)} 개`)
      .replace(/(\d+)\s*T\b/g, (_, count) => `테이블 ${spokenKoreanCount(count)} 개`);
  }
  function ttsChunks(text) {
    const sentences = String(text || "").match(/[^.!?]+[.!?]?/g)?.map((value) => value.trim()).filter(Boolean) || []; const chunks = [];
    for (let index = 0; index < sentences.length; index += 2) { const pair = sentences.slice(index, index + 2).join(" "); if (pair.length <= 140) chunks.push(pair); else chunks.push(...sentences.slice(index, index + 2)); }
    return chunks;
  }
  function selectBestKoreanVoice(voices) {
    const korean = Array.from(voices || []).filter((voice) => /^ko(?:-|$)/i.test(String(voice.lang || "")));
    return korean.sort((left, right) => {
      const score = (voice) => Number(String(voice.lang).toLowerCase() === "ko-kr") * 16 + Number(Boolean(voice.localService)) * 8 + Number(/natural|neural|google|samsung|microsoft/i.test(voice.name || "")) * 4 + Number(Boolean(voice.default)) * 2;
      return score(right) - score(left);
    })[0] || null;
  }
  function loadBrowserVoices() {
    cachedKoreanVoices = Array.from(speechSynthesisApi?.getVoices() || []).filter((voice) => /^ko(?:-|$)/i.test(String(voice.lang || "")));
    const preferred = ttsSettings.browserVoiceName ? cachedKoreanVoices.find((voice) => voice.name === ttsSettings.browserVoiceName) : null;
    selectedBrowserVoice = preferred || selectBestKoreanVoice(cachedKoreanVoices);
    browserVoiceSelect.innerHTML = `<option value="">자동 추천</option>${cachedKoreanVoices.map((voice) => `<option value="${escapeHtml(voice.name)}">${escapeHtml(voice.name)}</option>`).join("")}`;
    browserVoiceSelect.value = preferred ? preferred.name : "";
  }
  function preferredKoreanVoice() {
    if (ttsSettings.browserVoiceName) { const chosen = cachedKoreanVoices.find((voice) => voice.name === ttsSettings.browserVoiceName); if (chosen) return chosen; }
    return selectedBrowserVoice || selectBestKoreanVoice(speechSynthesisApi?.getVoices() || []);
  }
  function voicePlaybackEnded(playbackId) {
    if (playbackId !== ttsPlaybackId) return;
    voiceTtsSpeaking = false;
    if (voiceConversationEnabled) startVoiceRecognitionSafely(250);
  }
  function playBrowserTts(spokenText, playbackId) {
    if (!speechSynthesisApi || !SpeechSynthesisUtteranceApi) throw new Error("browser speech synthesis unavailable");
    speechSynthesisApi.cancel();
    const chunks = ttsChunks(spokenText); const koreanVoice = preferredKoreanVoice();
    return new Promise((resolve) => {
      const speakNext = (index) => {
        if (playbackId !== ttsPlaybackId || index >= chunks.length) { resolve(); return; }
        const utterance = new SpeechSynthesisUtteranceApi(chunks[index]); utterance.lang = "ko-KR"; utterance.rate = ttsSettings.speed || 0.96; utterance.pitch = 1; utterance.volume = 1;
        if (koreanVoice) utterance.voice = koreanVoice;
        utterance.onend = () => setTimeout(() => speakNext(index + 1), 120);
        utterance.onerror = (event) => { if (!["canceled", "interrupted"].includes(event.error)) console.warn("board browser TTS failed", event.error); resolve(); };
        speechSynthesisApi.speak(utterance);
      };
      speakNext(0);
    });
  }
  async function playQwenTts(spokenText, playbackId) {
    const controller = new AbortController(); const timeoutId = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(`${constants.supabaseConfig.url}/functions/v1/event-order-ai-chat`, {
        method: "POST", signal: controller.signal,
        headers: { apikey: constants.supabaseConfig.anonKey, Authorization: `Bearer ${constants.supabaseConfig.anonKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "board_tts", text: formatQwenTtsText(spokenText), language: "ko", provider: "qwen", voice: ttsSettings.voice, speed: ttsSettings.speed }),
      });
      if (!response.ok) throw new Error(`Qwen TTS failed (${response.status})`);
      const blob = await response.blob();
      if (playbackId !== ttsPlaybackId || !voiceReplyEnabled) return;
      highQualityAudioUrl = URL.createObjectURL(blob); highQualityAudio = new Audio(highQualityAudioUrl);
      await new Promise((resolve, reject) => { highQualityAudio.addEventListener("ended", resolve, { once: true }); highQualityAudio.addEventListener("error", reject, { once: true }); highQualityAudio.play().catch(reject); });
      if (highQualityAudioUrl) URL.revokeObjectURL(highQualityAudioUrl); highQualityAudioUrl = ""; highQualityAudio = null;
    } finally {
      clearTimeout(timeoutId);
      if (highQualityAudioUrl) URL.revokeObjectURL(highQualityAudioUrl);
      highQualityAudioUrl = ""; highQualityAudio = null;
    }
  }
  const ttsProviders = { qwen: playQwenTts, browser: playBrowserTts };
  function isNearDuplicateSpeech(text) {
    const compact = (value) => String(value || "").replace(/[\s.,!?]/g, ""); const next = compact(text); const previous = compact(lastSpokenText);
    return Boolean(next && previous && (next === previous || (Math.min(next.length, previous.length) / Math.max(next.length, previous.length) >= 0.85 && (next.includes(previous) || previous.includes(next)))));
  }
  async function speakBoardReply(text) {
    const spokenText = conciseBoardReply(text);
    if (!voiceReplyEnabled || !spokenText || isNearDuplicateSpeech(spokenText)) return;
    cancelBoardSpeech(); const playbackId = ttsPlaybackId; lastSpokenText = spokenText; voiceTtsSpeaking = true; if (voiceConversationEnabled) setSpeechStatus("AI 답변 중...");
    if (speechRecognition && speechListening) { fieldAiAutoSubmit = false; try { speechRecognition.abort(); } catch { /* already stopped */ } }
    try {
      await ttsProviders[ttsSettings.provider](spokenText, playbackId);
    } catch (error) {
      console.warn("preferred board TTS failed; using browser fallback", error);
      if (playbackId !== ttsPlaybackId || !voiceReplyEnabled) return;
      try { await playBrowserTts(spokenText, playbackId); } catch (fallbackError) { console.warn("board TTS fallback failed", fallbackError); }
    }
    voicePlaybackEnded(playbackId);
  }
  async function testBrowserVoice() {
    cancelBoardSpeech(); const playbackId = ttsPlaybackId;
    try { await playBrowserTts(formatTtsForSpeech("오늘 행사는 네 건이에요. 카프리 원 충남대학교 행사가 있습니다."), playbackId); } catch (error) { console.warn("browser voice test failed", error); }
  }
  function ttsSettingsProposal(text) {
    if (!/(?:목소리|음성|말(?:하는)?\s*속도|천천히|빠르게|고품질|브라우저).*(?:바꿔|변경|해줘|말해|유지)|(?:천천히|빠르게)\s*말해|말(?:하는)?\s*속도\s*(?:빠르게|천천히|느리게|빨리)/i.test(text)) return null;
    const next = { ...ttsSettings }; const changes = [];
    if (/지금\s*(?:목소리|음성).*(?:유지|그대로)/.test(text)) changes.push("현재 음성 설정 유지");
    else {
      if (/남성/.test(text)) { next.gender = "male"; next.voice = "Ethan"; next.provider = "qwen"; changes.push("남성형 Qwen 음성"); }
      if (/여성/.test(text)) { next.gender = "female"; next.voice = "Cherry"; next.provider = "qwen"; changes.push("여성형 Qwen 음성"); }
      if (/차분|편안/.test(text)) { next.tone = "calm"; changes.push("차분한 말투"); }
      if (/밝게|활기/.test(text)) { next.tone = "bright"; changes.push("밝은 말투"); }
      if (/천천히|느리게/.test(text)) { next.speed = 0.9; changes.push("느린 속도"); }
      if (/빠르게|빨리/.test(text)) { next.speed = 1.05; changes.push("빠른 속도"); }
      if (/고품질|Qwen|큐웬/i.test(text)) { next.provider = "qwen"; changes.push("Qwen 음성"); }
      if (/기본\s*브라우저|브라우저\s*음성/.test(text)) { next.provider = "browser"; changes.push("기본 브라우저 음성"); }
    }
    return { settings: next, summary: [...new Set(changes)].join(", ") || "현재 음성 설정 유지" };
  }
  function showTtsSettingsProposal(proposal) {
    pendingTtsSettingsProposal = proposal;
    aiResult.innerHTML = `<div class="board-ai-proposal"><h3>음성 설정 변경</h3><p>${escapeHtml(proposal.summary)} 설정으로 바꿀까요?</p><div class="board-ai-actions"><button type="button" data-tts-settings-approve>적용</button><button type="button" data-tts-settings-cancel>취소</button></div></div>`;
    aiInput.value = ""; finishFieldAiAnswer();
  }
  function setVoiceReplyEnabled(enabled) {
    voiceReplyEnabled = Boolean(enabled); lastSpokenText = ""; updateVoiceReplyButton();
    try { localStorage.setItem(voiceReplyStorageKey, String(voiceReplyEnabled)); } catch { /* storage unavailable */ }
    if (!voiceReplyEnabled) cancelBoardSpeech();
  }
  function toggleVoiceReply() { setVoiceReplyEnabled(!voiceReplyEnabled); }
  function setSpeechStatus(message = "", isError = false) {
    speechStatus.textContent = message; speechStatus.hidden = !message; speechStatus.dataset.error = String(isError);
  }
  function setSpeechButtonState(state) {
    speechButton.dataset.state = state;
    speechButton.textContent = `🎙 음성 ${voiceConversationEnabled ? "ON" : "OFF"}`;
    speechButton.setAttribute("aria-pressed", String(voiceConversationEnabled));
    speechButton.setAttribute("aria-label", voiceConversationEnabled ? "음성 대화 끄기" : "음성 대화 켜기");
  }
  function speechInputValue(transcript) { return [speechBaseText, transcript.trim()].filter(Boolean).join(" "); }
  function resizeAiInput() { aiInput.style.height = "auto"; aiInput.style.height = `${Math.min(aiInput.scrollHeight, 112)}px`; }
  function clearVoiceRestartTimer() { if (voiceRestartTimer) clearTimeout(voiceRestartTimer); voiceRestartTimer = null; }
  function resetSpeechCapture() { fieldAiAutoSubmit = true; speechSubmitPending = false; speechBaseText = ""; speechRawTranscript = ""; speechFinalText = ""; speechNormalization = { matchedVenue: "", confidence: 0 }; speechErrorMessage = ""; }
  function startVoiceRecognitionSafely(delay = 0) {
    clearVoiceRestartTimer();
    if (!voiceConversationEnabled || voiceTtsSpeaking || voiceRequestProcessing || speechListening || speechStartPending) return;
    voiceRestartTimer = setTimeout(() => {
      voiceRestartTimer = null;
      if (!voiceConversationEnabled || voiceTtsSpeaking || voiceRequestProcessing || speechListening || speechStartPending) return;
      const recognition = ensureSpeechRecognition(); if (!recognition) { setVoiceConversationEnabled(false, "이 브라우저에서는 음성 입력을 지원하지 않습니다."); return; }
      resetSpeechCapture(); speechStartPending = true; setSpeechButtonState("processing"); setSpeechStatus("마이크를 준비하고 있습니다...");
      try { recognition.start(); }
      catch (error) { speechStartPending = false; voiceStartFailures += 1; console.warn("voice recognition restart failed", error); if (voiceStartFailures >= 2) setVoiceConversationEnabled(false, "음성 입력을 다시 시작하지 못했습니다."); else startVoiceRecognitionSafely(500); }
    }, delay);
  }
  function setVoiceConversationEnabled(enabled, message = "") {
    const recognitionWasActive = speechListening || speechStartPending; voiceConversationEnabled = Boolean(enabled); clearVoiceRestartTimer(); setSpeechButtonState("idle");
    if (voiceConversationEnabled) { setVoiceReplyEnabled(true); voiceStartFailures = 0; setSpeechStatus(message || "음성 대화 ON"); startVoiceRecognitionSafely(0); return; }
    voiceRequestProcessing = false; speechStartPending = false; fieldAiAutoSubmit = false;
    if (speechRecognition && recognitionWasActive) { try { speechRecognition.stop(); } catch { /* already stopped */ } }
    setSpeechStatus(message || "음성 대화 OFF", Boolean(message));
  }
  function ensureSpeechRecognition() {
    if (speechRecognition || !SpeechRecognitionApi) return speechRecognition;
    speechRecognition = new SpeechRecognitionApi();
    speechRecognition.lang = "ko-KR"; speechRecognition.interimResults = true; speechRecognition.continuous = false;
    speechRecognition.onstart = () => { speechStartPending = false; voiceStartFailures = 0; speechListening = true; setSpeechButtonState("listening"); setSpeechStatus("듣는 중..."); };
    speechRecognition.onresult = (event) => {
      let finalText = ""; let interimText = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const transcript = event.results[index][0]?.transcript || "";
        if (event.results[index].isFinal) finalText += transcript; else interimText += transcript;
      }
      if (finalText.trim()) speechRawTranscript = finalText.trim(); const normalized = window.erpConversationAgent.normalizeSpeechTranscript(speechRawTranscript, speechVenueAliases); speechFinalText = normalized.text; speechNormalization = normalized; aiInput.value = speechInputValue(`${speechFinalText} ${interimText}`); resizeAiInput();
    };
    speechRecognition.onerror = (event) => {
      speechStartPending = false;
      if (event.error === "no-speech") { speechErrorMessage = ""; setSpeechStatus("듣는 중..."); return; }
      fieldAiAutoSubmit = false; fieldAiAwaitingAnswer = false;
      speechErrorMessage = event.error === "not-allowed" || event.error === "service-not-allowed" ? "마이크 권한이 필요합니다." : event.error === "network" ? "음성 인식 네트워크를 확인해주세요." : event.error === "audio-capture" ? "마이크를 사용할 수 없습니다." : "음성 입력 중 오류가 발생했습니다.";
      if (["not-allowed", "service-not-allowed", "network", "audio-capture"].includes(event.error)) setVoiceConversationEnabled(false, speechErrorMessage); else setSpeechStatus(speechErrorMessage, true);
    };
    speechRecognition.onend = () => {
      speechListening = false; speechStartPending = false; setSpeechButtonState("idle");
      if (speechFinalText) {
        aiInput.value = speechInputValue(speechFinalText); resizeAiInput();
        if (fieldAiAutoSubmit && !speechSubmitPending) { fieldAiAutoSubmit = false; speechSubmitPending = true; fieldAiAwaitingAnswer = true; voiceRequestProcessing = voiceConversationEnabled; setSpeechButtonState("processing"); setSpeechStatus("AI 처리 중..."); console.debug("conversation speech", { rawTranscript: speechRawTranscript, normalizedTranscript: speechFinalText, matchedVenue: speechNormalization.matchedVenue, confidence: speechNormalization.confidence }); aiForm.requestSubmit(); }
        else setSpeechStatus("인식된 문장을 확인한 후 보내기를 눌러주세요.");
      }
      else { aiInput.value = speechBaseText; resizeAiInput(); if (voiceConversationEnabled && !speechErrorMessage) startVoiceRecognitionSafely(250); else if (!speechErrorMessage) setSpeechStatus("음성을 인식하지 못했습니다. 다시 시도해주세요.", true); }
    };
    return speechRecognition;
  }
  function toggleSpeechRecognition() {
    fieldAiAwaitingAnswer = false;
    if (voiceConversationEnabled) { setVoiceConversationEnabled(false); return; }
    cancelBoardSpeech(); setVoiceConversationEnabled(true);
  }
  async function waitForVisualFrame() {
    if (visualVideo.videoWidth && visualVideo.videoHeight) return;
    await new Promise((resolve, reject) => { const timeout = setTimeout(() => reject(new Error("카메라 화면이 준비되지 않았습니다.")), 3000); visualVideo.addEventListener("loadeddata", () => { clearTimeout(timeout); resolve(); }, { once: true }); });
  }
  async function captureOneFrameForFieldAi(text) {
    await openVisualCamera(); await waitForVisualFrame();
    visualSession = { id: crypto.randomUUID(), imageDataUrl: captureVisualFrame(), visualSummary: null, recentConversation: [] };
    closeVisualCamera();
    return requestVisualQuery(text, true);
  }
  function finishFieldAiAnswer() { if (!fieldAiAwaitingAnswer && !voiceRequestProcessing) return; fieldAiAwaitingAnswer = false; voiceRequestProcessing = false; setSpeechButtonState("idle"); if (voiceConversationEnabled && !voiceTtsSpeaking) startVoiceRecognitionSafely(250); else if (!voiceConversationEnabled) setSpeechStatus("● 답변 완료"); }
  function captureVisualFrame() {
    const width = visualVideo.videoWidth; const height = visualVideo.videoHeight;
    if (!width || !height) throw new Error("카메라 화면이 준비되지 않았습니다.");
    const scale = Math.min(1, 1280 / Math.max(width, height));
    visualCanvas.width = Math.max(1, Math.round(width * scale)); visualCanvas.height = Math.max(1, Math.round(height * scale));
    visualCanvas.getContext("2d").drawImage(visualVideo, 0, 0, visualCanvas.width, visualCanvas.height);
    return visualCanvas.toDataURL("image/jpeg", 0.78);
  }
  async function requestVisualQuery(userText, includeImage = false) {
    if (!visualSession) throw new Error("먼저 카메라 화면을 캡처해주세요.");
    const visualContext = { visualSummary: visualSession.visualSummary || null, recentConversation: visualSession.recentConversation.slice(-3) };
    const response = await fetch(`${constants.supabaseConfig.url}/functions/v1/event-order-ai-chat`, { method: "POST", headers: { apikey: constants.supabaseConfig.anonKey, Authorization: `Bearer ${constants.supabaseConfig.anonKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ mode: "visual_query", userText, capturedImage: includeImage ? visualSession.imageDataUrl : null, visualContext, reanalyze: includeImage && !!visualSession.visualSummary }) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || `시각 분석 실패 (${response.status})`);
    visualSession.visualSummary = body.visualSummary || visualSession.visualSummary;
    visualSession.recentConversation.push({ question: userText, answer: body.answer || "" });
    visualSession.recentConversation = visualSession.recentConversation.slice(-3);
    return body;
  }
  function showVisualResult(result) {
    pendingProposal = null; pendingAssetProposal = null; pendingAssetContext = null; pendingAssetQuery = null;
    const detected = Array.isArray(result.visualSummary?.detectedObjects) ? result.visualSummary.detectedObjects.slice(0, 5) : [];
    const objects = detected.length ? `<p class="board-visual-objects">감지: ${detected.map((item) => `${escapeHtml(item.name)}${item.approximateCount == null ? "" : ` 약 ${escapeHtml(item.approximateCount)}개`}`).join(" · ")}</p>` : "";
    const assetResult = result.assetResult; const assetCards = Array.isArray(assetResult?.assets) ? assetResult.assets.map((asset) => assetResultCard(asset, assetResult.queryType)).join("") : "";
    const finalAnswer = result.answer || "확인할 내용을 찾지 못했습니다.";
    aiResult.innerHTML = `<div class="board-visual-result"><span class="board-visual-current">현재 캡처 기준</span><div class="board-visual-answer">${escapeHtml(finalAnswer)}</div>${objects}${assetCards}<div class="board-ai-actions"><button type="button" data-visual-register-asset>이 사진 자산에 등록</button><button type="button" data-visual-clear>캡처 종료</button></div></div>`;
    rememberConversation(visualSession?.recentConversation?.at(-1)?.question || "시각 질문", finalAnswer); speakBoardReply(finalAnswer);
    finishFieldAiAnswer();
  }
  async function captureAndAnalyzeVisual() {
    const imageDataUrl = captureVisualFrame();
    visualSession = { id: crypto.randomUUID(), imageDataUrl, visualSummary: null, recentConversation: [] };
    const text = aiInput.value.trim() || "이 장면에서 보이는 물품과 특이사항을 알려줘.";
    showTransientMessage("현재 프레임 한 장을 AI가 확인하고 있습니다…");
    const result = await requestVisualQuery(text, true); aiInput.value = ""; showVisualResult(result);
  }
  async function useVisualCaptureForAssetIntake() {
    if (!visualSession?.imageDataUrl) return;
    const blob = await (await fetch(visualSession.imageDataUrl)).blob();
    selectedAssetImageFile = new File([blob], `visual-capture-${Date.now()}.jpg`, { type: "image/jpeg" });
    selectedAssetPreviewUrl = visualSession.imageDataUrl; uploadedAssetImage = null; assetPhotoButton.dataset.selected = "true"; visualSession = null;
    aiResult.innerHTML = `<p class="board-ai-status">캡처 사진을 자산 등록에 연결했습니다. 품명·수량·보관 위치를 입력해주세요.</p>`; aiInput.focus();
  }
  function readImageFile(file) { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || "")); reader.onerror = () => reject(reader.error || new Error("사진을 읽지 못했습니다.")); reader.readAsDataURL(file); }); }
  async function useSelectedImageForVisualQuery(text) {
    selectedAssetFileDataUrl ||= await readImageFile(selectedAssetImageFile);
    visualSession = { id: crypto.randomUUID(), imageDataUrl: selectedAssetFileDataUrl, visualSummary: null, recentConversation: [] };
    const result = await requestVisualQuery(text || "이 사진에 무엇이 있는지 알려줘.", true); showVisualResult(result); aiInput.value = "";
  }
  async function interpretAsset(userText, selection = null, context = null) {
    const imageAttachment = await uploadSelectedAssetImage();
    const previousContext = context ? { previousUserText: context.latestUserText || context.originalUserText || "", previousProposal: context.latestProposal || null, accumulatedAsset: context.asset || {} } : null;
    const response = await fetch(`${constants.supabaseConfig.url}/functions/v1/event-order-ai-chat`, { method: "POST", headers: { apikey: constants.supabaseConfig.anonKey, Authorization: `Bearer ${constants.supabaseConfig.anonKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ mode: "asset_intake", userText, imageAttachment, selection, previousContext }) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(body.message || `AI 해석 실패 (${response.status})`); error.status = response.status; throw error; }
    return body.proposal;
  }
  async function handleAssetQuery(text, selection = null, offset = 0) {
    const response = await fetch(`${constants.supabaseConfig.url}/functions/v1/event-order-ai-chat`, { method: "POST", headers: { apikey: constants.supabaseConfig.anonKey, Authorization: `Bearer ${constants.supabaseConfig.anonKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ mode: "asset_query", userText: text, selection, offset }) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || `자산 조회 실패 (${response.status})`);
    return body.result;
  }
  function assetUnit(asset) {
    if (asset.unit) return asset.unit;
    return String(asset.spec || "").match(/(?:^|\|)\s*단위:\s*([^|]+)/)?.[1]?.trim() || "개";
  }
  function assetLocation(asset) { return [asset.floor, asset.location].filter(Boolean).join(" ") || "위치 미입력"; }
  function safeAssetImageUrl(value) { try { const url = new URL(String(value || ""), window.location.href); return ["https:", "http:"].includes(url.protocol) ? url.href : ""; } catch { return ""; } }
  function assetResultCard(asset, queryType) {
    const imageUrl = safeAssetImageUrl(asset.image_url);
    const photo = imageUrl ? `<a class="board-asset-photo-link" href="${escapeHtml(imageUrl)}" target="_blank" rel="noopener"><img class="board-asset-query-thumbnail" src="${escapeHtml(imageUrl)}" alt="${escapeHtml(asset.asset_name)} 사진"><span>사진 보기</span></a>` : queryType === "find_asset_photo" ? `<p class="board-asset-no-photo">등록된 사진이 없습니다.</p>` : "";
    const quantity = asset.quantity == null ? "수량 미입력" : `${asset.quantity}${assetUnit(asset)}`;
    return `<article class="board-asset-query-card" data-asset-query-id="${escapeHtml(asset.id)}"><div><strong>${escapeHtml(asset.asset_name)}</strong><b>${escapeHtml(quantity)}</b><span>📍 ${escapeHtml(assetLocation(asset))}</span></div>${photo}<div class="board-asset-query-actions"><button type="button" data-asset-query-action="increase" data-asset-id="${escapeHtml(asset.id)}">수량 추가</button><button type="button" data-asset-query-action="decrease" data-asset-id="${escapeHtml(asset.id)}">사용</button><button type="button" data-asset-query-action="location" data-asset-id="${escapeHtml(asset.id)}">위치 변경</button><button type="button" data-asset-query-action="movement" data-asset-id="${escapeHtml(asset.id)}">이동 이력</button></div></article>`;
  }
  function movementPlace(floor, location) { return [floor, location].filter(Boolean).join(" ") || "위치 미입력"; }
  function movementResultCard(movement) {
    const createdAt = movement.createdAt ? new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(movement.createdAt)) : "시간 미확인";
    return `<article class="board-asset-movement-card"><strong>${escapeHtml(movement.assetName || "자산")}</strong><span>${escapeHtml(movementPlace(movement.fromFloor, movement.fromLocation))} → ${escapeHtml(movementPlace(movement.toFloor, movement.toLocation))}</span><time>${escapeHtml(createdAt)}</time></article>`;
  }
  function analysisResultCard(item) { return `<article class="board-asset-analysis-card"><strong>${escapeHtml(item.label || "자산")}</strong><b>${escapeHtml(item.value || "")}</b>${item.detail ? `<span>${escapeHtml(item.detail)}</span>` : ""}</article>`; }
  function showAssetQueryResult(result, userText) {
    pendingProposal = null; pendingAssetProposal = null; pendingAssetContext = null; pendingAssetQuery = { result, userText };
    if (result.needsClarification) {
      const choices = Array.isArray(result.choices) ? result.choices : [];
      aiResult.innerHTML = `<h3>자산 선택</h3><p>${escapeHtml(result.question || "어떤 자산을 찾으시나요?")}</p><div class="board-ai-choices">${choices.map((choice, index) => `<button class="board-ai-choice" type="button" data-asset-query-choice="${index}">${escapeHtml(choice.label)}</button>`).join("")}</div><div class="board-ai-actions"><button type="button" data-asset-query-close>닫기</button></div>`;
      speakBoardReply(result.question || "어떤 자산을 찾으시나요?"); finishFieldAiAnswer(); return;
    }
    const assets = Array.isArray(result.assets) ? result.assets : [];
    rememberDomainContext("asset", assets[0] ? { assetId: assets[0].id, assetName: assets[0].asset_name } : { query: userText });
    const movements = Array.isArray(result.movements) ? result.movements.slice(0, 10) : [];
    const analysisItems = Array.isArray(result.analysisItems) ? result.analysisItems.slice(0, 10) : [];
    const finalAnswer = result.answer || "등록된 자산에서 찾지 못했습니다.";
    aiResult.innerHTML = `<div class="board-asset-query-result">${result.analysisTitle ? `<h3>${escapeHtml(result.analysisTitle)}</h3>` : ""}<p class="board-ai-status">${escapeHtml(finalAnswer)}</p>${analysisItems.map(analysisResultCard).join("")}${movements.map(movementResultCard).join("")}${assets.map((asset) => assetResultCard(asset, result.queryType)).join("")}${result.hasMore ? `<button class="board-asset-more" type="button" data-asset-query-more>더 보기</button>` : ""}<div class="board-ai-actions"><button type="button" data-asset-query-close>닫기</button></div></div>`;
    const needsScreenDetail = movements.length > 0 || result.queryType === "list_assets_by_location";
    rememberConversation(userText, finalAnswer); speakBoardReply(result.speechText || (needsScreenDetail ? `${finalAnswer} 자세한 내용은 화면을 확인해주세요.` : finalAnswer));
    finishFieldAiAnswer();
  }
  function beginAssetUpdateFromQuery(asset, action) {
    const intent = action === "increase" ? "increase_asset_quantity" : action === "decrease" ? "decrease_asset_quantity" : "update_asset_location";
    const question = action === "increase" ? "몇 개 추가했나요?" : action === "decrease" ? "몇 개 사용했나요?" : "새 보관 위치를 알려주세요.";
    const proposal = { intent, confidence: 1, needsClarification: true, question, choices: [], targetAssetId: asset.id, asset: { assetName: asset.asset_name, category: "기타", quantity: asset.quantity, unit: assetUnit(asset), floor: asset.floor || "", location: asset.location || "", description: "" } };
    const actionLabel = action === "increase" ? "수량 추가" : action === "decrease" ? "사용" : "위치 변경";
    showAssetProposal(proposal, null, `${asset.asset_name} ${actionLabel}`); aiInput.value = ""; aiInput.focus();
  }
  function assetIntentLabel(intent) { return intent === "create_asset" ? "새 자산 등록" : intent === "increase_asset_quantity" ? "기존 자산 수량 추가" : intent === "decrease_asset_quantity" ? "자산 사용 제안" : "자산 위치 변경"; }
  function startsNewAssetRequest(text) { return /(?:새|다른|별도|새로운)\s*(?:자산|물품|비품).*(?:등록|추가|시작)|(?:새로|별도로)\s*(?:등록|시작)/i.test(text); }
  function buildAssetContext(proposal, userText, previous = null) {
    const previousAsset = previous?.asset || {};
    const nextAsset = proposal.asset || {};
    const asset = { ...previousAsset };
    Object.entries(nextAsset).forEach(([key, value]) => { if (value !== "" && value !== null && value !== undefined) asset[key] = value; else if (!(key in asset)) asset[key] = value; });
    proposal.asset = asset;
    const createIsComplete = proposal.intent === "create_asset" && String(asset.assetName || "").trim() && Number.isInteger(Number(asset.quantity)) && Number(asset.quantity) >= 0 && String(asset.location || "").trim();
    const hasConflict = (Array.isArray(proposal.choices) && proposal.choices.length > 0) || (Array.isArray(proposal.possibleMatches) && proposal.possibleMatches.length > 0);
    if (createIsComplete && Number(proposal.confidence) >= 0.7 && !hasConflict) proposal.needsClarification = false;
    return { originalUserText: previous?.originalUserText || userText, latestUserText: userText, latestProposal: proposal, asset, intent: proposal.intent, targetAssetId: proposal.targetAssetId || previous?.targetAssetId || null, imageAttachment: uploadedAssetImage || previous?.imageAttachment || null };
  }
  function currentAssetSummary(asset = {}) {
    const location = [asset.floor, asset.location].filter(Boolean).join(" · ") || "위치 미입력";
    return `<div class="board-asset-current"><strong>현재 확인된 정보</strong><br>${escapeHtml(asset.assetName || "품명 미입력")}<br>${escapeHtml(location)}<br>${asset.quantity == null ? "수량 미입력" : `수량 ${escapeHtml(asset.quantity)}`}<br>${escapeHtml(asset.unit ? `단위 ${asset.unit}` : "단위 미입력")}</div>`;
  }
  function renderAssetFields(asset = {}, disabled = true) {
    const field = (name, label, value, type = "text") => `<label>${escapeHtml(label)}<input name="${name}" type="${type}" value="${escapeHtml(value ?? "")}" ${disabled ? "disabled" : ""}></label>`;
    return `<div class="board-asset-fields">${field("assetName", "자산명", asset.assetName)}${field("category", "분류", asset.category)}${field("quantity", "수량", asset.quantity, "number")}${field("unit", "단위", asset.unit)}${field("floor", "층", asset.floor)}${field("location", "위치", asset.location)}${field("description", "설명", asset.description)}</div>`;
  }
  function showAssetProposal(proposal, context = null, userText = "") {
    pendingProposal = null; pendingAssetQuery = null; pendingAssetContext = buildAssetContext(proposal, userText, context); pendingAssetProposal = pendingAssetContext.latestProposal;
    const thumbnail = uploadedAssetImage?.publicUrl || selectedAssetPreviewUrl;
    const image = thumbnail ? `<img class="board-asset-thumbnail" src="${escapeHtml(thumbnail)}" alt="선택한 자산 사진">` : "";
    if (proposal.intent === "unsupported") { aiResult.innerHTML = `<p class="board-ai-status">현재는 등록 / 수량 추가 / 위치 변경만 지원합니다.</p><div class="board-ai-actions"><button type="button" data-asset-cancel>닫기</button></div>`; speakBoardReply("현재는 등록, 수량 추가, 위치 변경만 지원합니다."); finishFieldAiAnswer(); return; }
    if (proposal.intent === "update_asset_location" && proposal.partialMoveUnsupported) { aiResult.innerHTML = `<div class="board-asset-proposal"><h3>일부 수량 이동 미지원</h3><p class="board-ai-status">${escapeHtml(proposal.question || "일부 수량 이동은 아직 지원하지 않습니다.")}</p><div class="board-ai-actions"><button type="button" data-asset-cancel>확인</button></div></div>`; speakBoardReply(proposal.question || "일부 수량 이동은 아직 지원하지 않습니다."); finishFieldAiAnswer(); return; }
    if (proposal.needsClarification || Number(proposal.confidence) < 0.7) {
      const choices = Array.isArray(proposal.choices) ? proposal.choices : [];
      aiResult.innerHTML = `<div class="board-asset-proposal"><div class="board-asset-heading">${image}<div><h3>자산 정보 확인</h3>${currentAssetSummary(pendingAssetContext.asset)}<p>${escapeHtml(proposal.question || "수량과 보관 위치를 알려주세요.")}</p></div></div>${choices.length ? `<div class="board-ai-choices">${choices.map((choice, index) => `<button class="board-ai-choice" type="button" data-asset-choice="${index}">${escapeHtml(choice.label)}</button>`).join("")}</div>` : ""}<div class="board-ai-actions"><button type="button" data-asset-cancel>취소</button></div></div>`;
      speakBoardReply(proposal.question || "수량과 보관 위치를 알려주세요."); finishFieldAiAnswer(); return;
    }
    const asset = proposal.asset || {};
    const current = proposal.intent === "increase_asset_quantity" ? `<p class="board-asset-current">현재 ${proposal.currentQuantity ?? 0}${escapeHtml(asset.unit || "")} + ${proposal.addQuantity ?? 0}${escapeHtml(asset.unit || "")} → ${proposal.newQuantity ?? 0}${escapeHtml(asset.unit || "")}</p>` : proposal.intent === "decrease_asset_quantity" ? `<p class="board-asset-current">현재 ${proposal.currentQuantity ?? 0}${escapeHtml(asset.unit || "")}<br>사용 ${proposal.decreaseQuantity ?? 0}${escapeHtml(asset.unit || "")}<br>${proposal.currentQuantity ?? 0} → ${proposal.newQuantity ?? 0}</p>` : proposal.intent === "update_asset_location" ? `<p class="board-asset-current"><strong>현재 위치</strong><br>${escapeHtml(movementPlace(proposal.currentFloor, proposal.currentLocation))}<br><strong>변경 위치</strong><br>${escapeHtml(movementPlace(asset.floor, asset.location))}</p>` : "";
    const approveText = proposal.intent === "increase_asset_quantity" || proposal.intent === "decrease_asset_quantity" ? `${proposal.newQuantity ?? "새 수량"}으로 반영` : proposal.intent === "update_asset_location" ? "위치 변경" : "자산 등록";
    const createAlternative = proposal.intent === "increase_asset_quantity" ? `<button type="button" data-asset-create-new>새 자산으로 등록</button>` : "";
    aiResult.innerHTML = `<div class="board-asset-proposal"><div class="board-asset-heading">${image}<div><h3>${assetIntentLabel(proposal.intent)}</h3><p>${escapeHtml(proposal.confirmationText || "이 내용으로 반영할까요?")}</p>${current}</div></div><form id="boardAssetProposalForm">${renderAssetFields(asset, true)}</form><div class="board-ai-actions"><button type="button" data-asset-approve>${approveText}</button><button type="button" data-asset-edit>수정</button>${createAlternative}<button type="button" data-asset-cancel>취소</button></div></div>`;
    speakBoardReply(proposal.confirmationText || "변경 내용을 확인해주세요."); finishFieldAiAnswer();
  }
  function readAssetFields() {
    const form = document.getElementById("boardAssetProposalForm");
    const read = (name) => String(form?.elements?.namedItem(name)?.value || "").trim();
    const quantityText = read("quantity");
    return { assetName: read("assetName"), category: read("category"), quantity: quantityText === "" ? null : Number(quantityText), unit: read("unit"), floor: read("floor"), location: read("location"), description: read("description") };
  }
  function assetSpec(asset) { return [`분류: ${asset.category || "기타"}`, asset.unit ? `단위: ${asset.unit}` : "", asset.description || ""].filter(Boolean).join(" | "); }
  async function insertBanquetAsset(payload) {
    console.info("asset insert request", { assetName: payload.asset_name, quantity: payload.quantity, floor: payload.floor, location: payload.location, hasImage: Boolean(payload.image_url) });
    let response;
    try {
      response = await fetch(`${constants.supabaseConfig.url}/rest/v1/banquet_assets`, { method: "POST", headers: { apikey: constants.supabaseConfig.anonKey, Authorization: `Bearer ${constants.supabaseConfig.anonKey}`, "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(payload) });
    } catch (cause) {
      console.error("asset insert fail", { status: null, body: "network error", cause });
      throw new Error("자산 저장 실패 (네트워크 오류)");
    }
    const text = await response.text();
    if (!response.ok) { const error = new Error(`자산 저장 실패 (Supabase ${response.status})`); error.status = response.status; error.body = text; console.error("asset insert fail", { status: response.status, body: text }); throw error; }
    const rows = text ? JSON.parse(text) : [];
    console.info("asset insert success", { status: response.status, assetId: rows?.[0]?.id || null });
    return rows;
  }
  async function getAsset(id) { const rows = await request(`banquet_assets?id=eq.${encodeURIComponent(id)}&select=id,asset_name,floor,quantity,spec,location,image_url&limit=1`); return rows?.[0] || null; }
  async function tryPersistAssetAudit(proposal, userText, before, after, assetId) {
    const createdAt = new Date().toISOString();
    const metadata = proposal.intent === "update_asset_location" ? { source: "board_asset_ai", action: "move_asset", assetId, assetName: after?.asset_name || before?.asset_name || proposal.asset?.assetName || "", fromFloor: before?.floor || "", fromLocation: before?.location || "", toFloor: after?.floor || "", toLocation: after?.location || "", quantity: after?.quantity ?? before?.quantity ?? null, userText, createdAt } : { source: "board_asset_ai", action: proposal.intent, userText, before, decreaseQuantity: proposal.decreaseQuantity ?? null, after, assetId, imagePath: uploadedAssetImage?.storagePath || null, createdAt };
    try { await request("operation_board_items", { method: "POST", body: JSON.stringify({ board_date: board.getSelectedDate(), item_key: `board-asset-ai:${crypto.randomUUID()}`, item_kind: "manual", event_order_id: null, space_id: null, item_time: null, venue_name: after?.location || before?.location || "", title: proposal.intent, people: null, memo: userText, is_completed: true, metadata }) }); return true; } catch (error) { console.error("board asset AI audit failed", { status: error.status, body: error.body, error }); return false; }
  }
  function assetApplyError(code, message, detail = {}) { const error = new Error(message); error.code = code; Object.assign(error, detail); return error; }
  function showDecreaseGuard(proposal, context, error) {
    pendingAssetProposal = proposal; pendingAssetContext = context;
    const unit = proposal.asset?.unit || "개";
    if (error.code === "decrease_exceeds_stock") {
      aiResult.innerHTML = `<p class="board-ai-status">${escapeHtml(error.message)}</p><div class="board-ai-actions"><button type="button" data-asset-use-all>${escapeHtml(error.latestQuantity)}${escapeHtml(unit)} 전부 사용</button><button type="button" data-asset-reenter-decrease>수량 다시 입력</button><button type="button" data-asset-cancel>취소</button></div>`;
      return;
    }
    aiResult.innerHTML = `<p class="board-ai-status">${escapeHtml(error.message)}<br>${escapeHtml(error.decreaseQuantity)}${escapeHtml(unit)} 사용 후 ${escapeHtml(error.nextQuantity)}${escapeHtml(unit)}로 반영할까요?</p><div class="board-ai-actions"><button type="button" data-asset-confirm-latest>${escapeHtml(error.nextQuantity)}${escapeHtml(unit)}로 반영</button><button type="button" data-asset-cancel>취소</button></div>`;
  }
  async function applyConfirmedDecrease(proposal, context) {
    showTransientMessage("확인된 자산 사용량을 저장하고 있습니다…");
    try { await applyAssetProposal(proposal, proposal.asset || {}); }
    catch (error) { console.error("board asset decrease apply failed", { status: error.status, body: error.body, error }); if (["decrease_exceeds_stock", "asset_quantity_changed"].includes(error.code)) { proposal._latestQuantity = error.latestQuantity; proposal._nextQuantity = error.nextQuantity; showDecreaseGuard(proposal, context, error); } else { showAssetProposal(proposal, context, context?.latestUserText || proposal.userText || ""); aiResult.insertAdjacentHTML("afterbegin", `<p class="board-ai-status">${escapeHtml(error.message || "자산 저장에 실패했습니다. 기존 데이터는 유지됩니다.")}</p>`); } }
  }
  function locationKey(asset) { return `${String(asset?.floor || "").trim()}\n${String(asset?.location || "").trim()}`; }
  function locationFilter(field, value) { return value === null || value === undefined ? `${field}=is.null` : `${field}=eq.${encodeURIComponent(String(value))}`; }
  function showLocationGuard(proposal, context, error) {
    pendingAssetProposal = proposal; pendingAssetContext = context; proposal._latestFloor = error.latestFloor; proposal._latestLocation = error.latestLocation;
    aiResult.innerHTML = `<p class="board-ai-status">현재 위치가 ${escapeHtml(movementPlace(error.proposedFloor, error.proposedLocation))}에서 ${escapeHtml(movementPlace(error.latestFloor, error.latestLocation))}로 변경되었습니다.<br>${escapeHtml(movementPlace(error.latestFloor, error.latestLocation))} → ${escapeHtml(movementPlace(proposal.asset?.floor, proposal.asset?.location))}로 이동할까요?</p><div class="board-ai-actions"><button type="button" data-asset-confirm-location>위치 변경</button><button type="button" data-asset-cancel>취소</button></div>`;
  }
  async function applyConfirmedLocation(proposal, context) {
    showTransientMessage("최신 위치를 기준으로 변경하고 있습니다…");
    try { await applyAssetProposal(proposal, proposal.asset || {}); }
    catch (error) { console.error("board asset location apply failed", { status: error.status, body: error.body, error }); if (error.code === "asset_location_changed") showLocationGuard(proposal, context, error); else { showAssetProposal(proposal, context, context?.latestUserText || proposal.userText || ""); aiResult.insertAdjacentHTML("afterbegin", `<p class="board-ai-status">${escapeHtml(error.message || "위치 변경에 실패했습니다. 기존 데이터는 유지됩니다.")}</p>`); } }
  }
  async function applyAssetProposal(proposal, approvedAsset = null) {
    console.info("asset apply entered", { intent: proposal?.intent, hasProposal: Boolean(proposal) });
    const asset = approvedAsset || readAssetFields();
    const userText = proposal.userText || aiInput.value.trim();
    let before = null; let after = null;
    if (proposal.intent === "create_asset") {
      if (!asset.assetName || !Number.isInteger(asset.quantity) || asset.quantity < 0 || !asset.location) throw new Error("자산명, 수량, 위치를 확인해주세요.");
      const rows = await insertBanquetAsset({ asset_name: asset.assetName, floor: asset.floor || null, quantity: asset.quantity, spec: assetSpec(asset), location: asset.location, image_url: uploadedAssetImage?.publicUrl || null });
      after = rows?.[0];
    } else if (proposal.intent === "increase_asset_quantity") {
      before = await getAsset(proposal.targetAssetId); if (!before) throw new Error("기존 자산을 찾지 못했습니다.");
      const addQuantity = Number(proposal.addQuantity); if (!Number.isInteger(addQuantity) || addQuantity <= 0) throw new Error("추가 수량을 확인해주세요.");
      const payload = { quantity: Number(before.quantity || 0) + addQuantity, ...(uploadedAssetImage?.publicUrl ? { image_url: uploadedAssetImage.publicUrl } : {}) };
      const rows = await request(`banquet_assets?id=eq.${encodeURIComponent(proposal.targetAssetId)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(payload) }); after = rows?.[0];
    } else if (proposal.intent === "decrease_asset_quantity") {
      before = await getAsset(proposal.targetAssetId); if (!before) throw new Error("기존 자산을 찾지 못했습니다.");
      const latestQuantity = Number(before.quantity); const proposedQuantity = Number(proposal.currentQuantity); const decreaseQuantity = Number(proposal.decreaseQuantity);
      if (!Number.isInteger(latestQuantity) || latestQuantity < 0 || !Number.isInteger(decreaseQuantity) || decreaseQuantity <= 0) throw new Error("사용 수량을 확인해주세요.");
      if (decreaseQuantity > latestQuantity) throw assetApplyError("decrease_exceeds_stock", `현재 수량은 ${latestQuantity}${asset.unit || "개"}인데 ${decreaseQuantity}${asset.unit || "개"} 사용으로 입력되었습니다.`, { latestQuantity, decreaseQuantity });
      if (latestQuantity !== proposedQuantity && Number(proposal.confirmedLatestQuantity) !== latestQuantity) throw assetApplyError("asset_quantity_changed", `재고가 ${proposedQuantity}에서 ${latestQuantity}으로 변경되었습니다.`, { latestQuantity, decreaseQuantity, nextQuantity: latestQuantity - decreaseQuantity });
      const nextQuantity = latestQuantity - decreaseQuantity;
      const rows = await request(`banquet_assets?id=eq.${encodeURIComponent(proposal.targetAssetId)}&quantity=eq.${latestQuantity}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ quantity: nextQuantity, ...(uploadedAssetImage?.publicUrl ? { image_url: uploadedAssetImage.publicUrl } : {}) }) });
      if (!Array.isArray(rows) || rows.length !== 1) { const newest = await getAsset(proposal.targetAssetId); const newestQuantity = Number(newest?.quantity ?? latestQuantity); throw assetApplyError("asset_quantity_changed", "승인 중 재고가 다시 변경되었습니다.", { latestQuantity: newestQuantity, decreaseQuantity, nextQuantity: newestQuantity - decreaseQuantity }); }
      after = rows[0];
    } else if (proposal.intent === "update_asset_location") {
      before = await getAsset(proposal.targetAssetId); if (!before) throw new Error("기존 자산을 찾지 못했습니다.");
      if (!asset.floor && !asset.location) throw new Error("변경할 위치를 입력해주세요.");
      const moveQuantity = proposal.moveQuantity == null ? null : Number(proposal.moveQuantity); const latestQuantity = Number(before.quantity ?? 0);
      if (moveQuantity != null && moveQuantity !== latestQuantity) throw assetApplyError("partial_move_unsupported", `현재 자산은 ${latestQuantity}${asset.unit || "개"}입니다. 일부 ${moveQuantity}${asset.unit || "개"} 이동은 아직 지원하지 않습니다.`);
      const proposedLocation = { floor: proposal.currentFloor ?? null, location: proposal.currentLocation ?? null };
      if (locationKey(before) !== locationKey(proposedLocation) && locationKey(before) !== proposal.confirmedLocationKey) throw assetApplyError("asset_location_changed", "승인 전 자산 위치가 변경되었습니다.", { proposedFloor: proposal.currentFloor, proposedLocation: proposal.currentLocation, latestFloor: before.floor, latestLocation: before.location });
      const payload = { floor: asset.floor || null, location: asset.location || null, ...(uploadedAssetImage?.publicUrl ? { image_url: uploadedAssetImage.publicUrl } : {}) };
      const rows = await request(`banquet_assets?id=eq.${encodeURIComponent(proposal.targetAssetId)}&${locationFilter("floor", before.floor)}&${locationFilter("location", before.location)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(payload) });
      if (!Array.isArray(rows) || rows.length !== 1) { const newest = await getAsset(proposal.targetAssetId); throw assetApplyError("asset_location_changed", "승인 중 자산 위치가 다시 변경되었습니다.", { proposedFloor: before.floor, proposedLocation: before.location, latestFloor: newest?.floor, latestLocation: newest?.location }); }
      after = rows[0];
    } else throw new Error("지원하지 않는 자산 작업입니다.");
    if (!after?.id) throw new Error(proposal.intent === "create_asset" ? "자산 저장 결과가 없습니다." : "자산 저장 결과를 확인하지 못했습니다.");
    const auditSaved = await tryPersistAssetAudit(proposal, userText, before, after, after.id);
    const actionLabel = proposal.intent === "create_asset" ? "자산을 등록했습니다." : proposal.intent === "increase_asset_quantity" ? `수량을 ${after.quantity}으로 반영했습니다.` : proposal.intent === "decrease_asset_quantity" ? `${asset.assetName} ${proposal.decreaseQuantity}${asset.unit || "개"} 사용 처리했습니다.\n현재 재고: ${after.quantity}${asset.unit || "개"}` : "보관 위치를 변경했습니다.";
    resetAssetImage(true); aiInput.value = ""; window.dispatchEvent(new CustomEvent("banquet:assets-changed", { detail: { assetId: after.id } }));
    showMessage(auditSaved ? actionLabel : proposal.intent === "update_asset_location" ? "위치는 변경했지만 이동 기록 저장은 실패했습니다." : `${actionLabel} 변경 기록 저장은 실패했습니다.`, true);
  }
  function showMessage(message, shouldSpeak = false, speechText = "") { pendingProposal = null; pendingAssetProposal = null; pendingAssetContext = null; pendingAssetQuery = null; aiResult.innerHTML = `<p class="board-ai-status">${escapeHtml(message)}</p>`; if (shouldSpeak || fieldAiAwaitingAnswer) speakBoardReply(speechText || message); finishFieldAiAnswer(); }
  function briefingActionsHtml(item) {
    if (!item) return "";
    const labels = { complete: "완료", later: "아직", original: "원본 보기", attachments: "첨부자료", notes: "특이사항", next: "다음", acknowledge: "확인", inventory: "재고 보기", demand: "수요 상세", candidates: "후보 확인", changes: "변경 내용 보기" };
    return `<div class="board-ai-actions">${(item.actions || ["acknowledge", "next"]).map((action) => `<button type="button" data-briefing-action="${action}">${labels[action] || action}</button>`).join("")}</div>`;
  }
  function showBriefingResult(message, item = board.activeDailyBriefingItem(events)) {
    aiResult.innerHTML = `<p class="board-ai-status">${escapeHtml(message)}</p>${briefingActionsHtml(item)}`;
    speakBoardReply(message); finishFieldAiAnswer();
  }
  function showMobileDailyBriefing(force = false) {
    if (briefingActionInProgress) return;
    if (board.isDailyBriefingReady && !board.isDailyBriefingReady()) return;
    const briefing = board.dailyBriefingConversation(events, undefined, true);
    const signature = briefing.candidates.map((item) => `${item.id || item.key}:${item.nextEventOrderId || item.eventOrderId || ""}:${item.scheduledDate || ""}:${item.summary || item.setupSummary}`).join("|");
    const seenKey = `banquet-erp-mobile-daily-briefing-seen:${briefing.date}`;
    if (!force && sessionStorage.getItem(seenKey) === signature) return;
    sessionStorage.setItem(seenKey, signature);
    showBriefingResult(`${briefing.summary}\n\n${briefing.question}`, briefing.current);
  }
  function markMobileDailyBriefingSeen() {
    const briefing = board.buildProactiveAlerts(events);
    sessionStorage.setItem(`banquet-erp-mobile-daily-briefing-seen:${briefing.date}`, briefing.candidates.map((item) => `${item.id || item.key}:${item.nextEventOrderId || item.eventOrderId || ""}:${item.scheduledDate || ""}:${item.summary || item.setupSummary}`).join("|"));
  }
  function updateMobileDailyBriefingBadge() {
    const count = board.buildProactiveAlerts(events)?.count || 0;
    if (mobileBriefingBadge) { mobileBriefingBadge.textContent = String(count); mobileBriefingBadge.hidden = count === 0; }
    mobileBriefingButton?.setAttribute("aria-label", count ? `오늘 브리핑 · 미확인 ${count}건` : "오늘 브리핑");
  }
  function showTransientMessage(message) { aiResult.innerHTML = `<p class="board-ai-status">${escapeHtml(message)}</p>`; }
  function proposalSummary(proposal) {
    if (proposal.intent === "update_schedule_time") return `${proposal.target?.venue || "행사"} · ${proposal.target?.content || "일정"}\n${proposal.target?.currentTime || "-"} → ${proposal.change?.time || "-"}`;
    if (proposal.intent === "add_schedule") return `${proposal.change?.venue || proposal.target?.venue || "행사"}\n${proposal.change?.time || "-"}\n${proposal.change?.content || "일정"}`;
    if (proposal.intent === "update_guest_count") return `${proposal.target?.venue || proposal.target?.eventName || "행사"}\n${proposal.target?.currentGuestCount ?? "-"}명 → ${proposal.change?.guestCount ?? "-"}명`;
    return `${proposal.target?.venue || proposal.target?.eventName || "현장"}\n${proposal.change?.note || ""}`;
  }
  function showProposal(proposal) {
    pendingProposal = proposal;
    if (proposal.needsClarification || Number(proposal.confidence) < 0.7) {
      const choices = Array.isArray(proposal.choices) ? proposal.choices : [];
      aiResult.innerHTML = `<h3>대상 확인</h3><p>${escapeHtml(proposal.question || "어느 행사를 변경할까요?")}</p><div class="board-ai-choices">${choices.map((choice, index) => `<button class="board-ai-choice" type="button" data-ai-choice="${index}">${escapeHtml(choice.label)}</button>`).join("")}</div><div class="board-ai-actions"><button type="button" data-ai-cancel>취소</button></div>`; speakBoardReply(proposal.question || "대상을 확인해주세요."); finishFieldAiAnswer(); return;
    }
    if (!["update_schedule_time", "update_guest_count", "add_field_note", "add_schedule"].includes(proposal.intent)) { showMessage("현재 현장 AI에서는 시간/인원/메모/일정 추가만 가능합니다."); return; }
    const isAddSchedule = proposal.intent === "add_schedule";
    aiResult.innerHTML = `<h3>${isAddSchedule ? "일정 추가" : "변경 제안"}</h3><p class="board-ai-change">${escapeHtml(proposalSummary(proposal))}</p><p>${escapeHtml(proposal.confirmationText || (isAddSchedule ? "이 일정을 추가할까요?" : "변경할까요?"))}</p><div class="board-ai-actions"><button type="button" data-ai-approve>${isAddSchedule ? "추가" : "변경하기"}</button><button type="button" data-ai-edit>수정</button><button type="button" data-ai-cancel>취소</button></div>`;
    speakBoardReply(proposal.confirmationText || "변경 내용을 확인해주세요."); finishFieldAiAnswer();
  }
  function logLocally(entry) { try { const rows = JSON.parse(localStorage.getItem(correctionLogKey) || "[]"); localStorage.setItem(correctionLogKey, JSON.stringify([...(Array.isArray(rows) ? rows : []), entry].slice(-500))); window.dispatchEvent(new CustomEvent("banquet:correction-recorded")); } catch { /* storage unavailable */ } }
  async function persistAudit(proposal, userText, before, after) {
    const createdAt = new Date().toISOString();
    await request("operation_board_items", { method: "POST", body: JSON.stringify({ board_date: board.getSelectedDate(), item_key: `board-ai-log:${crypto.randomUUID()}`, item_kind: "manual", event_order_id: proposal.target?.eventOrderId || null, item_time: null, venue_name: proposal.target?.venue || "", title: proposal.intent, memo: userText, is_completed: true, metadata: { recordType: "board_ai_change_log", source: "board_ai", action: proposal.intent, scheduleId: proposal.target?.scheduleId || null, before, after, userText, approved: true, createdAt } }) });
    logLocally({ source: "board_ai", action: proposal.intent, field: proposal.intent, eventOrderId: proposal.target?.eventOrderId || null, scheduleId: proposal.target?.scheduleId || null, originalValue: String(before ?? ""), correctedValue: String(after ?? ""), userText, approved: true, createdAt });
  }
  async function tryPersistAudit(proposal, userText, before, after) {
    try { await persistAudit(proposal, userText, before, after); return true; }
    catch (error) { console.error("board AI audit failed", { status: error.status, body: error.body, error }); return false; }
  }
  function boardAiError(code, message, cause) { const error = new Error(message); error.code = code; error.cause = cause; return error; }
  async function applyProposal(proposal) {
    const userText = proposal.userText || aiInput.value.trim();
    let auditSaved = true;
    if (proposal.intent === "update_schedule_time") {
      if (!proposal.target?.eventOrderId || !proposal.target?.scheduleId || !/^\d{2}:\d{2}$/.test(proposal.change?.time || "")) throw boardAiError("schedule_target_missing", "invalid schedule proposal");
      let updatedRows;
      try {
        updatedRows = await request(`event_schedules?id=eq.${encodeURIComponent(proposal.target.scheduleId)}&event_order_id=eq.${encodeURIComponent(proposal.target.eventOrderId)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ schedule_time: proposal.change.time }) });
      } catch (error) {
        console.error("board AI schedule patch failed", { status: error.status, body: error.body, proposal, error });
        throw boardAiError("schedule_patch_failed", "schedule patch failed", error);
      }
      if (!Array.isArray(updatedRows) || updatedRows.length !== 1) {
        console.error("board AI schedule patch failed", { status: 200, body: updatedRows, updatedRowCount: Array.isArray(updatedRows) ? updatedRows.length : null, proposal });
        throw boardAiError("schedule_not_found", "schedule patch returned no exact row");
      }
      auditSaved = await tryPersistAudit(proposal, userText, proposal.target.currentTime, proposal.change.time);
    } else if (proposal.intent === "add_schedule") {
      const change = proposal.change || {}; const content = String(change.content || "").trim(); const venue = String(change.venue || proposal.target?.venue || "").trim();
      if (!proposal.target?.eventOrderId || !/^\d{4}-\d{2}-\d{2}$/.test(change.date || "") || !/^\d{2}:\d{2}$/.test(change.time || "") || !content) throw boardAiError("schedule_target_missing", "invalid add schedule proposal");
      const existing = await request(`event_schedules?select=id,schedule_date,schedule_time,content,venue&event_order_id=eq.${encodeURIComponent(proposal.target.eventOrderId)}&schedule_date=eq.${encodeURIComponent(change.date)}`);
      const comparable = (value) => String(value || "").replace(/\s+/g, "").toLowerCase();
      const duplicate = (existing || []).find((row) => row.schedule_time === change.time && comparable(row.content) === comparable(content) && comparable(row.venue) === comparable(venue));
      if (duplicate) throw boardAiError("schedule_duplicate", `${Number(change.time.slice(0, 2))}시${change.time.slice(3) === "00" ? "" : ` ${Number(change.time.slice(3))}분`} ${content} 일정이 이미 있습니다.`);
      const inserted = await request("event_schedules", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ event_order_id: proposal.target.eventOrderId, schedule_date: change.date, schedule_time: change.time, content, venue: venue || null, people: change.people ?? null }) });
      if (!Array.isArray(inserted) || inserted.length !== 1 || !inserted[0]?.id) throw boardAiError("schedule_insert_failed", "schedule insert returned no row");
      proposal.target.scheduleId = inserted[0].id; auditSaved = await tryPersistAudit(proposal, userText, "", `${change.date} ${change.time} ${content}`);
    } else if (proposal.intent === "update_guest_count") {
      const count = Number(proposal.change?.guestCount); if (!proposal.target?.eventOrderId || !Number.isInteger(count) || count < 0) throw new Error("invalid guest proposal");
      await request(`event_orders?id=eq.${encodeURIComponent(proposal.target.eventOrderId)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ guest_count: count }) });
      auditSaved = await tryPersistAudit(proposal, userText, proposal.target.currentGuestCount, count);
    } else if (proposal.intent === "add_field_note") {
      const note = String(proposal.change?.note || "").trim(); if (!proposal.target?.eventOrderId || !note) throw new Error("invalid note proposal");
      const key = `field-note:${crypto.randomUUID()}`;
      const payload = { board_date: board.getSelectedDate(), item_key: key, item_kind: "manual", event_order_id: proposal.target.eventOrderId, item_time: null, venue_name: proposal.target.venue || "", title: "현장 메모", memo: note, is_completed: false, metadata: { noteType: "field_note", source: "board_ai", boardDate: board.getSelectedDate(), venue: proposal.target.venue || "", createdAt: new Date().toISOString(), userText } };
      await request("operation_board_items", { method: "POST", body: JSON.stringify(payload) }); board.addFieldNote({ key, date: payload.board_date, eventOrderId: payload.event_order_id, venue: payload.venue_name, content: note }); auditSaved = await tryPersistAudit(proposal, userText, "", note);
    } else throw new Error("unsupported intent");
    const refreshResult = await (refresh)();
    if (!refreshResult?.ok) console.error("board AI refresh failed", { status: refreshResult?.error?.status, body: refreshResult?.error?.body, error: refreshResult?.error });
    const success = proposal.intent === "update_schedule_time" ? `${proposal.change.time}으로 변경했습니다.` : proposal.intent === "add_schedule" ? `${Number(proposal.change.time.slice(0, 2))}시${proposal.change.time.slice(3) === "00" ? "" : ` ${Number(proposal.change.time.slice(3))}분`} ${proposal.change.content}를 추가했습니다.` : proposal.intent === "update_guest_count" ? `${proposal.change.guestCount}명으로 변경했습니다.` : "현장 메모를 추가했습니다.";
    showMessage(!refreshResult?.ok ? `${success} 화면 동기화에 실패해 새로고침이 필요합니다.` : !auditSaved ? `${success} 변경 기록 저장은 실패했습니다.` : success, true); aiInput.value = "";
  }
  function start() { login.hidden = true; app.hidden = false; events = cachedEvents(); window.BANQUET_ERP_BEVERAGE_INVENTORY?.init({ getEvents: () => events }); render(); renderAiContext(); status.textContent = events.length ? "저장된 일정 표시 중" : "최신 일정 불러오는 중"; loadSpeechVenueAliases(); refresh(); }

  voiceReplyEnabled = storedVoiceReplyEnabled(); updateVoiceReplyButton(); voiceReplyButton.addEventListener("click", toggleVoiceReply);
  ttsQualitySelect.value = ttsSettings.provider;
  ttsQualitySelect.addEventListener("change", () => saveTtsSettings({ ...ttsSettings, provider: ttsQualitySelect.value === "browser" ? "browser" : "qwen" }));
  ttsRateSelect.value = [0.9, 0.96, 1.05].includes(Number(ttsSettings.speed)) ? String(ttsSettings.speed) : "0.96";
  ttsRateSelect.addEventListener("change", () => saveTtsSettings({ ...ttsSettings, speed: Number(ttsRateSelect.value) || 0.96 }));
  browserVoiceSelect.addEventListener("change", () => { saveTtsSettings({ ...ttsSettings, browserVoiceName: browserVoiceSelect.value }); loadBrowserVoices(); });
  voiceTestButton.addEventListener("click", testBrowserVoice);
  voiceSettingsButton?.addEventListener("click", () => voiceSettingsDialog?.showModal());
  voiceSettingsClose?.addEventListener("click", () => voiceSettingsDialog?.close());
  loadBrowserVoices();
  speechSynthesisApi?.addEventListener?.("voiceschanged", loadBrowserVoices);
  visualCameraButton.addEventListener("click", async () => { aiPlusMenu.hidden = true; aiPlusButton.setAttribute("aria-expanded", "false"); try { await openVisualCamera(); } catch (error) { console.error("camera open failed", error); showMessage(error.name === "NotAllowedError" ? "카메라 권한이 필요합니다." : error.message || "카메라를 열지 못했습니다."); } });
  aiPlusButton?.addEventListener("click", () => { const open = aiPlusMenu.hidden; aiPlusMenu.hidden = !open; aiPlusButton.setAttribute("aria-expanded", String(open)); });
  aiContextClearButton?.addEventListener("click", clearRecentEventSettingContext);
  document.querySelectorAll("[data-board-ai-quick]").forEach((button) => button.addEventListener("click", () => { aiInput.value = button.dataset.boardAiQuick; aiForm.requestSubmit(); }));
  mobileBriefingButton?.addEventListener("click", () => showMobileDailyBriefing(true));
  if (!SpeechRecognitionApi) { speechButton.disabled = true; speechButton.title = "이 브라우저에서는 음성 입력을 지원하지 않습니다."; setSpeechStatus("이 브라우저에서는 음성 입력을 지원하지 않습니다.", true); }
  else { setSpeechButtonState("idle"); speechButton.addEventListener("click", toggleSpeechRecognition); }
  visualCloseButton.addEventListener("click", closeVisualCamera);
  visualCaptureButton.addEventListener("click", async () => { visualCaptureButton.disabled = true; try { await captureAndAnalyzeVisual(); } catch (error) { console.error("visual capture failed", error); showMessage(error.message || "현재 화면을 분석하지 못했습니다."); } finally { visualCaptureButton.disabled = false; } });
  assetPhotoButton.addEventListener("click", () => { aiPlusMenu.hidden = true; aiPlusButton.setAttribute("aria-expanded", "false"); assetPhotoInput.click(); });
  assetPhotoInput.addEventListener("change", () => {
    const file = assetPhotoInput.files?.[0] || null;
    if (!file) return;
    if (!file.type.startsWith("image/")) { assetPhotoInput.value = ""; showMessage("이미지 파일만 선택할 수 있습니다."); return; }
    if (selectedAssetPreviewUrl) URL.revokeObjectURL(selectedAssetPreviewUrl);
    selectedAssetImageFile = file; uploadedAssetImage = null; selectedAssetFileDataUrl = ""; selectedAssetPreviewUrl = URL.createObjectURL(file); assetPhotoButton.dataset.selected = "true";
    aiResult.innerHTML = `<div class="board-asset-heading"><img class="board-asset-thumbnail" src="${escapeHtml(selectedAssetPreviewUrl)}" alt="선택한 사진"><p class="board-ai-status">사진을 선택했습니다. 무엇을 확인하거나 등록할지 질문해주세요.</p></div>`;
  });
  aiForm.addEventListener("submit", async (event) => {
    event.preventDefault(); const text = aiInput.value.trim(); if (!text && !selectedAssetImageFile) return;
    if (voiceConversationEnabled && /^(?:음성\s*꺼|대화\s*종료|그만\s*들을래|마이크\s*꺼|잠깐\s*멈춰)[.!\s]*$/i.test(text)) { setVoiceConversationEnabled(false); aiInput.value = ""; showMessage("음성 대화를 종료했습니다."); return; }
    if (!selectedAssetImageFile && (isDirectLayoutGuideRequest(text) || isLayoutRecommendationRequest(text))) { showTransientMessage("저장된 레이아웃을 비교하고 있습니다…"); try { actionResultValue(await actionRegistry.executeAction("recommend_layouts", { text })); aiInput.value = ""; } catch (error) { console.error("layout recommendation failed", error); showMessage(error.message || "저장된 레이아웃을 추천하지 못했습니다.", true); } return; }
    if (!selectedAssetImageFile && settingManualIntent(text)) { try { await answerSettingManual(text); } catch (error) { console.error("setting manual query failed", error); showMessage(error.message || "세팅 매뉴얼을 조회하지 못했습니다."); } return; }
    const analyticsAnswer = !selectedAssetImageFile ? answerEventOrderAnalytics(text) : null;
    if (analyticsAnswer) { showMessage(analyticsAnswer.text, true, analyticsAnswer.ttsText || analyticsAnswer.text); aiInput.value = ""; return; }
    briefingActionInProgress = true; const briefingAnswer = !selectedAssetImageFile ? board.dailyBriefingAnswer(text, events) : ""; briefingActionInProgress = false;
    if (briefingAnswer) { markMobileDailyBriefingSeen(); showBriefingResult(briefingAnswer); aiInput.value = ""; return; }
    if (!selectedAssetImageFile && window.BANQUET_ERP_BEVERAGE_INVENTORY?.matchesQuestion(text)) {
      showTransientMessage("음주류 재고와 행사 수요를 계산하고 있습니다…");
      try { const result = actionResultValue(await actionRegistry.executeAction("get_beverage_inventory_status", { question: text })); showMessage(result?.text || "음주류 재고를 확인하지 못했습니다.", true); aiInput.value = ""; }
      catch (error) { console.error("beverage inventory query failed", error); showMessage(error.message || "음주류 재고를 확인하지 못했습니다."); }
      return;
    }
    const ttsProposal = ttsSettingsProposal(text);
    if (ttsProposal && !selectedAssetImageFile) { showTtsSettingsProposal(ttsProposal); return; }
    if (pendingProposal?.intent === "add_schedule" && /^(?:추가해|추가|응|네|예|확인|좋아|진행해)[.!\s]*$/i.test(text)) { const proposal = pendingProposal; showTransientMessage("승인된 일정을 저장하고 있습니다…"); try { await applyProposal(proposal); } catch (error) { console.error("board schedule add failed", error); showMessage(error.code === "schedule_duplicate" ? error.message : "일정 저장에 실패했습니다. 기존 일정은 유지됩니다.", true); } return; }
    if (pendingProposal?.intent === "add_schedule" && pendingProposal.needsClarification) { const time = scheduleTimeFromText(text); if (time && pendingProposal.target?.eventOrderId) { pendingProposal.change ||= {}; pendingProposal.change.time = time; pendingProposal.needsClarification = false; pendingProposal.confidence = Math.max(0.7, Number(pendingProposal.confidence) || 0); pendingProposal.confirmationText = `${pendingProposal.change.venue || pendingProposal.target.venue || "행사"}에 ${time} ${pendingProposal.change.content || "일정"}을 추가할까요?`; pendingProposal.userText = `${pendingProposal.userText || ""} ${text}`.trim(); aiInput.value = ""; showProposal(pendingProposal); return; } }
    let followupContext = pendingAssetProposal?.needsClarification ? pendingAssetContext : null;
    let explicitNewAsset = false;
    if (followupContext && startsNewAssetRequest(text)) { explicitNewAsset = true; await deleteUnlinkedAssetImage(); resetAssetImage(); pendingAssetProposal = null; pendingAssetContext = null; followupContext = null; }
    const attachedAssetMutation = selectedAssetImageFile && /(?:자산.*등록|등록해|등록해\s*줘|수량.*추가|입고|사용했|옮겼|위치.*바꿔)/i.test(text);
    const fastRoute = followupContext ? "asset_intake" : selectedAssetImageFile ? attachedAssetMutation ? "asset_intake" : "visual_query" : boardAiRoute(text);
    const agentPlan = conversationAgent.submit(text, { fastRoute }); const route = agentPlan.route; console.debug("conversation route", { rawTranscript: speechRawTranscript || text, normalizedTranscript: text, matchedVenue: speechNormalization.matchedVenue, confidence: speechNormalization.confidence, route });
    if (!selectedAssetImageFile && await tryRunReadPlanner(text, fastRoute)) return;
    if (fastRoute === "conversation_agent" && !agentPlan.usesContext) { saveConversationContext({ ...conversationContext, lastDomain: "" }); renderAiContext(); }
    if (route === "field_setup_history") { showFieldSetupHistory(text); aiInput.value = ""; return; }
    if (route === "record_field_setup") {
      showTransientMessage("현장에서 확인한 세팅을 정리하고 있습니다…");
      try { const proposal = actionResultValue(await actionRegistry.executeAction("record_field_setup", { text: agentPlan.text })); if (!proposal) showMessage("어느 행사장 세팅인지 알려주세요."); else showHallStateProposal(proposal); aiInput.value = ""; } catch (error) { console.error("field setup proposal failed", error); showMessage(error.message || "현장 세팅 기록을 확인하지 못했습니다."); }
      return;
    }
    if (route === "confirm_current_setup") {
      showTransientMessage("완료한 세팅 내용을 확인하고 있습니다…");
      try { const proposal = actionResultValue(await actionRegistry.executeAction("confirm_current_setup", { text: agentPlan.text })); if (!proposal) showMessage("어느 행사장 세팅을 완료하셨나요?"); else showHallStateProposal(proposal); aiInput.value = ""; } catch (error) { console.error("current setup proposal failed", error); showMessage(error.message || "완료한 세팅을 확인하지 못했습니다."); }
      return;
    }
    if (route === "setting_execution_plan") { showTransientMessage("현재 세팅과 다음 행사 세팅을 비교하고 있습니다…"); try { await handleSettingExecutionPlan(text); aiInput.value = ""; } catch (error) { console.error("setting execution plan failed", error); showMessage(error.message || "세팅 실행 계획을 만들지 못했습니다."); } return; }
    if (route === "setting_advisor") { showTransientMessage("다음 행사와 현재 세팅을 비교하고 있습니다…"); try { await handleSettingAdvisor(text); aiInput.value = ""; } catch (error) { console.error("setting advisor failed", error); showMessage(error.message || "세팅 상담을 불러오지 못했습니다."); } return; }
    if (route === "event_query") { showTransientMessage("등록된 이벤오더를 확인하고 있습니다…"); try { const selected = agentPlan.selectedResultId ? events.find((item) => String(item.id) === String(agentPlan.selectedResultId)) : referencedRecentEvent(text); const actionId = agentPlan.tool === "openEventOriginal" ? "open_event_original" : agentPlan.tool === "getEventSchedule" ? "get_event_schedule" : agentPlan.tool === "getEventLayout" ? "get_event_layout" : agentPlan.tool === "getEventDocumentSection" ? "get_event_document_section" : agentPlan.tool === "getEventRequests" ? "get_event_requests" : agentPlan.tool === "getEventAttachments" ? "get_event_attachments" : agentPlan.tool === "getEventDetail" ? "get_event_detail" : "search_events"; actionResultValue(await actionRegistry.executeAction(actionId, { text: agentPlan.text, event: selected })); aiInput.value = ""; } catch (error) { console.error("event query failed", error); showMessage("등록된 이벤오더를 확인하지 못했습니다.", true); } return; }
    if (route === "visual_query" && selectedAssetImageFile) { showTransientMessage("선택한 사진을 확인하고 있습니다…"); try { await useSelectedImageForVisualQuery(text); } catch (error) { console.error("selected image query failed", error); showMessage(error.message || "사진을 확인하지 못했습니다."); } return; }
    if (!followupContext && !selectedAssetImageFile && !visualSession && isDeicticVisualQuery(text)) {
      showTransientMessage("현재 화면에서 한 프레임을 확인하고 있습니다…");
      try { const result = await captureOneFrameForFieldAi(text); showVisualResult(result); aiInput.value = ""; } catch (error) { console.error("field AI visual capture failed", error); showMessage(error.name === "NotAllowedError" ? "카메라 권한이 필요합니다." : "정보를 확인하지 못했습니다."); }
      return;
    }
    if (!followupContext && !selectedAssetImageFile && visualSession?.visualSummary && isVisualQueryRequest(text)) {
      const includeImage = requestsDetailedReview(text);
      showTransientMessage(includeImage ? "같은 캡처를 다시 자세히 확인하고 있습니다…" : "현재 캡처 요약을 기준으로 답변하고 있습니다…");
      try { const result = await requestVisualQuery(text, includeImage); showVisualResult(result); aiInput.value = ""; } catch (error) { console.error("visual follow-up failed", error); showMessage(error.message || "시각 질문에 답하지 못했습니다."); }
      return;
    }
    if (route === "hall_state_query") { showTransientMessage("현재 세팅 상태를 조회하고 있습니다…"); try { actionResultValue(await actionRegistry.executeAction("get_current_setup", { text })); aiInput.value = ""; } catch (error) { console.error("hall state query failed", error); showMessage(error.message || "현재 세팅 상태를 조회하지 못했습니다."); } return; }
    if (!followupContext && !selectedAssetImageFile && isHallStateConfirmationRequest(text)) {
      showTransientMessage("현재 세팅 상태를 확인하고 있습니다…");
      try { showHallStateProposal(await interpretHallState(text)); } catch (error) { console.error("hall state intake failed", error); showMessage(error.message || "현재 세팅 상태를 확인하지 못했습니다."); }
      return;
    }
    if (!explicitNewAsset && route === "asset_query") {
      showTransientMessage("자산 정보를 조회하고 있습니다…");
      try { const selection = agentPlan.assetId ? { assetId: agentPlan.assetId } : null; const actionId = agentPlan.tool === "getAssetQuantity" ? "get_asset_quantity" : agentPlan.tool === "getAssetMovement" ? "get_asset_movement" : "search_assets"; const result = actionResultValue(await actionRegistry.executeAction(actionId, { text: agentPlan.text, selection })); showAssetQueryResult(result, text); aiInput.value = ""; } catch (error) { console.error("asset query failed", error); showMessage(error.message || "자산 조회에 실패했습니다."); }
      return;
    }
    if (followupContext || explicitNewAsset || selectedAssetImageFile || route === "asset_intake") {
      showTransientMessage(followupContext ? "이전 자산 정보에 답변을 반영하고 있습니다…" : selectedAssetImageFile ? "사진을 업로드하고 자산 내용을 확인하고 있습니다…" : "자산 내용을 확인하고 있습니다…");
      try { const assetSelection = !followupContext && conversationContext.lastDomain === "asset" && conversationContext.asset?.assetId ? { assetId: conversationContext.asset.assetId } : null; const actionId = isAssetDecreaseRequest(text) ? "decrease_asset_quantity" : isAssetMoveRequest(text) ? "update_asset_location" : /추가|입고/.test(text) ? "increase_asset_quantity" : "create_asset"; const proposal = actionResultValue(await actionRegistry.executeAction(actionId, { text, selection: assetSelection, context: followupContext })); proposal.userText = text; showAssetProposal(proposal, followupContext, text); aiInput.value = ""; }
      catch (error) { console.error("asset intake failed", { status: error.status, body: error.body, error }); await deleteUnlinkedAssetImage(); resetAssetImage(); showMessage(error.message || "자산 확인에 실패했습니다. 저장된 내용은 없습니다."); }
      return;
    }
    showTransientMessage("변경 내용을 확인하고 있습니다…"); try { const proposal = await interpret(text); proposal.userText = text; recentConversation.push({ user: text, proposal }); recentConversation = recentConversation.slice(-3); showProposal(proposal); } catch (error) { console.error(error); showMessage("정보를 확인하지 못했습니다."); }
  });
  aiInput.addEventListener("input", resizeAiInput);
  aiResult.addEventListener("click", async (event) => {
    const manualImage = event.target.closest("[data-manual-image]"); if (manualImage?.dataset.manualImage) { window.open(manualImage.dataset.manualImage, "_blank", "noopener"); return; }
    const briefingButton = event.target.closest("[data-briefing-action]");
    if (briefingButton) { briefingActionInProgress = true; const result = board.dailyBriefingAction(briefingButton.dataset.briefingAction, events); briefingActionInProgress = false; markMobileDailyBriefingSeen(); showBriefingResult(result.message, result.current); return; }
    if (event.target.closest("[data-tts-settings-cancel]")) { pendingTtsSettingsProposal = null; showMessage("음성 설정 변경을 취소했습니다."); return; }
    if (event.target.closest("[data-tts-settings-approve]") && pendingTtsSettingsProposal) { const proposal = pendingTtsSettingsProposal; pendingTtsSettingsProposal = null; saveTtsSettings(proposal.settings); showMessage(`${proposal.summary} 설정을 적용했습니다.`, true); return; }
    if (event.target.closest("[data-setting-plan-propose]")) { showSettingTaskProposal(); return; }
    if (event.target.closest("[data-setting-plan-cancel]")) { pendingSettingExecutionPlan = null; showMessage("세팅 작업 추가를 취소했습니다."); return; }
    if (event.target.closest("[data-setting-plan-approve]")) { showTransientMessage("세팅 작업을 추가하고 있습니다…"); try { await approveSettingTasks(); } catch (error) { console.error("setting tasks add failed", error); showMessage(error.message || "세팅 작업을 추가하지 못했습니다."); } return; }
    if (event.target.closest("[data-setting-plan-layout]")) { const row = pendingSettingExecutionPlan?.row; if (row?.savedLayout?.id) window.open(`../index.html?layoutPreview=${encodeURIComponent(row.savedLayout.id)}`, "_blank", "noopener"); else showMessage("연결된 저장 레이아웃이 없습니다."); return; }
    if (event.target.closest("[data-setting-plan-original]")) { const row = pendingSettingExecutionPlan?.row; if (row?.nextEvent.storagePath) window.openStoredExcel(row.nextEvent.storagePath, { eventOrderId: row.nextEvent.id, originalFilename: row.nextEvent.originalFilename || "" }); return; }
    const settingSelect = event.target.closest("[data-setting-advisor-select]");
    if (settingSelect) { const row = settingAdvisorRows[Number(settingSelect.dataset.settingAdvisorSelect)]; if (row) await showSettingAdvisorDetail(row); return; }
    const settingEvent = event.target.closest("[data-setting-advisor-event]");
    if (settingEvent) { const row = settingAdvisorRows[Number(settingEvent.dataset.settingAdvisorEvent)]; if (row) await showEventAnswer(row.nextEvent, "find_events_by_period_space", "다음 행사 보기", { start: row.nextDate, end: row.nextDate }); return; }
    const settingOriginal = event.target.closest("[data-setting-advisor-original]");
    if (settingOriginal) { const row = settingAdvisorRows[Number(settingOriginal.dataset.settingAdvisorOriginal)]; if (row?.nextEvent.storagePath) window.openStoredExcel(row.nextEvent.storagePath, { eventOrderId: row.nextEvent.id, originalFilename: row.nextEvent.originalFilename || "" }); return; }
    if (event.target.closest("[data-setting-advisor-current-original]")) { const row = currentSettingAdvisorRow(); if (row?.nextEvent.storagePath) window.openStoredExcel(row.nextEvent.storagePath, { eventOrderId: row.nextEvent.id, originalFilename: row.nextEvent.originalFilename || "" }); return; }
    if (event.target.closest("[data-setting-advisor-back]")) { await showSettingAdvisorList(settingAdvisorContext?.anchorDate || ""); return; }
    const layoutSelection = event.target.closest("[data-layout-recommend-select]");
    if (layoutSelection && pendingLayoutRecommendation) { const layout = pendingLayoutRecommendation.layouts.find((item) => String(item.id) === String(layoutSelection.dataset.layoutRecommendSelect)); if (layout) { try { pendingLayoutRecommendation.currentState = await currentHallState(pendingLayoutRecommendation.space); showLayoutSelectionProposal(layout); } catch (error) { console.error("layout current state lookup failed", error); showMessage("현재 세팅을 확인하지 못했습니다."); } } return; }
    if (event.target.closest("[data-layout-recommend-cancel]") && pendingLayoutRecommendation) { const result = { ...pendingLayoutRecommendation, selectedLayout: null }; renderLayoutRecommendations(result); return; }
    if (event.target.closest("[data-layout-recommend-approve]") && pendingLayoutRecommendation?.selectedLayout) { const result = pendingLayoutRecommendation; showTransientMessage("선택한 레이아웃을 현재 세팅에 연결하고 있습니다…"); try { await applyLayoutRecommendation(result); } catch (error) { console.error("layout recommendation apply failed", error); showLayoutSelectionProposal(result.selectedLayout); aiResult.insertAdjacentHTML("afterbegin", `<p class="board-ai-status">${escapeHtml(error.message || "현재 세팅 저장에 실패했습니다.")}</p>`); } return; }
    const layoutTypeChoice = event.target.closest("[data-board-layout-type]");
    if (layoutTypeChoice && layoutGuideContext) { showTransientMessage("선택한 배치 유형을 계산하고 있습니다…"); try { await handleLayoutRecommendation(layoutTypeChoice.dataset.boardLayoutType); } catch (error) { console.error("layout type selection failed", error); showMessage(error.message || "선택한 배치를 계산하지 못했습니다.", true); } return; }
    const layoutImage = event.target.closest("[data-layout-image]");
    if (layoutImage?.dataset.layoutImage) { window.open(layoutImage.dataset.layoutImage, "_blank", "noopener"); return; }
    const eventChoice = event.target.closest("[data-event-query-choice]");
    if (eventChoice && pendingEventQuery) { const selected = pendingEventQuery.result.events[Number(eventChoice.dataset.eventQueryChoice)]; if (selected) await handleEventQuery(pendingEventQuery.userText, selected, pendingEventQuery.result.queryType); return; }
    const eventAttachment = event.target.closest("[data-event-attachment-path]");
    if (eventAttachment) { const bucket = eventAttachment.dataset.eventAttachmentBucket; const path = eventAttachment.dataset.eventAttachmentPath; if (bucket && path) window.open(`${constants.supabaseConfig.url}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodeStoragePath(path)}`, "_blank", "noopener"); return; }
    const eventAction = event.target.closest("[data-event-query-action]");
    if (eventAction && activeEventContexts[0]) { const selected = events.find((item) => item.id === activeEventContexts[0].eventOrderId); if (selected) await handleEventQuery(eventAction.textContent || "그 행사", selected, eventAction.dataset.eventQueryAction); return; }
    if (event.target.closest("[data-hall-state-cancel]")) { pendingHallStateProposal = null; showMessage("현재 세팅 확인을 취소했습니다."); return; }
    if (event.target.closest("[data-hall-state-edit]") && pendingHallStateProposal) { aiInput.value = `${pendingHallStateProposal.space.space_name} `; aiInput.focus(); resizeAiInput(); return; }
    if (event.target.closest("[data-hall-state-approve]") && pendingHallStateProposal) { const proposal = pendingHallStateProposal; showTransientMessage("현재 세팅 상태를 저장하고 있습니다…"); try { await applyHallStateProposal(proposal); } catch (error) { console.error("hall state save failed", { status: error.status, body: error.body, error }); showHallStateProposal(proposal); aiResult.insertAdjacentHTML("afterbegin", `<p class="board-ai-status">${escapeHtml(error.message || "현재 세팅 상태 저장에 실패했습니다.")}</p>`); } return; }
    if (event.target.closest("[data-visual-register-asset]")) { try { await useVisualCaptureForAssetIntake(); } catch (error) { console.error(error); showMessage("캡처 사진을 자산 등록에 연결하지 못했습니다."); } return; }
    if (event.target.closest("[data-visual-clear]")) { visualSession = null; closeVisualCamera(); aiInput.value = ""; showMessage("시각 AI 캡처를 종료했습니다."); return; }
    if (event.target.closest("[data-asset-query-close]")) { showMessage(""); aiResult.innerHTML = ""; return; }
    const queryChoice = event.target.closest("[data-asset-query-choice]");
    if (queryChoice && pendingAssetQuery) { const selected = pendingAssetQuery.result.choices[Number(queryChoice.dataset.assetQueryChoice)]; const text = pendingAssetQuery.userText; showTransientMessage("선택한 자산을 조회하고 있습니다…"); try { showAssetQueryResult(await handleAssetQuery(text, selected), text); } catch (error) { console.error(error); showMessage(error.message || "자산 조회에 실패했습니다."); } return; }
    if (event.target.closest("[data-asset-query-more]") && pendingAssetQuery) { const previous = pendingAssetQuery; showTransientMessage("자산 목록을 더 불러오고 있습니다…"); try { const next = await handleAssetQuery(previous.userText, null, previous.result.assets.length); next.assets = [...previous.result.assets, ...(next.assets || [])]; next.answer = previous.result.answer; showAssetQueryResult(next, previous.userText); } catch (error) { console.error(error); showMessage(error.message || "자산 목록을 더 불러오지 못했습니다."); } return; }
    const queryAction = event.target.closest("[data-asset-query-action]");
    if (queryAction && pendingAssetQuery) { const asset = pendingAssetQuery.result.assets.find((item) => String(item.id) === String(queryAction.dataset.assetId)); if (asset && queryAction.dataset.assetQueryAction === "movement") { const text = `${asset.asset_name} 이동 이력 보여줘`; showTransientMessage("이동 이력을 조회하고 있습니다…"); try { showAssetQueryResult(await handleAssetQuery(text, { assetId: asset.id }), text); } catch (error) { console.error(error); showMessage(error.message || "이동 이력을 불러오지 못했습니다."); } } else if (asset) beginAssetUpdateFromQuery(asset, queryAction.dataset.assetQueryAction); return; }
    if (event.target.closest("[data-asset-use-all]") && pendingAssetProposal) { const proposal = pendingAssetProposal; const context = pendingAssetContext; proposal.currentQuantity = Number(proposal._latestQuantity); proposal.confirmedLatestQuantity = Number(proposal._latestQuantity); proposal.decreaseQuantity = Number(proposal._latestQuantity); proposal.newQuantity = 0; proposal.needsClarification = false; await applyConfirmedDecrease(proposal, context); return; }
    if (event.target.closest("[data-asset-reenter-decrease]") && pendingAssetProposal) { pendingAssetProposal.needsClarification = true; pendingAssetProposal.question = "사용한 수량을 다시 입력해주세요."; pendingAssetProposal.choices = []; showAssetProposal(pendingAssetProposal, pendingAssetContext, pendingAssetContext?.latestUserText || ""); aiInput.focus(); return; }
    if (event.target.closest("[data-asset-confirm-latest]") && pendingAssetProposal) { const proposal = pendingAssetProposal; const context = pendingAssetContext; proposal.currentQuantity = Number(proposal._latestQuantity); proposal.confirmedLatestQuantity = Number(proposal._latestQuantity); proposal.newQuantity = Number(proposal._nextQuantity); proposal.needsClarification = false; await applyConfirmedDecrease(proposal, context); return; }
    if (event.target.closest("[data-asset-confirm-location]") && pendingAssetProposal) { const proposal = pendingAssetProposal; const context = pendingAssetContext; proposal.currentFloor = proposal._latestFloor; proposal.currentLocation = proposal._latestLocation; proposal.confirmedLocationKey = locationKey({ floor: proposal._latestFloor, location: proposal._latestLocation }); proposal.needsClarification = false; await applyConfirmedLocation(proposal, context); return; }
    if (event.target.closest("[data-asset-cancel]")) { await deleteUnlinkedAssetImage(); resetAssetImage(); aiInput.value = ""; showMessage("자산 반영을 취소했습니다. 저장된 내용은 없습니다."); return; }
    if (event.target.closest("[data-asset-edit]") && pendingAssetProposal) { document.querySelectorAll("#boardAssetProposalForm input").forEach((input) => { input.disabled = false; }); document.querySelector("#boardAssetProposalForm input")?.focus(); return; }
    if (event.target.closest("[data-asset-create-new]") && pendingAssetProposal) { const asset = readAssetFields(); const proposal = { ...pendingAssetProposal, intent: "create_asset", targetAssetId: null, needsClarification: !asset.assetName || asset.quantity == null || !asset.location, asset, confirmationText: "기존 자산과 합치지 않고 새 자산으로 등록할까요?" }; showAssetProposal(proposal, pendingAssetContext, pendingAssetContext?.latestUserText || ""); return; }
    const assetChoice = event.target.closest("[data-asset-choice]");
    if (assetChoice && pendingAssetProposal) { const selected = pendingAssetProposal.choices[Number(assetChoice.dataset.assetChoice)]; const originalText = pendingAssetContext?.latestUserText || pendingAssetProposal.userText || aiInput.value.trim(); showTransientMessage("선택한 자산을 확인하고 있습니다…"); try { const proposal = await interpretAsset(originalText, selected, pendingAssetContext); proposal.userText = originalText; showAssetProposal(proposal, pendingAssetContext, originalText); } catch (error) { console.error(error); await deleteUnlinkedAssetImage(); resetAssetImage(); showMessage(error.message || "대상을 확인하지 못했습니다. 저장된 내용은 없습니다."); } return; }
    if (event.target.closest("[data-asset-approve]") && pendingAssetProposal) {
      const proposal = pendingAssetProposal; const context = pendingAssetContext; const approvedAsset = readAssetFields();
      console.info("asset approve clicked", { intent: proposal.intent, pendingAssetProposal: proposal });
      console.info("asset fields read", approvedAsset);
      proposal.asset = { ...(proposal.asset || {}), ...approvedAsset };
      showTransientMessage("승인된 자산 변경을 저장하고 있습니다…");
      try { await applyAssetProposal(proposal, approvedAsset); }
      catch (error) { console.error("board asset AI apply failed", { status: error.status, body: error.body, error }); if (["decrease_exceeds_stock", "asset_quantity_changed"].includes(error.code)) { proposal._latestQuantity = error.latestQuantity; proposal._nextQuantity = error.nextQuantity; showDecreaseGuard(proposal, context, error); } else if (error.code === "asset_location_changed") showLocationGuard(proposal, context, error); else if (error.code === "partial_move_unsupported") showMessage(error.message); else { showAssetProposal(proposal, context, context?.latestUserText || proposal.userText || ""); aiResult.insertAdjacentHTML("afterbegin", `<p class="board-ai-status">${escapeHtml(error.message || "자산 저장에 실패했습니다. 기존 데이터는 유지됩니다.")}</p>`); } }
      return;
    }
    if (event.target.closest("[data-ai-cancel]")) { showMessage("변경을 취소했습니다."); return; }
    if (event.target.closest("[data-ai-edit]")) { aiInput.focus(); aiInput.select(); return; }
    const choice = event.target.closest("[data-ai-choice]");
    if (choice && pendingProposal) { const selected = pendingProposal.choices[Number(choice.dataset.aiChoice)]; const originalText = pendingProposal.userText || aiInput.value.trim(); showMessage("선택한 대상을 확인하고 있습니다…"); try { const proposal = await interpret(originalText, selected); proposal.userText = originalText; showProposal(proposal); } catch (error) { console.error(error); showMessage("대상을 확인하지 못했습니다."); } return; }
    if (event.target.closest("[data-ai-approve]") && pendingProposal) { const proposal = pendingProposal; showTransientMessage("승인된 변경을 저장하고 있습니다…"); try { await applyProposal(proposal); } catch (error) { console.error("board AI apply failed", { code: error.code, error }); showMessage(error.code === "schedule_duplicate" ? error.message : error.code === "schedule_not_found" || error.code === "schedule_target_missing" ? "변경할 일정을 찾지 못했습니다. 최신 일정을 다시 불러와주세요." : error.code === "schedule_patch_failed" || error.code === "schedule_insert_failed" ? "일정 저장에 실패했습니다. 기존 일정은 유지됩니다." : "변경 저장에 실패했습니다. 기존 데이터는 유지됩니다.", true); } }
  });
  document.querySelectorAll("[data-board-page-step]").forEach((button) => button.onclick = () => moveBoardDate(Number(button.dataset.boardPageStep)));
  document.querySelector("[data-board-page-today]").onclick = () => { board.setSelectedDate(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)); render(); };
  document.getElementById("boardLoginForm").onsubmit = (event) => { event.preventDefault(); const id = document.getElementById("boardLoginId").value.trim(); const password = document.getElementById("boardLoginPassword").value; const account = constants.loginAccounts.find((item) => item.id === id && item.password === password); if (!account) { document.getElementById("boardLoginError").textContent = "아이디 또는 비밀번호가 올바르지 않습니다."; return; } localStorage.setItem(constants.authStorageKey, JSON.stringify({ id: account.id, role: account.role, label: account.label })); start(); };
  window.openStoredExcel = (_path, context = {}) => {
    if (!context.eventOrderId) { showMessage("원본 행사 ID를 확인하지 못했습니다."); return; }
    const route = `../index.html?eventPreviewId=${encodeURIComponent(String(context.eventOrderId))}`;
    if (window.matchMedia?.("(max-width: 768px)").matches) { window.location.assign(route); return; }
    const opened = window.open(route, "_blank", "noopener");
    if (!opened) window.location.assign(route);
  };
  window.addEventListener("banquet:field-note-saved", () => refresh());
  window.addEventListener("banquet:operation-board-rendered", updateMobileDailyBriefingBadge);
  window.addEventListener("beforeunload", () => { voiceConversationEnabled = false; clearVoiceRestartTimer(); closeVisualCamera(); cancelBoardSpeech(); if (speechRecognition && (speechListening || speechStartPending)) speechRecognition.abort(); });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("../push-sw.js").catch(console.warn);
  if (storedUser()) start(); else { login.hidden = false; app.hidden = true; }
})();
