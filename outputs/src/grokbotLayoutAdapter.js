(function (root) {
  "use strict";
  const types = { CLASSROOM:"school", ROUND:"round", U_SHAPE:"ushape", HOLLOW_SQUARE:"oshape", T_SHAPE:"tshape", school:"school", round:"round", ushape:"ushape", oshape:"oshape", tshape:"tshape" };
  function conditionsFromText(text, layoutType) {
    const source = String(text || "");
    if (/뷔페|모둠|극장식|다과\s*테이블|커피\s*테이블|간격|통로|기둥|열로|줄로|좌석씩|석씩/.test(source)) return {unsupported:true};
    const round = {};
    if (layoutType === "round" && /스크린\s*없이/.test(source)) round.screen = false;
    return Object.keys(round).length ? {round} : undefined;
  }
  function planSummary(plan) {
    const parts = [];
    if (Number.isFinite(plan.twoSeatTables)) parts.push("2석 " + plan.twoSeatTables + "T");
    if (Number.isFinite(plan.threeSeatTables)) parts.push("3석 " + plan.threeSeatTables + "T");
    if (!parts.length && Number.isFinite(plan.seatsPerTable)) parts.push("테이블당 " + plan.seatsPerTable + "석");
    return ["테이블 " + plan.tableCount + "T", ...parts, "총 " + plan.totalSeats + "석"].join(" · ");
  }
  function recommend(input, engine = root.BanquetLayoutEngine) {
    if (!engine || engine.ENGINE_VERSION !== "1.7.0") return {status:"ENGINE_UNAVAILABLE", message:"레이아웃 엔진 V1.7.0을 불러오지 못했습니다."};
    const hall = root.BANQUET_ERP_VENUE_UTILS?.normalizeVenue?.(input?.venue) || input?.venue;
    const layoutType = types[input?.layoutType];
    const people = Number(input?.people);
    const parsedConditions = conditionsFromText(input?.description || input?.question, layoutType);
    if (parsedConditions?.unsupported) return {status:"UNSUPPORTED_CONDITION", message:"요청한 추가 조건은 현재 AI 연동에서 지원하지 않습니다."};
    const hasExplicitTables = layoutType === "round" && Number.isInteger(input?.conditions?.round?.tables) && input.conditions.round.tables > 0;
    if (!hall || !layoutType || !Number.isInteger(people) || (people < 1 && !(people === 0 && hasExplicitTables))) return {status:"UNSUPPORTED_CONDITION", message:"지원하는 행사장, 배치 유형과 인원을 지정해주세요."};
    try { engine.getHall(hall); } catch { return {status:"UNSUPPORTED_CONDITION", message:"엔진에 등록되지 않은 행사장입니다."}; }
    const supported = {round:engine.hasRoundRules, ushape:engine.hasUShapeRules, oshape:engine.hasOShapeRules, tshape:engine.hasTShapeRules};
    if (supported[layoutType] && !supported[layoutType](hall)) return {status:"UNSUPPORTED_CONDITION", message:"해당 행사장에서 지원하지 않는 배치입니다."};
    const response = engine.recommendLayout({hall, layoutType, people, ...((input.conditions || parsedConditions) ? {conditions:input.conditions || parsedConditions} : {})});
    if (!response.ok) return {status:"ENGINE_ERROR", message:response.error || response.statusReason || response.status, response};
    const detail = layoutType === "school" ? response : response[layoutType];
    const plans = [layoutType === "school" ? detail?.recommended : detail?.plan, ...(detail?.alternatives || []).slice(0,1)];
    const candidates = plans.flatMap((plan, index) => {
      if (!plan?.objects?.length) return [];
      const title = index ? "B안" : "A안";
      const svg = engine.renderSvg(engine.getHall(hall), plan.objects, {title: title, lines: response.reasons || []});
      return [{...plan, variant:index ? "B" : "A", title, reason:layoutType === "school" ? (index ? "대체안 1" : "권장안") : plan.label, totalSeats:plan.totalSeats ?? plan.seats, tableCount:plan.tableCount ?? plan.tables, objects:plan.objects, imageUrl:"data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg), temporary:true, dataStatus:response.dataStatus}];
    });
    return {status:candidates.length ? "GENERATED" : "NO_PLAN", message:response.statusReason || "추천안이 없습니다.", candidates, response, temporary:true, autoSaved:false};
  }
  root.BANQUET_ERP_GROKBOT = Object.freeze({recommend, types, planSummary});
})(typeof window !== "undefined" ? window : globalThis);
