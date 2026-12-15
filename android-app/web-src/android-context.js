(() => {
  let isNativeShell = false;
  try {
    isNativeShell = window.top !== window
      && window.top.document.documentElement.dataset.veneziaNativeShell === "true"
      && window.top.Capacitor?.isNativePlatform?.() === true;
  } catch {}
  if (!isNativeShell) return;
  document.documentElement.dataset.veneziaApp = "true";
  document.documentElement.style.setProperty("--mobile-bottom-nav-height", "0px");
})();
