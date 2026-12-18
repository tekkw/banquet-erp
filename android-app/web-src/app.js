const { App, Keyboard, StatusBar } = window.Capacitor?.Plugins || {};
import { createAppUpdater } from "./appUpdater.js";

const frame = document.querySelector("#appFrame");
const loading = document.querySelector("#loading");
const screenLabel = document.querySelector("#screenLabel");
const buttons = [...document.querySelectorAll("[data-route]")];
const labels = { board: "운영보드", calendar: "캘린더", upload: "이벤오더", ai: "AI 비서" };
let activeRoute = "board";
let erpReady = false;
const updater = createAppUpdater({ frame });

async function configureNativeChrome() {
  try {
    await StatusBar?.setStyle({ style: "DARK" });
    await StatusBar?.setBackgroundColor({ color: "#081a2b" });
  } catch {}
  try {
    await Keyboard?.setResizeMode({ mode: "body" });
  } catch {}
  Keyboard?.addListener("keyboardWillShow", () => document.body.classList.add("keyboard-open"));
  Keyboard?.addListener("keyboardDidShow", () => document.body.classList.add("keyboard-open"));
  Keyboard?.addListener("keyboardWillHide", () => document.body.classList.remove("keyboard-open"));
  Keyboard?.addListener("keyboardDidHide", () => document.body.classList.remove("keyboard-open"));
}

function activate(route) {
  activeRoute = route;
  screenLabel.textContent = labels[route];
  buttons.forEach((button) => button.classList.toggle("active", button.dataset.route === route));
}

function openErpPage(route) {
  const doc = frame.contentDocument;
  const target = doc?.querySelector(`[data-mobile-target="${route}"]`)
    || doc?.querySelector(`[data-dashboard-target="${route}"]`);
  if (target) {
    target.click();
    return true;
  }
  return false;
}

function navigate(route) {
  activate(route);
  loading.classList.remove("hidden");
  if (route === "board") {
    erpReady = false;
    if (!frame.src.endsWith("/web/board/index.html")) frame.src = "./web/board/index.html";
    else loading.classList.add("hidden");
    return;
  }
  if (erpReady && openErpPage(route)) {
    loading.classList.add("hidden");
    return;
  }
  frame.src = `./web/index.html?androidPage=${encodeURIComponent(route)}`;
}

buttons.forEach((button) => button.addEventListener("click", () => navigate(button.dataset.route)));
frame.addEventListener("load", () => {
  erpReady = frame.src.includes("/web/index.html");
  if (erpReady) requestAnimationFrame(() => openErpPage(activeRoute));
  loading.classList.add("hidden");
  updater.refreshEngineVersion();
});

App?.addListener("backButton", ({ canGoBack }) => {
  if (activeRoute !== "board") {
    navigate("board");
    return;
  }
  if (canGoBack && frame.contentWindow?.history.length > 1) frame.contentWindow.history.back();
  else App?.exitApp();
});

window.addEventListener("message", (event) => {
  if (event.origin !== window.location.origin) return;
  if (event.data?.type === "venezia:navigate" && labels[event.data.route]) navigate(event.data.route);
  if (event.data?.type === "venezia:image-viewer") document.body.classList.toggle("image-viewer-open", event.data.open === true);
});

configureNativeChrome();
updater.initialize();
