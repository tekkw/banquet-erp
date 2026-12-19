const SUPABASE_URL = "https://pnolttdubxxmxorufpyk.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBub2x0dGR1Ynh4bXhvcnVmcHlrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMDYxMTIsImV4cCI6MjA5NzU4MjExMn0.WhDRdoQUSQdQTfkcdEvzV2QT642vROHJxAE6k7hLqxA";
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const LAST_CHECK_KEY = "venezia.appUpdate.lastCheck.v1";
const DEFERRED_KEY = "venezia.appUpdate.deferredVersion.v1";
const UPDATE_SESSION_KEY = "venezia.appUpdate.authSession.v1";

function element(id) { return document.getElementById(id); }
function headers(extra = {}) { return { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, ...extra }; }
function formatBytes(bytes) { const value = Number(bytes || 0); return value >= 1048576 ? `${(value / 1048576).toFixed(1)} MB` : `${Math.ceil(value / 1024)} KB`; }
function formatDate(value) { return value ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium" }).format(new Date(value)) : "-"; }
function nativeUpdater() { return window.Capacitor?.Plugins?.AppUpdater; }

export function createAppUpdater({ frame }) {
  let installed = null;
  let latest = null;
  let history = [];
  let checking = false;
  let pendingInstallPermission = false;
  let updateSession = null;
  const backdrop = element("modalBackdrop");
  const settings = element("settingsPanel");
  const dialog = element("updateDialog");

  function renderDevelopmentInfo() {
    if (!installed) return;
    element("developmentInfo").textContent = `패키지: ${installed.packageName}\nversionCode: ${installed.versionCode}\nAndroid API: ${installed.sdkInt}\n서명 SHA-256: ${installed.signingCertificateSha256}${updateSession?.user?.id ? `\n테스트 기기 ID: ${updateSession.user.id}` : ""}`;
  }

  function setModal(target, visible) {
    target.hidden = !visible;
    backdrop.hidden = !(visible || !settings.hidden || !dialog.hidden);
  }

  async function installedInfo() {
    const plugin = nativeUpdater();
    if (!plugin) throw new Error("Android 앱에서만 업데이트를 확인할 수 있습니다.");
    installed = await plugin.getInstalledInfo();
    element("currentVersion").textContent = `${installed.versionName} (${installed.versionCode})`;
    element("releaseChannel").textContent = installed.releaseChannel || "production";
    renderDevelopmentInfo();
    return installed;
  }

  function storedSession() { try { return JSON.parse(localStorage.getItem(UPDATE_SESSION_KEY) || "null"); } catch { return null; } }
  function saveSession(session) { updateSession = session; localStorage.setItem(UPDATE_SESSION_KEY, JSON.stringify(session)); renderDevelopmentInfo(); }
  async function ensureTestSession() {
    if ((installed?.releaseChannel || "production") !== "test") return null;
    let session = updateSession || storedSession();
    if (session?.access_token && Number(session.expires_at || 0) * 1000 > Date.now() + 60000) { updateSession = session; return session; }
    if (session?.refresh_token) {
      const refresh = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: session.refresh_token }) });
      if (refresh.ok) { session = await refresh.json(); saveSession(session); return session; }
    }
    const signup = await fetch(`${SUPABASE_URL}/auth/v1/signup`, { method: "POST", headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: "{}" });
    if (!signup.ok) throw new Error("테스트 기기 인증을 만들지 못했습니다. Supabase Anonymous Sign-In 설정을 확인해주세요.");
    const body = await signup.json(); session = body.session || body;
    if (!session?.access_token || !session?.user?.id) throw new Error("테스트 기기 인증 응답이 올바르지 않습니다.");
    saveSession(session); return session;
  }
  function releaseHeaders(extra = {}) { const token = updateSession?.access_token || SUPABASE_ANON_KEY; return { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, ...extra }; }
  async function requestTestAccess() {
    if (!updateSession?.user?.id || installed.releaseChannel !== "test") return;
    await fetch(`${SUPABASE_URL}/rest/v1/app_release_access_requests?on_conflict=user_id`, { method: "POST", headers: releaseHeaders({ "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" }), body: JSON.stringify({ user_id: updateSession.user.id, package_name: installed.packageName, device_label: `${installed.packageName} ${installed.versionName}`, status: "PENDING", requested_at: new Date().toISOString(), updated_at: new Date().toISOString() }) }).catch(() => null);
  }

  async function fetchReleases() {
    await ensureTestSession();
    if (installed.releaseChannel === "test") await requestTestAccess();
    const channel = encodeURIComponent(installed.releaseChannel || "production");
    const packageName = encodeURIComponent(installed.packageName);
    const select = "id,package_name,version_code,version_name,engine_version,git_commit,release_notes,apk_storage_path,apk_size,apk_sha256,signing_certificate_sha256,release_channel,status,published_at,created_at,min_android_sdk";
    const url = `${SUPABASE_URL}/rest/v1/app_releases?select=${select}&platform=eq.android&package_name=eq.${packageName}&release_channel=eq.${channel}&status=eq.PUBLISHED&order=version_code.desc&limit=10`;
    const response = await fetch(url, { headers: releaseHeaders() });
    if (!response.ok) throw new Error("업데이트 서버에 연결하지 못했습니다.");
    history = await response.json();
    latest = history[0] || null;
    element("latestVersion").textContent = latest ? `${latest.version_name} (${latest.version_code})` : "등록된 버전 없음";
    element("releaseHistory").textContent = history.length ? history.map((item) => `${item.version_name} · ${formatDate(item.published_at)}\n${item.release_notes || "변경 내역 없음"}`).join("\n\n") : "게시된 업데이트가 없습니다.";
    return latest;
  }

  function showUpdate(release) {
    element("dialogCurrentVersion").textContent = installed.versionName;
    element("dialogLatestVersion").textContent = release.version_name;
    element("dialogDate").textContent = formatDate(release.published_at);
    element("dialogSize").textContent = formatBytes(release.apk_size);
    element("dialogNotes").textContent = release.release_notes || "안정성 및 기능 개선";
    element("updateError").hidden = true;
    element("downloadStatus").hidden = true;
    setModal(settings, false);
    setModal(dialog, true);
  }

  async function check({ manual = false } = {}) {
    if (checking) return;
    if (!manual) {
      const last = Number(localStorage.getItem(LAST_CHECK_KEY) || 0);
      if (Date.now() - last < CHECK_INTERVAL_MS) return;
    }
    checking = true;
    try {
      if (!installed) await installedInfo();
      const release = await fetchReleases();
      localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
      const deferred = Number(localStorage.getItem(DEFERRED_KEY) || 0);
      if (release && Number(release.version_code) > Number(installed.versionCode) && (manual || deferred !== Number(release.version_code))) showUpdate(release);
      else if (manual) alert(release && Number(release.version_code) <= Number(installed.versionCode) ? "현재 최신 버전을 사용하고 있습니다." : "사용 가능한 업데이트가 없습니다.");
    } catch (error) {
      if (manual) alert(error.message || "업데이트 확인에 실패했습니다.");
      console.warn("Non-blocking update check failed", error);
    } finally { checking = false; }
  }

  async function signedUrl(storagePath) {
    const encoded = String(storagePath).split("/").map(encodeURIComponent).join("/");
    const response = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/app-releases/${encoded}`, {
      method: "POST", headers: releaseHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ expiresIn: 300 })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.signedURL) throw new Error("APK 다운로드 권한을 확인하지 못했습니다.");
    return body.signedURL.startsWith("http") ? body.signedURL : `${SUPABASE_URL}/storage/v1${body.signedURL}`;
  }

  async function updateNow() {
    if (!latest) return;
    const button = element("updateNow");
    button.disabled = true;
    element("updateLater").disabled = true;
    element("downloadStatus").hidden = false;
    element("updateError").hidden = true;
    try {
      const url = await signedUrl(latest.apk_storage_path);
      element("downloadStatusText").textContent = "APK 다운로드 및 검증 중";
      const result = await nativeUpdater().downloadAndInstall({ signedUrl: url, packageName: latest.package_name || installed.packageName,
        versionCode: Number(latest.version_code), size: Number(latest.apk_size), sha256: latest.apk_sha256,
        signingCertificateSha256: latest.signing_certificate_sha256 });
      pendingInstallPermission = result.status === "permission_required";
      element("downloadStatusText").textContent = pendingInstallPermission ? "설치 권한을 허용한 뒤 앱으로 돌아오세요." : "Android 설치 화면을 열었습니다.";
    } catch (error) {
      element("updateError").textContent = error.message || "업데이트를 설치하지 못했습니다.";
      element("updateError").hidden = false;
      button.disabled = false;
      element("updateLater").disabled = false;
    }
  }

  async function onResume() {
    if (pendingInstallPermission) {
      try {
        const permission = await nativeUpdater().getInstallPermissionStatus();
        if (permission.granted) { pendingInstallPermission = false; await nativeUpdater().resumeInstall(); return; }
      } catch {}
    }
    await check();
  }

  function refreshEngineVersion() {
    let version = window.BanquetLayoutEngine?.ENGINE_VERSION || "엔진 정보 없음";
    try { version = frame.contentWindow?.BanquetLayoutEngine?.ENGINE_VERSION || frame.contentWindow?.BANQUET_LAYOUT_ENGINE?.ENGINE_VERSION || version; } catch {}
    element("engineVersion").textContent = version;
  }

  function logout() {
    try {
      frame.contentWindow?.localStorage?.removeItem("banquetErpCurrentUser.v1");
      frame.contentWindow?.location?.reload();
    } catch { frame.src = "./web/index.html"; }
    setModal(settings, false);
  }

  async function initialize() {
    element("settingsButton").addEventListener("click", async () => { setModal(settings, true); try { await installedInfo(); await fetchReleases(); } catch (error) { element("latestVersion").textContent = "확인 실패"; } refreshEngineVersion(); });
    element("settingsClose").addEventListener("click", () => setModal(settings, false));
    backdrop.addEventListener("click", () => { if (!element("updateNow").disabled) { setModal(settings, false); setModal(dialog, false); } });
    element("manualUpdateCheck").addEventListener("click", () => check({ manual: true }));
    element("updateNow").addEventListener("click", updateNow);
    element("updateLater").addEventListener("click", () => { if (latest) localStorage.setItem(DEFERRED_KEY, String(latest.version_code)); setModal(dialog, false); });
    element("logoutButton").addEventListener("click", logout);
    nativeUpdater()?.addListener("downloadProgress", ({ percent }) => { element("downloadProgress").value = percent; element("downloadPercent").textContent = `${percent}%`; });
    window.Capacitor?.Plugins?.App?.addListener("resume", onResume);
    try { await installedInfo(); await check(); } catch (error) { console.warn("Updater initialization skipped", error); }
  }

  return { initialize, check, refreshEngineVersion };
}
