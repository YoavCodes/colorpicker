import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

process.chdir(import.meta.dir);
rmSync("out", { recursive: true, force: true });
mkdirSync("out/ui", { recursive: true });
for (const part of ["views", "ressources"]) {
  cpSync("../src/" + part, "out/ui/" + part, { recursive: true });
}
for (const name of ["colorpicker", "colorsbook", "settings"]) {
  const path = "out/ui/views/" + name + ".html";
  const head = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src views: 'self'; style-src views: 'self' 'unsafe-inline'; font-src views: 'self' data:; img-src views: 'self' data:">
    <link rel="stylesheet" href="./webview.css">
    <script src="./bridge.js"></script>`;
  const html = readFileSync(path, "utf8").replace("<head>", "<head>\n    " + head);
  writeFileSync(path, html);
}
cpSync("src/webview.css", "out/ui/views/webview.css");
const build = await Bun.build({
  entrypoints: ["src/bridge.ts"], target: "browser", format: "iife",
  outdir: "out/ui/views", minify: true,
});
if (!build.success) throw new AggregateError(build.logs);
if (process.platform === "linux") {
  execFileSync("cc", ["-O2", "src/picker.c", "-o", "out/picker", "-lX11"]);
}
