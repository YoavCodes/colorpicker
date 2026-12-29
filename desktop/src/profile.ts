import {
  closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync,
  renameSync, unlinkSync, writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, extname, isAbsolute, join, resolve } from "node:path";
import createDefaults from "../../src/defaults.js";

const limit = 4 * 1024 * 1024;
const tools = new Set(["top", "picker", "tags", "shade", "random", "clean", "settings"]);
const sections = ["colorpicker", "colorsbook", "picker"] as const;
type Section = typeof sections[number];
type State = {
  colorpicker: {
    tools: string[];
    size: { width: number; height: number };
    pos?: { x: number; y: number };
    buttonsPosition: string;
    buttonsType: string;
    lastColor: string;
    history: string[];
    colorfullApp: boolean;
  };
  colorsbook: { colors: Record<string, string[]> };
  picker: { realTime: boolean; realtime: boolean };
};

function check(valid: unknown, field: string): asserts valid {
  if (!valid) throw new Error("Invalid Colorpicker " + field);
}

function object(value: unknown, keys?: readonly string[]): asserts value is Record<string, unknown> {
  check(value && typeof value === "object" && !Array.isArray(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)), "object");
  if (keys) check(Object.keys(value).every(key => keys.includes(key)), "settings keys");
}

// The hex text input sends six digits without '#'. The palette and eyedropper
// include it. Accept both representations from existing Electron profiles.
function color(value: unknown): value is string {
  return typeof value === "string" && /^#?(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(value);
}

function normalize(raw: unknown): State {
  object(raw, sections);
  check(Object.keys(raw).length, "profile");
  const defaults = createDefaults();
  const { colorpicker = {}, colorsbook = {}, picker = {} } = raw;
  object(colorpicker, [...Object.keys(defaults.colorpicker), "pos"]);
  object(colorsbook, ["colors"]);
  object(picker, ["realTime", "realtime"]);
  check([colorpicker, colorsbook, picker].some(group => Object.keys(group).length), "empty profile");
  const cp = { ...defaults.colorpicker, ...colorpicker } as State["colorpicker"];
  check(["left", "right"].includes(cp.buttonsPosition), "button position");
  check(["windows", "linux", "osx"].includes(cp.buttonsType), "button type");
  check(typeof cp.colorfullApp === "boolean", "appearance");
  check(Array.isArray(cp.tools) && cp.tools.length <= tools.size && [...cp.tools].every(tool => tools.has(tool)) &&
    cp.tools.length === new Set(cp.tools).size, "tools");
  check(color(cp.lastColor) && Array.isArray(cp.history) && [...cp.history].every(color), "color history");
  object(cp.size, ["width", "height"]);
  check([cp.size.width, cp.size.height].every(n => Number.isInteger(n) && n > 0 && n <= 32768), "size");
  if (cp.pos !== undefined) {
    object(cp.pos, ["x", "y"]);
    check([cp.pos.x, cp.pos.y].every(n => Number.isInteger(n) && Math.abs(n) < 1_000_000), "position");
  }
  // Electron's default is realTime, but its settings dialog writes realtime.
  check(Object.values(picker).every(value => typeof value === "boolean"), "picker setting");
  const realtime = picker.realtime ?? picker.realTime ?? defaults.picker.realTime;
  const { colors = defaults.colorsbook.colors } = colorsbook;
  object(colors);
  const palettes: Record<string, string[]> = {};
  for (const [name, values] of Object.entries(colors)) {
    // Upstream uses the name as both text and a double-quoted HTML attribute.
    check(name.trim() && name.length <= 256 && !/[<>"\x00-\x1f]/.test(name) &&
      !Object.hasOwn(Object.prototype, name) && name !== "prototype", "palette name");
    if (values === undefined) continue; // The delete-category event clears its entry.
    check(Array.isArray(values) && [...values].every(color), "palette colors");
    palettes[name] = values.map(value => value.startsWith("#") ? value : "#" + value);
  }
  return { colorpicker: cp, colorsbook: { colors: palettes }, picker: { realtime, realTime: realtime } };
}

function read(path: string): string | null {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return null;
  check(stat.isFile() && stat.size <= limit, "file or size (maximum 4 MiB)");
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(path));
}

function writeNew(path: string, text: string) {
  const fd = openSync(path, "wx", 0o600);
  try {
    writeFileSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

export class Profile {
  readonly path: string;
  readonly warning: string | null = null;
  private state = normalize(createDefaults());
  private original: string | null = null;
  private legacy = false;

  constructor(directory: string) {
    this.path = resolve(directory, "colorpicker.json");
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    try {
      this.original = read(this.path);
      if (this.original !== null) {
        const parsed = JSON.parse(this.original.replace(/^\uFEFF/, ""));
        this.state = normalize(parsed);
        this.legacy = JSON.stringify(parsed) !== JSON.stringify(this.state);
      }
    } catch {
      this.warning = "Cannot load " + this.path + ". Using read-only defaults. Move or repair the file and restart.";
    }
  }

  snapshot(): State { return structuredClone(this.state); }

  get<K extends keyof State["colorpicker"]>(key: K): State["colorpicker"][K];
  get<S extends Section, K extends keyof State[S]>(key: K, section: S): State[S][K];
  get(key: string, section: Section = "colorpicker") {
    const group = this.state[section];
    if (!sections.includes(section) || !Object.hasOwn(group, key)) return undefined;
    return structuredClone((group as Record<string, unknown>)[key]);
  }

  add(patch: unknown, section: Section = "colorpicker") {
    check(sections.includes(section), "section");
    object(patch);
    const changes = structuredClone(patch);
    if (section === "picker" && Object.hasOwn(changes, "realTime") && !Object.hasOwn(changes, "realtime")) {
      changes.realtime = changes.realTime;
    }
    this.commit({ ...this.state, [section]: { ...this.state[section], ...changes } });
  }

  saveColor(hex: unknown) {
    check(color(hex), "color");
    const colors = this.get("colors", "colorsbook");
    const name = Object.keys(colors).at(-1) ?? "flat";
    (colors[name] ??= []).push(hex);
    this.add({ colors }, "colorsbook");
  }

  importBackup(path: string) {
    check(isAbsolute(path) && extname(path).toLowerCase() === ".json" && resolve(path) !== this.path, "backup path");
    const text = read(path);
    check(text !== null, "backup");
    this.commit(JSON.parse(text.replace(/^\uFEFF/, "")), true);
  }

  reset() { this.commit(createDefaults(), true); }

  private commit(raw: unknown, backup = false) {
    if (this.warning) throw new Error(this.warning);
    const state = normalize(raw);
    const text = JSON.stringify(state);
    check(Buffer.byteLength(text) <= limit, "file size");
    if (read(this.path) !== this.original) throw new Error("Colorpicker settings changed on disk. Restart before saving.");
    if (text === this.original) return;
    // Preserve the exact previous bytes before migrations, imports and reset.
    if ((this.legacy || backup) && this.original !== null) {
      writeNew(join(dirname(this.path), "colorpicker.backup-" + randomUUID() + ".json"), this.original);
    }
    const temp = this.path + "." + randomUUID() + ".tmp";
    try {
      writeNew(temp, text);
      renameSync(temp, this.path);
    } finally {
      if (lstatSync(temp, { throwIfNoEntry: false })) unlinkSync(temp);
    }
    this.original = text;
    this.state = state;
    this.legacy = false;
  }
}
