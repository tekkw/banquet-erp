import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "..");
const repoRoot = resolve(appRoot, "..");
const outputRoot = resolve(repoRoot, "outputs");
const webRoot = resolve(appRoot, "www");

await rm(webRoot, { recursive: true, force: true });
await mkdir(resolve(webRoot, "web"), { recursive: true });
await cp(outputRoot, resolve(webRoot, "web"), { recursive: true });
await cp(resolve(appRoot, "web-src"), webRoot, { recursive: true });

for (const relativePath of ["web/index.html", "web/board/index.html"]) {
  const filePath = resolve(webRoot, relativePath);
  const html = await readFile(filePath, "utf8");
  const androidBridge = [
    "  <link rel=\"stylesheet\" href=\"/android-context.css\">",
    "  <script src=\"/android-context.js\"></script>",
    "  <script src=\"/native-compat.js\"></script>"
  ].join("\n");
  await writeFile(filePath, html.replace("</head>", `${androidBridge}\n</head>`));
}
console.log(`Prepared Android web assets at ${webRoot}`);
