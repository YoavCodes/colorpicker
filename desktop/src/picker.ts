import { join } from "node:path";

// The Linux build copies the helper to Resources/app/picker, next to bun/.
// No display connection exists until the user explicitly invokes the picker.
let active = false;

export async function pickColor(onPreview?: (hex: string) => void): Promise<string | null> {
    if (active) return null;
    if (process.platform !== "linux" || !process.env.DISPLAY ||
        process.env.XDG_SESSION_TYPE === "wayland") {
        throw new Error("Screen color selection requires an X11 desktop.");
    }
    active = true;
    try {
        const child = Bun.spawn([join(import.meta.dir, "..", "picker")], {
            env: { ...process.env }, stdin: "pipe", stdout: "pipe", stderr: "ignore"
        });
        try {
            let selection: string | null = null;
            let pending = "";
            const decoder = new TextDecoder();
            for await (const bytes of child.stdout) {
                pending += decoder.decode(bytes, { stream: true });
                const lines = pending.split("\n");
                pending = lines.pop()!;
                for (const line of lines) {
                    if (!/^[~=]#[0-9a-f]{6}$/.test(line)) continue;
                    if (line[0] === "=") selection = line.slice(1);
                    else onPreview?.(line.slice(1));
                }
            }
            if (await child.exited !== 0) {
                throw new Error("Could not start the X11 color picker. Check the display and close any other active picker.");
            }
            return selection;
        } finally {
            // Closing our end also releases the pointer if a preview callback fails.
            child.stdin.end();
            await child.exited;
        }
    } finally {
        active = false;
    }
}
