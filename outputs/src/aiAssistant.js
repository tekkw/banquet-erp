/*
 * 역할:
 * - 오른쪽 AI 비서 채팅과 이벤트오더 업로드 후 자동 AI 분석을 담당한다.
 *
 * 왜 분리했는지:
 * - AI 기능은 화면 입력, Edge Function 호출, 응답 파싱, 분석 카드 렌더링이 함께 얽힌 독립 업무 흐름이다.
 * - 엑셀 추출/캘린더/자산관리 코드와 섞이면 AI 프롬프트나 응답 UI를 고칠 때 전체 앱이 흔들린다.
 *
 * 다른 파일과 어떻게 연결되는지:
 * - storage.js의 parseSupabaseResponse를 받아 Edge Function 응답을 안전하게 읽는다.
 * - constants.js의 supabaseConfig를 받아 event-order-ai-chat 함수를 호출한다.
 * - 메인 앱은 현재 미리보기 이벤트와 자산 목록을 getter로 넘기고, AI 상태 변경 시 다시 렌더링하는 콜백을 제공한다.
 *
 * 향후 추가 예정:
 * - 부서별 AI 비서, 자동 체크리스트 생성, 연간 통계 질의, RAG 문서 검색을 같은 컨트롤러 패턴으로 확장할 수 있다.
 */
