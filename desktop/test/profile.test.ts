import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, readdirSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import createDefaults from "../../src/defaults.js";
import { Profile } from "../src/profile";

const dirs: string[] = [];
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "colorpicker-test-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const text = (path: string) => readFileSync(path, "utf8");
const backups = (dir: string) => readdirSync(dir).filter(name => name.startsWith("colorpicker.backup-")).map(name => text(join(dir, name)));

test("platform defaults create independent copies of both original palettes", () => {
  expect(createDefaults("win32").colorpicker.buttonsType).toBe("windows");
  expect(createDefaults("darwin").colorpicker.buttonsPosition).toBe("left");
  expect(createDefaults("linux").colorpicker.buttonsType).toBe("linux");
  const profile = new Profile(fixture());
  expect(profile.get("lastColor")).toBe("#00AEEF");
  expect(profile.get("realtime", "picker")).toBe(true);
  const colors = profile.get("colors", "colorsbook");
  expect(colors.flat).toHaveLength(11);
  expect(colors.pastel).toHaveLength(11);
  colors.flat.push("#fff");
  expect(profile.get("colors", "colorsbook")).toEqual(createDefaults().colorsbook.colors);
});

test("preference ordering, geometry, history and palettes survive a restart", () => {
  const dir = fixture();
  const profile = new Profile(dir);
  const changes = {
    lastColor: "ABCDEF", history: ["ABCDEF", "#123", "#abcDEF"], colorfullApp: true,
    tools: ["clean", "random", "picker"], buttonsType: "osx", buttonsPosition: "left",
    pos: { x: -560, y: 217 }, size: { width: 600, height: 230 },
  };
  profile.add(changes);
  profile.add({ realtime: false }, "picker");
  profile.add({ colors: { old: undefined, "冬 雪": ["#FFF"], latest: [] } }, "colorsbook");
  profile.saveColor("#F0F0F0");
  const restart = new Profile(dir);
  expect(restart.snapshot()).toEqual(profile.snapshot());
  expect(restart.snapshot().colorpicker).toEqual(changes);
  expect(restart.get("realTime", "picker")).toBe(false);
  expect(restart.get("colors", "colorsbook")).toEqual({ "冬 雪": ["#FFF"], latest: ["#F0F0F0"] });
  expect(readdirSync(dir)).toEqual(["colorpicker.json"]);
  restart.add({ realTime: true }, "picker");
  expect(new Profile(dir).get("realtime", "picker")).toBe(true);
});

test("explicit import reads legacy JSON once, preserves the source and backs up the destination", () => {
  const file = join(fixture(), "colorpicker.json");
  const input = JSON.stringify({
    colorpicker: { lastColor: "#e32", history: ["#e32"] },
    colorsbook: { colors: { sample: ["#aBc"] } },
    picker: { realTime: true, realtime: false }
  });
  writeFileSync(file, input);
  const dir = fixture();
  const profile = new Profile(dir);
  profile.saveColor("#123");
  const previous = text(profile.path);
  profile.importBackup(file);
  expect(backups(dir)).toContain(previous);
  const backup = readdirSync(dir).find(name => name.startsWith("colorpicker.backup-"))!;
  const recovered = new Profile(fixture());
  recovered.importBackup(join(dir, backup));
  expect(recovered.snapshot()).toEqual(JSON.parse(previous));
  expect(text(file)).toBe(input);
  const imported = new Profile(dir);
  expect(imported.get("lastColor")).toBe("#e32");
  expect(imported.get("realTime", "picker")).toBe(false);
  expect(imported.get("tools")).toEqual(createDefaults().colorpicker.tools);
  imported.reset();
  expect(new Profile(dir).get("colors", "colorsbook")).toEqual(createDefaults().colorsbook.colors);
  expect(text(file)).toBe(input);
});

test("existing legacy bytes survive migration and damaged files stay read-only", () => {
  const dir = fixture();
  const path = join(dir, "colorpicker.json");
  const original = JSON.stringify(createDefaults(), null, 2);
  writeFileSync(path, original);
  const profile = new Profile(dir);
  expect(text(path)).toBe(original);
  profile.add({ buttonsType: "osx" });
  expect(backups(dir)).toContain(original);
  for (const input of ["{broken", "null", '{"unrecognized":1}', '{"colorpicker":{"history":1}}']) {
    writeFileSync(path, input);
    const damaged = new Profile(dir);
    expect(damaged.warning).toContain("read-only");
    expect(() => damaged.reset()).toThrow();
    expect(() => damaged.add({ lastColor: "#abc" })).toThrow();
    expect(text(path)).toBe(input);
  }
});

test("bad input or concurrent changes never replace valid data or mutate active state", () => {
  const dir = fixture();
  const profile = new Profile(dir);
  profile.saveColor("#123");
  const original = text(profile.path);
  const before = profile.snapshot();
  const file = join(fixture(), "colorpicker.json");
  for (const invalid of [
    {}, { colorpicker: { tools: ["unknown"] } }, { colorpicker: { pos: { x: 1 } } },
    { picker: { realtime: "on" } }, { colorsbook: { colors: { '"><img>': [] } } },
    JSON.parse('{"colorsbook":{"colors":{"__proto__":[]}}}'),
    { colorpicker: { lastColor: "nothex" } }, { colorsbook: { colors: { test: ["red;"] } } },
  ]) {
    writeFileSync(file, JSON.stringify(invalid));
    expect(() => profile.importBackup(file)).toThrow();
  }
  truncateSync(file, 4 * 1024 * 1024 + 1);
  expect(() => profile.importBackup(file)).toThrow();
  expect(() => profile.importBackup(profile.path)).toThrow();
  expect(() => profile.add({ tools: ["top", "top"] })).toThrow();
  expect(() => profile.saveColor("x")).toThrow();
  expect(text(profile.path)).toBe(original);
  writeFileSync(profile.path, "external");
  expect(() => profile.saveColor("#fff")).toThrow();
  expect(text(profile.path)).toBe("external");
  expect(profile.snapshot()).toEqual(before);
});

test("invalid UTF-8 keeps original bytes, while explicit UTF-8 BOM imports are supported", () => {
  const dir = fixture();
  const path = join(dir, "colorpicker.json");
  const bytes = Buffer.concat([Buffer.from('{"colorsbook":{"colors":{"'), Buffer.from([0xff]), Buffer.from('":[]}}}')]);
  writeFileSync(path, bytes);
  const profile = new Profile(dir);
  expect(profile.warning).toContain("read-only");
  expect(() => profile.reset()).toThrow();
  expect(readFileSync(path)).toEqual(bytes);
  const input = "\uFEFF" + JSON.stringify({ colorpicker: { lastColor: "#DDD" } });
  writeFileSync(path, input);
  const loaded = new Profile(fixture());
  loaded.importBackup(path);
  expect(loaded.get("lastColor")).toBe("#DDD");
  expect(text(path)).toBe(input);
});
