import { BrowserView, BrowserWindow, Screen, Utils } from "electrobun/main";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { version } from "../../package.json";
import { Profile } from "./profile";
import { pickColor } from "./picker";

type Panel = "colorpicker" | "colorsbook" | "settings";
type View = { win: BrowserWindow; emit: (channel: string, data?: unknown) => void };
const windows = new Map<Panel, View>();
const profile = new Profile(Utils.paths.userData);
let picking = false;
let shading = false;
const shortcuts = new Set(["shortPin", "shortNegative", "shortSave", "shortRandom",
  "shortShading", "shortCopyHex", "shortCopyRGB", "shortCopyRGBA"]);

function geometry(panel: Panel) {
  const area = Screen.getPrimaryDisplay().workArea;
  const size = panel === "settings" ? { width: 700, height: 500 } :
    panel === "colorsbook" ? { width: 365, height: 400 } : profile.get("size");
  const width = Math.min(area.width || size.width, size.width);
  const height = Math.min(area.height || size.height, size.height);
  const pos = panel === "colorpicker" && profile.get("pos");
  if (pos && Screen.getAllDisplays().some(({ bounds: b }) =>
    pos.x >= b.x && pos.x + 64 < b.x + b.width && pos.y >= b.y && pos.y + 32 < b.y + b.height)) {
    return { x: pos.x, y: pos.y, width, height };
  }
  return { x: area.x + Math.round((area.width - width) / 2),
    y: area.y + Math.round((area.height - height) / 2), width, height };
}

function notify(panel: Panel, channel: string, data?: unknown) {
  windows.get(panel)?.emit(channel, data);
}

function error(reason: unknown) {
  return Utils.showMessageBox({ type: "error", title: "Colorpicker",
    message: reason instanceof Error ? reason.message : String(reason) });
}

function open(panel: Panel) {
  const current = windows.get(panel);
  if (current) {
    current.win.unminimize();
    current.win.show();
    return;
  }
  const rpc = BrowserView.defineRPC({
    handlers: { requests: {}, messages: {
      action: ({ channel, data }) => { handle(panel, channel, data).catch(error); }
    } }
  });
  const win = new BrowserWindow({
    title: { colorpicker: "Colorpicker", colorsbook: "Colorsbook", settings: "Settings Colorpicker" }[panel],
    url: "views://ui/views/" + panel + ".html",
    frame: geometry(panel),
    titleBarStyle: panel === "settings" ? "default" : "hidden",
    navigationRules: JSON.stringify(["^*", "views://ui/views/" + panel + ".html"]),
    rpc
  });
  windows.set(panel, { win, emit: (channel, data) => rpc.send.event({ channel, data }) });
  win.on("blur", () => notify(panel, "hasLooseFocus", true));
  win.on("focus", () => notify(panel, "hasLooseFocus", false));
  let timer: ReturnType<typeof setTimeout>;
  win.on("close", () => {
    clearTimeout(timer);
    windows.delete(panel);
    if (panel === "colorpicker") Utils.quit();
  });
  if (panel === "colorpicker") {
    function resized() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!windows.has(panel) || win.isMaximized() || profile.warning) return;
        const { x, y, width, height } = win.getFrame();
        const w = Math.max(width, 440), h = Math.max(height, shading ? 220 : 150);
        if (w !== width || h !== height) win.setSize(w, h);
        try { profile.add({ pos: { x, y }, size: { width: w, height: h } }); }
        catch (e) { error(e); }
      }, 250);
    }
    win.on("move", resized);
    win.on("resize", resized);
  }
}

async function choose() {
  if (picking) return;
  picking = true;
  const original = profile.get("lastColor");
  const preview = profile.get("realtime", "picker");
  try {
    const color = await pickColor(preview ? hex => notify("colorpicker", "previewColor", hex) : undefined);
    if (color) notify("colorpicker", "changeColor", color);
    else if (preview) notify("colorpicker", "previewColor", original);
  } catch (e) {
    notify("colorpicker", "previewColor", original);
    throw e;
  } finally {
    picking = false;
    windows.get("colorpicker")?.win.activate();
  }
}

