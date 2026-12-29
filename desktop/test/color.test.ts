import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

// Evaluate the same classic script used by both WebKit and Electron.
const script = readFileSync(new URL("../../src/views/js/color.class.js", import.meta.url), "utf8");
const Color = runInNewContext(script + "\nColor;", {});

test("all channel values round-trip in color codes", () => {
  const color = new Color(0, 174, 239);
  expect(color.hex).toBe("#00AEEF");
  for (let i = 0; i < 256; i++) {
    const values = [i, 255 - i, (i * 73) % 256];
    const hex = color.getHexFromRGB(values);
    expect(hex).toMatch(/^#[A-F0-9]{6}$/);
    expect([...color.getRGBFromHex(hex)]).toEqual(values);
  }
});

test("shorthand inputs retain existing clipboard formats", () => {
  const color = new Color(1, 2, 3);
  color.setColorFromHex("#abf");
  expect(color.hex).toBe("#AABBFF");
  expect(color.getCSSFromRGB(color.rgb)).toBe("rgb(170, 187, 255)");
  color.setAlpha(0.5);
  expect(color.getCSSFromRGBA(color.getRGBAFromHex(color.hex))).toBe("rgba(170, 187, 255, 0.50)");
});

test("negative and grayscale transformations use upstream arithmetic", () => {
  const c = new Color(255, 0, 0);
  expect([...c.getGrayscale(c.rgb)]).toEqual([76, 76, 76]);
  c.setNegativeColor();
  expect(c.hex).toBe("#00FFFF");
  c.setNegativeColor();
  expect(c.hex).toBe("#FF0000");
});
