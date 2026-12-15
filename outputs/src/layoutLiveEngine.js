(function (global) {
  "use strict";
  function generate(request, data = {}, options = {}) {
    if (/뷔페|다과\s*테이블|커피\s*테이블|모둠|극장식/.test(options.question || "")) return {status:"UNSUPPORTED_CONDITION", message:"요청한 추가 배치는 원본 엔진에서 지원하지 않습니다."};
    const result = global.BANQUET_ERP_GROKBOT?.recommend({...request, question:options.question}) || {status:"ENGINE_UNAVAILABLE", message:"레이아웃 엔진을 불러오지 못했습니다."};
    return {...result, request, space:{space_name:global.BANQUET_ERP_VENUE_UTILS?.venueLabel?.(request.venue) || request.venue}};
  }
  global.BANQUET_ERP_LAYOUT_LIVE_ENGINE = Object.freeze({generate});
})(window);
