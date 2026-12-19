import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "..");
const repoRoot = resolve(appRoot, "..");
const args = Object.fromEntries(process.argv.slice(2).map((item) => { const [key, ...rest] = item.replace(/^--/, "").split("="); return [key, rest.join("=") || true]; }));
const versionName = String(args.version || "");
const versionCode = Number(args.code || 0);
const channel = String(args.channel || "test");
const notes = String(args.notes || "");
const publish = args.publish === "true";
if (!/^\d+\.\d+\.\d+$/.test(versionName) || !Number.isInteger(versionCode) || versionCode < 1) throw new Error("--version=x.y.z와 --code=정수를 지정하세요.");
if (!["production", "test"].includes(channel)) throw new Error("--channel은 production 또는 test여야 합니다.");

const javaHome = process.env.VENEZIA_JAVA_HOME || process.env.JAVA_HOME;
const androidSdk = process.env.VENEZIA_ANDROID_SDK || process.env.ANDROID_SDK_ROOT;
if (!javaHome || !androidSdk) throw new Error("VENEZIA_JAVA_HOME과 VENEZIA_ANDROID_SDK를 설정하세요.");
const env = { ...process.env, JAVA_HOME: javaHome, ANDROID_SDK_ROOT: androidSdk };
const require = createRequire(import.meta.url);
const engine = require(resolve(repoRoot, "outputs/vendor/banquet-layout-engine/banquet-layout-engine.umd.js"));
const engineVersion = String(engine.ENGINE_VERSION || "");
if (!/^\d+\.\d+\.\d+$/.test(engineVersion)) throw new Error("Grokbot 엔진 버전을 번들에서 확인하지 못했습니다.");
const run = (file, commandArgs, cwd = repoRoot) => execFileSync(file, commandArgs, { cwd, env, stdio: "inherit" });
const capture = (file, commandArgs, cwd = repoRoot) => execFileSync(file, commandArgs, { cwd, env, encoding: "utf8" }).trim();
const runBatch = (file, commandArgs, cwd) => execFileSync("cmd.exe", ["/d", "/c", file, ...commandArgs], { cwd, env, stdio: "inherit" });
const captureBatch = (file, commandArgs, cwd) => execFileSync("cmd.exe", ["/d", "/c", file, ...commandArgs], { cwd, env, encoding: "utf8" }).trim();

run(process.execPath, [resolve(repoRoot, "tests/grokbot-layout-integration.test.cjs")]);
run(process.execPath, [resolve(repoRoot, "tests/common-image-viewer.browser.test.mjs")]);
run(process.execPath, [resolve(appRoot, "scripts/prepare-web.mjs")]);
run(process.execPath, [resolve(appRoot, "node_modules/@capacitor/cli/dist/index.js"), "sync", "android"], appRoot);
runBatch(resolve(appRoot, "android/gradlew.bat"), [`-PappVersionName=${versionName}`, `-PappVersionCode=${versionCode}`, `-PappReleaseChannel=${channel}`, "assembleDebug"], resolve(appRoot, "android"));

const apk = resolve(appRoot, "android/app/build/outputs/apk/debug/app-debug.apk");
const bytes = await readFile(apk);
const size = (await stat(apk)).size;
const sha256 = createHash("sha256").update(bytes).digest("hex");
const aapt = resolve(androidSdk, "build-tools/35.0.0/aapt.exe");
const apksigner = resolve(androidSdk, "build-tools/35.0.0/apksigner.bat");
const badging = capture(aapt, ["dump", "badging", apk]);
const packageMatch = badging.match(/package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'/);
if (!packageMatch || packageMatch[1] !== "com.venezia.banquet" || Number(packageMatch[2]) !== versionCode || packageMatch[3] !== versionName) throw new Error("빌드된 APK의 패키지 또는 버전 검증에 실패했습니다.");
const minSdkMatch = badging.match(/sdkVersion:'(\d+)'/);
if (!minSdkMatch) throw new Error("APK 최소 Android SDK를 확인하지 못했습니다.");
const minAndroidSdk = Number(minSdkMatch[1]);
const signerOutput = captureBatch(apksigner, ["verify", "--print-certs", apk]);
const signerMatch = signerOutput.match(/Signer #1 certificate SHA-256 digest:\s*([0-9a-f]+)/i);
const signer = signerMatch?.[1]?.toLowerCase();
const expectedSigner = "3795080b72c06984f334a7a92db8ee048e56c05f78adf935451b726da5b9bb30";
if (signer !== expectedSigner) throw new Error(`서명 인증서가 사무실 키와 다릅니다: ${signer || "unknown"}`);
const commit = capture("git", ["rev-parse", "HEAD"]);
const storagePath = `android/com.venezia.banquet/${channel}/${versionCode}-${versionName}-${sha256.slice(0, 12)}.apk`;
const artifactDir = resolve(appRoot, "release-artifacts");
await mkdir(artifactDir, { recursive: true });
const artifact = resolve(artifactDir, `Venezia_Banquet_V${versionName}.apk`);
await copyFile(apk, artifact);
const manifest = { platform: "android", package_name: "com.venezia.banquet", version_code: versionCode, version_name: versionName,
  engine_version: engineVersion, git_commit: commit, release_notes: notes, apk_storage_path: storagePath,
  apk_size: size, apk_sha256: sha256, signing_certificate_sha256: signer, min_android_sdk: minAndroidSdk,
  release_channel: channel, status: "DRAFT", published_at: null };
await writeFile(resolve(artifactDir, `Venezia_Banquet_V${versionName}.json`), JSON.stringify(manifest, null, 2));

if (publish) {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error("게시에는 SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY가 필요합니다.");
  const apiHeaders = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
  const publishedManifest = { ...manifest, status: "PUBLISHED", published_at: new Date().toISOString() };
  const exists = await fetch(`${url}/rest/v1/app_releases?select=id&platform=eq.android&package_name=eq.com.venezia.banquet&release_channel=eq.${channel}&version_code=eq.${versionCode}`, { headers: apiHeaders });
  if (!exists.ok) throw new Error("기존 릴리스 확인에 실패했습니다.");
  if ((await exists.json()).length) throw new Error("동일 채널/versionCode 릴리스가 이미 존재합니다. 덮어쓰지 않습니다.");
  const upload = await fetch(`${url}/storage/v1/object/app-releases/${storagePath.split("/").map(encodeURIComponent).join("/")}`, {
    method: "POST", headers: { ...apiHeaders, "Content-Type": "application/vnd.android.package-archive", "x-upsert": "false" }, body: bytes
  });
  if (!upload.ok) throw new Error(`APK 업로드 실패: ${upload.status}`);
  const insert = await fetch(`${url}/rest/v1/app_releases`, { method: "POST", headers: { ...apiHeaders, "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(publishedManifest) });
  if (!insert.ok) {
    await fetch(`${url}/storage/v1/object/app-releases/${storagePath.split("/").map(encodeURIComponent).join("/")}`, { method: "DELETE", headers: apiHeaders });
    throw new Error(`릴리스 등록 실패: ${insert.status}`);
  }
  Object.assign(manifest, publishedManifest);
  await writeFile(resolve(artifactDir, `Venezia_Banquet_V${versionName}.json`), JSON.stringify(manifest, null, 2));
}

console.log(JSON.stringify({ artifact, ...manifest }, null, 2));
