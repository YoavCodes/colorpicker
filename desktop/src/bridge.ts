import { Electroview } from "../.hutch/devkit/api/browser/index.ts";

// Preserve the two-method preload API used by the existing UI.
const handlers = new Map<string, Set<Function>>();
function receive(channel: string, data?: unknown) {
  if (channel === "reload") return location.reload();
  for (const callback of handlers.get(channel) || []) callback({}, data);
}
const rpc = Electroview.defineRPC({
  handlers: {
    requests: {},
    messages: {
      event: ({ channel, data }) => receive(channel, data)
    }
  }
});
new Electroview({ rpc });
const send = (channel: string, data?: unknown) => rpc.send.action({ channel, data });
const hostActions = new Set(["launchPicker", "launchColorsbook", "showPreferences", "showMain", "applyClipboard", "quit", "reload"]);
function action(channel: string) {
  if (hostActions.has(channel)) send(channel);
  else if (location.pathname.endsWith("/colorpicker.html")) receive(channel);
  else send("shortcut", channel);
}
const keys: Record<string, string> = {
  "f": "shortPin", "s": "shortSave", "w": "shortCopyHex", "shift+w": "shortCopyRGB",
  "p": "launchPicker", "t": "shortShading", "m": "shortRandom", "n": "shortNegative",
  "shift+c": "showMain", "shift+b": "launchColorsbook", ",": "showPreferences",
  "shift+a": "showPreferences", "shift+v": "applyClipboard", "q": "quit", "r": "reload"
};
const menus: Record<string, string[][]> = {
  colorpickerMenu: [
    ["Pin to foreground", "shortPin"], ["Save color", "shortSave"],
    ["Copy HEX", "shortCopyHex"], ["Copy RGB", "shortCopyRGB"], ["Copy RGBA", "shortCopyRGBA"],
    ["Pick color", "launchPicker"], ["Toggle shading", "shortShading"],
    ["Random color", "shortRandom"], ["Negative color", "shortNegative"],
    ["Open Colorsbook", "launchColorsbook"], ["Preferences", "showPreferences"]
  ],
  colorMenu: [["Delete color", "deleteColor"]],
  categoryMenu: [["Delete category", "deleteCategory"]]
};
let x = 0, y = 0;
const closeMenu = () => document.getElementById("desktop-menu")?.remove();
document.addEventListener("contextmenu", e => {
  if (e.target instanceof HTMLInputElement) return;
  e.preventDefault();
  x = e.clientX;
  y = e.clientY;
}, true);
document.addEventListener("pointerdown", e => {
  if (!(e.target as Element).closest("#desktop-menu")) closeMenu();
}, true);
window.addEventListener("blur", closeMenu);
window.addEventListener("keydown", e => {
  if (e.key === "Escape") closeMenu();
  if (e.metaKey || e.ctrlKey) {
    const key = (e.shiftKey ? "shift+" : "") + e.key.toLowerCase();
    if (keys[key]) {
      e.preventDefault();
      action(keys[key]);
    }
  }
});
function openMenu(kind: string) {
  closeMenu();
  if (!Object.hasOwn(menus, kind)) return;
  const panel = document.createElement("div");
  panel.id = "desktop-menu";
  panel.role = "menu";
  for (const [label, channel] of menus[kind]) {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = () => {
      closeMenu();
      if (kind === "colorpickerMenu") action(channel);
      else receive(channel);
    };
    panel.append(button);
  }
  document.body.append(panel);
  panel.style.left = Math.max(4, Math.min(x, innerWidth - panel.offsetWidth - 4)) + "px";
  panel.style.top = Math.max(4, Math.min(y, innerHeight - panel.offsetHeight - 4)) + "px";
}
Object.assign(window, {
  api: Object.freeze({
    send(channel: string, data: unknown) {
      if (channel === "openMenu") openMenu(String(data));
      else send(channel, data);
    },
    on(channel: string, callback: Function) {
      if (!handlers.has(channel)) handlers.set(channel, new Set());
      handlers.get(channel)!.add(callback);
    }
  })
});
document.addEventListener("DOMContentLoaded", () => {
  const tab = document.getElementById("colorsbook-tab");
  if (!tab) return;
  for (const [text, channel] of [["Import profile…", "import"], ["Export profile…", "export"]]) {
    const button = document.createElement("button");
    button.textContent = text;
    button.onclick = () => send(channel);
    tab.append(button);
  }
  const updates = document.getElementById("update")!;
  const link = document.createElement("button");
  link.textContent = "View releases on GitHub";
  link.onclick = () => send("releases");
  updates.replaceChildren(link);
});
