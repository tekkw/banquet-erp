(function registerCommonImageViewer(global) {
  const selector = [
    "[data-common-image-viewer]", "[data-layout-image]", "[data-manual-image]",
    ".ai-layout-image-button", ".board-layout-image-button", ".board-asset-photo-link",
    ".mobile-asset-image", ".asset-thumb-button", ".ai-message-attachment.image",
    ".attachment-viewer img", ".field-note-images img"
  ].join(",");
  let root, stage, image, title, details, tabs, count, scaleLabel;
  let items = [], index = 0, zoom = 1, rotation = 0, x = 0, y = 0, opened = false, historyEntry = false;
  let previousOverflow = "", lastTap = 0, dragStart = null, pinchStart = null;
  const pointers = new Map();

  function safeText(value) { return String(value || "").trim(); }
  function triggerSource(trigger) {
    if (trigger.dataset.commonImageViewer || trigger.dataset.layoutImage || trigger.dataset.manualImage) return trigger.dataset.commonImageViewer || trigger.dataset.layoutImage || trigger.dataset.manualImage;
    const img = trigger.matches("img") ? trigger : trigger.querySelector("img");
    if (img?.currentSrc || img?.src) return img.currentSrc || img.src;
    if (trigger.matches("a[href]")) return trigger.href;
    const attachment = trigger.closest("[data-event-attachment-path]");
    const config = global.BANQUET_ERP_CONSTANTS?.supabaseConfig;
    if (attachment && config?.url) {
      const bucket = attachment.dataset.eventAttachmentBucket; const path = attachment.dataset.eventAttachmentPath;
      if (bucket && path) return `${config.url}/storage/v1/object/public/${encodeURIComponent(bucket)}/${String(path).split("/").map(encodeURIComponent).join("/")}`;
    }
    return "";
  }
  function itemFrom(trigger, order) {
    const img = trigger.matches("img") ? trigger : trigger.querySelector("img");
    const label = safeText(trigger.dataset.viewerLabel || trigger.dataset.variant || (order < 2 ? `${String.fromCharCode(65 + order)}안` : `${order + 1}안`));
    return {
      trigger, src: triggerSource(trigger), label,
      title: safeText(trigger.dataset.viewerTitle || img?.alt || trigger.getAttribute("aria-label") || "이미지"),
      venue: safeText(trigger.dataset.viewerVenue), layoutType: safeText(trigger.dataset.viewerLayoutType),
      tables: safeText(trigger.dataset.viewerTables), seats: safeText(trigger.dataset.viewerSeats)
    };
  }
  function groupFor(trigger) {
    const group = trigger.closest("[data-image-viewer-group], .ai-live-layout-cards, .board-layout-recommendations, .ai-setting-manual-gallery, .setting-manual-gallery");
    const triggers = group ? [...group.querySelectorAll(selector)].filter((node) => triggerSource(node)) : [trigger];
    const unique = []; const seen = new Set();
    triggers.forEach((node, order) => { const item = itemFrom(node, order); if (item.src && !seen.has(item.src)) { seen.add(item.src); unique.push(item); } });
    return unique.length ? unique : [itemFrom(trigger, 0)];
  }
  function ensureViewer() {
    if (root) return;
    root = document.createElement("section"); root.className = "common-image-viewer"; root.hidden = true; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", "전체화면 이미지 뷰어");
    root.innerHTML = `<header><div><strong data-viewer-title>이미지</strong><span data-viewer-details></span></div><div class="common-image-viewer-header-actions"><button type="button" data-viewer-share aria-label="이미지 공유">공유</button><button type="button" data-viewer-save aria-label="이미지 저장">저장</button><button type="button" data-viewer-close aria-label="이미지 뷰어 닫기">×</button></div></header><nav data-viewer-tabs aria-label="이미지 선택"></nav><div class="common-image-viewer-stage" data-viewer-stage><img data-viewer-image alt=""><button type="button" class="viewer-step previous" data-viewer-previous aria-label="이전 이미지">‹</button><button type="button" class="viewer-step next" data-viewer-next aria-label="다음 이미지">›</button></div><footer><button type="button" data-viewer-zoom-out aria-label="축소">−</button><span data-viewer-scale>100%</span><button type="button" data-viewer-zoom-in aria-label="확대">＋</button><button type="button" data-viewer-fit>화면 맞춤</button><button type="button" data-viewer-rotate>↻ 90°</button></footer>`;
    document.body.append(root);
    stage = root.querySelector("[data-viewer-stage]"); image = root.querySelector("[data-viewer-image]"); title = root.querySelector("[data-viewer-title]"); details = root.querySelector("[data-viewer-details]"); tabs = root.querySelector("[data-viewer-tabs]"); scaleLabel = root.querySelector("[data-viewer-scale]");
    root.querySelector("[data-viewer-close]").onclick = requestClose;
    root.querySelector("[data-viewer-zoom-in]").onclick = () => setZoom(zoom * 1.25);
    root.querySelector("[data-viewer-zoom-out]").onclick = () => setZoom(zoom / 1.25);
    root.querySelector("[data-viewer-fit]").onclick = resetView;
    root.querySelector("[data-viewer-rotate]").onclick = () => { rotation = (rotation + 90) % 360; resetPan(); applyTransform(); };
    root.querySelector("[data-viewer-previous]").onclick = () => select(index - 1);
    root.querySelector("[data-viewer-next]").onclick = () => select(index + 1);
    root.querySelector("[data-viewer-save]").onclick = saveImage;
    root.querySelector("[data-viewer-share]").onclick = shareImage;
    stage.addEventListener("wheel", (event) => { event.preventDefault(); setZoom(zoom * (event.deltaY < 0 ? 1.16 : 0.86), event.clientX, event.clientY); }, { passive: false });
    stage.addEventListener("pointerdown", pointerDown); stage.addEventListener("pointermove", pointerMove); stage.addEventListener("pointerup", pointerUp); stage.addEventListener("pointercancel", pointerUp);
    stage.addEventListener("dblclick", (event) => { event.preventDefault(); toggleZoom(event.clientX, event.clientY); });
  }
  function applyTransform() {
    image.style.transform = `translate3d(${x}px,${y}px,0) rotate(${rotation}deg) scale(${zoom})`;
    scaleLabel.textContent = `${Math.round(zoom * 100)}%`;
    root.classList.toggle("is-zoomed", zoom > 1.01);
  }
  function resetPan() { x = 0; y = 0; }
  function resetView() { zoom = 1; rotation = 0; resetPan(); applyTransform(); }
  function setZoom(value, clientX, clientY) {
    const next = Math.min(8, Math.max(.35, value));
    if (clientX != null && clientY != null) { const rect = stage.getBoundingClientRect(); const ax = clientX - rect.left - rect.width / 2; const ay = clientY - rect.top - rect.height / 2; const ratio = next / zoom; x = ax - (ax - x) * ratio; y = ay - (ay - y) * ratio; }
    zoom = next; if (Math.abs(zoom - 1) < .04) { zoom = 1; resetPan(); } applyTransform();
  }
  function toggleZoom(clientX, clientY) { if (zoom > 1.05) resetView(); else setZoom(2.5, clientX, clientY); }
  function renderTabs() {
    tabs.innerHTML = ""; tabs.hidden = items.length < 2;
    items.forEach((item, itemIndex) => { const button = document.createElement("button"); button.type = "button"; button.textContent = item.label || `${itemIndex + 1}`; button.classList.toggle("active", itemIndex === index); button.onclick = () => select(itemIndex); tabs.append(button); });
  }
  function select(next) {
    if (!items.length) return; index = (next + items.length) % items.length; const item = items[index];
    image.src = item.src; image.alt = item.title; title.textContent = item.title;
    details.textContent = [item.venue, item.layoutType, item.tables && `${item.tables}T`, item.seats && `${item.seats}석`].filter(Boolean).join(" · ");
    root.querySelectorAll(".viewer-step").forEach((button) => button.hidden = items.length < 2); resetView(); renderTabs();
  }
  function open(trigger) {
    ensureViewer(); items = groupFor(trigger); index = Math.max(0, items.findIndex((item) => item.trigger === trigger));
    previousOverflow = document.documentElement.style.overflow; document.documentElement.style.overflow = "hidden";
    root.hidden = false; opened = true; select(index); root.querySelector("[data-viewer-close]").focus({ preventScroll: true });
    history.pushState({ commonImageViewer: true }, ""); historyEntry = true;
    global.parent?.postMessage?.({ type: "venezia:image-viewer", open: true }, global.location.origin);
  }
  function internalClose() {
    if (!opened) return; opened = false; root.hidden = true; image.removeAttribute("src"); items = []; pointers.clear(); document.documentElement.style.overflow = previousOverflow; historyEntry = false;
    global.parent?.postMessage?.({ type: "venezia:image-viewer", open: false }, global.location.origin);
  }
  function requestClose() { if (historyEntry) history.back(); else internalClose(); }
  function pointerDown(event) {
    stage.setPointerCapture?.(event.pointerId); pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) dragStart = { px: event.clientX, py: event.clientY, x, y, time: Date.now() };
    if (pointers.size === 2) { const points = [...pointers.values()]; pinchStart = { distance: Math.hypot(points[1].x-points[0].x, points[1].y-points[0].y), zoom }; }
  }
  function pointerMove(event) {
    if (!pointers.has(event.pointerId)) return; pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2 && pinchStart) { const points = [...pointers.values()]; const distance = Math.hypot(points[1].x-points[0].x, points[1].y-points[0].y); setZoom(pinchStart.zoom * distance / Math.max(1, pinchStart.distance)); return; }
    if (pointers.size === 1 && dragStart) { x = dragStart.x + event.clientX - dragStart.px; y = dragStart.y + event.clientY - dragStart.py; applyTransform(); }
  }
  function pointerUp(event) {
    const start = dragStart; pointers.delete(event.pointerId);
    if (!pointers.size && start) {
      const dx = event.clientX - start.px; const dy = event.clientY - start.py; const elapsed = Date.now() - start.time;
      if (zoom === 1 && items.length > 1 && elapsed < 550 && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy)) select(index + (dx < 0 ? 1 : -1));
      else if (elapsed < 280 && Math.hypot(dx, dy) < 12) { const now = Date.now(); if (now - lastTap < 320) { toggleZoom(event.clientX, event.clientY); lastTap = 0; } else lastTap = now; }
    }
    if (pointers.size < 2) pinchStart = null; if (!pointers.size) dragStart = null;
  }
  async function imageBlob() { const response = await fetch(items[index].src); if (!response.ok) throw new Error("이미지를 불러오지 못했습니다."); return response.blob(); }
  function filename(blob) { const extension = blob.type.includes("svg") ? "svg" : blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg"; return `${safeText(items[index].title).replace(/[^0-9A-Za-z가-힣_-]+/g,"_") || "venezia-image"}.${extension}`; }
  async function saveImage() { try { const blob = await imageBlob(); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = filename(blob); link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); } catch (error) { alert(error.message); } }
  async function shareImage() { try { const blob = await imageBlob(); const file = new File([blob], filename(blob), { type: blob.type || "image/png" }); if (navigator.canShare?.({ files: [file] })) await navigator.share({ title: items[index].title, files: [file] }); else if (navigator.share) await navigator.share({ title: items[index].title, url: items[index].src }); else await saveImage(); } catch (error) { if (error.name !== "AbortError") alert("이미지를 공유하지 못했습니다."); } }

  document.addEventListener("click", (event) => {
    const raw = event.target.closest(selector); if (!raw) return;
    const trigger = raw.matches("img") ? raw.closest(selector) || raw : raw;
    if (!triggerSource(trigger)) return; event.preventDefault(); event.stopImmediatePropagation(); open(trigger);
  }, true);
  global.addEventListener("popstate", () => { if (opened) internalClose(); });
  global.addEventListener("keydown", (event) => { if (!opened) return; if (event.key === "Escape") requestClose(); else if (event.key === "ArrowLeft") select(index - 1); else if (event.key === "ArrowRight") select(index + 1); else if (event.key === "+" || event.key === "=") setZoom(zoom * 1.25); else if (event.key === "-") setZoom(zoom / 1.25); });
  global.BANQUET_COMMON_IMAGE_VIEWER = { open: (trigger) => open(trigger), close: requestClose };
})(window);