async function transfer(operation: "import" | "export" | "resetPreferences") {
  if (operation === "export") {
    const [dir] = await Utils.openFileDialog({ canChooseDirectory: true, canChooseFiles: false,
      allowsMultipleSelection: false });
    if (!dir) return;
    const path = join(dir, "colorpicker-" + Date.now() + ".json");
    writeFileSync(path, JSON.stringify(profile.snapshot(), null, 2) + "\n", { flag: "wx", mode: 0o600 });
    await Utils.showMessageBox({ message: "Exported Colorpicker profile", detail: path });
    return;
  }
  let file: string | undefined;
  if (operation === "import") {
    [file] = await Utils.openFileDialog({ canChooseDirectory: false, canChooseFiles: true,
      allowsMultipleSelection: false, allowedFileTypes: "json" });
    if (!file) return;
  }
  const { response } = await Utils.showMessageBox({
    type: "warning", message: file ? "Replace your profile with this backup?" : "Reset all colors and preferences?",
    detail: file || "Your current palettes, history and settings will be reset.",
    buttons: ["Cancel", file ? "Import" : "Reset"], defaultId: 0, cancelId: 0
  });
  if (response !== 1) return;
  if (file) profile.importBackup(file);
  else profile.reset();
  for (const view of windows.values()) view.emit("reload");
}

async function handle(panel: Panel, channel: string, data: unknown) {
  const view = windows.get(panel);
  if (!view) return;
  const { win, emit } = view;
  if (channel === "init-" + panel) {
    const p = profile.snapshot();
    const cp = p.colorpicker;
    emit("init", {
      posButton: cp.buttonsPosition, typeButton: cp.buttonsType, color: cp.lastColor,
      tools: cp.tools, history: cp.history, colorfullApp: cp.colorfullApp, colors: p.colorsbook.colors,
      versions: { colorpicker: version }, realtime: p.picker.realtime
    });
    if (panel === "colorpicker" && profile.warning) await error(profile.warning);
    return;
  }
  if (channel === "close-" + panel) return win.close();
  if (channel === "minimize-" + panel) return win.minimize();
  if (channel === "maximize-" + panel) return win.isMaximized() ? win.unmaximize() : win.maximize();
  switch (channel) {
    case "quit": return Utils.quit();
    case "reload": return emit("reload");
    case "launchPicker": return choose();
    case "launchColorsbook": return open("colorsbook");
    case "showPreferences": return open("settings");
    case "showMain": return open("colorpicker");
    case "shortcut":
      if (typeof data === "string" && shortcuts.has(data)) notify("colorpicker", data);
      return;
    case "applyClipboard": {
      const hex = Utils.clipboardReadText()?.trim();
      if (hex && /^#?([\da-f]{3}|[\da-f]{6})$/i.test(hex)) notify("colorpicker", "changeColor", hex);
      return;
    }
  }
  if (panel === "colorpicker") {
    switch (channel) {
      case "changeLastColor": return profile.add({ lastColor: data });
      case "changeHistory": return profile.add({ history: data });
      case "saveColor":
        if (typeof data === "string") {
          profile.saveColor(data);
          notify("colorsbook", "reload");
        }
        return;
      case "clipboard":
        if (typeof data === "string" && data.length < 128) Utils.clipboardWriteText(data);
        return;
      case "setOnTop": return win.setAlwaysOnTop(data === true);
      case "shadingActive": {
        shading = data === true;
        const { width, height } = win.getFrame();
        if (shading && height < 220) win.setSize(width, 220);
        return;
      }
    }
  }
  if (panel === "colorsbook") {
    if (channel === "save-colorsbook") profile.add({ colors: data }, "colorsbook");
    if (channel === "colorsbook-change-color" && typeof data === "string" && /^#([\da-f]{3}|[\da-f]{6})$/i.test(data)) {
      notify("colorpicker", "previewColor", data);
    }
  }
  if (panel !== "settings") return;
  switch (channel) {
    case "set-position":
      profile.add({ buttonsPosition: data });
      for (const target of ["colorpicker", "colorsbook"] as const) notify(target, "changePosition", data);
      return;
    case "set-type-icon":
      profile.add({ buttonsType: data });
      for (const target of ["colorpicker", "colorsbook"] as const) notify(target, "changeTypeIcons", data);
      return;
    case "set-colorfull-app":
      profile.add({ colorfullApp: data });
      return notify("colorpicker", "changeColorfullApp", data);
    case "set-realtime": return profile.add({ realtime: data }, "picker");
    case "changeTools":
      profile.add({ tools: data });
      return notify("colorpicker", channel, data);
    case "import": case "export": case "resetPreferences": return transfer(channel);
    case "releases": return Utils.openExternal("https://github.com/Toinane/colorpicker/releases");
  }
}

open("colorpicker");