(function registerBanquetErpAiAssistant() {
  /*
   * 왜 이 함수를 만들었는지:
   * - AI 채팅/자동분석 상태와 DOM 이벤트를 하나의 컨트롤러로 묶기 위해 만들었다.
   *
   * 왜 여기 있어야 하는지:
   * - AI 상태는 캘린더나 자산 저장 상태와 다른 비동기 흐름으로 움직인다.
   *
   * 실무 설계 이유:
   * - AI API 호출부를 격리하면 API 응답 형식, 오류 표시, 분석 카드 UI를 바꿔도 다른 업무 모듈에 영향이 작다.
   */
  function createAiAssistant({ elements, deps, state, callbacks = {} }) {
    const {
      chatInput,
      chatMessages,
      chatSendButton,
      interviewPanel,
      aiPageMessages,
      aiPageChatForm,
      aiPageChatInput,
      aiPageChatSendButton,
      aiPageAttachmentInput,
      aiPageAttachmentPreview,
      aiQuickQuestionRow,
      aiConversationList,
      aiConversationMoreButton,
      aiChatModePanel,
      aiInterviewModePanel,
      aiDirectTeachModePanel,
      aiCorrectionSuggestions,
      aiModeButtons,
      aiReferenceStats,
      aiKnowledgeStats,
      aiLearningStats,
      setupManualTableBody,
    } = elements;
    const { supabaseConfig, parseSupabaseResponse, supabaseRequest, cleanValue, normalizeMealTypes } = deps;

    let aiAnalysis = null;
    let aiAnalysisRawText = "";
    let aiAnalysisLoading = false;
    let aiAnalysisError = "";
    let aiAnalysisExpanded = false;
    let aiLayoutRecommendations = [];
    let aiLayoutRecommendationError = "";
    let currentInterview = null;
    let interviewAnalysis = null;
    let interviewError = "";
    let interviewSuccess = "";
    let interviewLoading = false;
    let interviewEditingAnswer = false;
    let interviewEditingKnowledge = false;
    let isSavingKnowledge = false;
    let followUpRegistered = false;
    let interviewQuestionCandidates = [];
    let interviewQuestionLoading = false;
    let interviewQuestionError = "";
    let eventOrderReviewResult = null;
    let isReviewSaving = false;
    let pendingInterviewCount = 0;
    let directTeachAnswer = "";
    let directTeachInterview = null;
    let directTeachAnalysis = null;
    let directTeachError = "";
    let directTeachSuccess = "";
    let directTeachLoading = false;
    let directTeachEditingKnowledge = false;
    let directTeachSaving = false;
    const deferredInterviewIds = new Set();
    let aiPageInitialized = false;
    let aiPageMode = "chat";
    let activeConversationId = "";
    let aiConversations = [];
    let aiReferenceLoading = false;
    let aiReferenceData = null;
    let aiPendingAttachments = [];
    let aiMessagesLoading = false;
    let aiChatViewState = "new";
    let layoutGuidanceContext = null;
    let pendingSetupManualTeach = null;
    let pendingSetupRuleTeach = null;
    let aiConversationPersistenceAvailable = true;
    let lastSettingManualContext = null;
    const ACTIVE_CONVERSATION_KEY = "banquet_ai_active_conversation_id";
    const eventConversationAgent = globalThis.erpConversationAgent?.create({ storage: globalThis.sessionStorage, storageKey: "banquetBoard.conversationContext.v1", maxSteps: 4 });
    const CORRECTION_LOG_KEY = "banquetErp.eventOrderCorrections.v1";
    const CORRECTION_SUGGESTION_KEY = "banquetErp.aiCorrectionSuggestions.v1";
    const conversationAgent = window.erpConversationAgent?.create({ storage: window.sessionStorage, storageKey: "banquetErp.globalAiContext.v1", maxSteps: 4 });
    const actionRegistry = window.erpActionRegistry?.create({
      get_beverage_inventory_status: ({ question, events }) => window.BANQUET_ERP_BEVERAGE_INVENTORY?.answerQuestion(question, events),
      "event.query": ({ question, events, previous, options }) => window.BANQUET_ERP_EVENT_ORDER_ANALYTICS?.answerQuestion(question, events, previous, options),
      "event.items.query": (args) => window.BANQUET_ERP_EVENT_ORDER_ANALYTICS?.queryEventOrderItems(args),
      "event.items.aggregate": (args) => window.BANQUET_ERP_EVENT_ORDER_ANALYTICS?.aggregateEventOrderItems(args),
    });
    const CORRECTION_FIELDS = new Map([
      ["guestcount", "guestCount"], ["venue", "venue"], ["place", "venue"],
      ["eventdate", "eventDate"], ["eventtype", "eventType"], ["mealtype", "mealType"],
      ["mealtypes", "mealType"], ["layout", "layout"], ["layouttype", "layout"],
    ]);
    let correctionSuggestions = loadCorrectionSuggestions();
    let correctionLearningLoaded = false;
    let correctionLearningLoading = false;
    function answerEventOrderAnalytics(question) {
      const analytics = window.BANQUET_ERP_EVENT_ORDER_ANALYTICS; const context = conversationAgent?.load?.() || {};
      const result = analytics?.answerQuestion(question, state.getEvents?.() || [], context.analytics || null);
      if (!result) return "";
      conversationAgent?.save?.({ ...context, analytics: result.context, lastDomain: "eventAnalytics" });
      return applyConciseAnswerPolicy(question, result.text);
    }

    function applyConciseAnswerPolicy(question, answer) {
      const value = String(answer || "").trim();
      if (!value || /출처|근거|어디서\s*확인|원본/.test(question)) return value;
      return value
        .replace(/\n?\s*(?:\*\*)?출처(?:\*\*)?\s*:\s*[^\n]+/gi, "")
        .replace(/\n?[^\n]*(?:event_orders|event_calendar_dates|event_schedules|event_items|event_notes|approvedKnowledge|ai_knowledge)[^\n]*/gi, "")
        .replace(/\n?(?:참고로|필요하시면)[^\n]*/gi, "")
        .trim();
    }

    async function loadLayoutGuidanceData() {
      const requests = [
        "venue_layout_images?select=*&is_active=eq.true&order=updated_at.desc&limit=300",
        "layout_rules?select=*&is_active=eq.true&order=updated_at.desc&limit=300",
        "venue_layouts?select=*&is_active=eq.true&order=updated_at.desc&limit=300",
        "venue_layout_objects?select=*&is_active=eq.true&limit=3000",
        "ai_knowledge?select=*&status=eq.approved&order=updated_at.desc&limit=300",
        "venues?select=id,venue_name&limit=100",
        "venue_spaces?select=id,space_name,space_code&limit=200",
        "files?select=id,public_url,original_filename&limit=500",
        "venue_floorplans?select=*&is_active=eq.true&limit=300",
        "venue_floorplan_objects?select=*&is_active=eq.true&limit=3000",
        "layout_object_types?select=*&is_active=eq.true&limit=500",
      ];
      const [images, rules, layouts, objects, knowledge, venues, spaces, files, floorplans, floorplanObjects, objectTypes] = await Promise.all(requests.map((url) => supabaseRequest(url).catch((error) => { console.warn("layout guidance source skipped", { url, error }); return []; })));
      const normalizedKnowledge = (knowledge || []).map((row) => { const meta = setupManualMetadata(row); if (row.predicate === "confirmed_setup_manual" && meta.source === "AI_CHAT_MANUAL" && meta.status === "CONFIRMED" && !meta.knowledgeType) return { ...row, original_answer: JSON.stringify({ ...meta, knowledgeType: "SETUP_MANUAL", manualKey: window.BANQUET_ERP_LAYOUT_GUIDANCE?.manualKey?.(meta) }) }; return row; });
      return { images, rules, layouts, objects, knowledge: normalizedKnowledge, venues, spaces, files, floorplans, floorplanObjects, objectTypes };
    }

    function setupManualMetadata(row) {
      try { return JSON.parse(row?.original_answer || "{}"); } catch { return {}; }
    }

    async function findConfirmedSetupManual(payloadOrMetadata) {
      const wanted = payloadOrMetadata?.original_answer ? setupManualMetadata(payloadOrMetadata) : payloadOrMetadata;
      const key = wanted?.manualKey || window.BANQUET_ERP_LAYOUT_GUIDANCE?.manualKey?.(wanted || {});
      if (!key) return null;
      const rows = await supabaseRequest("ai_knowledge?select=*&status=eq.approved&predicate=eq.confirmed_setup_manual&order=updated_at.desc&limit=300");
      return (rows || []).find((row) => { const meta = setupManualMetadata(row); return meta.source === "AI_CHAT_MANUAL" && meta.status === "CONFIRMED" && (meta.knowledgeType === "SETUP_MANUAL" || row.predicate === "confirmed_setup_manual") && (meta.manualKey || window.BANQUET_ERP_LAYOUT_GUIDANCE?.manualKey?.(meta)) === key; }) || null;
    }

    async function verifyConfirmedSetupManual(metadata) {
      const data = await loadLayoutGuidanceData();
      const manual = window.BANQUET_ERP_LAYOUT_GUIDANCE?.getSetupManual?.({ venue: metadata.venue, layoutType: metadata.layoutType, people: metadata.peopleMax }, data);
      return manual?.source === "AI_CHAT_MANUAL" && (!metadata.manualKey || manual.manualKey === metadata.manualKey) ? manual : null;
    }

    async function persistConfirmedSetupManual(parsed, sourceText = "") {
      if (!state.isAdminUser?.()) throw new Error("세팅 기준 등록은 관리자만 할 수 있습니다.");
      if (parsed.warnings?.length) throw new Error(parsed.warnings.join(" "));
      const payload = buildOperationalSuggestionPayload({ type: "layout_manual", question: sourceText, answer: sourceText, parsed });
      const existing = await findConfirmedSetupManual(payload);
      const rows = await supabaseRequest(existing?.id ? `ai_knowledge?id=eq.${encodeURIComponent(existing.id)}` : "ai_knowledge", { method: existing?.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(payload) });
      const saved = Array.isArray(rows) ? rows[0] : rows;
      if (!saved?.id) throw new Error("세팅 기준 저장 결과를 확인하지 못했습니다.");
      const verified = await verifyConfirmedSetupManual(setupManualMetadata(payload));
      if (!verified) throw new Error("저장한 세팅 기준을 다시 확인하지 못했습니다.");
      await renderSetupManualManagement();
      return verified;
    }

    async function persistConfirmedSetupRule(parsed, sourceText = "") {
      if (!state.isAdminUser?.()) throw new Error("세팅 규칙 등록은 관리자만 할 수 있습니다.");
      const guidance = window.BANQUET_ERP_LAYOUT_GUIDANCE;
      const candidates = guidance?.generateSetupCandidates?.(parsed) || [];
      if (!parsed.venue || !parsed.layoutType || !candidates.length) throw new Error("열, 가능 줄, 테이블당 좌석 규칙을 확인해 주세요.");
      const payload = buildOperationalSuggestionPayload({ type: "layout_rule", question: sourceText, answer: sourceText, parsed });
      const wanted = setupManualMetadata(payload); const key = wanted.ruleKey;
      const rows = await supabaseRequest("ai_knowledge?select=*&status=eq.approved&predicate=eq.confirmed_setup_rule&order=updated_at.desc&limit=300");
      const existing = (rows || []).find((row) => setupManualMetadata(row).ruleKey === key);
      const savedRows = await supabaseRequest(existing?.id ? `ai_knowledge?id=eq.${encodeURIComponent(existing.id)}` : "ai_knowledge", { method: existing?.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(payload) });
      const saved = Array.isArray(savedRows) ? savedRows[0] : savedRows;
      if (!saved?.id) throw new Error("세팅 규칙 저장 결과를 확인하지 못했습니다.");
      const data = await loadLayoutGuidanceData();
      const verified = guidance?.setupRules?.(data).find((rule) => rule.ruleKey === key);
      if (!verified) throw new Error("저장한 세팅 규칙을 다시 확인하지 못했습니다.");
      await renderSetupManualManagement();
      return { rule: verified, candidates: guidance.generateSetupCandidates(verified) };
    }

    async function renderSetupManualManagement() {
      if (!setupManualTableBody) return;
      try {
        const rows = await supabaseRequest("ai_knowledge?select=*&status=eq.approved&category=eq.layout&order=updated_at.desc&limit=300");
        const manuals = (rows || []).map((row) => ({ row, meta: setupManualMetadata(row) })).filter(({ row, meta }) => meta.source === "AI_CHAT_MANUAL" && meta.status === "CONFIRMED" && (["SETUP_MANUAL", "SETUP_RULE"].includes(meta.knowledgeType) || ["confirmed_setup_manual", "confirmed_setup_rule"].includes(row.predicate)));
        setupManualTableBody.innerHTML = "";
        if (!manuals.length) { setupManualTableBody.innerHTML = '<tr><td colspan="6">직접 가르치기로 저장한 세팅 기준이 없습니다.</td></tr>'; return; }
        manuals.forEach(({ row, meta }) => {
          const tr = document.createElement("tr");
          const isRule = meta.knowledgeType === "SETUP_RULE" || row.predicate === "confirmed_setup_rule"; const generated = isRule ? window.BANQUET_ERP_LAYOUT_GUIDANCE?.generateSetupCandidates?.(meta) || [] : [];
          const summary = isRule ? `${meta.columns}열 · ${(meta.allowedRows || []).join("/")}줄 · +${meta.extraTables || 0}T · ${(meta.allowedSeatsPerTable || []).join("/")}석 · ${generated[0]?.capacity || "-"}~${generated.at(-1)?.capacity || "-"}석` : window.BANQUET_ERP_LAYOUT_GUIDANCE?.formatManual?.(meta) || row.natural_language;
          [window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(meta.canonicalVenue || meta.venue) || meta.canonicalVenue || meta.venue, window.BANQUET_ERP_LAYOUT_GUIDANCE?.layoutTypeLabel?.(meta.layoutType) || meta.layoutType, `${isRule ? "세팅 규칙 · " : "개별 세팅 · "}${summary}`, "AI 직접 가르치기", "확정"].forEach((value) => { const td = document.createElement("td"); td.textContent = value; tr.append(td); });
          const actions = document.createElement("td");
          if (isRule) { const candidatesButton = createInterviewButton("후보 보기", "secondary-button", () => window.alert(generated.map((candidate) => `${candidate.columns}×${candidate.rows} + ${candidate.extraTables}T · ${candidate.tableCount}T · ${candidate.seatsPerTable}석 · ${candidate.capacity}석`).join("\n"))); actions.append(candidatesButton); }
          const edit = createInterviewButton("수정", "secondary-button", async () => { const venue = meta.canonicalVenue || meta.venue; const initial = isRule ? `${window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(venue) || venue} ${window.BANQUET_ERP_LAYOUT_GUIDANCE?.layoutTypeLabel?.(meta.layoutType) || meta.layoutType}은 ${meta.columns}열이고 ${(meta.allowedRows || []).at(0)}줄부터 ${(meta.allowedRows || []).at(-1)}줄까지 가능해. 기둥 앞에는 항상 ${meta.extraTables || 0}T 들어가고 테이블당 ${(meta.allowedSeatsPerTable || []).join("석이나 ")}석으로 써.` : `${window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(venue) || venue} ${window.BANQUET_ERP_LAYOUT_GUIDANCE?.layoutTypeLabel?.(meta.layoutType) || meta.layoutType}은 ${meta.columns || ""}열 ${meta.rows || ""}줄, 앞에 ${meta.extraTables || 0}T, ${meta.seatsPerTable || ""}석씩`; const revised = window.prompt("수정할 세팅 기준을 입력하세요.", initial); if (!revised) return; const result = window.BANQUET_ERP_LAYOUT_GUIDANCE?.answer?.(revised, await loadLayoutGuidanceData(), { venue, layoutType: meta.layoutType }); if (result?.intent === "SETUP_RULE_TEACH") await persistConfirmedSetupRule(result.parsed, revised); else if (result?.intent === "LAYOUT_TEACH") await persistConfirmedSetupManual(result.parsed, revised); else window.alert("행사장, 유형, 열·줄 등 세팅 기준을 확인해 주세요."); });
          const disable = createInterviewButton("비활성", "secondary-button", async () => { if (!state.isAdminUser?.()) return; const nextMeta = { ...meta, status: "INACTIVE" }; await supabaseRequest(`ai_knowledge?id=eq.${encodeURIComponent(row.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify({ original_answer: JSON.stringify(nextMeta), updated_at: new Date().toISOString() }) }); await renderSetupManualManagement(); });
          actions.append(edit, disable); tr.append(actions); setupManualTableBody.append(tr);
        });
      } catch (error) { console.error("setup manual management load failed", error); setupManualTableBody.innerHTML = '<tr><td colspan="6">세팅 기준을 불러오지 못했습니다.</td></tr>'; }
    }

    async function answerLayoutGuidance(question) {
      const guidance = window.BANQUET_ERP_LAYOUT_GUIDANCE;
      if (!guidance?.matches(question, layoutGuidanceContext)) return null;
      const data = await loadLayoutGuidanceData();
      const result = guidance.answer(question, data, layoutGuidanceContext);
      layoutGuidanceContext = result.context || layoutGuidanceContext;
      if (result.intent === "SETUP_RULE_TEACH") {
        if (!state.isAdminUser?.()) return { text: "세팅 규칙 등록은 관리자만 할 수 있습니다." };
        const parsed = result.parsed; const candidates = result.candidates || [];
        const description = `${window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(parsed.venue) || parsed.venue} · ${guidance.layoutTypeLabel(parsed.layoutType)} · ${parsed.columns}열 · ${parsed.allowedRows.join("/")}줄 · +${parsed.extraTables || 0}T · ${parsed.allowedSeatsPerTable.join("/")}석 · ${candidates[0]?.capacity || "-"}~${candidates.at(-1)?.capacity || "-"}석`;
        return { text: `${description}\n계산 후보 ${candidates.length}개를 확인한 뒤 규칙을 저장할 수 있습니다.`, meta: { saveSuggestion: { id: `layout-rule-${Date.now()}`, type: "layout_rule", table: "ai_knowledge", tableLabel: "세팅 규칙", title: "새 세팅 규칙 등록", description, question, answer: description, parsed, candidates, status: "pending" } } };
      }
      if (result.intent === "LAYOUT_TEACH") {
        if (!state.isAdminUser?.()) return { text: "세팅 기준 등록은 관리자만 할 수 있습니다." };
        const parsed = result.parsed;
        const venue = window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(parsed.venue) || parsed.venue;
        const layoutType = guidance.layoutTypeLabel(parsed.layoutType);
        const description = [venue, layoutType, parsed.columns ? `${parsed.columns}열` : "", parsed.rows ? `${parsed.rows}줄` : "", parsed.extraTables ? `전면 ${parsed.extraTables}T` : "", parsed.tableCount ? `총 ${parsed.tableCount}T` : "", parsed.seatsPerTable ? `${parsed.seatsPerTable}석씩` : "", parsed.totalSeats ? `${parsed.totalSeats}석` : ""].filter(Boolean).join(" · ");
        return { text: `${description}\n확정 전까지 기준으로 사용하지 않습니다.`, meta: { saveSuggestion: { id: `layout-manual-${Date.now()}`, type: "layout_manual", table: "ai_knowledge", tableLabel: "세팅 매뉴얼", title: "새 세팅 기준 등록", description, question, answer: description, parsed, status: "pending" } } };
      }
      if (result.intent === "LAYOUT_TYPE_CHOICES") return { text: result.text, meta: { layoutChoices: { venue: window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(result.context?.venue) || result.context?.venue, people: result.context?.people, choices: result.choices || [] } } };
      if (result.context?.people && result.context?.layoutType) {
        const live = window.BANQUET_ERP_LAYOUT_LIVE_ENGINE?.generate?.(result.context, data, { question });
        if (live?.status === "GENERATED") return { text: `${window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(result.context.venue) || result.context.venue} ${guidance.layoutTypeLabel(result.context.layoutType)} ${result.context.people}명 임시 추천안입니다. 저장하지 않았습니다.`, meta: { liveLayout: live } };
        if (live && !["EXACT_STORED", "RULE_MISSING"].includes(live.status)) return { text: live.message || result.text };
      }
      const manual = result.manual;
      return { text: result.text, meta: manual ? { layoutCard: { venue: window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(manual.venue) || manual.venue, layoutType: guidance.layoutTypeLabel(manual.layoutType), title: `${window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(manual.venue) || manual.venue} ${guidance.layoutTypeLabel(manual.layoutType)}`, imageUrl: manual.imageUrl, imageMatch: manual.imageMatch, imageDifference: manual.imageDifference, rows: manual.rows, columns: manual.columns, baseTableCount: manual.baseTableCount, extraTables: manual.extraTables, additionalTableCount: manual.additionalTableCount, operationalTableCount: manual.operationalTableCount, tableCount: manual.tableCount, seatsPerTable: manual.seatsPerTable, totalSeats: manual.totalSeats, layoutId: manual.layoutId } } : {} };
    }

    /*
     * 왜 이 함수를 만들었는지:
     * - 채팅 메시지를 사용자/AI 말풍선 형태로 일관되게 추가하기 위해 만들었다.
     *
     * 왜 여기 있어야 하는지:
     * - 채팅 DOM은 AI 비서 패널 전용 UI다.
     *
     * 실무 설계 이유:
     * - 메시지 추가 규칙을 한곳에 두면 사용자 말풍선 색상, 오류 메시지 스타일, 자동 스크롤을 한 번에 관리할 수 있다.
     */
    function appendChatMessage(type, message) {
      const row = document.createElement("div");
      row.className = `chat-message ${type}`;
      const bubble = document.createElement("div");
      bubble.className = "chat-bubble";
      bubble.textContent = message;
      row.append(bubble);
      chatMessages.append(row);
      chatMessages.scrollTop = chatMessages.scrollHeight;
      return row;
    }

    let activeAutopilotPlan = null;
    let activeAutopilotItem = null;
    const skippedAutopilotKeys = new Set();
    function autopilotSummary(plan) {
      if (!plan?.queue?.length) return "향후 7일 행사 중 새로 확인할 준비 항목이 없습니다.";
      return `앞으로 7일 준비안입니다.\n먼저 확인할 항목이 ${plan.exceptionCount}건 있습니다.\n행사 ${plan.eventTotal}건 · 준비가능 ${plan.counts.ready}건 · 작업필요 ${plan.counts.needs_action}건 · 확인필요 ${plan.counts.blocked}건`;
    }
    function renderAutopilotCards(plan, target) {
      const wrap = document.createElement("div"); wrap.className = "operations-autopilot-cards";
      plan.queue.forEach((proposal) => {
        const card = document.createElement("article"); card.className = `operations-autopilot-card ${proposal.status}`; card.dataset.autopilotId = proposal.id;
        const when = proposal.scheduledDate ? `${proposal.scheduledDate.slice(5).replace("-", "/")}${proposal.scheduledTime ? ` ${proposal.scheduledTime}` : ""}` : "날짜 확인";
        const warnings = proposal.assetWarnings?.length ? ` · 자산 경고: ${proposal.assetWarnings.join(", ")}` : "";
        const operatingNotes = (proposal.operatingNotes || []).map((note) => `<li><span>⚠ 운영 참고</span> ${escapeHtml(note.message)} · 유사 행사 ${note.count}건${note.conflict ? " · 현재 이벤오더 지시 유지" : ""}</li>`).join("");
        card.innerHTML = `<div class="autopilot-card-labels"><span>${escapeHtml(proposal.priorityLabel)}</span><span>${escapeHtml(proposal.readinessLabel)}</span></div><strong>${escapeHtml(proposal.venue || proposal.organizer || proposal.eventName || "운영 알림")}</strong><small>${escapeHtml(when)}${proposal.people ? ` · ${escapeHtml(proposal.people)}명` : ""}</small><p>${escapeHtml(proposal.summary)}</p><p class="autopilot-reason">${escapeHtml(proposal.reason + warnings)}</p>${operatingNotes ? `<details class="autopilot-operating-notes"><summary>과거 운영 참고 ${proposal.operatingNotes.length}건</summary><ul>${operatingNotes}</ul></details>` : ""}<div class="ai-briefing-actions"></div>`;
        const actions = card.querySelector(".ai-briefing-actions");
        const actionsToRender = [...proposal.actions, ...(proposal.relatedReviews?.length ? ["review_history"] : []), ...(proposal.operatingNotes?.some((note) => note.conflict) ? ["apply_review_suggestion"] : []), ...(proposal.operatingNotes?.some((note) => note.count >= 3) ? ["promote_review"] : [])]; actionsToRender.filter((action) => action !== "approve" || proposal.readiness !== "blocked").forEach((action) => { const button = document.createElement("button"); button.type = "button"; button.dataset.autopilotAction = action; button.textContent = { approve: "등록", exclude: "나중에", acknowledge: "확인", original: "원본 보기", review_history: "과거 기록 보기", apply_review_suggestion: "과거 제안 반영", promote_review: "운영 지식으로 승격" }[action] || action; button.onclick = () => handleAutopilotAction(action, proposal, card); actions.append(button); }); wrap.append(card);
      });
      const approvable = window.BANQUET_ERP_OPERATIONS_AUTOPILOT?.registrableProposals(plan) || [];
      if (approvable.length) { const all = document.createElement("button"); all.type = "button"; all.className = "primary-button compact"; all.textContent = `전체 작업 등록 (${approvable.length})`; all.onclick = async () => { await approveAutopilotProposals(approvable); all.disabled = true; all.textContent = "등록 완료"; }; wrap.prepend(all); }
      target.append(wrap); return wrap;
    }
    async function handleAutopilotAction(action, proposal, card) {
      activeAutopilotItem = proposal;
      if (["exclude", "acknowledge", "later"].includes(action)) { skippedAutopilotKeys.add(proposal.sourceKey); card.remove(); activeAutopilotItem = (activeAutopilotPlan?.queue || []).find((item) => !skippedAutopilotKeys.has(item.sourceKey)) || null; return; }
      if (action === "original") { const event = (state.getEvents?.() || []).find((item) => String(item.id) === String(proposal.eventOrderId)); if (event?.storagePath) window.openStoredExcel?.(event.storagePath, { eventOrderId: event.id, originalFilename: event.originalFilename || "" }); else window.alert("등록된 원본 파일이 없습니다."); return; }
      if (action === "review_history") { let details = card.querySelector(".autopilot-review-history"); if (details) { details.hidden = !details.hidden; return; } details = document.createElement("div"); details.className = "autopilot-review-history"; details.innerHTML = proposal.relatedReviews.map((review) => `<p><strong>${escapeHtml(review.eventDate || review.createdAt?.slice(0, 10) || "날짜 미상")} · ${escapeHtml(review.organizer || "행사")}</strong><br>${escapeHtml(review.venueCanonical || proposal.venue)} · ${escapeHtml(review.guestCount || "-")}명<br>${escapeHtml(review.summary)}</p>`).join(""); card.insertBefore(details, card.querySelector(".ai-briefing-actions")); return; }
      if (action === "apply_review_suggestion") { const matchers = { registration: /등록/i, table: /테이블|라운드|스쿨/i, chair: /의자/i, av: /마이크|음향|스크린|프로젝터/i, beverage: /음료|주류|생수|커피/i, service: /뷔페|코스|도시락|다과|서비스/i }; (proposal.operatingNotes || []).filter((note) => note.conflict && note.suggestedQuantity).forEach((note) => { const item = proposal.checklist.find((entry) => matchers[note.category]?.test(entry.name)); if (item) { item.quantity = note.suggestedQuantity; item.unit = note.unit || item.unit; } }); proposal.reviewOverrideApproved = true; const button = card.querySelector('[data-autopilot-action="apply_review_suggestion"]'); if (button) { button.disabled = true; button.textContent = "제안 반영됨"; } card.querySelector(".autopilot-reason").textContent = "사용자 승인으로 과거 운영 제안을 작업안에 반영했습니다."; return; }
      if (action === "promote_review") { const patterns = (proposal.operatingNotes || []).filter((note) => note.count >= 3); if (!patterns.length) return; const now = new Date().toISOString(); const rows = patterns.map((pattern) => buildKnowledgeInsertRow({ category: "post_event_review", subject: `${proposal.venue} ${pattern.subject}`, predicate: "operating_pattern", object: pattern.suggestedQuantity ? `${pattern.suggestedQuantity}${pattern.unit || ""}` : pattern.summary, natural_language: `${pattern.summary} · 유사 행사 ${pattern.count}건 반복`, confidence: .8 }, { category: "post_event_review", interviewId: null, entityType: "venue", entityId: proposal.venue, originalAnswer: pattern.summary, approvedAt: now })); await supabaseRequest("ai_knowledge", { method: "POST", headers: { "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(rows) }); await window.BANQUET_ERP_AI_KNOWLEDGE_RULES?.load({ force: true }); const button = card.querySelector('[data-autopilot-action="promote_review"]'); if (button) { button.disabled = true; button.textContent = "승격 완료"; } return; }
      if (action === "approve") { await approveAutopilotProposals([proposal]); card.classList.add("approved"); card.querySelectorAll("button").forEach((button) => button.disabled = true); card.querySelector(".autopilot-reason").textContent = "다음 세팅 작업으로 등록했습니다."; }
    }
    async function approveAutopilotProposals(proposals) { return window.BANQUET_ERP_OPERATION_BOARD?.addSetupTasks?.(proposals.filter((proposal) => proposal.readiness !== "blocked").map((proposal) => ({ ...proposal, title: proposal.organizer || proposal.eventName, metadata: { source: "autopilot", eventVersion: proposal.version, priority: proposal.priority, readiness: proposal.readiness, reviewOverrideApproved: Boolean(proposal.reviewOverrideApproved) } }))); }
    function isAutopilotBulkApproval(text) { return Boolean(activeAutopilotPlan?.proposals?.length) && /(전부|모두|전체).*(등록|승인)|(?:등록|승인).*(전부|모두|전체)/i.test(text); }
    function isAutopilotRegistrableApproval(text) { return /(작업\s*가능한|가능한\s*작업).*(등록|승인)/i.test(text); }
    async function answerAutopilotContext(question) {
      const autopilot = window.BANQUET_ERP_OPERATIONS_AUTOPILOT;
      if (/(회고.*(남|있)|오늘.*끝난.*행사)/i.test(question)) { await createPostEventReviewQuestions(); await loadCurrentInterview({ preserveMessage: true }); if (isPostEventReviewInterview(currentInterview)) return currentInterview.question || "종료된 행사에 기억해둘 특이사항이 있었나요? AI 학습 인터뷰에서 바로 기록할 수 있습니다."; return "작성할 행사 회고가 없습니다."; }
      if (/(비슷한\s*행사|과거.*(등록대|문제|주의)|주의할\s*점|전에\s*했던)/i.test(question)) { const events = state.getEvents?.() || []; const activeEvent = events.find((event) => String(event.id) === String(activeAutopilotItem?.eventOrderId)); const mentionedEvent = events.find((event) => question.includes(event.venue || "") || question.includes(event.companyName || "")); const target = activeEvent || mentionedEvent; if (!target) return "비교할 현재 행사나 행사장을 찾지 못했습니다."; const result = await safeSelectRows("event_notes", "select=id,event_order_id,content,created_at&note_type=eq.post_event_review&order=created_at.desc&limit=500"); const patterns = autopilot.reviewPatterns(target, result.rows); if (!patterns.length) return "조건이 비슷한 과거 운영 회고가 없습니다."; const top = patterns[0]; const current = activeAutopilotItem?.checklist?.find((item) => top.category === "registration" ? /등록/i.test(item.name) : top.category === "av" ? /마이크|음향|스크린|프로젝터/i.test(item.name) : false); return `${target.venue}의 유사 행사 ${top.count}건에서 ${top.summary}${top.count >= 3 ? " 기록이 반복됐습니다." : " 기록이 있습니다."}${current ? `\n이번 이벤오더에는 ${current.name} ${current.quantity || "수량 미지정"}${current.unit || ""}로 명시돼 있습니다.` : ""}`; }
      const boardApi = window.BANQUET_ERP_OPERATION_BOARD; const assigneeQuery = autopilot?.assigneeQuestion?.(question, boardApi?.getAssignableUsers?.() || [], boardApi?.getCurrentUser?.());
      if (assigneeQuery) return autopilot.assigneeBoardAnswer(boardApi?.getTodayExecutionBoard?.(), assigneeQuery);
      if (autopilot?.matchesRoleQuestion(question)) { const role = autopilot.roleFromQuestion(question); const board = window.BANQUET_ERP_OPERATION_BOARD?.getTodayExecutionBoard?.(); return autopilot.roleBoardAnswer(board, role); }
      if (autopilot?.matchesTodayQuestion(question)) return window.BANQUET_ERP_OPERATION_BOARD?.todayNextTaskAnswer?.() || "오늘 남은 실행 작업이 없습니다.";
      if (autopilot?.matchesUrgentQuestion(question)) { const plan = await runOperationsAutopilot({ force: true, display: false }); plan.queue = plan.queue.filter((item) => !skippedAutopilotKeys.has(item.sourceKey)); activeAutopilotItem = autopilot.highestPriority(plan); return autopilot.urgentAnswer(plan); }
      if (activeAutopilotItem && /(원본|파일).*(보여|열어)|^(원본|파일)\s*(보여줘|열어줘)$/i.test(question)) { const event = (state.getEvents?.() || []).find((item) => String(item.id) === String(activeAutopilotItem.eventOrderId)); if (event?.storagePath) window.openStoredExcel?.(event.storagePath, { eventOrderId: event.id, originalFilename: event.originalFilename || "" }); return event?.storagePath ? "원본 파일을 열었습니다." : "등록된 원본 파일이 없습니다."; }
      if (activeAutopilotItem && /(그건|이건)?.*(나중에|건너뛰|다음으로)/i.test(question)) { skippedAutopilotKeys.add(activeAutopilotItem.sourceKey); activeAutopilotItem = (activeAutopilotPlan?.queue || []).find((item) => !skippedAutopilotKeys.has(item.sourceKey)) || null; return activeAutopilotItem ? autopilot.urgentAnswer({ queue: [activeAutopilotItem] }) : "남은 우선 확인 항목이 없습니다."; }
      if (activeAutopilotPlan && (isAutopilotRegistrableApproval(question) || isAutopilotBulkApproval(question))) { const proposals = autopilot.registrableProposals(activeAutopilotPlan); await approveAutopilotProposals(proposals); return `${proposals.length}건을 다음 세팅 작업으로 등록했습니다. 확인필요 항목은 제외했습니다.`; }
      return "";
    }
    async function runOperationsAutopilot({ force = false, eventOrderId = "", page = false, display = true } = {}) {
      const autopilot = window.BANQUET_ERP_OPERATIONS_AUTOPILOT; const board = window.BANQUET_ERP_OPERATION_BOARD; if (!autopilot || !board) return null;
      const allEvents = state.getEvents?.() || []; const events = eventOrderId ? allEvents.filter((item) => String(item.id) === String(eventOrderId)) : allEvents;
      const [hallStateResult, assetResult, setupResult, reviewResult] = await Promise.all([safeSelectRows("hall_current_states", "select=*&limit=100"), safeSelectRows("banquet_assets", "select=id,asset_name,quantity&limit=500"), safeSelectRows("operation_board_items", "select=id,event_order_id,venue_name,is_completed,metadata&item_kind=eq.manual&is_completed=eq.false"), safeSelectRows("event_notes", "select=id,event_order_id,content,created_at&note_type=eq.post_event_review&order=created_at.desc&limit=500")]);
      const persistentTasks = [...(board.getPersistentSetupTasks?.() || []), ...setupResult.rows.filter((row) => row.metadata?.taskType === "next_setup").map((row) => ({ id: row.id, eventOrderId: row.event_order_id || row.metadata?.eventOrderId, venue: row.venue_name || row.metadata?.venue, scheduledDate: row.metadata?.scheduledDate, completed: row.is_completed, kind: "manual" }))];
      const allAlerts = board.buildProactiveAlerts(allEvents)?.alerts || []; const alerts = eventOrderId ? allAlerts.filter((alert) => !alert.eventOrderId || String(alert.eventOrderId) === String(eventOrderId)) : allAlerts; const reviews = reviewResult.rows.map(autopilot.parsePostEventReview); const plan = autopilot.buildPriorityPlan({ events, existingTasks: persistentTasks, actualToday: board.getActualTodaySeoul(), proactiveAlerts: alerts, hallStates: hallStateResult.rows, assets: assetResult.rows, reviews });
      const unseen = force ? plan.queue : plan.queue.filter((item) => localStorage.getItem(`banquet-autopilot-seen:${item.sourceKey}`) !== (item.version || item.id)); plan.queue = unseen; plan.proposals = plan.proposals.filter((item) => unseen.includes(item));
      if (!force) { plan.counts.needs_action = unseen.filter((item) => item.eventOrderId && item.readiness === "needs_action").length; plan.counts.blocked = new Set(unseen.filter((item) => item.eventOrderId && item.readiness === "blocked").map((item) => String(item.eventOrderId))).size; plan.exceptionCount = unseen.filter((item) => item.priority === "high" || item.readiness === "blocked").length; }
      unseen.forEach((item) => localStorage.setItem(`banquet-autopilot-seen:${item.sourceKey}`, item.version || item.id)); activeAutopilotPlan = plan; activeAutopilotItem = autopilot.highestPriority(plan);
      if (!display || (!force && !plan.queue.length)) return plan;
      if (page) { const conversation = getActiveConversation(); if (conversation) { conversation.messages.push({ type: "assistant", text: autopilotSummary(plan), meta: { autopilot: plan } }); renderAiPageMessages(); } }
      else { const row = appendChatMessage("assistant", autopilotSummary(plan)); renderAutopilotCards(plan, row.querySelector(".chat-bubble")); }
      return plan;
    }
    window.addEventListener("banquet:event-order-saved", (event) => runOperationsAutopilot({ eventOrderId: event.detail?.eventOrderId }));
    window.addEventListener("banquet:operation-board-rendered", () => runOperationsAutopilot());

    const briefingActionLabels = { complete: "완료", later: "아직", original: "원본 보기", attachments: "첨부자료", notes: "특이사항", next: "다음", acknowledge: "확인", inventory: "재고 보기", demand: "수요 상세", candidates: "후보 확인", changes: "변경 내용 보기" };
    function appendBriefingActions(row, item) {
      if (!row || !item) return;
      const actions = document.createElement("div"); actions.className = "ai-briefing-actions";
      (item.actions || ["acknowledge", "next"]).forEach((action) => { const button = document.createElement("button"); button.type = "button"; button.dataset.briefingAction = action; button.textContent = briefingActionLabels[action] || action; actions.append(button); });
      row.querySelector(".chat-bubble")?.append(actions);
    }
    function showDailyBriefing({ force = false } = {}) {
      const board = window.BANQUET_ERP_OPERATION_BOARD; const events = state.getEvents?.() || [];
      if (!board?.dailyBriefingConversation) return null;
      if (board.isDailyBriefingReady && !board.isDailyBriefingReady()) return null;
      const briefing = board.dailyBriefingConversation(events, undefined, true);
      const signature = briefing.candidates.map((item) => `${item.id || item.key}:${item.nextEventOrderId || item.eventOrderId || ""}:${item.scheduledDate || ""}:${item.summary || item.setupSummary}`).join("|");
      const seenKey = `banquet-erp-daily-briefing-seen:${briefing.date}`;
      if (!force && sessionStorage.getItem(seenKey) === signature) return briefing;
      sessionStorage.setItem(seenKey, signature);
      appendChatMessage("assistant", briefing.summary);
      const question = appendChatMessage("assistant", briefing.question); appendBriefingActions(question, briefing.current);
      callbacks.onBriefingChange?.(briefing);
      return briefing;
    }
    function markDailyBriefingSeen() {
      const briefing = window.BANQUET_ERP_OPERATION_BOARD?.buildProactiveAlerts(state.getEvents?.() || []); if (!briefing) return;
      sessionStorage.setItem(`banquet-erp-daily-briefing-seen:${briefing.date}`, briefing.candidates.map((item) => `${item.id || item.key}:${item.nextEventOrderId || item.eventOrderId || ""}:${item.scheduledDate || ""}:${item.summary || item.setupSummary}`).join("|"));
    }
    chatMessages.addEventListener("click", (event) => {
      const button = event.target.closest("[data-briefing-action]"); if (!button) return;
      const result = window.BANQUET_ERP_OPERATION_BOARD?.dailyBriefingAction(button.dataset.briefingAction, state.getEvents?.() || []);
      if (!result) return;
      const row = appendChatMessage("assistant", result.message); appendBriefingActions(row, result.current);
      markDailyBriefingSeen();
      callbacks.onBriefingChange?.();
    });

    /*
     * 왜 이 함수를 만들었는지:
     * - 사용자의 자연어 질문을 Supabase Edge Function으로 보내고 답변을 채팅창에 표시하기 위해 만들었다.
     *
     * 왜 여기 있어야 하는지:
     * - 질문 입력, 버튼 비활성화, 로딩 메시지, 오류 표시가 모두 AI 비서 패널의 책임이다.
     *
     * 실무 설계 이유:
     * - 프론트엔드는 질문만 보내고 API key는 Edge Function에 숨기는 구조를 유지해야 보안상 안전하다.
     */
    async function handleChatSubmit(event) {
      event.preventDefault();
      const question = chatInput.value.trim();
      if (!question) return;
      const pageContext = state.getPageContext?.() || { page: "home" };
      const pageRouteHint = { calendar: "event_query", assets: "asset_query", layouts: "recommend_layouts" }[pageContext.page] || "conversation_agent";
      const plan = conversationAgent?.plan(question, pageRouteHint) || null;
      const beverageQuestion = window.BANQUET_ERP_BEVERAGE_INVENTORY?.matchesQuestion(question);
      const actionId = beverageQuestion ? "get_beverage_inventory_status" : plan?.route === "event_query" ? "search_events" : plan?.route === "asset_query" ? "search_assets" : plan?.route === "recommend_layouts" ? "recommend_layouts" : plan?.route === "hall_state_query" ? "get_current_setup" : "";
      chatMessages.dataset.pageContext = pageContext.page || "home";
      chatMessages.dataset.erpAction = actionRegistry?.getAction(actionId)?.id || "";
      appendChatMessage("user", question);
      chatInput.value = "";
      chatSendButton.disabled = true;
      const loadingMessage = appendChatMessage("assistant", "답변을 생성하는 중입니다...");
      try {
        const manualQuestion = window.erpConversationAgent.isSettingManualQuestion(question, lastSettingManualContext);
        const layoutAnswer = !manualQuestion ? await answerLayoutGuidance(question) : null; if (layoutAnswer) { const bubble = loadingMessage.querySelector(".chat-bubble"); bubble.textContent = layoutAnswer.text; if (layoutAnswer.meta?.layoutChoices) bubble.append(createLayoutTypeChoicesCard(layoutAnswer.meta.layoutChoices, false)); if (layoutAnswer.meta?.layoutCard) bubble.append(createLayoutGuidanceCard(layoutAnswer.meta.layoutCard)); if (layoutAnswer.meta?.liveLayout) bubble.append(createLiveLayoutCards(layoutAnswer.meta.liveLayout)); return; }
        const analyticsAnswer = !manualQuestion ? answerEventOrderAnalytics(question) : ""; if (analyticsAnswer) { loadingMessage.querySelector(".chat-bubble").textContent = analyticsAnswer; return; }
        const autopilotContextAnswer = !manualQuestion ? await answerAutopilotContext(question) : ""; if (autopilotContextAnswer) { loadingMessage.querySelector(".chat-bubble").textContent = autopilotContextAnswer; return; }
        if (!manualQuestion && window.BANQUET_ERP_OPERATIONS_AUTOPILOT?.matchesCommand(question)) { loadingMessage.remove(); await runOperationsAutopilot({ force: true }); return; }
        const briefingAnswer = window.BANQUET_ERP_OPERATION_BOARD?.dailyBriefingAnswer(question, state.getEvents?.() || []);
        if (briefingAnswer) {
          loadingMessage.querySelector(".chat-bubble").textContent = briefingAnswer;
          appendBriefingActions(loadingMessage, window.BANQUET_ERP_OPERATION_BOARD?.activeDailyBriefingItem(state.getEvents?.() || []));
          markDailyBriefingSeen();
          callbacks.onBriefingChange?.();
          return;
        }
        if (beverageQuestion) {
          const result = await actionRegistry.executeAction("get_beverage_inventory_status", { question, events: state.getEvents?.() || [] });
          if (!result?.ok) throw new Error(result?.message || "음주류 재고를 확인하지 못했습니다.");
          loadingMessage.querySelector(".chat-bubble").textContent = result.data?.text || "음주류 재고를 확인하지 못했습니다.";
          return;
        }
        const selectedBoardDate = sessionStorage.getItem("banquet-erp-operation-board-selected-date-v2") || "";
        const resolvedQuestion = window.erpConversationAgent.questionWithResolvedDate(question, { selectedBoardDate });
        const response = await fetch(supabaseConfig.functionUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: supabaseConfig.anonKey,
            Authorization: `Bearer ${supabaseConfig.anonKey}`,
          },
          body: JSON.stringify({ question: resolvedQuestion, manualContext: lastSettingManualContext }),
        });
        const body = await parseSupabaseResponse(response);
        if (!response.ok) throw new Error(body.message || "AI 답변 생성에 실패했습니다.");
        if (body.manualContext?.manualId || body.manualContext?.manualIds?.length) lastSettingManualContext = body.manualContext;
        const loadingBubble = loadingMessage.querySelector(".chat-bubble");
        loadingBubble.textContent = applyConciseAnswerPolicy(question, body.answer || body.message || "답변을 생성하지 못했습니다.");
        (Array.isArray(body.uiActions) ? body.uiActions : []).forEach((action) => { if (action.type === "setting_manual_card") loadingBubble.append(createSettingManualCard(action)); else if (action.type === "setting_manual_choices") loadingBubble.append(createSettingManualChoiceCard(action)); });
      } catch (error) {
        console.error(error);
        loadingMessage.classList.add("error");
        loadingMessage.querySelector(".chat-bubble").textContent = error.message || "AI 답변 생성에 실패했습니다.";
      } finally {
        chatSendButton.disabled = false;
        chatInput.focus();
      }
    }

    async function initializeAiAssistantPage(mode = aiPageMode) {
      if (!aiPageInitialized) {
        aiPageInitialized = true;
        if (window.matchMedia("(min-width: 769px)").matches) {
          await loadAiConversationsFromSupabase();
        } else {
          activeConversationId = "";
          aiChatViewState = "new";
          renderAiPageMessages();
        }
      }
      setAiPageMode(mode);
      renderConversationList();
      loadAiReferenceStats();
      loadCorrectionLearningSuggestions();
      if (mode === "interview") { await createPostEventReviewQuestions(); await loadCurrentInterview(); }
      if (mode === "teach") { renderDirectTeachPanel(); await renderSetupManualManagement(); }
      if (aiPageChatInput && mode === "chat") aiPageChatInput.focus();
    }

    function setAiPageMode(mode = "chat") {
      aiPageMode = ["chat", "interview", "teach"].includes(mode) ? mode : "chat";
      aiModeButtons?.forEach((button) => {
        button.classList.toggle("active", button.dataset.aiMode === aiPageMode);
      });
      aiChatModePanel?.classList.toggle("active", aiPageMode === "chat");
      aiInterviewModePanel?.classList.toggle("active", aiPageMode === "interview");
      aiDirectTeachModePanel?.classList.toggle("active", aiPageMode === "teach");
    }

    async function startNewAiConversation(options = {}) {
      const createImmediately = options.createImmediately ?? window.matchMedia("(min-width: 769px)").matches;
      if (!createImmediately) {
        activeConversationId = "";
        aiMessagesLoading = false;
        aiChatViewState = "new";
        localStorage.removeItem(ACTIVE_CONVERSATION_KEY);
        renderAiPageMessages();
        renderConversationList();
        return null;
      }
      const id = createUuid();
      const conversation = {
        id,
        title: "새 대화",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messages: [],
      };
      aiConversations = [conversation, ...aiConversations];
      activeConversationId = id;
      aiChatViewState = "active";
      localStorage.setItem(ACTIVE_CONVERSATION_KEY, id);
      renderAiPageMessages();
      renderConversationList();
      try {
        if (aiConversationPersistenceAvailable) {
          await supabaseRequest("ai_conversations", {
            method: "POST",
            headers: { "Content-Type": "application/json", Prefer: "return=representation" },
            body: JSON.stringify({
              id,
              session_key: getAiSessionKey(),
              title: "새 대화",
              is_hidden: false,
            }),
          });
        }
        if (options.includeGreeting !== false) await createInitialAssistantMessage(conversation, { persist: aiConversationPersistenceAvailable });
      } catch (error) {
        aiConversationPersistenceAvailable = false;
        console.warn("AI conversation persistence unavailable, using local state:", error);
        if (options.includeGreeting !== false) await createInitialAssistantMessage(conversation, { persist: false });
      }
      renderAiPageMessages();
      renderConversationList();
    }

    function getActiveConversation() {
      return aiConversations.find((conversation) => conversation.id === activeConversationId) || null;
    }

    function renderAiPageMessages() {
      if (!aiPageMessages) return;
      const conversation = getActiveConversation();
      aiPageMessages.innerHTML = "";
      if (aiMessagesLoading) {
        const loading = document.createElement("div");
        loading.className = "ai-page-loading";
        loading.innerHTML = '<span></span><span></span><span></span><small>대화를 불러오는 중</small>';
        aiPageMessages.append(loading);
        if (aiQuickQuestionRow) aiQuickQuestionRow.hidden = true;
        return;
      }
      const messages = conversation?.messages || [];
      if (aiChatViewState === "new" && !messages.length) {
        const empty = document.createElement("div");
        empty.className = "ai-new-chat-empty";
        empty.innerHTML = "<strong>AI 비서에게 무엇이든 물어보세요</strong><span>행사, 일정, 공간, 자산 정보를 실제 ERP 데이터에서 찾아드립니다.</span>";
        aiPageMessages.append(empty);
      }
      messages.forEach((message) => {
        aiPageMessages.append(createAiPageMessage(message.type, message.text, message.meta));
      });
      if (aiQuickQuestionRow) aiQuickQuestionRow.hidden = aiChatViewState === "loading-history" || messages.some((message) => message.type === "user");
      aiPageMessages.scrollTop = aiPageMessages.scrollHeight;
    }

    function createAiPageMessage(type, text, meta = {}) {
      const row = document.createElement("div");
      row.className = `ai-page-message ${type}`;
      if (type === "assistant" && text === "답변을 생성하는 중입니다...") row.classList.add("loading");
      if (type === "assistant") {
        const avatar = document.createElement("span");
        avatar.className = "ai-message-avatar";
        avatar.textContent = "AI";
        row.append(avatar);
      }
      const bubble = document.createElement("div");
      bubble.className = "ai-page-bubble";
      if (meta?.attachments?.length) {
        bubble.append(renderMessageAttachments(meta.attachments));
      }
      bubble.append(renderStructuredAiText(text));
      if (meta?.uiActions?.length) {
        const actions = document.createElement("div"); actions.className = "board-ai-actions";
        meta.uiActions.forEach((action) => {
          if (action.type === "setting_manual_card") { actions.append(createSettingManualCard(action)); return; }
          if (action.type === "setting_manual_choices") { actions.append(createSettingManualChoiceCard(action)); return; }
          const button = document.createElement("button"); button.type = "button"; button.textContent = action.label || "파일 열기";
          button.addEventListener("click", () => { if (action.type === "open_event_original" && action.storagePath) window.open(`./index.html?excelPreview=${encodeURIComponent(action.storagePath)}`, "_blank", "noopener"); else if (action.type === "open_event_attachment" && action.bucket && action.storagePath) { const path = String(action.storagePath).split("/").map(encodeURIComponent).join("/"); window.open(`${supabaseConfig.url}/storage/v1/object/public/${encodeURIComponent(action.bucket)}/${path}`, "_blank", "noopener"); } }); actions.append(button);
        });
        bubble.append(actions);
      }
      if (meta?.saveSuggestion) {
        bubble.append(createSaveSuggestionCard(meta.saveSuggestion));
      }
      if (meta?.layoutChoices) bubble.append(createLayoutTypeChoicesCard(meta.layoutChoices, true));
      if (meta?.layoutCard) bubble.append(createLayoutGuidanceCard(meta.layoutCard));
      if (meta?.liveLayout) bubble.append(createLiveLayoutCards(meta.liveLayout));
      if (meta?.autopilot) renderAutopilotCards(meta.autopilot, bubble);
      if (meta?.error) row.classList.add("error");
      row.append(bubble);
      return row;
    }

    function createLayoutGuidanceCard(card) {
      const wrap = document.createElement("article");
      wrap.className = "ai-layout-guidance-card";
      if (card.imageUrl) { const imageButton = document.createElement("button"); imageButton.type = "button"; imageButton.className = "ai-layout-image-button"; imageButton.setAttribute("aria-label", `${card.title} 배치도 확대`); imageButton.dataset.commonImageViewer = card.imageUrl; imageButton.dataset.viewerTitle = card.title || "레이아웃"; imageButton.dataset.viewerVenue = card.venueLabel || card.venue || ""; imageButton.dataset.viewerLayoutType = card.layoutTypeLabel || card.layoutType || ""; imageButton.dataset.viewerTables = card.baseTableCount ?? card.tableCount ?? ""; imageButton.dataset.viewerSeats = card.totalSeats ?? ""; const image = document.createElement("img"); image.src = card.imageUrl; image.alt = `${card.title} 배치도`; imageButton.append(image); wrap.append(imageButton); }
      const body = document.createElement("div");
      const title = document.createElement("strong"); title.textContent = card.title;
      const summary = document.createElement("span"); summary.textContent = [card.columns && card.rows ? `${card.columns}열 × ${card.rows}줄` : "", card.baseTableCount != null ? `기본 ${card.baseTableCount}T` : "", card.extraTables ? `추가 착석 ${card.extraTables}T` : "", card.additionalTableCount ? `추가 ${card.additionalTableCount}T(용도 미확인)` : "", card.operationalTableCount ? `운영용 ${card.operationalTableCount}T 별도` : "", card.seatsPerTable ? `1T ${card.seatsPerTable}석` : "", card.totalSeats != null ? `총 ${card.totalSeats}석` : ""].filter(Boolean).join(" · ");
      body.append(title, summary); if (card.imageMatch === "reference") { const note = document.createElement("small"); note.className = "ai-layout-image-reference"; note.textContent = `참고 이미지 · ${card.imageDifference || "추천안과 세부 구성이 다릅니다."}`; body.append(note); } wrap.append(body); return wrap;
    }

    function createLiveLayoutCards(result) {
      const wrap = document.createElement("section"); wrap.className = "ai-live-layout-cards"; wrap.dataset.imageViewerGroup = "live-layout";
      (result.candidates || []).forEach((candidate, candidateIndex) => {
        const card = document.createElement("article"); card.className = "ai-layout-guidance-card ai-live-layout-card";
        const imageButton = document.createElement("button"); imageButton.type = "button"; imageButton.className = "ai-layout-image-button"; imageButton.setAttribute("aria-label", `${candidate.title} 도면 확대`);
        imageButton.dataset.commonImageViewer = candidate.imageUrl; imageButton.dataset.viewerLabel = candidate.variant ? `${candidate.variant}안` : `${String.fromCharCode(65 + candidateIndex)}안`; imageButton.dataset.viewerTitle = candidate.title || "실시간 생성 배치도"; imageButton.dataset.viewerVenue = result.venueLabel || result.request?.venueLabel || result.request?.venue || ""; imageButton.dataset.viewerLayoutType = result.layoutTypeLabel || result.request?.layoutTypeLabel || result.request?.layoutType || ""; imageButton.dataset.viewerTables = candidate.tableCount ?? ""; imageButton.dataset.viewerSeats = candidate.totalSeats ?? "";
        const image = document.createElement("img"); image.src = candidate.imageUrl; image.alt = `${candidate.title} 실시간 생성 배치도`; imageButton.append(image);
        const body = document.createElement("div"); const title = document.createElement("strong"); title.textContent = `${candidate.title} · ${candidate.reason}`;
        const summary = document.createElement("p"); summary.textContent = window.BANQUET_ERP_GROKBOT.planSummary(candidate);
        const status = document.createElement("small"); status.textContent = "현장 검증 전 · 임시 추천안 · 자동 저장 안 함";
        body.append(title, summary, status);
        const warnings = candidate.warnings || candidate.validation?.warnings || [];
        if (warnings.length) { const note = document.createElement("p"); note.textContent = warnings.map(w => w.message || String(w)).join(" · "); body.append(note); }
        card.append(imageButton, body); wrap.append(card);
      });
      return wrap;
    }

    function createLayoutTypeChoicesCard(card, pageMode) {
      const wrap = document.createElement("article"); wrap.className = "ai-layout-type-choices";
      (card.choices || []).forEach((choice) => { const button = document.createElement("button"); button.type = "button"; button.innerHTML = `${choice.imageUrl ? `<img src="${escapeHtml(choice.imageUrl)}" alt="" loading="lazy">` : `<span class="ai-layout-type-icon" aria-hidden="true">▦</span>`}<span><strong>${escapeHtml(choice.label)}</strong><small>${choice.capacity ? `${escapeHtml(String(choice.capacity))}석 구성 가능` : "수용 가능"}</small></span>`; button.onclick = () => { const input = pageMode ? aiPageChatInput : chatInput; input.value = choice.label; input.dispatchEvent(new Event("input")); (pageMode ? aiPageChatForm : chatInput.closest("form"))?.requestSubmit(); }; wrap.append(button); });
      return wrap;
    }

    function createSettingManualCard(action) {
      const card = document.createElement("article"); card.className = "ai-setting-manual-card";
      const images = Array.isArray(action.images) ? action.images : [];
      card.innerHTML = `<header><span>세팅 매뉴얼${action.peopleLabel ? ` · ${escapeHtml(action.peopleLabel)}` : ""}</span><strong>${escapeHtml(action.title || "매뉴얼")}</strong></header>${action.description || action.instructions ? `<p>${escapeHtml(action.description || action.instructions)}</p>` : images.length ? `<p>아래 사진과 같이 세팅하면 됩니다.</p>` : ""}${images.length ? `<div class="ai-setting-manual-gallery">${images.map((image) => `<button type="button" data-manual-image="${escapeHtml(image.url || "")}" aria-label="${escapeHtml(image.description || image.original_filename || action.title || "매뉴얼 이미지")}"><img src="${escapeHtml(image.url || "")}" alt="${escapeHtml(image.description || image.original_filename || action.title || "매뉴얼 이미지")}" loading="lazy"><small>${escapeHtml(image.description || image.original_filename || "")}</small></button>`).join("")}</div>` : ""}${action.precautions ? `<details><summary>주의사항</summary><p>${escapeHtml(action.precautions)}</p></details>` : ""}`;
      card.querySelectorAll("[data-manual-image]").forEach((button) => button.onclick = () => window.open(button.dataset.manualImage, "_blank", "noopener"));
      (Array.isArray(action.attachments) ? action.attachments : []).forEach((file) => { const link = document.createElement("a"); link.href = file.url || "#"; link.target = "_blank"; link.rel = "noopener"; link.textContent = file.original_filename || "첨부자료 열기"; card.append(link); });
      return card;
    }

    function createSettingManualChoiceCard(action) {
      const card = document.createElement("article"); card.className = "ai-setting-manual-choices";
      const choices = Array.isArray(action.choices) ? action.choices : [];
      card.innerHTML = choices.map((choice) => `<button type="button" data-manual-choice="${escapeHtml(choice.manualId || "")}">${choice.thumbnail?.url ? `<img src="${escapeHtml(choice.thumbnail.url)}" alt="" loading="lazy">` : ""}<span><strong>${escapeHtml(choice.title || "매뉴얼")}</strong><small>${escapeHtml(choice.peopleLabel || choice.description || "상세 보기")}</small></span><b aria-hidden="true">›</b></button>`).join("") + `<button type="button" class="all" data-manual-choice-all>모두 보기</button>`;
      const select = async (selectedManualIds) => {
        card.classList.add("loading");
        try {
          const response = await fetch(supabaseConfig.functionUrl, { method: "POST", headers: { "Content-Type": "application/json", apikey: supabaseConfig.anonKey, Authorization: `Bearer ${supabaseConfig.anonKey}` }, body: JSON.stringify({ question: "선택한 매뉴얼 보여줘", manualContext: { ...(lastSettingManualContext || {}), manualIds: action.manualIds, selectedManualIds } }) });
          const body = await parseSupabaseResponse(response); if (!response.ok) throw new Error(body.message || "매뉴얼을 불러오지 못했습니다.");
          if (body.manualContext) lastSettingManualContext = body.manualContext;
          const result = document.createElement("div"); result.className = "ai-setting-manual-selected";
          (body.uiActions || []).filter((item) => item.type === "setting_manual_card").forEach((item) => result.append(createSettingManualCard(item)));
          card.replaceWith(result);
        } catch (error) { card.classList.remove("loading"); alert(error.message || "매뉴얼을 불러오지 못했습니다."); }
      };
      card.querySelectorAll("[data-manual-choice]").forEach((button) => button.onclick = () => select([button.dataset.manualChoice]));
      card.querySelector("[data-manual-choice-all]")?.addEventListener("click", () => select(action.manualIds || choices.map((choice) => choice.manualId)));
      return card;
    }

    function createSaveSuggestionCard(suggestion) {
      const card = document.createElement("div");
      card.className = `ai-save-suggestion-card ${suggestion.status || "pending"}`;

      const statusText = {
        saving: "저장 중...",
        saved: "저장 완료",
        dismissed: "제외됨",
        error: "저장 실패",
      }[suggestion.status] || "저장 제안";

      const header = document.createElement("div");
      header.className = "ai-save-suggestion-header";
      header.innerHTML = `
        <span>${escapeHtml(statusText)}</span>
        <strong>${escapeHtml(suggestion.title || "운영 기록으로 저장할까요?")}</strong>
      `;
      card.append(header);

      const body = document.createElement("p");
      body.textContent = suggestion.description || "이 대화 내용은 운영 이력으로 남겨두면 다음 AI 답변에 활용할 수 있습니다.";
      card.append(body);

      if (suggestion.errorMessage) {
        const error = document.createElement("p");
        error.className = "ai-save-suggestion-error";
        error.textContent = suggestion.errorMessage;
        card.append(error);
      }

      if (suggestion.status === "saved") {
        const saved = document.createElement("p");
        saved.className = "ai-save-suggestion-success";
        saved.textContent = ["layout_manual", "layout_rule"].includes(suggestion.type) ? suggestion.description : `${suggestion.tableLabel || suggestion.table}에 저장했습니다.`;
        card.append(saved);
        return card;
      }

      if (suggestion.status === "dismissed") return card;

      const actions = document.createElement("div");
      actions.className = "ai-save-suggestion-actions";

      const saveButton = document.createElement("button");
      saveButton.type = "button";
      saveButton.className = "btn-primary compact";
      saveButton.textContent = suggestion.status === "saving" ? "저장 중..." : "저장";
      saveButton.disabled = suggestion.status === "saving";
      saveButton.addEventListener("click", () => saveOperationalSuggestion(suggestion.id));
      actions.append(saveButton);

      if (["layout_manual", "layout_rule"].includes(suggestion.type)) {
        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "btn-secondary compact";
        editButton.textContent = "수정";
        editButton.addEventListener("click", () => editLayoutManualSuggestion(suggestion.id));
        actions.append(editButton);
      }

      const dismissButton = document.createElement("button");
      dismissButton.type = "button";
      dismissButton.className = "btn-secondary compact";
      dismissButton.textContent = ["layout_manual", "layout_rule"].includes(suggestion.type) ? "취소" : "저장하지 않음";
      dismissButton.disabled = suggestion.status === "saving";
      dismissButton.addEventListener("click", () => dismissOperationalSuggestion(suggestion.id));
      actions.append(dismissButton);

      card.append(actions);
      return card;
    }

    function renderStructuredAiText(text) {
      const wrap = document.createElement("div");
      wrap.className = "ai-answer-content";
      const lines = cleanValue(text).split("\n").filter(Boolean);
      if (!lines.length) {
        const empty = document.createElement("p");
        empty.textContent = "답변을 생성하지 못했습니다.";
        wrap.append(empty);
        return wrap;
      }
      lines.forEach((line) => {
        const trimmed = line.trim();
        if (/^[-•]\s+/.test(trimmed)) {
          const item = document.createElement("div");
          item.className = "ai-answer-list-item";
          item.textContent = trimmed.replace(/^[-•]\s+/, "");
          wrap.append(item);
        } else if (/추천|요약|체크리스트|근거|상세/.test(trimmed) && trimmed.length < 40) {
          const title = document.createElement("strong");
          title.textContent = trimmed;
          wrap.append(title);
        } else {
          const p = document.createElement("p");
          p.textContent = trimmed;
          wrap.append(p);
        }
      });
      return wrap;
    }

    function renderConversationList() {
      if (!aiConversationList) return;
      aiConversationList.innerHTML = "";
      const visibleConversations = aiConversations.filter((conversation) => !conversation.isHidden);
      const groups = groupConversationsByDate(visibleConversations);
      Object.entries(groups).forEach(([label, conversations]) => {
        const group = document.createElement("section");
        group.className = "ai-conversation-group";
        const title = document.createElement("h4");
        title.textContent = label;
        group.append(title);
        conversations.slice(0, 8).forEach((conversation) => {
          const item = document.createElement("div");
          item.className = `ai-conversation-item${conversation.id === activeConversationId ? " active" : ""}`;
          item.setAttribute("role", "button");
          item.tabIndex = 0;
          item.innerHTML = `
            <span class="ai-conversation-text">
              <strong>${escapeHtml(conversation.title || "새 대화")}</strong>
              <small>${formatConversationTime(conversation.updatedAt)}</small>
            </span>
            <button class="ai-conversation-hide" type="button" aria-label="대화 숨기기">⋯</button>
          `;
          item.addEventListener("click", async () => {
            activeConversationId = conversation.id;
            localStorage.setItem(ACTIVE_CONVERSATION_KEY, conversation.id);
            await loadAiMessagesForConversation(conversation.id);
            renderAiPageMessages();
            renderConversationList();
            aiConversationList.closest(".ai-conversation-panel")?.classList.remove("mobile-open");
          });
          item.addEventListener("keydown", async (event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            activeConversationId = conversation.id;
            localStorage.setItem(ACTIVE_CONVERSATION_KEY, conversation.id);
            await loadAiMessagesForConversation(conversation.id);
            renderAiPageMessages();
            renderConversationList();
            aiConversationList.closest(".ai-conversation-panel")?.classList.remove("mobile-open");
          });
          item.querySelector(".ai-conversation-hide")?.addEventListener("click", (event) => {
            event.stopPropagation();
            hideConversation(conversation.id);
          });
          group.append(item);
        });
        aiConversationList.append(group);
      });
      if (aiConversationMoreButton) aiConversationMoreButton.hidden = visibleConversations.length <= 8;
    }

    async function hideConversation(conversationId) {
      if (!window.confirm("이 대화를 목록에서 숨기시겠습니까?")) return;
      const conversation = aiConversations.find((item) => item.id === conversationId);
      if (!conversation) return;
      conversation.isHidden = true;
      try {
        if (aiConversationPersistenceAvailable) {
          await supabaseRequest(`ai_conversations?id=eq.${encodeURIComponent(conversationId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_hidden: true, updated_at: new Date().toISOString() }),
          });
        }
      } catch (error) {
        console.warn("AI conversation hide update skipped:", error);
      }
      if (activeConversationId === conversationId) {
        activeConversationId = aiConversations.find((item) => !item.isHidden)?.id || "";
        if (activeConversationId) {
          localStorage.setItem(ACTIVE_CONVERSATION_KEY, activeConversationId);
          await loadAiMessagesForConversation(activeConversationId);
        } else {
          await startNewAiConversation();
        }
      }
      renderAiPageMessages();
      renderConversationList();
    }

    function groupConversationsByDate(conversations) {
      const todayKey = new Date().toDateString();
      const weekAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);
      return conversations.reduce((groups, conversation) => {
        const date = new Date(conversation.updatedAt || conversation.createdAt || Date.now());
        const key = date.toDateString() === todayKey ? "오늘" : (date.getTime() >= weekAgo ? "이번 주" : "이전");
        if (!groups[key]) groups[key] = [];
        groups[key].push(conversation);
        return groups;
      }, {});
    }

    async function loadAiConversationsFromSupabase({ createIfEmpty = true } = {}) {
      if (!supabaseRequest) {
        if (createIfEmpty) await startNewAiConversation({ createImmediately: true });
        return;
      }
      try {
        const sessionKey = getAiSessionKey();
        const rows = await supabaseRequest(
          `ai_conversations?select=*&session_key=eq.${encodeURIComponent(sessionKey)}&is_hidden=eq.false&order=updated_at.desc&limit=30`
        );
        aiConversationPersistenceAvailable = true;
        aiConversations = (rows || []).map((row) => ({
          id: row.id,
          title: row.title || "새 대화",
          createdAt: row.created_at || row.createdAt || new Date().toISOString(),
          updatedAt: row.updated_at || row.updatedAt || row.created_at || new Date().toISOString(),
          isHidden: Boolean(row.is_hidden),
          messages: [],
        }));
        const savedActiveId = localStorage.getItem(ACTIVE_CONVERSATION_KEY);
        const firstConversationId = aiConversations[0]?.id || "";
        activeConversationId = aiConversations.some((item) => item.id === savedActiveId) ? savedActiveId : firstConversationId;
        if (activeConversationId) {
          localStorage.setItem(ACTIVE_CONVERSATION_KEY, activeConversationId);
          await loadAiMessagesForConversation(activeConversationId);
        } else if (createIfEmpty) {
          await startNewAiConversation({ createImmediately: true });
        }
      } catch (error) {
        aiConversationPersistenceAvailable = false;
        console.warn("AI conversations load skipped:", error);
        if (!aiConversations.length && createIfEmpty) await startNewAiConversation({ createImmediately: true });
      }
    }

    async function openAiConversationHistory() {
      aiChatViewState = "loading-history";
      aiMessagesLoading = true;
      renderAiPageMessages();
      try {
        await loadAiConversationsFromSupabase({ createIfEmpty: false });
        aiChatViewState = getActiveConversation() ? "active" : "new";
      } finally {
        aiMessagesLoading = false;
        renderAiPageMessages();
        renderConversationList();
      }
    }

    async function loadAiMessagesForConversation(conversationId) {
      const conversation = aiConversations.find((item) => item.id === conversationId);
      if (!conversation) return;
      if (!aiConversationPersistenceAvailable) {
        if (!conversation.messages?.length) await createInitialAssistantMessage(conversation, { persist: false });
        return;
      }
      aiMessagesLoading = true;
      aiChatViewState = "loading-history";
      renderAiPageMessages();
      try {
        const rows = await supabaseRequest(
          `ai_messages?select=*&conversation_id=eq.${encodeURIComponent(conversationId)}&order=created_at.asc`
        );
        conversation.messages = (rows || []).map((row) => ({
          id: row.id,
          type: row.role === "assistant" ? "assistant" : (row.role === "system" ? "assistant" : "user"),
          text: row.content || "",
          meta: { attachments: Array.isArray(row.attachments) ? row.attachments : [] },
          createdAt: row.created_at,
        }));
        if (!conversation.messages.length) await createInitialAssistantMessage(conversation, { persist: true });
      } catch (error) {
        aiConversationPersistenceAvailable = false;
        console.warn("AI messages load skipped:", error);
        if (!conversation.messages?.length) await createInitialAssistantMessage(conversation, { persist: false });
      } finally {
        aiMessagesLoading = false;
        aiChatViewState = "active";
      }
    }

    async function createInitialAssistantMessage(conversation, { persist = true } = {}) {
      if (!conversation || conversation.messages?.length) return;
      const message = {
        type: "assistant",
        text: "안녕하세요. 저장된 행사, 자산, 공간 정보와 공식 지식을 기준으로 답변합니다.",
      };
      conversation.messages = [message];
      if (persist) await persistAiMessage(conversation.id, "assistant", message.text, []);
    }

    async function persistAiMessage(conversationId, role, content, attachments = []) {
      if (!conversationId || !aiConversationPersistenceAvailable || !supabaseRequest) return null;
      try {
        const rows = await supabaseRequest("ai_messages", {
          method: "POST",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({
            conversation_id: conversationId,
            role,
            content: content || "",
            attachments: sanitizeAiAttachmentsForStorage(attachments),
          }),
        });
        return Array.isArray(rows) ? rows[0] : rows;
      } catch (error) {
        console.warn("AI message save failed:", error);
        return null;
      }
    }

    async function updateAiConversationMeta(conversation) {
      if (!conversation || !aiConversationPersistenceAvailable || !supabaseRequest) return;
      try {
        await supabaseRequest(`ai_conversations?id=eq.${encodeURIComponent(conversation.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: conversation.title || "새 대화",
            updated_at: conversation.updatedAt || new Date().toISOString(),
          }),
        });
      } catch (error) {
        console.warn("AI conversation update skipped:", error);
      }
    }

    function getAiSessionKey() {
      try {
        const storedUser = JSON.parse(localStorage.getItem("banquetErpCurrentUser.v1") || "null");
        return cleanValue(storedUser?.id || storedUser?.username || storedUser?.role) || "anonymous";
      } catch {
        return "anonymous";
      }
    }

    function sanitizeAiAttachmentsForStorage(attachments = []) {
      return (attachments || []).map((attachment) => ({
        id: attachment.id,
        name: attachment.name || attachment.originalFilename || "첨부 파일",
        originalFilename: attachment.originalFilename || attachment.name || "첨부 파일",
        mimeType: attachment.mimeType || "",
        size: attachment.size || 0,
        type: attachment.type || "file",
        storageBucket: attachment.storageBucket || "",
        storagePath: attachment.storagePath || "",
        publicUrl: attachment.publicUrl || "",
        textContent: attachment.type === "text" ? (attachment.textContent || "") : "",
      }));
    }

    function createUuid() {
      return crypto?.randomUUID?.() || "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (char) =>
        (Number(char) ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> Number(char) / 4).toString(16)
      );
    }

    function formatConversationTime(value) {
      const date = new Date(value || Date.now());
      return date.toLocaleString("ko-KR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    }

    function generateConversationTitle(question) {
      const text = cleanValue(question).replace(/\s+/g, " ").trim();
      if (!text) return "새 대화";

      const compact = text.replace(/\s+/g, "");
      const venueCode = window.BANQUET_ERP_VENUE_UTILS?.normalizeVenueList(text)?.[0] || "";
      const venueMatch = venueCode ? window.BANQUET_ERP_VENUE_UTILS.venueLabel(venueCode) : text.match(/피렌체/i)?.[0] || "";
      const assetMatch = text.match(/([가-힣A-Za-z0-9+ ]{2,18}(?:테이블|의자|이젤|스탠드|냉온수기|마이크|포디움|단상|잔|기물))/i);

      if (/오늘/.test(text) && /(행사|일정|요약|정리)/.test(text)) return "오늘 행사 요약";
      if (/내일/.test(text) && /(인력|배치|직원|스태프)/.test(text)) return "내일 인력 추천";
      if (assetMatch && /(재고|수량|몇|있어|확인)/.test(text)) return limitConversationTitle(`${assetMatch[1].trim()} 재고`);
      if (venueMatch && /(몇\s*명|수용|가능|세미나|배치)/.test(text)) return limitConversationTitle(`${normalizeTitleVenue(venueMatch)} 수용인원`);
      if (/(인력|직원|스태프|배치)/.test(text)) return "인력 추천";
      if (/(비슷|유사|과거)/.test(text)) return "유사 행사 조회";
      if (/(자산|재고|기물|장비)/.test(text)) return "자산 재고 확인";
      if (/(캘린더|일정)/.test(text)) return "행사 일정 조회";
      if (/(공간|장소|행사장|레이아웃)/.test(text)) return "공간 운영 문의";

      const cleaned = text
        .replace(/[?？!.,]/g, "")
        .replace(/(알려줘|정리해줘|해줘|가능해|되나요|인가요|있어|좀|주세요)$/g, "")
        .trim();
      return limitConversationTitle(cleaned || compact || "새 대화");
    }

    function normalizeTitleVenue(value) {
      return cleanValue(value)
        .replace(/\s+/g, "")
        .replace(/Ⅰ/g, "1")
        .replace(/Ⅱ/g, "2")
        .replace(/Ⅲ/g, "3")
        .replace(/III/gi, "3")
        .replace(/II/gi, "2")
        .replace(/I/gi, "1");
    }

    function limitConversationTitle(value) {
      const title = cleanValue(value).replace(/\s+/g, " ").trim() || "새 대화";
      return title.length > 18 ? `${title.slice(0, 18)}...` : title;
    }

    async function handleAiPageChatSubmit(event) {
      event.preventDefault();
      const rawQuestion = aiPageChatInput.value.trim();
      const attachmentsToSend = [...aiPendingAttachments];
      const question = rawQuestion || (attachmentsToSend.length ? "이 이미지와 첨부 자료의 내용을 자세히 확인하고, 보이는 정보와 판단 가능한 내용을 설명해주세요." : "");
      if (!question) return;
      if (!getActiveConversation()) await startNewAiConversation({ createImmediately: true, includeGreeting: false });
      const conversation = getActiveConversation();
      aiChatViewState = "active";
      const userMessage = {
        type: "user",
        text: question,
        meta: { attachments: attachmentsToSend.map((attachment) => ({ ...attachment, file: undefined })) },
      };
      conversation.messages.push(userMessage);
      if (!conversation.title || conversation.title === "새 대화") {
        conversation.title = generateConversationTitle(question);
      }
      conversation.updatedAt = new Date().toISOString();
      localStorage.setItem(ACTIVE_CONVERSATION_KEY, conversation.id);
      aiPageChatInput.value = "";
      aiPageChatInput.dispatchEvent(new Event("input"));
      aiPendingAttachments = [];
      renderAiAttachmentPreview();
      aiPageChatSendButton.disabled = true;
      conversation.messages.push({ type: "assistant", text: "답변을 생성하는 중입니다..." });
      renderAiPageMessages();
      renderConversationList();
      try {
        const manualQuestion = !attachmentsToSend.length && window.erpConversationAgent.isSettingManualQuestion(question, lastSettingManualContext);
        const layoutAnswer = !attachmentsToSend.length && !manualQuestion ? await answerLayoutGuidance(question) : null;
        if (layoutAnswer) { conversation.messages[conversation.messages.length - 1] = { type: "assistant", text: layoutAnswer.text, meta: layoutAnswer.meta || {} }; await persistAiMessage(conversation.id, "user", question, []); await persistAiMessage(conversation.id, "assistant", layoutAnswer.text, []); return; }
        const analyticsAnswer = !attachmentsToSend.length && !manualQuestion ? answerEventOrderAnalytics(question) : "";
        if (analyticsAnswer) { conversation.messages[conversation.messages.length - 1] = { type: "assistant", text: analyticsAnswer }; await persistAiMessage(conversation.id, "user", question, []); await persistAiMessage(conversation.id, "assistant", analyticsAnswer, []); return; }
        const autopilotContextAnswer = !attachmentsToSend.length && !manualQuestion ? await answerAutopilotContext(question) : "";
        if (autopilotContextAnswer) { conversation.messages[conversation.messages.length - 1] = { type: "assistant", text: autopilotContextAnswer }; return; }
        if (!attachmentsToSend.length && !manualQuestion && window.BANQUET_ERP_OPERATIONS_AUTOPILOT?.matchesCommand(question)) {
          conversation.messages.pop();
          await persistAiMessage(conversation.id, "user", question, []);
          await runOperationsAutopilot({ force: true, page: true });
          return;
        }
        const beverageQuestion = !attachmentsToSend.length && window.BANQUET_ERP_BEVERAGE_INVENTORY?.matchesQuestion(question);
        if (beverageQuestion) {
          await persistAiMessage(conversation.id, "user", question, []);
          await updateAiConversationMeta(conversation);
          const result = await actionRegistry.executeAction("get_beverage_inventory_status", { question, events: state.getEvents?.() || [] });
          if (!result?.ok) throw new Error(result?.message || "음주류 재고를 확인하지 못했습니다.");
          conversation.messages[conversation.messages.length - 1] = { type: "assistant", text: result.data?.text || "음주류 재고를 확인하지 못했습니다." };
          await persistAiMessage(conversation.id, "assistant", conversation.messages[conversation.messages.length - 1].text, []);
          return;
        }
        const uploadedAttachments = attachmentsToSend.length
          ? await uploadAiAttachments(conversation.id, attachmentsToSend)
          : [];
        userMessage.meta.attachments = uploadedAttachments;
        await persistAiMessage(conversation.id, "user", question, uploadedAttachments);
        await updateAiConversationMeta(conversation);
        if (uploadedAttachments.length) {
          conversation.messages[conversation.messages.length - 1] = {
            type: "assistant",
            text: "첨부 파일을 업로드했습니다. 이미지를 분석하는 중입니다...",
          };
          renderAiPageMessages();
        }
        const selectedBoardDate = sessionStorage.getItem("banquet-erp-operation-board-selected-date-v2") || "";
        const dateReference = window.erpConversationAgent.resolveDateReference(question, { selectedBoardDate });
        const resolvedQuestion = window.erpConversationAgent.questionWithResolvedDate(question, { selectedBoardDate });
        const response = await fetch(supabaseConfig.functionUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: supabaseConfig.anonKey,
            Authorization: `Bearer ${supabaseConfig.anonKey}`,
          },
          body: JSON.stringify({ question: resolvedQuestion, attachments: uploadedAttachments, eventContext: dateReference.source === "none" ? eventConversationAgent?.load()?.event || null : null, manualContext: lastSettingManualContext }),
        });
        const body = await parseSupabaseResponse(response);
        if (!response.ok) throw new Error(body.message || "AI 답변 생성에 실패했습니다.");
        if (body.manualContext?.manualId || body.manualContext?.manualIds?.length) lastSettingManualContext = body.manualContext;
        conversation.messages[conversation.messages.length - 1] = {
          type: "assistant",
          text: applyConciseAnswerPolicy(question, body.answer || body.message || "답변을 생성하지 못했습니다."),
        };
        const assistantMessage = conversation.messages[conversation.messages.length - 1];
        assistantMessage.meta = {
          saveSuggestion: detectOperationalSaveSuggestion(question, assistantMessage.text),
          uiActions: Array.isArray(body.uiActions) ? body.uiActions : [],
        };
        await persistAiMessage(conversation.id, "assistant", assistantMessage.text, []);
      } catch (error) {
        console.error(error);
        conversation.messages[conversation.messages.length - 1] = {
          type: "assistant",
          text: error.message || "AI 답변 생성에 실패했습니다.",
          meta: { error: true },
        };
        await persistAiMessage(conversation.id, "assistant", conversation.messages[conversation.messages.length - 1].text, []);
      } finally {
        conversation.updatedAt = new Date().toISOString();
        await updateAiConversationMeta(conversation);
        aiPageChatSendButton.disabled = false;
        renderAiPageMessages();
        renderConversationList();
        aiPageChatInput.focus();
      }
    }

    function handleAiPageInputKeydown(event) {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      if (aiPageChatSendButton.disabled) return;
      aiPageChatForm?.requestSubmit();
    }

    function openAiAttachmentPicker() {
      aiPageAttachmentInput?.click();
    }

    function showAiAttachmentList() {
      if (!aiPendingAttachments.length) {
        window.alert("첨부한 자료가 없습니다.");
        return;
      }
      const names = aiPendingAttachments.map((item, index) => `${index + 1}. ${item.file.name} (${formatFileSize(item.file.size)})`);
      window.alert(names.join("\n"));
    }

    async function handleAiAttachmentSelect(event) {
      const files = Array.from(event.target?.files || []);
      if (!files.length) return;
      const availableSlots = Math.max(0, 5 - aiPendingAttachments.length);
      if (!availableSlots) {
        window.alert("파일은 한 번에 최대 5개까지 첨부할 수 있습니다.");
        aiPageAttachmentInput.value = "";
        return;
      }

      for (const file of files.slice(0, availableSlots)) {
        const validationMessage = validateAiAttachment(file);
        if (validationMessage) {
          window.alert(validationMessage);
          continue;
        }
        aiPendingAttachments.push(await createPendingAttachment(file));
      }

      if (files.length > availableSlots) {
        window.alert("파일은 한 번에 최대 5개까지 첨부할 수 있습니다.");
      }
      aiPageAttachmentInput.value = "";
      renderAiAttachmentPreview();
    }

    function validateAiAttachment(file) {
      const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf", "text/plain"]);
      const extension = getFileExtension(file.name);
      const allowedExtensions = new Set(["jpg", "jpeg", "png", "webp", "pdf", "txt"]);
      if (!allowedTypes.has(file.type) && !allowedExtensions.has(extension)) return "지원하지 않는 파일 형식입니다.";
      if (file.size > 10 * 1024 * 1024) return "파일은 10MB 이하만 첨부할 수 있습니다.";
      return "";
    }

    async function createPendingAttachment(file) {
      const attachment = {
        id: `attach-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        name: file.name,
        mimeType: file.type || guessMimeType(file.name),
        size: file.size,
        type: getAttachmentType(file),
        previewUrl: "",
        dataUrl: "",
        textContent: "",
      };
      if (attachment.type === "image") {
        attachment.dataUrl = await readFileAsDataUrl(file);
        attachment.previewUrl = attachment.dataUrl;
      } else if (attachment.type === "text") {
        attachment.textContent = (await readFileAsText(file)).slice(0, 12000);
      }
      return attachment;
    }

    function renderAiAttachmentPreview() {
      if (!aiPageAttachmentPreview) return;
      aiPageAttachmentPreview.innerHTML = "";
      aiPageAttachmentPreview.hidden = !aiPendingAttachments.length;
      aiPendingAttachments.forEach((attachment) => {
        const item = document.createElement("div");
        item.className = `ai-attachment-chip ${attachment.type}`;
        const preview = attachment.type === "image" && attachment.previewUrl
          ? `<img src="${attachment.previewUrl}" alt="">`
          : `<span class="ai-attachment-file-icon">${attachment.type === "pdf" ? "PDF" : "TXT"}</span>`;
        item.innerHTML = `
          ${preview}
          <span class="ai-attachment-name">${escapeHtml(attachment.name)}</span>
          <small>${formatFileSize(attachment.size)}</small>
          <button type="button" aria-label="첨부 제거">×</button>
        `;
        item.querySelector("button")?.addEventListener("click", () => {
          aiPendingAttachments = aiPendingAttachments.filter((candidate) => candidate.id !== attachment.id);
          renderAiAttachmentPreview();
        });
        aiPageAttachmentPreview.append(item);
      });
    }

    function renderMessageAttachments(attachments = []) {
      const wrap = document.createElement("div");
      wrap.className = "ai-message-attachments";
      attachments.forEach((attachment) => {
        const item = document.createElement("div");
        item.className = `ai-message-attachment ${attachment.type || "file"}`;
        const imageSrc = attachment.type === "image" ? (attachment.dataUrl || attachment.publicUrl || "") : "";
        const preview = imageSrc
          ? `<img src="${escapeHtml(imageSrc)}" alt="">`
          : `<span class="ai-attachment-file-icon">${escapeHtml((attachment.type || "file").toUpperCase())}</span>`;
        item.innerHTML = `${preview}<span>${escapeHtml(attachment.name || attachment.originalFilename || "첨부 파일")}</span>`;
        wrap.append(item);
      });
      return wrap;
    }

    async function uploadAiAttachments(conversationId, attachments) {
      const uploaded = [];
      for (const attachment of attachments) {
        const storagePath = buildAiAttachmentStoragePath(conversationId, attachment.file.name);
        const bucket = supabaseConfig.chatAttachmentBucket || "ai-chat-attachments";
        const encodedStoragePath = storagePath.split("/").map(encodeURIComponent).join("/");
        const uploadUrl = `${supabaseConfig.url}/storage/v1/object/${bucket}/${encodedStoragePath}`;
        const response = await fetch(uploadUrl, {
          method: "POST",
          headers: {
            apikey: supabaseConfig.anonKey,
            Authorization: `Bearer ${supabaseConfig.anonKey}`,
            "Content-Type": attachment.mimeType || "application/octet-stream",
            "x-upsert": "false",
          },
          body: attachment.file,
        });
        if (!response.ok) {
          const body = await response.text().catch(() => "");
          throw new Error(body || "첨부 파일 업로드에 실패했습니다.");
        }
        const uploadedAttachment = {
          id: attachment.id,
          name: attachment.name,
          originalFilename: attachment.name,
          mimeType: attachment.mimeType,
          size: attachment.size,
          type: attachment.type,
          storageBucket: bucket,
          storagePath,
          publicUrl: `${supabaseConfig.url}/storage/v1/object/public/${bucket}/${encodedStoragePath}`,
          dataUrl: attachment.type === "image" ? attachment.dataUrl : "",
          textContent: attachment.type === "text" ? attachment.textContent : "",
        };
        await saveAiAttachmentMetadata(conversationId, uploadedAttachment);
        uploaded.push(uploadedAttachment);
      }
      return uploaded;
    }

    async function saveAiAttachmentMetadata(conversationId, attachment) {
      try {
        await supabaseRequest("ai_chat_attachments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversation_id: conversationId,
            storage_bucket: attachment.storageBucket,
            storage_path: attachment.storagePath,
            original_filename: attachment.originalFilename,
            mime_type: attachment.mimeType,
            file_size: attachment.size,
            attachment_type: attachment.type,
          }),
        });
      } catch (error) {
        console.warn("AI attachment metadata save skipped:", error);
      }
    }

    function buildAiAttachmentStoragePath(conversationId, filename) {
      const safeName = sanitizeStorageFilename(filename);
      const uniqueId = crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      return `anonymous/${conversationId}/${uniqueId}-${safeName}`;
    }

    function sanitizeStorageFilename(filename) {
      const extension = getFileExtension(filename);
      const baseName = cleanValue(filename).replace(/\.[^/.]+$/, "") || "attachment";
      const safeBaseName = baseName
        .normalize("NFKD")
        .replace(/[^\w가-힣-]+/g, "_")
        .replace(/_+/g, "_")
        .replace(/^_|_$/g, "")
        .slice(0, 80) || "attachment";
      return extension ? `${safeBaseName}.${extension}` : safeBaseName;
    }

    function getAttachmentType(fileOrAttachment) {
      const mimeType = fileOrAttachment.type || fileOrAttachment.mimeType || "";
      const extension = getFileExtension(fileOrAttachment.name || fileOrAttachment.originalFilename || "");
      if (mimeType.startsWith("image/") || ["jpg", "jpeg", "png", "webp"].includes(extension)) return "image";
      if (mimeType === "application/pdf" || extension === "pdf") return "pdf";
      if (mimeType === "text/plain" || extension === "txt") return "text";
      return "file";
    }

    function getFileExtension(filename) {
      return cleanValue(filename).split(".").pop()?.toLowerCase() || "";
    }

    function guessMimeType(filename) {
      const extension = getFileExtension(filename);
      if (["jpg", "jpeg"].includes(extension)) return "image/jpeg";
      if (extension === "png") return "image/png";
      if (extension === "webp") return "image/webp";
      if (extension === "pdf") return "application/pdf";
      if (extension === "txt") return "text/plain";
      return "application/octet-stream";
    }

    function readFileAsDataUrl(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error || new Error("파일을 읽지 못했습니다."));
        reader.readAsDataURL(file);
      });
    }

    function readFileAsText(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error || new Error("파일을 읽지 못했습니다."));
        reader.readAsText(file, "utf-8");
      });
    }

    function formatFileSize(size) {
      if (!Number.isFinite(Number(size))) return "";
      if (size >= 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)}MB`;
      if (size >= 1024) return `${Math.round(size / 1024)}KB`;
      return `${size}B`;
    }

    function detectOperationalSaveSuggestion(question, answer = "") {
      const sourceText = cleanValue(question);
      const compact = sourceText.toLowerCase().replace(/\s+/g, "");
      const base = {
        id: `save-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        question: cleanValue(question),
        answer: cleanValue(answer),
        status: "pending",
      };

      if (/(파손|분실|고장|클레임|불만|사고|문제|컴플레인|민원)/i.test(sourceText)) {
        return {
          ...base,
          type: "incident",
          table: "event_incidents",
          tableLabel: "문제/클레임 이력",
          title: "문제 또는 클레임으로 저장",
          description: "행사 운영 중 발생한 문제, 클레임, 사고 이력으로 저장할 수 있습니다.",
        };
      }

      if (/(입고|출고|이동|반납|파손|분실|수량조정|재고조정|asset|자산)/i.test(sourceText)) {
        return {
          ...base,
          type: "asset_transaction",
          table: "asset_transactions",
          tableLabel: "자산 이동 이력",
          title: "자산 이력으로 저장",
          description: "자산 입고, 출고, 이동, 반납, 파손, 분실 이력으로 저장할 수 있습니다.",
        };
      }

      if (/(인력|직원|스태프|staff|부족|충분|투입|배치)/i.test(sourceText)) {
        return {
          ...base,
          type: "staff_result",
          table: "event_staff_results",
          tableLabel: "인력 운영 결과",
          title: "인력 운영 결과로 저장",
          description: "AI 추천 인력과 실제 운영 피드백을 비교하는 자료로 저장할 수 있습니다.",
        };
      }

      if (/(추천|AI추천|추천값|실제결과|평가|피드백|맞았|틀렸|과다|부족)/i.test(sourceText)) {
        return {
          ...base,
          type: "recommendation_feedback",
          table: "ai_recommendation_feedback",
          tableLabel: "AI 추천 피드백",
          title: "AI 추천 피드백으로 저장",
          description: "AI 추천값과 실제 결과의 차이를 학습 피드백으로 저장할 수 있습니다.",
        };
      }

      if (/(운영결과|행사결과|회고|리뷰|실제운영|정산후|마감)/i.test(sourceText)) {
        return {
          ...base,
          type: "operation_result",
          table: "event_operation_results",
          tableLabel: "행사 운영 결과",
          title: "행사 운영 결과로 저장",
          description: "행사 계획과 실제 운영 결과를 비교하는 기록으로 저장할 수 있습니다.",
        };
      }

      if (/(지식|규칙|노하우|기준|변경|수정|폐기|대체)/i.test(sourceText) && compact.includes("저장")) {
        return {
          ...base,
          type: "knowledge_version",
          table: "ai_knowledge_versions",
          tableLabel: "지식 변경 이력",
          title: "지식 변경 이력으로 저장",
          description: "운영 지식의 생성, 수정, 승인, 폐기 이력으로 저장할 수 있습니다.",
        };
      }

      return null;
    }

    function findSaveSuggestion(suggestionId) {
      const conversation = getActiveConversation();
      if (!conversation) return null;
      for (const message of conversation.messages) {
        const suggestion = message.meta?.saveSuggestion;
        if (suggestion?.id === suggestionId) return suggestion;
      }
      return null;
    }

    function dismissOperationalSuggestion(suggestionId) {
      const suggestion = findSaveSuggestion(suggestionId);
      if (!suggestion || suggestion.status === "saving") return;
      suggestion.status = "dismissed";
      renderAiPageMessages();
    }

    function editLayoutManualSuggestion(suggestionId) {
      const suggestion = findSaveSuggestion(suggestionId);
      if (!suggestion?.parsed) return;
      if (suggestion.type === "layout_rule") {
        const current = `${suggestion.parsed.columns};${suggestion.parsed.allowedRows.join(",")};${suggestion.parsed.extraTables || 0};${suggestion.parsed.allowedSeatsPerTable.join(",")}`;
        const edited = window.prompt("열; 가능 줄(쉼표); 추가 T; T당 좌석(쉼표) 순서로 입력하세요.", current); if (edited == null) return;
        const [columns, rows, extraTables, seats] = edited.split(";");
        suggestion.parsed = { ...suggestion.parsed, columns: Number(columns) || null, allowedRows: rows.split(",").map(Number).filter(Boolean), extraTables: Number(extraTables) || 0, allowedSeatsPerTable: seats.split(",").map(Number).filter(Boolean) };
        const candidates = window.BANQUET_ERP_LAYOUT_GUIDANCE?.generateSetupCandidates?.(suggestion.parsed) || []; suggestion.candidates = candidates;
        suggestion.description = `${suggestion.parsed.columns}열 · ${suggestion.parsed.allowedRows.join("/")}줄 · +${suggestion.parsed.extraTables}T · ${suggestion.parsed.allowedSeatsPerTable.join("/")}석 · ${candidates[0]?.capacity || "-"}~${candidates.at(-1)?.capacity || "-"}석`;
        renderAiPageMessages(); return;
      }
      const current = [suggestion.parsed.people || "", suggestion.parsed.columns || "", suggestion.parsed.rows || ""].join(",");
      const edited = window.prompt("인원, 열, 줄 순서로 입력하세요.", current);
      if (edited == null) return;
      const [people, columns, rows] = edited.split(",").map((value) => Number(value.trim()) || null);
      suggestion.parsed = { ...suggestion.parsed, people, columns, rows };
      suggestion.description = [window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(suggestion.parsed.venue) || suggestion.parsed.venue, window.BANQUET_ERP_LAYOUT_GUIDANCE?.layoutTypeLabel?.(suggestion.parsed.layoutType), people ? `${people}석` : "", columns ? `${columns}열` : "", rows ? `${rows}줄` : ""].filter(Boolean).join(" · ");
      suggestion.answer = suggestion.description;
      renderAiPageMessages();
    }

    async function saveOperationalSuggestion(suggestionId) {
      const suggestion = findSaveSuggestion(suggestionId);
      if (!suggestion || suggestion.status === "saving" || suggestion.status === "saved") return;
      suggestion.status = "saving";
      suggestion.errorMessage = "";
      renderAiPageMessages();
      try {
        if (suggestion.type === "layout_manual" && !state.isAdminUser?.()) throw new Error("세팅 기준 등록은 관리자만 할 수 있습니다.");
        if (suggestion.type === "layout_rule") {
          const verified = await persistConfirmedSetupRule(suggestion.parsed, suggestion.question);
          suggestion.status = "saved"; suggestion.savedRow = verified.rule;
          suggestion.description = `${window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(verified.rule.venue) || verified.rule.venue} ${window.BANQUET_ERP_LAYOUT_GUIDANCE?.layoutTypeLabel?.(verified.rule.layoutType)} 세팅 생성 규칙으로 저장했습니다. 후보 ${verified.candidates.length}개 · ${verified.candidates[0]?.capacity}~${verified.candidates.at(-1)?.capacity}석`;
          return;
        }
        if (suggestion.type === "layout_manual") {
          const verified = await persistConfirmedSetupManual(suggestion.parsed, suggestion.question);
          suggestion.status = "saved";
          suggestion.savedRow = verified;
          suggestion.description = `${window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(verified.venue) || verified.venue} ${window.BANQUET_ERP_LAYOUT_GUIDANCE?.layoutTypeLabel?.(verified.layoutType)} 세팅 기준으로 저장했습니다.\n${window.BANQUET_ERP_LAYOUT_GUIDANCE?.formatManual?.(verified)}`;
          return;
        }
        const payload = buildOperationalSuggestionPayload(suggestion);
        const rows = await supabaseRequest(suggestion.table, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Prefer: "return=representation",
          },
          body: JSON.stringify(payload),
        });
        suggestion.status = "saved";
        suggestion.savedRow = Array.isArray(rows) ? rows[0] : rows;
      } catch (error) {
        console.error("AI save suggestion failed:", error);
        suggestion.status = "error";
        suggestion.errorMessage = error.message || "저장에 실패했습니다.";
      } finally {
        renderAiPageMessages();
      }
    }

    function buildOperationalSuggestionPayload(suggestion) {
      const question = cleanValue(suggestion.question);
      const answer = cleanValue(suggestion.answer);
      const title = truncateText(question.replace(/\s+/g, " "), 80) || "AI 대화 기반 운영 기록";
      const now = new Date().toISOString();

      switch (suggestion.type) {
        case "incident":
          return {
            title,
            description: question,
            action_taken: answer || null,
            severity: guessIncidentSeverity(question),
            status: "open",
            occurred_at: now,
          };
        case "asset_transaction":
          return {
            transaction_type: guessAssetTransactionType(question),
            note: question,
            reason: answer || null,
            occurred_at: now,
          };
        case "staff_result":
          return {
            recommendation_snapshot: {},
            feedback: question,
            result_note: answer || null,
          };
        case "recommendation_feedback":
          return {
            recommendation_type: guessRecommendationType(question),
            recommended_value: { question },
            actual_value: answer ? { answer } : {},
            feedback_text: question,
          };
        case "operation_result":
          return {
            operation_summary: question,
            manager_review: answer || null,
            result_status: "draft",
          };
        case "knowledge_version":
          return {
            change_type: "updated",
            natural_language: question,
            change_reason: answer || null,
          };
        case "layout_manual": {
          const parsed = suggestion.parsed || {};
          const metadata = { knowledgeType: "SETUP_MANUAL", source: "AI_CHAT_MANUAL", status: "CONFIRMED", venue: parsed.venue, layoutType: parsed.layoutType, capacityVariant: parsed.people || null, peopleMin: parsed.peopleMin ?? null, peopleMax: parsed.peopleMax || parsed.totalSeats || parsed.people || null, rows: parsed.rows, columns: parsed.columns, extraTables: parsed.extraTables, tableCount: parsed.tableCount, seatsPerTable: parsed.seatsPerTable, totalSeats: parsed.totalSeats || parsed.people || null };
          metadata.manualKey = window.BANQUET_ERP_LAYOUT_GUIDANCE?.manualKey?.(metadata);
          const summary = window.BANQUET_ERP_LAYOUT_GUIDANCE?.formatManual?.(metadata) || answer;
          return { category: "layout", subject: window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(parsed.venue) || parsed.venue, predicate: "confirmed_setup_manual", object: parsed.layoutType, value: summary, natural_language: summary, object_value: summary, explanation: "AI 채팅에서 관리자 확인 후 등록", reason: "AI_CHAT_MANUAL", confidence: 1, status: "approved", original_answer: JSON.stringify(metadata), confirmed_at: now, updated_at: now };
        }
        case "layout_rule": {
          const parsed = suggestion.parsed || {}; const guidance = window.BANQUET_ERP_LAYOUT_GUIDANCE;
          const metadata = { knowledgeType: "SETUP_RULE", source: "AI_CHAT_MANUAL", status: "CONFIRMED", canonicalVenue: parsed.venue, layoutType: parsed.layoutType, columns: parsed.columns, allowedRows: parsed.allowedRows, extraTables: parsed.extraTables || 0, allowedSeatsPerTable: parsed.allowedSeatsPerTable, description: parsed.description || answer };
          metadata.ruleKey = guidance?.ruleKey?.(metadata); const candidates = guidance?.generateSetupCandidates?.(metadata) || [];
          const summary = `${metadata.columns}열 · ${metadata.allowedRows.join("/")}줄 · +${metadata.extraTables}T · ${metadata.allowedSeatsPerTable.join("/")}석 · ${candidates[0]?.capacity || "-"}~${candidates.at(-1)?.capacity || "-"}석`;
          return { category: "layout", subject: window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(parsed.venue) || parsed.venue, predicate: "confirmed_setup_rule", object: parsed.layoutType, value: summary, natural_language: summary, object_value: summary, explanation: "AI 채팅에서 관리자 확인 후 등록한 세팅 생성 규칙", reason: "AI_CHAT_MANUAL", confidence: 1, status: "approved", original_answer: JSON.stringify(metadata), confirmed_at: now, updated_at: now };
        }
        default:
          return { note: question };
      }
    }

    function guessIncidentSeverity(text) {
      if (/(중대|심각|환불|안전|사고|부상|critical)/i.test(text)) return "high";
      if (/(경미|가벼|단순)/i.test(text)) return "low";
      return "medium";
    }

    function guessAssetTransactionType(text) {
      if (/입고/i.test(text)) return "in";
      if (/출고/i.test(text)) return "out";
      if (/이동/i.test(text)) return "move";
      if (/반납/i.test(text)) return "return";
      if (/파손|고장/i.test(text)) return "damage";
      if (/분실/i.test(text)) return "loss";
      return "adjustment";
    }

    function guessRecommendationType(text) {
      if (/인력|staff|스태프/i.test(text)) return "staffing";
      if (/기물|장비|물품|item/i.test(text)) return "items";
      if (/음주|주류|맥주|소주|beverage/i.test(text)) return "beverage";
      if (/레이아웃|세팅|layout/i.test(text)) return "layout";
      if (/운영|동선|진행/i.test(text)) return "operation";
      return "other";
    }

    function truncateText(value, maxLength) {
      const text = cleanValue(value);
      if (text.length <= maxLength) return text;
      return `${text.slice(0, Math.max(0, maxLength - 3))}...`;
    }

    async function loadAiReferenceStats() {
      if (!aiReferenceStats || aiReferenceLoading) return;
      aiReferenceLoading = true;
      renderAiReferenceLoading();
      try {
        const [
          eventOrders,
          assets,
          venueSpaces,
          notes,
          knowledge,
          interviews,
        ] = await Promise.all([
          safeSelectRows("event_orders", "select=id"),
          safeSelectRows("banquet_assets", "select=id,quantity"),
          safeSelectRows("venue_spaces", "select=id"),
          safeSelectRows("event_notes", "select=id&note_type=eq.internal_memo"),
          safeSelectRows("ai_knowledge", "select=id,category,subject,predicate,object,value,natural_language,object_value,explanation,confidence,confirmed_at,updated_at&status=eq.approved&order=updated_at.desc&limit=50"),
          safeSelectRows("ai_interviews", "select=id,status,updated_at&status=eq.confirmed"),
        ]);

        const assetQuantity = (assets.rows || []).reduce((sum, asset) => {
          const quantity = Number(asset.quantity || 0);
          return Number.isFinite(quantity) ? sum + quantity : sum;
        }, 0);
        const latestKnowledgeDate = (knowledge.rows || [])
          .map((item) => item.confirmed_at || item.updated_at)
          .filter(Boolean)
          .sort()
          .at(-1);
        aiReferenceData = {
          eventOrders,
          assets: { ...assets, count: assetQuantity || assets.count },
          venueSpaces,
          notes,
          knowledge,
          interviews,
          latestKnowledgeDate,
        };
        renderAiReferenceStats();
      } finally {
        aiReferenceLoading = false;
      }
    }

    async function safeSelectRows(table, query) {
      try {
        const rows = await supabaseRequest(`${table}?${query}`);
        return { rows: rows || [], count: (rows || []).length, connected: true };
      } catch (error) {
        console.warn(`${table} count unavailable`, error);
        return { rows: [], count: 0, connected: false };
      }
    }

    function renderAiReferenceLoading() {
      if (aiReferenceStats) aiReferenceStats.innerHTML = '<div class="ai-reference-empty">참조 데이터를 불러오는 중입니다.</div>';
      if (aiKnowledgeStats) aiKnowledgeStats.innerHTML = '<div class="ai-reference-empty">지식 베이스를 불러오는 중입니다.</div>';
      if (aiLearningStats) aiLearningStats.innerHTML = '<div class="ai-reference-empty">학습 현황을 불러오는 중입니다.</div>';
    }

    function renderAiReferenceStats() {
      if (!aiReferenceData) return;
      if (aiReferenceStats) {
        aiReferenceStats.innerHTML = "";
        [
          ["이벤트 오더", aiReferenceData.eventOrders, "문서"],
          ["과거 행사 데이터", aiReferenceData.eventOrders, "건"],
          ["자산 재고", aiReferenceData.assets, "개"],
          ["공간 정보", aiReferenceData.venueSpaces, "개"],
          ["내부 메모", aiReferenceData.notes, "건"],
        ].forEach(([label, data, unit]) => {
          aiReferenceStats.append(createReferenceRow(label, data, unit));
        });
      }

      if (aiKnowledgeStats) {
        aiKnowledgeStats.innerHTML = "";
        const categoryCounts = countBy(aiReferenceData.knowledge.rows || [], "category");
        const rows = [
          ["운영 매뉴얼", categoryCounts.operation_manual || categoryCounts.manual || 0],
          ["인력 배치 기준", categoryCounts.staffing || categoryCounts.staff || 0],
          ["기물 추천 규칙", categoryCounts.recommend_item || categoryCounts.item || 0],
          ["음주류 계산 기준", categoryCounts.beverage || 0],
          ["FAQ", categoryCounts.faq || 0],
        ];
        rows.forEach(([label, count]) => {
          const row = document.createElement("div");
          row.className = "ai-knowledge-summary-row";
          row.innerHTML = `<span>${label}</span><strong>${Number(count).toLocaleString("ko-KR")}개</strong>`;
          aiKnowledgeStats.append(row);
        });
        (aiReferenceData.knowledge.rows || []).slice(0, 8).forEach((item) => {
          const row = document.createElement("div");
          row.className = "ai-knowledge-summary-row ai-knowledge-summary-card";
          const title = item.subject || "대상 미정";
          const detail = item.natural_language || item.explanation || item.value || item.object || item.object_value || item.predicate || "";
          row.innerHTML = `
            <span>${escapeHtml(title)}</span>
            <strong>${escapeHtml(item.category || "knowledge")}</strong>
            <small>${escapeHtml(detail)}</small>
          `;
          aiKnowledgeStats.append(row);
        });
      }

      if (aiLearningStats) {
        const knowledgeCount = aiReferenceData.knowledge.count || 0;
        const interviewCount = aiReferenceData.interviews.count || 0;
        const latest = aiReferenceData.latestKnowledgeDate
          ? new Date(aiReferenceData.latestKnowledgeDate).toLocaleDateString("ko-KR")
          : "없음";
        aiLearningStats.innerHTML = `
          <div><span>학습한 지식</span><strong>${knowledgeCount.toLocaleString("ko-KR")}개</strong></div>
          <div><span>학습한 인터뷰</span><strong>${interviewCount.toLocaleString("ko-KR")}개</strong></div>
          <div><span>지식 베이스 진행률</span><strong>준비 중</strong></div>
          <div><span>최근 업데이트</span><strong>${latest}</strong></div>
        `;
      }
    }

    function createReferenceRow(label, data, unit) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "ai-reference-row";
      const countText = data.connected === false ? "연결 예정" : `${Number(data.count || 0).toLocaleString("ko-KR")}${unit}`;
      row.innerHTML = `<span class="ai-reference-icon">•</span><span>${label}</span><strong>${countText}</strong>`;
      return row;
    }

    function countBy(rows, key) {
      return (rows || []).reduce((counts, row) => {
        const value = cleanValue(row[key]) || "uncategorized";
        counts[value] = (counts[value] || 0) + 1;
        return counts;
      }, {});
    }

    /*
     * 왜 이 함수를 만들었는지:
     * - AI 자동 분석에 필요한 행사 JSON만 선별해서 Edge Function으로 보내기 위해 만들었다.
     *
     * 왜 여기 있어야 하는지:
     * - AI에는 원본 엑셀 파일이 아니라 정리된 업무 데이터만 전달해야 한다.
     *
     * 실무 설계 이유:
     * - API 비용과 개인정보 노출을 줄이고, 응답 품질을 안정화하려면 payload를 명확하게 제한해야 한다.
     */
    function buildAiAnalysisPayload(eventItem) {
      return {
        eventName: eventItem.eventName || "",
        eventDateTime: eventItem.eventDateTime || eventItem.eventDate || "",
        venue: eventItem.venue || eventItem.place || "",
        guestCount: eventItem.guestCount || "",
        schedule: eventItem.schedule || [],
        items: eventItem.items || [],
        beveragesText: eventItem.beveragesText || "",
        layoutEqpText: eventItem.layoutEqpText || "",
        othersText: eventItem.othersText || "",
        eventType: eventItem.eventType || "",
        mealTypes: normalizeMealTypes(eventItem.mealTypes),
        banquetAssets: state.getAssets(),
      };
    }

    /*
     * 왜 이 함수를 만들었는지:
     * - 이벤트오더 업로드 직후 사용자가 질문하지 않아도 인력/주의사항/음주류/필요기물을 자동 분석하기 위해 만들었다.
     *
     * 왜 여기 있어야 하는지:
     * - 자동 분석은 채팅과 같은 Edge Function을 쓰지만, 화면에는 카드 형태로 표시되는 AI 전용 상태다.
     *
     * 실무 설계 이유:
     * - 업로드 직후 자동 분석을 독립 함수로 두면 나중에 재분석 버튼, 분석 이력 저장, 비용 제한을 붙이기 쉽다.
     */
    async function requestAiAnalysis(eventItem) {
      if (!eventItem) return;
      aiAnalysisExpanded = true;
      aiAnalysisLoading = true;
      aiAnalysisError = "";
      aiAnalysis = null;
      aiAnalysisRawText = "";
      aiLayoutRecommendations = [];
      aiLayoutRecommendationError = "";
      callbacks.onAnalysisStateChange?.();
      try {
        await window.BANQUET_ERP_AI_KNOWLEDGE_RULES?.load({ force: true });
        const layoutRecommendationPromise = loadLayoutRecommendations(eventItem);
        const response = await fetch(supabaseConfig.functionUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: supabaseConfig.anonKey,
            Authorization: `Bearer ${supabaseConfig.anonKey}`,
          },
          body: JSON.stringify({
            mode: "event_order_analysis",
            question: "이번 행사의 인력, 음주류, 필요기물, 주의사항을 분석해줘.",
            analysisData: buildAiAnalysisPayload(eventItem),
          }),
        });
        const body = await parseSupabaseResponse(response);
        if (!response.ok) throw new Error(body.message || "AI 자동 분석에 실패했습니다.");
        aiAnalysisRawText = body.answer || body.text || body.message || "";
        aiAnalysis = body.analysis || parseAiAnalysisJson(aiAnalysisRawText) || body;
        await layoutRecommendationPromise;
      } catch (error) {
        console.error(error);
        aiAnalysisError = error.message || "AI 자동 분석에 실패했습니다.";
      } finally {
        aiAnalysisLoading = false;
        callbacks.onAnalysisStateChange?.();
      }
    }

    function resetAiAnalysis() {
      aiAnalysis = null;
      aiAnalysisRawText = "";
      aiAnalysisLoading = false;
      aiAnalysisError = "";
      aiAnalysisExpanded = false;
      aiLayoutRecommendations = [];
      aiLayoutRecommendationError = "";
    }

    async function loadLayoutRecommendations(eventItem) {
      if (!supabaseRequest) return [];
      try {
        const rows = await supabaseRequest(
          "venue_layout_images?select=*,files(*),venues(venue_name),venue_spaces(space_name)&is_active=eq.true&order=is_verified.desc&limit=100"
        );
        aiLayoutRecommendations = rankLayoutRecommendations(rows || [], eventItem).slice(0, 3);
        aiLayoutRecommendationError = "";
        return aiLayoutRecommendations;
      } catch (error) {
        console.error("venue layout recommendation load failed:", error);
        aiLayoutRecommendations = [];
        aiLayoutRecommendationError = error.message || "추천 레이아웃 이미지를 불러오지 못했습니다.";
        return [];
      }
    }

    function rankLayoutRecommendations(rows, eventItem) {
      const hadSchedules = !!eventItem.schedule?.length;
      eventItem = window.BANQUET_ERP_AI_KNOWLEDGE_RULES?.calculationView(eventItem, "layout") || eventItem;
      if (hadSchedules && !eventItem.schedule?.length && Number(eventItem.guestCount) === 0) return [];
      const people = getRepresentativePeople(eventItem);
      const sourceText = normalizeSearchText([
        eventItem.eventName,
        eventItem.eventType,
        eventItem.venue,
        eventItem.layoutEqpText,
        eventItem.othersText,
        ...(eventItem.schedule || []).flatMap((item) => [item.content, item.venue]),
        ...(eventItem.items || []).map((item) => item.itemName),
      ].filter(Boolean).join(" "));
      const desiredLayoutType = inferLayoutType(sourceText);

      return (rows || [])
        .filter((row) => {
          const venue = row.venue_spaces?.space_name || row.venues?.venue_name;
          return !venue || !window.BANQUET_ERP_AI_KNOWLEDGE_RULES?.partitionSchedule({ schedule: [{ venue }] }, "layout").excluded.length;
        })
        .map((row) => {
          const file = Array.isArray(row.files) ? row.files[0] : row.files;
          const venueName = row.venues?.venue_name || "";
          const spaceName = row.venue_spaces?.space_name || "";
          const rowText = normalizeSearchText([
            venueName,
            spaceName,
            row.layout_type,
            row.table_type,
            row.layout_notes,
          ].filter(Boolean).join(" "));
          let score = 0;

          const minPeople = Number(row.min_people || 0);
          const maxPeople = Number(row.max_people || 0);
          if (people > 0 && minPeople > 0 && maxPeople > 0 && people >= minPeople && people <= maxPeople) score += 50;
          else if (people > 0 && minPeople > 0 && people >= minPeople && !maxPeople) score += 30;
          else if (!minPeople && !maxPeople) score += 12;

          if (desiredLayoutType && rowText.includes(desiredLayoutType)) score += 35;
          if (row.is_verified) score += 18;
          if (sourceText && rowText) {
            const venueHit = rowText.split(/\s+/).some((token) => token.length >= 2 && sourceText.includes(token));
            if (venueHit) score += 28;
          }

          return { ...row, file, score, venueName, spaceName };
        })
        .filter((row) => row.score > 0)
        .sort((a, b) => b.score - a.score);
    }

    function getRepresentativePeople(eventItem) {
      const values = [
        eventItem.guestCount,
        ...(eventItem.schedule || []).map((item) => item.people),
      ]
        .map((value) => Number(String(value ?? "").replace(/[^0-9.]/g, "")))
        .filter((value) => Number.isFinite(value) && value > 0);
      return values.length ? Math.max(...values) : 0;
    }

    function inferLayoutType(text) {
      const normalized = normalizeSearchText(text);
      if (/라운드|round/.test(normalized)) return "라운드";
      if (/뷔페|buffet/.test(normalized)) return "뷔페";
      if (/class|클래스|스쿨|세미나/.test(normalized)) return "세미나";
      if (/극장|theater|시어터/.test(normalized)) return "극장";
      return "";
    }

    function normalizeSearchText(value) {
      return cleanValue(value)
        .toLowerCase()
        .replace(/[ⅠI]\b/gi, "1")
        .replace(/[Ⅱ]/g, "2")
        .replace(/[Ⅲ]/g, "3")
        .replace(/\biii\b/gi, "3")
        .replace(/\bii\b/gi, "2")
        .replace(/\bi\b/gi, "1")
        .replace(/[,+/·ㆍ]/g, "+")
        .replace(/\s+/g, " ")
        .trim();
    }

    function parseAiAnalysisJson(value) {
      const text = cleanValue(value);
      if (!text) return null;
      try {
        return JSON.parse(text);
      } catch {
        const match = text.match(/\{[\s\S]*\}/);
        if (!match) return null;
        try {
          return JSON.parse(match[0]);
        } catch {
          return null;
        }
      }
    }

    /*
     * 왜 이 함수를 만들었는지:
     * - AI 자동 분석 상태를 저장 전 미리보기 화면 안의 카드 섹션으로 렌더링하기 위해 만들었다.
     *
     * 왜 여기 있어야 하는지:
     * - 분석 카드 UI는 AI 응답 구조를 가장 잘 아는 aiAssistant.js가 담당해야 한다.
     *
     * 실무 설계 이유:
     * - AI 응답 JSON 구조가 바뀌어도 미리보기 전체 렌더링 코드를 고치지 않고 이 섹션만 수정할 수 있다.
     */
    function createAiAnalysisSection() {
      const section = document.createElement("section");
      section.className = "ai-analysis-section";
      const header = document.createElement("div");
      header.className = "ai-analysis-header";
      header.innerHTML = '<div><h2>AI 자동 분석</h2><p>필요할 때만 이벤트오더와 자산관리 데이터를 분석합니다.</p></div>';
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "secondary-button";
      toggle.textContent = aiAnalysisLoading ? "분석 중" : aiAnalysis ? (aiAnalysisExpanded ? "접기" : "결과 보기") : aiAnalysisError ? (aiAnalysisExpanded ? "접기" : "오류 보기") : "분석하기";
      toggle.disabled = aiAnalysisLoading;
      toggle.addEventListener("click", () => {
        if (aiAnalysis || aiAnalysisError) {
          aiAnalysisExpanded = !aiAnalysisExpanded;
          callbacks.onAnalysisStateChange?.();
          return;
        }
        requestAiAnalysis(state.getPendingEvent?.());
      });
      header.append(toggle);
      section.append(header);

      if (!aiAnalysisExpanded && !aiAnalysisLoading) return section;

      if (aiAnalysisLoading) {
        const loading = document.createElement("div");
        loading.className = "status";
        loading.textContent = "AI가 인력, 주의사항, 음주류, 필요기물을 분석하는 중입니다.";
        section.append(loading);
        return section;
      }

      if (aiAnalysisError) {
        const error = document.createElement("div");
        error.className = "status error";
        error.textContent = aiAnalysisError;
        section.append(error);
        return section;
      }

      if (!aiAnalysis) {
        const empty = document.createElement("div");
        empty.className = "status";
        empty.textContent = "AI 분석 결과가 아직 없습니다.";
        section.append(empty);
        return section;
      }

      const grid = document.createElement("div");
      grid.className = "ai-analysis-grid";
      grid.append(
        createStaffAnalysisCard(aiAnalysis.staff || {}, aiAnalysis.representativePeople),
        createWarningsAnalysisCard(aiAnalysis.warnings || aiAnalysis.staff?.warnings || [], aiAnalysis.staff?.risk || aiAnalysis.risk),
        createBeverageAnalysisCard(aiAnalysis.beverages || {}),
        createRequiredItemsAnalysisCard(aiAnalysis.items || []),
        createLayoutRecommendationCard()
      );
      section.append(grid);

      if (!parseAiAnalysisJson(aiAnalysisRawText) && aiAnalysisRawText) {
        const fallback = document.createElement("div");
        fallback.className = "ai-analysis-fallback";
        fallback.textContent = aiAnalysisRawText;
        section.append(fallback);
      }
      return section;
    }

    function createStaffAnalysisCard(staff, representativePeople = null) {
      const card = createAnalysisCard("인력 추천");
      const recommended = document.createElement("div");
      recommended.className = "metric";
      recommended.textContent = `${staff.recommended ?? 0}명`;
      const detail = document.createElement("div");
      detail.className = "subtle";
      detail.textContent = `운영 ${staff.operation ?? 0}명 / 세팅 ${staff.setup ?? 0}명`;
      const basisRows = [];
      if (representativePeople) basisRows.push(`대표행사인원: ${Number(representativePeople).toLocaleString("ko-KR")}명 기준`);
      if (Array.isArray(staff.basis)) basisRows.push(...staff.basis);
      if (Array.isArray(staff.reasons)) basisRows.push(...staff.reasons);
      card.append(recommended, detail);
      if (basisRows.length) {
        const basisTitle = document.createElement("div");
        basisTitle.className = "subtle";
        basisTitle.textContent = "근거";
        card.append(basisTitle, createAnalysisList(basisRows.map((basis) => [basis, ""])));
      }
      return card;
    }

    function createLayoutRecommendationCard() {
      const card = createAnalysisCard("추천 레이아웃 이미지");
      if (aiLayoutRecommendationError) {
        const error = document.createElement("div");
        error.className = "subtle";
        error.textContent = aiLayoutRecommendationError;
        card.append(error);
        return card;
      }

      if (!aiLayoutRecommendations.length) {
        const empty = document.createElement("div");
        empty.className = "subtle";
        empty.textContent = "조건에 맞는 등록 레이아웃 이미지가 아직 없습니다.";
        card.append(empty);
        return card;
      }

      const list = document.createElement("div");
      list.className = "layout-recommendation-list";
      aiLayoutRecommendations.forEach((item) => {
        const link = document.createElement("a");
        link.className = "layout-recommendation-item";
        link.href = item.file?.public_url || "#";
        link.target = "_blank";
        link.rel = "noopener";
        if (!item.file?.public_url) link.removeAttribute("href");

        if (item.file?.public_url && (item.file?.mime_type || "").startsWith("image/")) {
          const image = document.createElement("img");
          image.src = item.file.public_url;
          image.alt = item.file.original_filename || "레이아웃 이미지";
          link.append(image);
        } else {
          const placeholder = document.createElement("span");
          placeholder.className = "layout-recommendation-file";
          placeholder.textContent = "파일";
          link.append(placeholder);
        }

        const body = document.createElement("span");
        body.className = "layout-recommendation-body";
        const title = document.createElement("strong");
        title.textContent = [
          item.venueName || item.spaceName || "장소 미지정",
          item.layout_type || "레이아웃",
        ].filter(Boolean).join(" / ");
        const meta = document.createElement("small");
        const peopleRange = [
          item.min_people == null ? "" : `${item.min_people}명`,
          item.max_people == null ? "" : `${item.max_people}명`,
        ].filter(Boolean).join("~");
        meta.textContent = [
          peopleRange,
          item.table_type,
          item.table_count == null ? "" : `${item.table_count}개`,
          item.is_verified ? "검증됨" : "검토 전",
        ].filter(Boolean).join(" · ");
        body.append(title, meta);
        link.append(body);
        list.append(link);
      });
      card.append(list);
      return card;
    }

    function createWarningsAnalysisCard(warnings, risk) {
      const card = createAnalysisCard("주의사항");
      const riskBadge = document.createElement("span");
      const riskValue = normalizeRiskValue(risk);
      riskBadge.className = `risk-badge risk-${riskValue}`;
      riskBadge.textContent = riskValue;
      card.append(riskBadge, createAnalysisList((warnings || []).map((warning) => [warning, ""])));
      return card;
    }

    function createBeverageAnalysisCard(beverages) {
      const card = createAnalysisCard("음주류 여유준비량");
      const hasAlcohol = beverages.hasAlcohol !== false && (
        Number(beverages.beerBoxes || 0) > 0 ||
        Number(beverages.sojuBoxes || 0) > 0 ||
        Number(beverages.colaBoxes || 0) > 0 ||
        Number(beverages.ciderBoxes || 0) > 0
      );
      if (!hasAlcohol) {
        const empty = document.createElement("div");
        empty.className = "subtle";
        empty.textContent = beverages.message || "음주류 준비 없음";
        card.append(empty);
        return card;
      }
      card.append(createAnalysisList([
        ["맥주", `${beverages.beerBoxes ?? 0}박스`],
        ["소주", `${beverages.sojuBoxes ?? 0}박스`],
        ["콜라", `${beverages.colaBoxes ?? 0}박스`],
        ["사이다", `${beverages.ciderBoxes ?? 0}박스`],
      ]));
      return card;
    }

    function createRequiredRecordsAnalysisCard(records) {
      const card = createAnalysisCard("필요기록");
      const normalizedRecords = Array.isArray(records) ? records : [];
      if (!normalizedRecords.length) {
        const empty = document.createElement("div");
        empty.className = "subtle";
        empty.textContent = "필요기록 없음";
        card.append(empty);
        return card;
      }
      card.append(createAnalysisList(normalizedRecords.map((record) => {
        const date = record.date || record.scheduleDate || "";
        const time = record.time || "";
        const people = Number(record.people || 0) > 0 ? `${Number(record.people).toLocaleString("ko-KR")}명` : "";
        const venue = record.venue || "";
        const content = record.content || "커피브레이크 있음";
        const detail = [date, time, people, venue].filter(Boolean).join(" / ");
        return [content, detail];
      })));
      return card;
    }

    function createRequiredItemsAnalysisCard(items) {
      const card = createAnalysisCard("필요기물");
      const normalizedItems = Array.isArray(items) ? items : [];
      if (!normalizedItems.length) {
        card.append(createAnalysisList([]));
        return card;
      }
      const list = document.createElement("ul");
      list.className = "ai-analysis-list";
      normalizedItems.forEach((item) => {
        const row = document.createElement("li");
        const name = document.createElement("span");
        const children = Array.isArray(item.children) ? item.children : [];
        if (children.length) row.className = "has-children";
        const basisText = item.basis || (Number(item.basePeople || 0) > 0 ? `${Number(item.basePeople).toLocaleString("ko-KR")}명 기준` : "");
        name.textContent = children.length
          ? `${item.name || item.itemName || "기물"}${basisText ? ` / ${basisText}` : ""}`
          : item.name || item.itemName || "기물";
        row.append(name);
        if (!children.length && cleanValue(item.qty ?? item.quantity ?? "")) {
          const qty = document.createElement("strong");
          qty.textContent = `${item.qty ?? item.quantity ?? ""}${item.basis ? ` / ${item.basis}` : ""}`;
          row.append(qty);
        }
        if (children.length) {
          const childList = document.createElement("ul");
          childList.className = "ai-analysis-child-list";
          children.forEach((child) => {
            const childRow = document.createElement("li");
            const childName = document.createElement("span");
            childName.textContent = child.name || child.itemName || "기물";
            const childQty = document.createElement("strong");
            const qtyValue = child.qty ?? child.quantity ?? "";
            const childBasis = child.basis ? ` / ${child.basis}` : "";
            childQty.textContent = cleanValue(qtyValue) ? `${qtyValue}개${childBasis}` : childBasis.replace(/^ \/ /, "");
            childRow.append(childName, childQty);
            childList.append(childRow);
          });
          row.append(childList);
        }
        list.append(row);
      });
      card.append(list);
      return card;
    }

    function createAnalysisCard(titleText) {
      const card = document.createElement("article");
      card.className = "ai-analysis-card";
      const title = document.createElement("h3");
      title.textContent = titleText;
      card.append(title);
      return card;
    }

    function createAnalysisList(rows) {
      const list = document.createElement("ul");
      list.className = "ai-analysis-list";
      const normalizedRows = (rows || []).filter(([label, value]) => cleanValue(label) || cleanValue(value));
      if (!normalizedRows.length) {
        const item = document.createElement("li");
        item.textContent = "확인할 항목이 없습니다.";
        list.append(item);
        return list;
      }
      normalizedRows.forEach(([label, value]) => {
        const item = document.createElement("li");
        const name = document.createElement("span");
        name.textContent = label;
        item.append(name);
        if (cleanValue(value)) {
          const qty = document.createElement("strong");
          qty.textContent = value;
          item.append(qty);
        }
        list.append(item);
      });
      return list;
    }

    function normalizeRiskValue(value) {
      const risk = cleanValue(value).toLowerCase();
      return ["low", "medium", "high"].includes(risk) ? risk : "medium";
    }

    async function loadCurrentInterview(options = {}) {
      if (!interviewPanel || !supabaseRequest) return;
      const preserveMessage = Boolean(options.preserveMessage);
      interviewLoading = true;
      renderInterviewPanel();
      try {
        const rows = await supabaseRequest("ai_interviews?select=*&status=in.(pending,answered,confirmed,skipped)&order=created_at.asc&limit=1000");
        const allRows = Array.isArray(rows) ? rows : [];
        const historicalRows = allRows.filter((row) => row.status !== "pending");
        const uniquePendingRows = filterDuplicatePendingInterviews(
          allRows.filter((row) => row.status === "pending"),
          historicalRows
        );
        pendingInterviewCount = uniquePendingRows.length;
        currentInterview = sortPendingInterviews(uniquePendingRows).find((row) => !deferredInterviewIds.has(row.id)) || null;
        interviewAnalysis = null;
        interviewError = "";
        if (!preserveMessage) interviewSuccess = "";
        interviewEditingAnswer = false;
        interviewEditingKnowledge = false;
        isSavingKnowledge = false;
        followUpRegistered = false;
      } catch (error) {
        console.error("ai_interviews load failed:", error);
        interviewError = error.message || "인터뷰 질문을 불러오지 못했습니다.";
      } finally {
        interviewLoading = false;
        callbacks.onPendingQuestionsChange?.();
        renderInterviewPanel();
      }
    }

    function renderInterviewPanel() {
      const targetPanel = aiInterviewModePanel || interviewPanel;
      if (!targetPanel) return;
      targetPanel.innerHTML = "";
      const header = document.createElement("div");
      header.className = "ai-interview-header";
      header.innerHTML = "<strong>AI 학습 인터뷰</strong><span>운영 지식을 확인 후 공식 지식으로 저장합니다.</span>";
      targetPanel.append(header);
      if (interviewSuccess) {
        targetPanel.append(createInterviewStatus(interviewSuccess, "success"));
      }

      if (interviewLoading) {
        targetPanel.append(createInterviewStatus("인터뷰 질문을 불러오는 중입니다."));
        return;
      }

      if (pendingInterviewCount > 0) {
        targetPanel.append(createInterviewStatus(`대기 중인 AI 학습 질문 ${pendingInterviewCount}건이 있습니다.`, "warn"));
      }

      const pendingReviewCount = getPendingPostReviewCountHint();
      if (pendingReviewCount > 0) {
        targetPanel.append(createInterviewStatus(`작성하지 않은 행사 회고가 ${pendingReviewCount}건 있습니다.`, "warn"));
      }

      if (interviewError && !currentInterview) {
        targetPanel.append(createInterviewStatus(interviewError, "error"));
        const retry = createInterviewButton("다시 불러오기", "secondary-button", loadCurrentInterview);
        targetPanel.append(retry);
        return;
      }

      if (!currentInterview) {
        targetPanel.append(createInterviewStatus("대기 중인 학습 질문이 없습니다."));
        const generateWrap = document.createElement("div");
        generateWrap.className = "ai-question-generator";
        const intro = document.createElement("p");
        intro.textContent = "공식 지식을 바탕으로 다음 학습 질문 후보를 만들 수 있습니다.";
        const generateButton = createInterviewButton(
          interviewQuestionLoading ? "질문 생성 중..." : "새 질문 생성",
          "primary-button",
          generateInterviewQuestionCandidates
        );
        generateButton.disabled = interviewQuestionLoading;
        generateWrap.append(intro, generateButton);
        if (interviewQuestionError) {
          generateWrap.append(createInterviewStatus(interviewQuestionError, "error"));
        }
        if (interviewQuestionCandidates.length) {
          generateWrap.append(createInterviewQuestionCandidateList());
        }
        targetPanel.append(generateWrap);
        return;
      }

      const questionCard = document.createElement("article");
      questionCard.className = "ai-interview-question-card";
      const category = cleanValue(currentInterview.category);
      const reason = cleanValue(currentInterview.question_reason);
      const badges = getInterviewBadges(currentInterview).map((badge) => `<span>${escapeHtml(badge)}</span>`).join("");
      questionCard.innerHTML = `
        <div class="ai-interview-meta">${category || "미분류"}</div>
        ${badges ? `<div class="ai-interview-badges">${badges}</div>` : ""}
        <h3>${escapeHtml(currentInterview.question || "질문 내용이 없습니다.")}</h3>
        ${reason ? `<p>${escapeHtml(reason)}</p>` : ""}
      `;
      targetPanel.append(questionCard);

      if (!interviewAnalysis || interviewEditingAnswer) {
        targetPanel.append(createInterviewAnswerForm());
      }

      if (interviewError && currentInterview) {
        const errorWrap = document.createElement("div");
        errorWrap.className = "ai-interview-error-wrap";
        errorWrap.append(createInterviewStatus(interviewError, "error"));
        errorWrap.append(createInterviewButton("다시 분석", "secondary-button", () => analyzeInterviewAnswer(currentInterview.answer || "")));
        targetPanel.append(errorWrap);
      }

      if (interviewAnalysis && !interviewEditingAnswer) {
        targetPanel.append(createInterviewConfirmationCard());
      }
    }

    function renderDirectTeachPanel() {
      const panel = aiDirectTeachModePanel;
      if (!panel) return;
      panel.innerHTML = "";

      const header = document.createElement("div");
      header.className = "ai-interview-header";
      header.innerHTML = "<strong>직접 가르치기</strong><span>호텔 운영 노하우를 자연어로 설명하면 AI가 구조화해서 공식 지식 후보로 정리합니다.</span>";
      panel.append(header);

      if (directTeachSuccess) panel.append(createInterviewStatus(directTeachSuccess, "success"));
      if (directTeachError) panel.append(createInterviewStatus(directTeachError, "error"));
      if (directTeachLoading) {
        panel.append(createInterviewStatus("AI가 설명을 읽고 운영 지식으로 정리하는 중입니다."));
      }

      if (!directTeachAnalysis) {
        panel.append(createDirectTeachForm());
        return;
      }

      panel.append(createDirectTeachConfirmationCard());
    }

    function createDirectTeachForm() {
      const form = document.createElement("form");
      form.className = "ai-direct-teach-form ai-interview-answer-form";

      const guide = document.createElement("div");
      guide.className = "ai-direct-teach-guide";
      guide.innerHTML = `
        <strong>예시</strong>
        <p>부라노1은 세미나 기준 3열 8줄까지 가능하고, 다과가 있으면 3열 7줄이 적당합니다.</p>
      `;

      const textarea = document.createElement("textarea");
      textarea.rows = 8;
      textarea.placeholder = "알려주고 싶은 운영 노하우를 자유롭게 입력해주세요.";
      textarea.value = directTeachAnswer;
      textarea.addEventListener("input", () => {
        directTeachAnswer = textarea.value;
      });

      const actions = document.createElement("div");
      actions.className = "ai-interview-actions";
      const submit = createInterviewButton(directTeachLoading ? "분석 중..." : "AI에게 가르치기", "primary-button", () => {});
      submit.type = "submit";
      submit.disabled = directTeachLoading || directTeachSaving;
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        await submitDirectTeaching(textarea.value);
      });
      actions.append(submit);
      form.append(guide, textarea, actions);
      return form;
    }

    async function submitDirectTeaching(rawAnswer) {
      const answer = cleanValue(rawAnswer);
      if (!answer) {
        directTeachError = "가르칠 내용을 입력해주세요.";
        renderDirectTeachPanel();
        return;
      }
      directTeachLoading = true;
      directTeachError = "";
      directTeachSuccess = "";
      directTeachAnalysis = null;
      directTeachAnswer = answer;
      renderDirectTeachPanel();
      try {
        const guidance = window.BANQUET_ERP_LAYOUT_GUIDANCE;
        if (guidance?.matches(answer, layoutGuidanceContext)) {
          const result = guidance.answer(answer, await loadLayoutGuidanceData(), layoutGuidanceContext);
          if (result.intent === "SETUP_RULE_TEACH") {
            pendingSetupRuleTeach = result.parsed;
            directTeachAnalysis = { summary: `세팅 생성 후보 ${result.candidates.length}개`, knowledge: [] };
            return;
          }
          if (result.intent === "LAYOUT_TEACH") {
            pendingSetupManualTeach = result.parsed;
            directTeachAnalysis = { summary: guidance.formatManual(result.parsed), knowledge: [] };
            return;
          }
        }
        const now = new Date().toISOString();
        const rows = await supabaseRequest("ai_interviews", {
          method: "POST",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({
            category: "direct_teaching",
            question: "직접 가르치기",
            question_reason: "사용자가 직접 입력한 호텔 운영 노하우",
            answer,
            status: "answered",
            answered_at: now,
            created_at: now,
          }),
        });
        directTeachInterview = rows?.[0] || {
          id: "",
          category: "direct_teaching",
          question: "직접 가르치기",
          question_reason: "사용자가 직접 입력한 호텔 운영 노하우",
          answer,
          status: "answered",
        };
        directTeachAnalysis = await requestKnowledgeAnalysisForInterview(directTeachInterview, answer);
      } catch (error) {
        console.error("direct teaching analysis failed:", error);
        directTeachError = error.message || "직접 가르치기 분석에 실패했습니다.";
      } finally {
        directTeachLoading = false;
        renderDirectTeachPanel();
        scrollDirectTeachResultToTop();
      }
    }

    function createDirectTeachConfirmationCard() {
      if (pendingSetupRuleTeach) return createSetupRuleTeachConfirmationCard();
      if (pendingSetupManualTeach) return createSetupManualTeachConfirmationCard();
      const card = document.createElement("article");
      card.className = "ai-knowledge-confirm-card ai-direct-teach-result";
      const title = document.createElement("div");
      title.className = "ai-knowledge-confirm-title";
      title.innerHTML = "<h3>AI가 아래와 같이 이해했습니다.</h3><p>내용이 정확한지 확인해 주세요.</p>";
      card.append(title);

      const guide = document.createElement("section");
      guide.className = "ai-direct-teach-section";
      guide.innerHTML = `
        <strong>직접 가르치기 안내</strong>
        <p>원문은 그대로 보존하고, 아래 구조화 결과만 공식 지식 후보로 저장합니다. 운영 DB 반영은 자동으로 하지 않습니다.</p>
      `;
      card.append(guide);

      const original = document.createElement("div");
      original.className = "ai-knowledge-summary ai-direct-teach-section";
      original.innerHTML = `<strong>원문</strong><p>${escapeHtml(directTeachAnswer || directTeachInterview?.answer || "")}</p>`;
      card.append(original);

      const summary = document.createElement("div");
      summary.className = "ai-knowledge-summary ai-direct-teach-section";
      summary.innerHTML = `<strong>요약</strong><p>${escapeHtml(directTeachAnalysis.summary || "요약 내용이 없습니다.")}</p>`;
      card.append(summary);

      const knowledgeCount = document.createElement("div");
      knowledgeCount.className = "ai-direct-teach-count";
      knowledgeCount.innerHTML = `<strong>추출된 지식</strong><span>${getDirectTeachKnowledgeItems().length.toLocaleString("ko-KR")}개</span>`;
      card.append(knowledgeCount);

      const knowledgeList = document.createElement("div");
      knowledgeList.className = "ai-knowledge-list";
      getDirectTeachKnowledgeItems().forEach((item, index) => {
        knowledgeList.append(directTeachEditingKnowledge ? createKnowledgeEditRow(item, index, getDirectTeachKnowledgeItems) : createKnowledgeViewRow(item));
      });
      if (!getDirectTeachKnowledgeItems().length) {
        knowledgeList.append(createInterviewStatus("공식 지식으로 저장할 후보가 없습니다.", "warn"));
      }
      card.append(knowledgeList);

      if (cleanValue(directTeachAnalysis.follow_up_question)) {
        const followUp = document.createElement("div");
        followUp.className = "ai-follow-up-question ai-direct-teach-section";
        followUp.innerHTML = `<strong>AI 재질문</strong><p>${escapeHtml(directTeachAnalysis.follow_up_question)}</p>`;
        card.append(followUp);
      }

      const review = document.createElement("div");
      review.className = "ai-direct-teach-section";
      review.innerHTML = "<strong>검토 및 수정</strong><p>틀린 항목이 있으면 내용 수정을 눌러 category, subject, predicate, value, 설명을 고친 뒤 저장해주세요.</p>";
      card.append(review);

      const actions = document.createElement("div");
      actions.className = "ai-interview-actions sticky-actions";
      actions.append(
        createInterviewButton("다시 작성", "secondary-button", () => {
          if (directTeachSaving) return;
          directTeachAnalysis = null;
          directTeachError = "";
          renderDirectTeachPanel();
        }),
        createInterviewButton(directTeachEditingKnowledge ? "수정 완료" : "내용 수정", "secondary-button", () => {
          if (directTeachSaving) return;
          directTeachEditingKnowledge = !directTeachEditingKnowledge;
          renderDirectTeachPanel();
        })
      );
      if (cleanValue(directTeachAnalysis.follow_up_question)) {
        actions.append(createInterviewButton("추가 답변하기", "secondary-button", () => {
          if (directTeachSaving) return;
          directTeachAnswer = `${directTeachAnswer}\n\n추가 질문: ${directTeachAnalysis.follow_up_question}\n답변: `;
          directTeachAnalysis = null;
          directTeachError = "";
          renderDirectTeachPanel();
        }));
      }
      const confirm = createInterviewButton(directTeachSaving ? "저장 중..." : "맞습니다", "primary-button", confirmDirectTeachKnowledge);
      confirm.disabled = directTeachSaving;
      actions.append(confirm);
      card.append(actions);
      return card;
    }

    function createSetupManualTeachConfirmationCard() {
      const parsed = pendingSetupManualTeach;
      const card = document.createElement("article");
      card.className = "ai-knowledge-confirm-card ai-direct-teach-result";
      const venue = window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(parsed.venue) || parsed.venue;
      const layout = window.BANQUET_ERP_LAYOUT_GUIDANCE?.layoutTypeLabel?.(parsed.layoutType) || parsed.layoutType;
      card.innerHTML = `<div class="ai-knowledge-confirm-title"><h3>세팅 기준을 확인해 주세요.</h3><p>저장 전에는 AI 답변 기준으로 사용하지 않습니다.</p></div><div class="ai-knowledge-list"><div class="ai-knowledge-row"><strong>행사장</strong><p>${escapeHtml(venue)}</p></div><div class="ai-knowledge-row"><strong>레이아웃 유형</strong><p>${escapeHtml(layout)}</p></div><div class="ai-knowledge-row"><strong>열 / 줄</strong><p>${parsed.columns || "-"}열 / ${parsed.rows || "-"}줄</p></div><div class="ai-knowledge-row"><strong>추가 테이블</strong><p>${parsed.extraTables || 0}T</p></div><div class="ai-knowledge-row"><strong>총 테이블</strong><p>${parsed.tableCount || "-"}T</p></div><div class="ai-knowledge-row"><strong>테이블당 좌석</strong><p>${parsed.seatsPerTable || "-"}석</p></div><div class="ai-knowledge-row"><strong>총 좌석</strong><p>${parsed.totalSeats || "-"}석</p></div><div class="ai-knowledge-row"><strong>설명</strong><p>${escapeHtml(directTeachAnswer)}</p></div></div>`;
      if (parsed.warnings?.length) card.append(createInterviewStatus(parsed.warnings.join(" "), "warn"));
      const actions = document.createElement("div"); actions.className = "ai-interview-actions sticky-actions";
      actions.append(createInterviewButton("취소", "secondary-button", () => { pendingSetupManualTeach = null; directTeachAnalysis = null; directTeachError = ""; renderDirectTeachPanel(); }), createInterviewButton("수정", "secondary-button", () => { pendingSetupManualTeach = null; directTeachAnalysis = null; renderDirectTeachPanel(); }), createInterviewButton(directTeachSaving ? "저장 중..." : "저장", "primary-button", confirmDirectTeachKnowledge));
      card.append(actions); return card;
    }

    function createSetupRuleTeachConfirmationCard() {
      const parsed = pendingSetupRuleTeach; const guidance = window.BANQUET_ERP_LAYOUT_GUIDANCE; const candidates = guidance?.generateSetupCandidates?.(parsed) || [];
      const card = document.createElement("article"); card.className = "ai-knowledge-confirm-card ai-direct-teach-result";
      const venue = window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(parsed.venue) || parsed.venue; const layout = guidance?.layoutTypeLabel?.(parsed.layoutType) || parsed.layoutType;
      card.innerHTML = `<div class="ai-knowledge-confirm-title"><h3>세팅 생성 규칙을 확인해 주세요.</h3><p>저장 전 계산 후보는 답변 기준으로 사용하지 않습니다.</p></div><div class="ai-knowledge-list"><div class="ai-knowledge-row"><strong>행사장 / 유형</strong><p>${escapeHtml(venue)} · ${escapeHtml(layout)}</p></div><div class="ai-knowledge-row"><strong>열</strong><p>${parsed.columns}</p></div><div class="ai-knowledge-row"><strong>가능 줄</strong><p>${parsed.allowedRows.join(" / ")}</p></div><div class="ai-knowledge-row"><strong>고정 추가 테이블</strong><p>${parsed.extraTables || 0}T</p></div><div class="ai-knowledge-row"><strong>테이블당 좌석</strong><p>${parsed.allowedSeatsPerTable.join(" / ")}</p></div><div class="ai-knowledge-row"><strong>자동 계산 후보</strong><p>${candidates.map((c) => `${c.tableCount}T → ${c.capacity}석`).join(" · ")}</p></div></div>`;
      const actions = document.createElement("div"); actions.className = "ai-interview-actions sticky-actions";
      actions.append(createInterviewButton("취소", "secondary-button", () => { pendingSetupRuleTeach = null; directTeachAnalysis = null; renderDirectTeachPanel(); }), createInterviewButton("수정", "secondary-button", () => { pendingSetupRuleTeach = null; directTeachAnalysis = null; renderDirectTeachPanel(); }), createInterviewButton(directTeachSaving ? "저장 중..." : "규칙 저장", "primary-button", confirmDirectTeachKnowledge));
      card.append(actions); return card;
    }

    function scrollDirectTeachResultToTop() {
      requestAnimationFrame(() => {
        const scrollHost = aiDirectTeachModePanel?.closest(".ai-main-scroll") || aiDirectTeachModePanel;
        if (scrollHost) scrollHost.scrollTop = 0;
      });
    }

    function getDirectTeachKnowledgeItems() {
      if (!directTeachAnalysis) return [];
      if (!Array.isArray(directTeachAnalysis.knowledge)) directTeachAnalysis.knowledge = [];
      return directTeachAnalysis.knowledge;
    }

    async function confirmDirectTeachKnowledge() {
      if (directTeachSaving) return;
      if (pendingSetupRuleTeach) {
        directTeachSaving = true; directTeachError = ""; renderDirectTeachPanel();
        try { const verified = await persistConfirmedSetupRule(pendingSetupRuleTeach, directTeachAnswer); const venue = window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(verified.rule.venue) || verified.rule.venue; directTeachSuccess = `${venue} ${window.BANQUET_ERP_LAYOUT_GUIDANCE?.layoutTypeLabel?.(verified.rule.layoutType)} 세팅 생성 규칙으로 저장했습니다. 후보 ${verified.candidates.length}개 · ${verified.candidates[0]?.capacity}~${verified.candidates.at(-1)?.capacity}석`; pendingSetupRuleTeach = null; directTeachAnswer = ""; directTeachAnalysis = null; }
        catch (error) { console.error("setup rule direct teaching confirm failed", error); directTeachError = error.message || "세팅 규칙 저장에 실패했습니다."; }
        finally { directTeachSaving = false; renderDirectTeachPanel(); }
        return;
      }
      if (pendingSetupManualTeach) {
        directTeachSaving = true; directTeachError = ""; renderDirectTeachPanel();
        try {
          const verified = await persistConfirmedSetupManual(pendingSetupManualTeach, directTeachAnswer);
          const venue = window.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(verified.venue) || verified.venue;
          const layout = window.BANQUET_ERP_LAYOUT_GUIDANCE?.layoutTypeLabel?.(verified.layoutType) || verified.layoutType;
          directTeachSuccess = `${venue} ${layout} 세팅 기준으로 저장했습니다.\n${window.BANQUET_ERP_LAYOUT_GUIDANCE?.formatManual?.(verified)}`;
          pendingSetupManualTeach = null; directTeachAnswer = ""; directTeachAnalysis = null;
        } catch (error) { console.error("setup manual direct teaching confirm failed", error); directTeachError = error.message || "세팅 기준 저장에 실패했습니다."; }
        finally { directTeachSaving = false; renderDirectTeachPanel(); }
        return;
      }
      const knowledge = getDirectTeachKnowledgeItems().filter((item) => cleanValue(item.subject) && cleanValue(item.predicate));
      if (!directTeachInterview?.id || !knowledge.length) {
        directTeachError = "저장할 지식 후보가 없습니다.";
        renderDirectTeachPanel();
        return;
      }
      directTeachSaving = true;
      directTeachError = "";
      renderDirectTeachPanel();
      const now = new Date().toISOString();
      try {
        const existingKeys = await fetchExistingKnowledgeKeys(directTeachInterview.id);
        const rowsToInsert = knowledge
          .filter((item) => !existingKeys.has(buildKnowledgeDuplicateKey(item)))
          .map((item) => buildKnowledgeInsertRow(item, {
            category: "direct_teaching",
            interviewId: directTeachInterview.id,
            entityType: directTeachInterview.entity_type,
            entityId: directTeachInterview.entity_id,
            originalAnswer: directTeachAnswer || directTeachInterview.answer || "",
            approvedAt: now,
          }));
        if (rowsToInsert.length) {
          const insertedKnowledge = await supabaseRequest("ai_knowledge", {
            method: "POST",
            headers: { "Content-Type": "application/json", Prefer: "return=representation" },
            body: JSON.stringify(rowsToInsert),
          });
          if (!Array.isArray(insertedKnowledge) || insertedKnowledge.length !== rowsToInsert.length) {
            throw new Error("ai_knowledge 저장 결과를 확인하지 못했습니다.");
          }
        }
        await supabaseRequest(`ai_interviews?id=eq.${encodeURIComponent(directTeachInterview.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({ status: "confirmed", updated_at: now }),
        });
        directTeachSuccess = "승인한 지식이 ai_knowledge에 저장되었습니다.";
        await window.BANQUET_ERP_AI_KNOWLEDGE_RULES?.load({ force: true });
        directTeachAnswer = "";
        directTeachInterview = null;
        directTeachAnalysis = null;
        directTeachEditingKnowledge = false;
        loadAiReferenceStats();
      } catch (error) {
        console.error("direct teaching knowledge confirm failed:", error);
        directTeachError = error.message || "공식 지식 저장에 실패했습니다.";
      } finally {
        directTeachSaving = false;
        renderDirectTeachPanel();
      }
    }

    function createInterviewAnswerForm() {
      const form = document.createElement("form");
      form.className = "ai-interview-answer-form";
      const textarea = document.createElement("textarea");
      textarea.rows = 4;
      textarea.placeholder = "질문에 자유롭게 답변해주세요.";
      textarea.value = interviewAnalysis?.originalAnswer || currentInterview?.answer || "";
      const actions = document.createElement("div");
      actions.className = "ai-interview-actions";
      const saveButton = document.createElement("button");
      saveButton.type = "submit";
      saveButton.className = "primary-button";
      saveButton.textContent = isReviewSaving ? "저장 중..." : isPostEventReviewInterview(currentInterview) ? "짧게 기록" : "답변 저장";
      saveButton.disabled = isReviewSaving;
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        await saveInterviewAnswer(textarea.value);
      });
      actions.append(saveButton);
      if (isPostEventReviewInterview(currentInterview)) {
        const noIssueButton = createInterviewButton(
          isReviewSaving ? "저장 중..." : "특이사항 없음",
          "secondary-button",
          () => saveInterviewAnswer("특이사항 없음")
        );
        noIssueButton.disabled = isReviewSaving;
        const laterButton = createInterviewButton("나중에", "secondary-button", () => {
          if (currentInterview?.id) deferredInterviewIds.add(currentInterview.id);
          currentInterview = null;
          interviewAnalysis = null;
          loadCurrentInterview({ preserveMessage: true });
        });
        laterButton.disabled = isReviewSaving;
        const reviewEvent = (state.getEvents?.() || []).find((event) => String(event.id) === String(currentInterview?.entity_id));
        const originalButton = createInterviewButton("원본 보기", "secondary-button", () => { if (reviewEvent?.storagePath) window.openStoredExcel?.(reviewEvent.storagePath, { eventOrderId: reviewEvent.id, originalFilename: reviewEvent.originalFilename || "" }); else window.alert("등록된 원본 파일이 없습니다."); });
        actions.append(noIssueButton, laterButton, originalButton);
      } else {
        const skipButton = createInterviewButton(
          isReviewSaving ? "처리 중..." : "건너뛰기",
          "secondary-button",
          skipCurrentInterview
        );
        skipButton.disabled = isReviewSaving;
        actions.append(skipButton);
      }
      form.append(textarea, actions);
      return form;
    }

    function createInterviewConfirmationCard() {
      if (interviewAnalysis?.postEventReview) {
        const card = document.createElement("article"); card.className = "ai-knowledge-confirm-card";
        card.innerHTML = `<div class="ai-knowledge-confirm-title"><h3>운영 회고</h3><p>입력한 내용에서 확인된 항목만 정리했습니다.</p></div><div class="ai-knowledge-list">${interviewAnalysis.structuredItems.map((item) => `<div class="ai-knowledge-row"><strong>${escapeHtml(item.category)}</strong><p>${escapeHtml(item.summary)}</p></div>`).join("") || '<div class="status warn">구조화할 항목이 없습니다.</div>'}</div>`;
        const actions = document.createElement("div"); actions.className = "ai-interview-actions sticky-actions";
        actions.append(createInterviewButton("취소", "secondary-button", () => { interviewAnalysis = null; renderInterviewPanel(); }), createInterviewButton("수정", "secondary-button", () => { interviewEditingAnswer = true; renderInterviewPanel(); }), createInterviewButton(isReviewSaving ? "저장 중..." : "저장", "primary-button", () => savePostEventReviewAnswer(interviewAnalysis.originalAnswer, interviewAnalysis.structuredItems)));
        card.append(actions); return card;
      }
      const card = document.createElement("article");
      card.className = "ai-knowledge-confirm-card";
      const title = document.createElement("div");
      title.className = "ai-knowledge-confirm-title";
      title.innerHTML = "<h3>AI가 아래와 같이 이해했습니다.</h3><p>내용이 정확한지 확인해 주세요.</p>";
      card.append(title);

      const summary = document.createElement("div");
      summary.className = "ai-knowledge-summary";
      summary.innerHTML = `<strong>요약</strong><p>${escapeHtml(interviewAnalysis.summary || "요약 내용이 없습니다.")}</p>`;
      card.append(summary);

      const knowledgeList = document.createElement("div");
      knowledgeList.className = "ai-knowledge-list";
      getInterviewKnowledgeItems().forEach((item, index) => {
        knowledgeList.append(interviewEditingKnowledge ? createKnowledgeEditRow(item, index, getInterviewKnowledgeItems) : createKnowledgeViewRow(item));
      });
      if (!getInterviewKnowledgeItems().length) {
        knowledgeList.append(createInterviewStatus("공식 지식으로 저장할 후보가 없습니다.", "warn"));
      }
      card.append(knowledgeList);

      if (cleanValue(interviewAnalysis.follow_up_question)) {
        const followUp = document.createElement("div");
        followUp.className = "ai-follow-up-question";
        followUp.innerHTML = `<strong>추가 확인 질문</strong><p>${escapeHtml(interviewAnalysis.follow_up_question)}</p>`;
        card.append(followUp);
      }

      const actions = document.createElement("div");
      actions.className = "ai-interview-actions sticky-actions";
      const confirmButton = createInterviewButton(
        isSavingKnowledge ? "저장 중..." : "맞습니다",
        "primary-button",
        confirmInterviewKnowledge
      );
      confirmButton.disabled = isSavingKnowledge;
      actions.append(
        createInterviewButton("다시 작성", "secondary-button", () => {
          if (isSavingKnowledge) return;
          interviewEditingAnswer = true;
          interviewError = "";
          renderInterviewPanel();
        }),
        createInterviewButton(interviewEditingKnowledge ? "수정 완료" : "내용 수정", "secondary-button", () => {
          if (isSavingKnowledge) return;
          interviewEditingKnowledge = !interviewEditingKnowledge;
          renderInterviewPanel();
        }),
        confirmButton
      );
      card.append(actions);

      if (currentInterview?.status === "confirmed" && cleanValue(interviewAnalysis.follow_up_question)) {
        const followActions = document.createElement("div");
        followActions.className = "ai-interview-actions";
        const button = createInterviewButton(
          followUpRegistered ? "다음 질문 등록 완료" : "다음 질문으로 등록",
          "secondary-button",
          registerFollowUpQuestion
        );
        button.disabled = followUpRegistered;
        followActions.append(button);
        card.append(followActions);
      }
      return card;
    }

    function createKnowledgeViewRow(item) {
      const row = document.createElement("article");
      const confidence = Number(item.confidence);
      row.className = "ai-knowledge-row";
      row.innerHTML = `
        <div class="ai-knowledge-row-header">
          <strong>${escapeHtml(item.subject || "대상 미정")}</strong>
          <span>검토 전</span>
        </div>
        <p class="ai-knowledge-main">${escapeHtml(item.natural_language || item.explanation || item.value || item.object || item.object_value || "설명 내용이 없습니다.")}</p>
        <dl>
          <div><dt>분류</dt><dd>${escapeHtml(item.category || currentInterview?.category || "")}</dd></div>
          <div><dt>관계</dt><dd>${escapeHtml(item.predicate || "")}</dd></div>
          <div><dt>대상</dt><dd>${escapeHtml(item.object ?? item.object_value ?? "")}</dd></div>
          <div><dt>값</dt><dd>${escapeHtml(item.value ?? item.object_value ?? "")}</dd></div>
          <div><dt>신뢰도</dt><dd>${Number.isFinite(confidence) ? `${Math.round(confidence * 100)}%` : "0%"}</dd></div>
        </dl>
        ${cleanValue(item.reason) ? `<p class="subtle">${escapeHtml(item.reason)}</p>` : ""}
      `;
      return row;
    }

    function createKnowledgeEditRow(item, index, getItems = getInterviewKnowledgeItems) {
      const row = document.createElement("article");
      row.className = "ai-knowledge-row edit-mode";
      [
        ["category", "category"],
        ["subject", "subject"],
        ["predicate", "predicate"],
        ["object", "object"],
        ["value", "value"],
        ["natural_language", "natural_language"],
        ["object_value", "object_value"],
        ["explanation", "explanation"],
        ["reason", "reason"],
      ].forEach(([key, label]) => {
        const field = document.createElement("label");
        field.textContent = label;
        const input = key === "natural_language" || key === "explanation" || key === "reason" ? document.createElement("textarea") : document.createElement("input");
        input.value = item[key] ?? "";
        input.addEventListener("input", () => {
          getItems()[index][key] = input.value;
        });
        field.append(input);
        row.append(field);
      });
      return row;
    }
    async function saveInterviewAnswer(rawAnswer) {
      const answer = cleanValue(rawAnswer);
      if (!currentInterview?.id || !answer) {
        interviewError = "답변을 입력해주세요.";
        renderInterviewPanel();
        return;
      }
      if (isPostEventReviewInterview(currentInterview)) {
        if (answer === "특이사항 없음") await savePostEventReviewAnswer(answer, []);
        else { const structuredItems = window.BANQUET_ERP_OPERATIONS_AUTOPILOT?.structurePostEventReview?.(answer) || []; interviewAnalysis = { postEventReview: true, originalAnswer: answer, summary: answer, structuredItems }; interviewEditingAnswer = false; renderInterviewPanel(); }
        return;
      }
      interviewLoading = true;
      interviewError = "";
      renderInterviewPanel();
      try {
        const rows = await supabaseRequest(`ai_interviews?id=eq.${encodeURIComponent(currentInterview.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({
            answer,
            status: "answered",
            answered_at: new Date().toISOString(),
          }),
        });
        currentInterview = rows?.[0] || { ...currentInterview, answer, status: "answered" };
        interviewEditingAnswer = false;
        await analyzeInterviewAnswer(answer);
      } catch (error) {
        console.error("ai_interviews answer save failed:", error);
        interviewError = error.message || "인터뷰 답변 저장에 실패했습니다.";
      } finally {
        interviewLoading = false;
        renderInterviewPanel();
      }
    }

    async function skipCurrentInterview() {
      if (isReviewSaving || !currentInterview?.id || isPostEventReviewInterview(currentInterview)) return;
      const skippedInterviewId = currentInterview.id;
      isReviewSaving = true;
      interviewError = "";
      interviewSuccess = "";
      renderInterviewPanel();
      const now = new Date().toISOString();
      try {
        await supabaseRequest(`ai_interviews?id=eq.${encodeURIComponent(skippedInterviewId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({
            // ai_interviews.status에는 저장소 기준 CHECK 제약이 없으므로 의미를 명시한다.
            status: "skipped",
            answer: "[건너뛰기] 이 질문은 다시 묻지 않음",
            answered_at: now,
            updated_at: now,
          }),
        });
        deferredInterviewIds.delete(skippedInterviewId);
        currentInterview = null;
        interviewAnalysis = null;
        interviewSuccess = "질문을 건너뛰었습니다. 같은 질문은 다시 제안하지 않습니다.";
        await loadCurrentInterview({ preserveMessage: true });
      } catch (error) {
        console.error("ai_interviews skip failed:", error);
        interviewError = error.message || "질문을 건너뛰지 못했습니다.";
      } finally {
        isReviewSaving = false;
        renderInterviewPanel();
      }
    }

    async function savePostEventReviewAnswer(answer, structuredItems = []) {
      if (isReviewSaving) return;
      if (!currentInterview?.id || !currentInterview.entity_id) {
        interviewError = "행사 회고를 연결할 행사 정보를 찾지 못했습니다.";
        renderInterviewPanel();
        return;
      }
      isReviewSaving = true;
      interviewError = "";
      renderInterviewPanel();
      const now = new Date().toISOString();
      try {
        const reviewEvent = (state.getEvents?.() || []).find((event) => String(event.id) === String(currentInterview.entity_id));
        const content = window.BANQUET_ERP_OPERATIONS_AUTOPILOT?.serializePostEventReview?.({ event: reviewEvent || { id: currentInterview.entity_id }, answer, structuredItems }) || answer;
        await supabaseRequest("event_notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            event_order_id: currentInterview.entity_id,
            note_type: "post_event_review",
            content,
            created_at: now,
          }),
        });
        await supabaseRequest(`ai_interviews?id=eq.${encodeURIComponent(currentInterview.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({
            answer,
            status: "confirmed",
            answered_at: now,
            updated_at: now,
          }),
        });
        interviewSuccess = "행사 회고가 저장되었습니다. 원문과 구조화 항목을 같은 행사 기록에 보관했습니다.";
        currentInterview = null;
        interviewAnalysis = null;
        await loadCurrentInterview({ preserveMessage: true });
      } catch (error) {
        console.error("post event review save failed:", error);
        interviewError = "행사 메모 저장에 실패했습니다. 다시 시도해주세요.";
        isReviewSaving = false;
        renderInterviewPanel();
        return;
      } finally {
        isReviewSaving = false;
        renderInterviewPanel();
      }
    }

    async function analyzeInterviewAnswer(answer) {
      if (!currentInterview?.id) return;
      interviewLoading = true;
      interviewError = "";
      renderInterviewPanel();
      try {
        interviewAnalysis = await requestKnowledgeAnalysisForInterview(currentInterview, answer);
      } catch (error) {
        console.error("interview analysis failed:", error);
        interviewError = error.message || "인터뷰 답변 분석에 실패했습니다.";
      } finally {
        interviewLoading = false;
        renderInterviewPanel();
      }
    }

    async function requestKnowledgeAnalysisForInterview(interview, answer) {
      const response = await fetch(supabaseConfig.functionUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseConfig.anonKey,
          Authorization: `Bearer ${supabaseConfig.anonKey}`,
        },
        body: JSON.stringify({
          mode: "interview_knowledge_analysis",
          interview: {
            id: interview.id,
            category: interview.category,
            question: interview.question,
            question_reason: interview.question_reason,
            answer,
            entity_type: interview.entity_type,
            entity_id: interview.entity_id,
            source_type: interview.source_type,
            source_id: interview.source_id,
          },
        }),
      });
      const body = await parseSupabaseResponse(response);
      if (!response.ok) throw new Error(body.message || "인터뷰 답변 분석에 실패했습니다.");
      const parsed = body.analysis || parseAiAnalysisJson(body.answer || body.rawText || "");
      if (!parsed || !Array.isArray(parsed.knowledge)) {
        throw new Error("AI 분석 결과가 올바른 JSON 형식이 아닙니다.");
      }
      return normalizeInterviewAnalysis(parsed);
    }

    function normalizeInterviewAnalysis(value) {
      const analysis = value || {};
      return {
        summary: cleanValue(analysis.summary),
        knowledge: (Array.isArray(analysis.knowledge) ? analysis.knowledge : []).map((item) => ({
          category: cleanValue(item.category || currentInterview?.category),
          subject: cleanValue(item.subject),
          predicate: cleanValue(item.predicate),
          object: cleanValue(item.object ?? item.object_value),
          value: cleanValue(item.value ?? item.object_value),
          object_value: cleanValue(item.object_value ?? item.object ?? item.value),
          natural_language: cleanValue(item.natural_language ?? item.explanation),
          explanation: cleanValue(item.explanation ?? item.natural_language),
          reason: cleanValue(item.reason),
          confidence: Math.max(0, Math.min(1, Number(item.confidence || 0.8))),
        })),
        needs_follow_up: Boolean(analysis.needs_follow_up),
        follow_up_question: cleanValue(analysis.follow_up_question),
      };
    }

    function buildKnowledgeInsertRow(item, context) {
      const value = cleanValue(item.value || item.object_value || item.object);
      const object = cleanValue(item.object || item.object_value || item.value);
      const naturalLanguage = cleanValue(item.natural_language || item.explanation || value);
      const rules = window.BANQUET_ERP_AI_KNOWLEDGE_RULES;
      const executionRule = rules?.buildExecutionRuleCandidate(naturalLanguage)
        || (rules?.matchesVenue(item.subject, "피렌체") ? rules.buildExecutionRuleCandidate(context.originalAnswer) : null);
      return {
        category: cleanValue(item.category) || context.category || "operation",
        subject: cleanValue(item.subject),
        predicate: cleanValue(item.predicate),
        object,
        value,
        natural_language: naturalLanguage,
        object_value: cleanValue(item.object_value || value || object),
        explanation: cleanValue(item.explanation || naturalLanguage),
        reason: cleanValue(item.reason) || null,
        source_interview_id: context.interviewId,
        entity_type: cleanValue(item.entity_type || context.entityType) || null,
        entity_id: cleanValue(item.entity_id || context.entityId) || null,
        confidence: item.confidence ?? 0.8,
        status: "approved",
        original_answer: executionRule
          ? JSON.stringify({ originalAnswer: context.originalAnswer || "", executionRule })
          : context.originalAnswer || "",
        confirmed_at: context.approvedAt,
        updated_at: context.approvedAt,
      };
    }

    async function fetchExistingKnowledgeKeys(sourceInterviewId) {
      const rows = await supabaseRequest(
        `ai_knowledge?select=subject,predicate,object,value,object_value&source_interview_id=eq.${encodeURIComponent(sourceInterviewId)}`
      );
      return new Set((rows || []).map((item) => buildKnowledgeDuplicateKey(item)));
    }

    function getInterviewKnowledgeItems() {
      if (!interviewAnalysis) return [];
      if (!Array.isArray(interviewAnalysis.knowledge)) interviewAnalysis.knowledge = [];
      return interviewAnalysis.knowledge;
    }

    async function confirmInterviewKnowledge() {
      if (isSavingKnowledge) return;
      const knowledge = getInterviewKnowledgeItems().filter((item) => cleanValue(item.subject) && cleanValue(item.predicate));
      if (!currentInterview?.id || !knowledge.length) {
        interviewError = "저장할 지식 후보가 없습니다.";
        renderInterviewPanel();
        return;
      }
      const confirmedInterviewId = currentInterview.id;
      isSavingKnowledge = true;
      interviewError = "";
      interviewSuccess = "";
      renderInterviewPanel();
      const now = new Date().toISOString();
      try {
        const existingKeys = await fetchExistingKnowledgeKeys(confirmedInterviewId);
        const rowsToInsert = knowledge
          .filter((item) => !existingKeys.has(buildKnowledgeDuplicateKey(item)))
          .map((item) => buildKnowledgeInsertRow(item, {
            category: currentInterview.category,
            interviewId: confirmedInterviewId,
            entityType: currentInterview.entity_type,
            entityId: currentInterview.entity_id,
            originalAnswer: currentInterview.answer || "",
            approvedAt: now,
          }));

        if (rowsToInsert.length) {
          const insertedKnowledge = await supabaseRequest("ai_knowledge", {
            method: "POST",
            headers: { "Content-Type": "application/json", Prefer: "return=representation" },
            body: JSON.stringify(rowsToInsert),
          });
          if (!Array.isArray(insertedKnowledge) || insertedKnowledge.length !== rowsToInsert.length) {
            throw new Error("ai_knowledge 저장 결과를 확인하지 못했습니다.");
          }
        }

        await supabaseRequest(`ai_interviews?id=eq.${encodeURIComponent(confirmedInterviewId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({ status: "confirmed", updated_at: now }),
        });

        interviewSuccess = "승인한 지식이 ai_knowledge에 저장되었습니다.";
        interviewAnalysis = null;
        interviewEditingAnswer = false;
        interviewEditingKnowledge = false;
        currentInterview = null;
        await loadCurrentInterview({ preserveMessage: true });
      } catch (error) {
        console.error("ai_knowledge confirm failed:", error);
        interviewError = error.message || "공식 지식 저장에 실패했습니다.";
        isSavingKnowledge = false;
        interviewLoading = false;
        renderInterviewPanel();
        return;
      } finally {
        isSavingKnowledge = false;
        interviewLoading = false;
        renderInterviewPanel();
      }
    }

    function buildKnowledgeDuplicateKey(item) {
      return [
        cleanValue(item.subject),
        cleanValue(item.predicate),
        cleanValue(item.object || item.value || item.object_value),
      ].join("||");
    }

    async function registerFollowUpQuestion() {
      const question = cleanValue(interviewAnalysis?.follow_up_question);
      if (!question || !currentInterview) return;
      try {
        await supabaseRequest("ai_interviews", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category: currentInterview.category,
            question,
            question_reason: "이전 인터뷰 답변에서 추가 확인이 필요함",
            status: "pending",
            entity_type: currentInterview.entity_type || null,
            entity_id: currentInterview.entity_id || null,
          }),
        });
        followUpRegistered = true;
        renderInterviewPanel();
      } catch (error) {
        console.error("follow-up interview insert failed:", error);
        interviewError = error.message || "다음 질문 등록에 실패했습니다.";
        renderInterviewPanel();
      }
    }

    async function generateInterviewQuestionCandidates() {
      if (interviewQuestionLoading) return;
      interviewQuestionLoading = true;
      interviewQuestionError = "";
      interviewQuestionCandidates = [];
      renderInterviewPanel();
      try {
        const response = await fetch(supabaseConfig.functionUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: supabaseConfig.anonKey,
            Authorization: `Bearer ${supabaseConfig.anonKey}`,
          },
          body: JSON.stringify({ mode: "generate_interview_questions" }),
        });
        const body = await parseSupabaseResponse(response);
        if (!response.ok) throw new Error(body.message || "질문 후보 생성에 실패했습니다.");
        const questions = Array.isArray(body.questions) ? body.questions : [];
        interviewQuestionCandidates = dedupeQuestionCandidates(questions).slice(0, 3);
        if (!interviewQuestionCandidates.length) {
          interviewQuestionError = "새로 제안할 질문 후보가 없습니다.";
        }
      } catch (error) {
        console.error("interview question generation failed:", error);
        interviewQuestionError = error.message || "질문 후보 생성에 실패했습니다.";
      } finally {
        interviewQuestionLoading = false;
        renderInterviewPanel();
      }
    }

    function createInterviewQuestionCandidateList() {
      const list = document.createElement("div");
      list.className = "ai-question-candidate-list";
      interviewQuestionCandidates.forEach((candidate, index) => {
        const card = document.createElement("article");
        card.className = `ai-question-candidate priority-${cleanValue(candidate.priority || "medium").toLowerCase()}`;
        card.innerHTML = `
          <div class="ai-interview-meta">${escapeHtml(candidate.category || "미분류")} · ${escapeHtml(candidate.priority || "medium")}</div>
          <h3>${escapeHtml(candidate.question || "")}</h3>
          <p>${escapeHtml(candidate.reason || "")}</p>
        `;
        const actions = document.createElement("div");
        actions.className = "ai-interview-actions";
        actions.append(
          createInterviewButton("이 질문 등록", "primary-button", () => registerGeneratedQuestion(candidate, index)),
          createInterviewButton("제외", "secondary-button", () => removeGeneratedQuestion(index)),
          createInterviewButton("나중에", "secondary-button", () => removeGeneratedQuestion(index))
        );
        card.append(actions);
        list.append(card);
      });
      return list;
    }

    async function registerGeneratedQuestion(candidate, index) {
      const question = cleanValue(candidate.question);
      if (!question) return;
      try {
        const existingRows = await supabaseRequest(
          "ai_interviews?select=question,status&status=in.(pending,answered,confirmed,skipped)&order=created_at.desc&limit=1000"
        );
        if ((existingRows || []).some((row) => isSimilarQuestionText(question, row.question))) {
          interviewQuestionCandidates = interviewQuestionCandidates.filter((_, itemIndex) => itemIndex !== index);
          interviewQuestionError = "이미 처리했거나 등록된 질문과 중복되어 제외했습니다.";
          renderInterviewPanel();
          return;
        }
        await supabaseRequest("ai_interviews", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category: cleanValue(candidate.category) || "general",
            question,
            question_reason: cleanValue(candidate.reason),
            status: "pending",
            created_at: new Date().toISOString(),
          }),
        });
        interviewSuccess = "새 학습 질문이 등록되었습니다.";
        interviewQuestionCandidates = interviewQuestionCandidates.filter((_, itemIndex) => itemIndex !== index);
        await loadCurrentInterview({ preserveMessage: true });
      } catch (error) {
        console.error("generated interview insert failed:", error);
        interviewQuestionError = error.message || "질문 등록에 실패했습니다.";
        renderInterviewPanel();
      }
    }

    async function analyzeEventOrderForKnowledgeGaps(eventOrderId) {
      const id = cleanValue(eventOrderId);
      if (!id) return { ok: false, questions: [], message: "행사 ID가 없습니다." };
      const payload = { mode: "analyze_event_order_knowledge_gaps", eventOrderId: id };
      console.log("event order knowledge gap request payload:", payload);
      try {
        const response = await fetch(supabaseConfig.functionUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: supabaseConfig.anonKey,
            Authorization: `Bearer ${supabaseConfig.anonKey}`,
          },
          body: JSON.stringify(payload),
        });
        const body = await parseSupabaseResponse(response);
        console.log("Edge Function status:", response.status);
        console.log("Edge Function response:", {
          ok: response.ok,
          status: response.status,
          body,
        });
        if (!response.ok) throw new Error(body.message || "AI 이벤트오더 검토에 실패했습니다.");
        eventOrderReviewResult = { ok: true, questions: body.questions || [], message: body.message || "" };
        return eventOrderReviewResult;
      } catch (error) {
        console.error("event order knowledge gap analysis failed:", error);
        eventOrderReviewResult = { ok: false, questions: [], message: error.message || "AI 검토에 실패했습니다." };
        return eventOrderReviewResult;
      }
    }

    async function createPostEventReviewQuestions() {
      try {
        const [reviewRows, interviewRows] = await Promise.all([supabaseRequest("event_notes?select=id,event_order_id,content,created_at&note_type=eq.post_event_review&limit=1000"), supabaseRequest("ai_interviews?select=id,entity_id,category,status&category=eq.post_event_review&limit=1000")]);
        const existingIds = new Set((interviewRows || []).map((row) => String(row.entity_id || ""))); const autopilot = window.BANQUET_ERP_OPERATIONS_AUTOPILOT;
        const candidates = autopilot?.buildPostEventReviewCandidates?.({ events: state.getEvents?.() || [], reviews: reviewRows || [], now: new Date() }).filter((item) => !existingIds.has(String(item.eventOrderId))) || [];
        if (candidates.length) await supabaseRequest("ai_interviews", { method: "POST", headers: { "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(candidates.map((item) => ({ category: "post_event_review", question: item.summary, question_reason: "행사 종료 후 짧은 운영 회고", status: "pending", priority: "normal", entity_type: "event_order", entity_id: item.eventOrderId, source_type: "event_order", source_id: item.eventOrderId, event_name: item.organizer, created_at: new Date().toISOString() }))) });
        if (candidates.length) interviewSuccess = `새 행사 회고 질문 ${candidates.length}건이 등록되었습니다.`;
        return { created: candidates.length };
      } catch (error) {
        console.error("post event review question creation failed:", error);
        return { created: 0, message: error.message || "행사 회고 질문 생성에 실패했습니다." };
      }
    }

    function removeGeneratedQuestion(index) {
      interviewQuestionCandidates = interviewQuestionCandidates.filter((_, itemIndex) => itemIndex !== index);
      renderInterviewPanel();
    }

    function dedupeQuestionCandidates(candidates) {
      const seen = [];
      return (candidates || []).filter((candidate) => {
        const question = cleanValue(candidate.question);
        const key = normalizeQuestionText(question);
        if (!key || seen.some((existing) => isSimilarQuestionText(question, existing))) return false;
        seen.push(question);
        return true;
      });
    }

    function normalizeQuestionText(value) {
      return cleanValue(value)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, "");
    }

    function isSimilarQuestionText(left, right) {
      const a = normalizeQuestionText(left);
      const b = normalizeQuestionText(right);
      if (!a || !b) return false;
      if (a === b) return true;
      if (Math.min(a.length, b.length) >= 12 && (a.includes(b) || b.includes(a))) return true;
      return characterNgramSimilarity(a, b) >= 0.82;
    }

    function characterNgramSimilarity(left, right) {
      const toBigrams = (value) => {
        const grams = new Set();
        for (let index = 0; index < value.length - 1; index += 1) grams.add(value.slice(index, index + 2));
        return grams;
      };
      const a = toBigrams(left);
      const b = toBigrams(right);
      if (!a.size || !b.size) return 0;
      const intersection = [...a].filter((gram) => b.has(gram)).length;
      return (2 * intersection) / (a.size + b.size);
    }

    function filterDuplicatePendingInterviews(pendingRows, historicalRows) {
      const accepted = [];
      (pendingRows || []).forEach((row) => {
        const duplicatesHistory = (historicalRows || []).some((past) => isSimilarQuestionText(row.question, past.question));
        const duplicatesPending = accepted.some((pending) => isSimilarQuestionText(row.question, pending.question));
        if (!duplicatesHistory && !duplicatesPending) accepted.push(row);
      });
      return accepted;
    }

    function sortPendingInterviews(rows) {
      const priorityRank = (row) => {
        if (row.source_type === "event_order" && row.priority === "high") return 0;
        if (row.source_type === "event_order" && row.category !== "post_event_review") return 1;
        if (row.category === "post_event_review") return 2;
        return 3;
      };
      return [...(rows || [])].sort((a, b) => {
        const rankDiff = priorityRank(a) - priorityRank(b);
        if (rankDiff) return rankDiff;
        return new Date(a.created_at || 0) - new Date(b.created_at || 0);
      });
    }

    function isPostEventReviewInterview(interview) {
      return cleanValue(interview?.category) === "post_event_review";
    }

    function getInterviewBadges(interview) {
      const badges = [];
      if (isPostEventReviewInterview(interview)) badges.push("행사 회고", "어제 종료");
      const category = cleanValue(interview?.category);
      const reason = cleanValue(interview?.question_reason);
      if (interview?.source_type === "event_order") badges.push("이벤트오더");
      if (category.startsWith("learning_") || reason.includes("Learning Question")) badges.push("Learning Question");
      if (category === "venue_mapping" || reason.includes("Verification Question")) badges.push("Verification Question");
      if (category === "direct_teaching") badges.push("직접 가르치기");
      if (interview?.event_name) badges.push(interview.event_name);
      return badges;
    }

    function loadCorrectionSuggestions() {
      try {
        const rows = JSON.parse(localStorage.getItem(CORRECTION_SUGGESTION_KEY) || "[]");
        return Array.isArray(rows) ? rows : [];
      } catch {
        return [];
      }
    }

    function saveCorrectionSuggestions() {
      localStorage.setItem(CORRECTION_SUGGESTION_KEY, JSON.stringify(correctionSuggestions.slice(-200)));
    }

    function normalizedCorrectionField(value) {
      return CORRECTION_FIELDS.get(cleanValue(value).replace(/[_\s-]/g, "").toLowerCase()) || "";
    }

    function correctionComparable(value) {
      return cleanValue(value).normalize("NFKC").toLowerCase().replace(/[\s.,/()\[\]{}'"_-]+/g, "");
    }

    function correctionDistance(left, right) {
      const a = [...left];
      const b = [...right];
      const row = Array.from({ length: b.length + 1 }, (_, index) => index);
      for (let i = 1; i <= a.length; i += 1) {
        let previous = row[0];
        row[0] = i;
        for (let j = 1; j <= b.length; j += 1) {
          const current = row[j];
          row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
          previous = current;
        }
      }
      return row[b.length];
    }

    function isMeaningfulCorrection(record) {
      const field = normalizedCorrectionField(record?.field);
      if (!field) return false;
      const original = correctionComparable(record?.originalValue);
      const corrected = correctionComparable(record?.correctedValue);
      if (!original || !corrected || original === corrected) return false;
      if (Math.max(original.length, corrected.length) >= 4 && correctionDistance(original, corrected) <= 1) return false;
      return true;
    }

    function correctionKey(record) {
      return [
        cleanValue(record?.eventOrderId),
        normalizedCorrectionField(record?.field),
        correctionComparable(record?.originalValue),
        correctionComparable(record?.correctedValue),
      ].join("||");
    }

    function readMeaningfulCorrections() {
      try {
        const rows = JSON.parse(localStorage.getItem(CORRECTION_LOG_KEY) || "[]");
        return (Array.isArray(rows) ? rows : []).filter(isMeaningfulCorrection);
      } catch {
        return [];
      }
    }

    async function loadCorrectionLearningSuggestions({ force = false } = {}) {
      if (!aiCorrectionSuggestions || correctionLearningLoading || (correctionLearningLoaded && !force)) return;
      correctionLearningLoaded = true;
      correctionLearningLoading = true;
      renderCorrectionLearningSuggestions();
      const knownKeys = new Set(correctionSuggestions.map((item) => item.key));
      const pending = readMeaningfulCorrections().filter((record) => !knownKeys.has(correctionKey(record))).slice(-3);
      for (const correction of pending) {
        const key = correctionKey(correction);
        try {
          const analysis = await requestCorrectionLearningAnalysis(correction);
          correctionSuggestions.push({ key, correction: { ...correction, field: normalizedCorrectionField(correction.field) }, analysis, status: "pending", createdAt: new Date().toISOString() });
        } catch (error) {
          console.error("correction learning analysis failed:", error);
          correctionSuggestions.push({ key, correction, status: "error", error: error.message || "학습 제안 생성 실패", createdAt: new Date().toISOString() });
        }
        saveCorrectionSuggestions();
        renderCorrectionLearningSuggestions();
      }
      correctionLearningLoading = false;
      renderCorrectionLearningSuggestions();
    }

    async function requestCorrectionLearningAnalysis(correction) {
      const response = await fetch(supabaseConfig.functionUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: supabaseConfig.anonKey, Authorization: `Bearer ${supabaseConfig.anonKey}` },
        body: JSON.stringify({ mode: "analyze_correction_learning", correction }),
      });
      const body = await parseSupabaseResponse(response);
      if (!response.ok) throw new Error(body.message || "수정 이력 분석에 실패했습니다.");
      const analysis = body.analysis || {};
      if (!cleanValue(analysis.ruleCandidate) || !cleanValue(analysis.summary)) throw new Error("AI 학습 제안 형식이 올바르지 않습니다.");
      return {
        summary: cleanValue(analysis.summary),
        reasonGuess: cleanValue(analysis.reasonGuess),
        question: cleanValue(analysis.question),
        ruleCandidate: cleanValue(analysis.ruleCandidate),
        category: cleanValue(analysis.category) || "operation_rule",
        subject: cleanValue(analysis.subject) || correction.field,
        predicate: cleanValue(analysis.predicate) || `${normalizedCorrectionField(correction.field)}_rule`,
        object: cleanValue(analysis.object),
        value: cleanValue(analysis.value || correction.correctedValue),
        confidence: Math.max(0, Math.min(1, Number(analysis.confidence || 0.7))),
        similarKnowledge: Boolean(analysis.similarKnowledge),
        similarKnowledgeTitle: cleanValue(analysis.similarKnowledgeTitle),
      };
    }

    function renderCorrectionLearningSuggestions() {
      if (!aiCorrectionSuggestions) return;
      const pending = correctionSuggestions.filter((item) => item.status === "pending");
      aiCorrectionSuggestions.innerHTML = "";
      aiCorrectionSuggestions.hidden = !pending.length && !correctionLearningLoading;
      if (aiCorrectionSuggestions.hidden) return;
      const heading = document.createElement("div");
      heading.className = "ai-correction-heading";
      heading.innerHTML = `<div><span>학습 제안</span><strong>AI가 새로운 운영 규칙을 발견했습니다.</strong></div><em>${pending.length}건</em>`;
      aiCorrectionSuggestions.append(heading);
      if (correctionLearningLoading && !pending.length) {
        aiCorrectionSuggestions.append(createInterviewStatus("수정 이력을 분석하는 중입니다."));
        return;
      }
      aiCorrectionSuggestions.append(createCorrectionSuggestionCard(pending[0]));
    }

    function createCorrectionSuggestionCard(suggestion) {
      const card = document.createElement("article");
      card.className = "ai-correction-card";
      const { correction, analysis } = suggestion;
      const comparison = document.createElement("strong");
      comparison.className = "ai-correction-comparison";
      comparison.textContent = `${correction.field}: ${correction.originalValue} → ${correction.correctedValue}`;
      const summary = document.createElement("p");
      summary.textContent = analysis.summary;
      const reason = document.createElement("div");
      reason.className = "ai-correction-reason";
      reason.innerHTML = `<span>추정 이유</span><p>${escapeHtml(analysis.reasonGuess || analysis.question || "수정 이유를 확인해 주세요.")}</p>`;
      card.append(comparison, summary, reason);
      if (analysis.question) {
        const question = document.createElement("p");
        question.className = "ai-correction-question";
        question.textContent = analysis.question;
        card.append(question);
      }
      if (analysis.similarKnowledge) {
        const duplicate = document.createElement("div");
        duplicate.className = "ai-correction-duplicate";
        duplicate.textContent = `기존 지식과 유사함${analysis.similarKnowledgeTitle ? ` · ${analysis.similarKnowledgeTitle}` : ""}`;
        card.append(duplicate);
      }
      const editor = document.createElement("textarea");
      editor.className = "ai-correction-reason-editor";
      editor.value = analysis.reasonGuess;
      editor.placeholder = "실제 수정 이유를 입력하세요.";
      editor.hidden = true;
      card.append(editor);
      const actions = document.createElement("div");
      actions.className = "ai-correction-actions";
      const approve = createInterviewButton(analysis.similarKnowledge ? "강화 후보 저장" : "맞아요", "primary-button", async () => {
        await approveCorrectionSuggestion(suggestion, editor.hidden ? analysis.reasonGuess : editor.value);
      });
      const edit = createInterviewButton("이유 수정", "secondary-button", () => {
        editor.hidden = false;
        editor.focus();
        approve.textContent = "저장";
      });
      const ignore = createInterviewButton("무시", "text-button", () => dismissCorrectionSuggestion(suggestion, "ignored"));
      actions.append(approve, edit, ignore);
      card.append(actions);
      return card;
    }

    function dismissCorrectionSuggestion(suggestion, status = "ignored") {
      suggestion.status = status;
      suggestion.resolvedAt = new Date().toISOString();
      saveCorrectionSuggestions();
      renderCorrectionLearningSuggestions();
    }

    async function approveCorrectionSuggestion(suggestion, correctedReason) {
      const { correction, analysis } = suggestion;
      const existing = await supabaseRequest("ai_knowledge?select=id,subject,predicate,natural_language,status&status=eq.approved&order=updated_at.desc&limit=300");
      const ruleKey = correctionComparable(analysis.ruleCandidate);
      const duplicate = (existing || []).find((item) => (
        correctionComparable(item.natural_language) === ruleKey
        || (correctionComparable(item.subject) === correctionComparable(analysis.subject)
          && correctionComparable(item.predicate) === correctionComparable(analysis.predicate))
      ));
      if (duplicate) {
        analysis.similarKnowledge = true;
        analysis.similarKnowledgeTitle = duplicate.natural_language || duplicate.subject;
        suggestion.status = "duplicate";
        suggestion.resolvedAt = new Date().toISOString();
        saveCorrectionSuggestions();
        renderCorrectionLearningSuggestions();
        return;
      }
      const now = new Date().toISOString();
      const executionRule = buildCorrectionExecutionRule(correction, analysis);
      const metadata = {
        source: "correction_learning",
        field: correction.field,
        originalValue: correction.originalValue,
        correctedValue: correction.correctedValue,
        eventOrderId: correction.eventOrderId || null,
        confidence: analysis.confidence,
        createdFromCorrection: true,
        fileName: correction.fileName || "",
        ...(executionRule ? { executionRule } : {}),
      };
      const row = {
        category: analysis.category,
        subject: analysis.subject,
        predicate: analysis.predicate,
        object: correction.originalValue || null,
        value: analysis.value || correction.correctedValue,
        natural_language: analysis.ruleCandidate,
        object_value: correction.correctedValue,
        explanation: cleanValue(correctedReason || analysis.reasonGuess || analysis.summary),
        reason: cleanValue(correctedReason || analysis.reasonGuess) || null,
        entity_type: "event_order_correction",
        entity_id: correction.eventOrderId || null,
        confidence: analysis.confidence,
        status: "approved",
        original_answer: JSON.stringify(metadata),
        confirmed_at: now,
        updated_at: now,
      };
      try {
        await supabaseRequest("ai_knowledge", {
          method: "POST",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify(row),
        });
        suggestion.status = "approved";
        suggestion.resolvedAt = now;
        suggestion.savedKnowledge = { category: row.category, subject: row.subject, predicate: row.predicate };
        saveCorrectionSuggestions();
        renderCorrectionLearningSuggestions();
        loadAiReferenceStats();
        window.BANQUET_ERP_AI_KNOWLEDGE_RULES?.load({ force: true });
      } catch (error) {
        console.error("correction learning save failed:", error);
        window.alert(error.message || "학습 제안 저장에 실패했습니다.");
      }
    }

    function buildCorrectionExecutionRule(correction, analysis) {
      const field = normalizedCorrectionField(correction.field);
      if (field === "guestCount") {
        return { ruleType: "guest_count_priority", prefer: ["main_event", "seminar"], deprioritize: ["breakfast", "lunch", "dinner", "coffee_break"], approved: true };
      }
      if (field === "venue" && /not[_\s-]?overlap|다른\s*공간|겹치지/i.test(`${analysis.predicate} ${analysis.ruleCandidate}`)) {
        return { ruleType: "space_relation", subject: analysis.subject || correction.originalValue, relation: "not_overlap", object: analysis.object || analysis.value || correction.correctedValue, approved: true };
      }
      if (field === "layout") {
        return { ruleType: "layout_preference", eventType: correction.eventType || analysis.subject || "", preferLayoutType: correction.correctedValue, approved: true };
      }
      return null;
    }

    window.addEventListener("banquet:correction-recorded", () => {
      correctionLearningLoaded = false;
      if (aiPageInitialized) loadCorrectionLearningSuggestions({ force: true });
    });

    function getPendingPostReviewCountHint() {
      return isPostEventReviewInterview(currentInterview) ? 1 : 0;
    }

    function createInterviewStatus(message, type = "") {
      const status = document.createElement("div");
      status.className = `status${type ? ` ${type}` : ""}`;
      status.textContent = message;
      return status;
    }

    function createInterviewButton(text, className, onClick) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = className;
      button.textContent = text;
      button.addEventListener("click", onClick);
      return button;
    }

    function escapeHtml(value) {
      return cleanValue(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
    }

    return {
      handleChatSubmit,
      showDailyBriefing,
      handleAiPageChatSubmit,
      handleAiPageInputKeydown,
      handleAiAttachmentSelect,
      openAiAttachmentPicker,
      showAiAttachmentList,
      startNewAiConversation,
      openAiConversationHistory,
      initializeAiAssistantPage,
      loadAiReferenceStats,
      requestAiAnalysis,
      resetAiAnalysis,
      createAiAnalysisSection,
      parseAiAnalysisJson,
      createRequiredRecordsAnalysisCard,
      loadCurrentInterview,
      analyzeEventOrderForKnowledgeGaps,
      createPostEventReviewQuestions,
    };
  }

  window.BANQUET_ERP_AI_ASSISTANT = {
    createAiAssistant,
  };
})();
