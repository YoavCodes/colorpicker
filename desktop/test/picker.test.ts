import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Never attach to a running display. The private server uses its own cookie,
// refuses TCP connections, and receives only synthetic colors and input.
// Invoke with DISPLAY=:194 XAUTHORITY=/dev/null XDG_SESSION_TYPE=x11 bun test test/picker.test.ts.
const available = process.platform === "linux" && process.env.DISPLAY === ":194" &&
    process.env.XAUTHORITY === "/dev/null" && process.env.XDG_SESSION_TYPE === "x11" &&
    ["Xvfb", "xauth", "xdotool", "xsetroot", "cc"].every(tool => Bun.which(tool));

describe.skipIf(!available)("packaged X11 picker on private Xvfb :194", () => {
    const display = ":194";
    let env: Record<string, string>;
    let verified = false;
    let dir: string;
    let server: Bun.Subprocess;
    let pickColor: typeof import("../src/picker").pickColor;

    function run(...cmd: string[]) {
        if (!env || env.DISPLAY !== display || env.XAUTHORITY !== join(dir, "Xauthority")) {
            throw Error("Private display configuration required");
        }
        if (cmd[0] === "xdotool" || cmd[0] === "xsetroot") {
            if (!verified || server.exitCode !== null) throw Error("Private Xvfb unavailable");
        }
        const result = Bun.spawnSync(cmd, { env });
        if (!result.success) throw Error(cmd[0] + " failed: " + result.stderr.toString());
    }

    beforeAll(async () => {
        if (existsSync("/tmp/.X11-unix/X194") || existsSync("/tmp/.X194-lock")) {
            throw Error("Private display :194 already in use. Refusing to connect.");
        }
        dir = mkdtempSync(join(tmpdir(), "colorpicker-x11-"));
        env = { DISPLAY: display, XAUTHORITY: join(dir, "Xauthority"), XDG_SESSION_TYPE: "x11",
            PATH: process.env.PATH!, LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH || "", HOME: dir };
        process.env.XAUTHORITY = env.XAUTHORITY;
        run("xauth", "-f", env.XAUTHORITY, "add", display, ".", randomBytes(16).toString("hex"));
        run("cc", "-O2", "-Wall", "-Wextra", "-Werror", "-DPICKER_XVFB_TEST", join(import.meta.dir, "../src/picker.c"),
            "-o", join(dir, "picker"), "-lX11");
        const bundle = await Bun.build({
            target: "bun", entrypoints: [join(import.meta.dir, "../src/picker.ts")],
            outdir: join(dir, "bun")
        });
        if (!bundle.success) throw new AggregateError(bundle.logs);
        ({ pickColor } = await import(join(dir, "bun/picker.js")));
        server = Bun.spawn(["Xvfb", display, "-screen", "0", "320x200x24", "-nolisten", "tcp",
            "-noreset", "-auth", env.XAUTHORITY], { env, stderr: "inherit" });
        const deadline = Date.now() + 2000;
        while (!existsSync("/tmp/.X11-unix/X194")) {
            if (server.exitCode !== null || Date.now() > deadline) throw Error("Xvfb did not start");
            await Bun.sleep(10);
        }
        const probe = ["xdotool", "getdisplaygeometry"];
        const unauthenticated = Bun.spawnSync(probe, { env: { ...env, XAUTHORITY: "/dev/null" } });
        const authenticated = Bun.spawnSync(probe, { env });
        if (unauthenticated.success || !authenticated.success ||
            authenticated.stdout.toString().trim() !== "320 200" || server.exitCode !== null) {
            throw Error("Private Xvfb cookie or dimensions unverifiable. Refusing input.");
        }
        verified = true;
        run("xdotool", "mousemove", "10", "15");
    });

    afterAll(async () => {
        if (server) {
            server.kill();
            await server.exited;
        }
        process.env.XAUTHORITY = "/dev/null";
        if (dir) rmSync(dir, { recursive: true, force: true });
    });

    test("previews movement and commits the exact pixel under the left click", async () => {
        run("xsetroot", "-solid", "#124680");
        const colors: string[] = [];
        const pending = pickColor(hex => {
            colors.push(hex);
            if (colors.length === 1) {
                run("xsetroot", "-solid", "#ccffaa");
                run("xdotool", "mousemove", "85", "95");
            } else {
                run("xsetroot", "-solid", "#930f2d");
                run("xdotool", "click", "1");
            }
        });
        expect(await pickColor()).toBeNull();
        expect(await pending).toBe("#930f2d");
        expect(colors).toEqual(["#124680", "#ccffaa"]);
    });

    test("Escape and right click cancel, releasing the pointer for another session", async () => {
        run("xsetroot", "-solid", "#930f2d");
        expect(await pickColor(() => run("xdotool", "key", "Escape"))).toBeNull();
        expect(await pickColor(() => run("xdotool", "click", "3"))).toBeNull();
        expect(await pickColor(() => run("xdotool", "click", "1"))).toBe("#930f2d");
    });

    test("a failed preview callback releases the grab", async () => {
        run("xsetroot", "-solid", "#930f2d");
        await expect(pickColor(() => { throw Error("view closed"); })).rejects.toThrow("view closed");
        expect(await pickColor(() => run("xdotool", "click", "1"))).toBe("#930f2d");
    });
});
