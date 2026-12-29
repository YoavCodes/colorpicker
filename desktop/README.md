# Colorpicker on Electrobun

This Linux X11 target runs the existing HTML, CSS and color logic with Bun and system WebKit. It includes a palette window, settings, history, color and alpha controls, shades, clipboard shortcuts and an on-demand native eyedropper. The original Electron entry point is still available.

## Local build

Install Bun 1.3, a C compiler, Xlib development headers and the native dependencies required by Electrobun 2.0.8 on Linux. Run these commands from this directory.

```sh
bun install --frozen-lockfile
bun test test/color.test.ts test/profile.test.ts
bun run dev
```

Run `bun run pack` for a stable-channel build. The bundled X11 executable needs libX11 at runtime. The Electrobun target has its own lockfile. It does not need the root Electron installation, robotjs or iohook.

## Review

- Type a HEX value or move the sliders. Ctrl+W copies HEX, Ctrl+Shift+W copies RGB or RGBA, and Ctrl+Shift+V applies a HEX value from the clipboard. Ctrl+N inverts the selected color.
- Use Ctrl+S to save to the last palette and Ctrl+Shift+B to open Colorsbook. Right-click a color or category to delete it. Ctrl+T toggles shades.
- Ctrl+P activates the eyedropper. Click to select a pixel, or use Escape or right-click to cancel. The helper closes its display connection at the end of each selection.
- Open Settings with Ctrl+comma. Under Colorsbook, import a copy of an existing colorpicker.json or export a new JSON file to a chosen folder. Imports replace the separate Electrobun profile after confirmation. A backup is saved beside an existing profile before replacement or reset. A damaged profile opens in read-only mode.
- Right-click the main window for additional commands. Ctrl+Q exits.

## Isolated tests

The X11 integration suite requires Xvfb, xauth, xdotool, xsetroot, a C compiler and Xlib headers. It only runs when explicitly enabled with the following environment. It creates a private X server, verifies access control and geometry, and tests the helper against synthetic colors. Leave display 194 free.

```sh
env -i PATH="$PATH" HOME=/nonexistent DISPLAY=:194 XAUTHORITY=/dev/null XDG_SESSION_TYPE=x11 bun test
```

## Scope

Validated on Linux ARM64 with X11. Screen sampling on Wayland, Windows and macOS needs separate platform support. Touch Bar, system menu integration and automatic update polling are outside this target. Settings links to the upstream releases page. Window-manager behavior such as maximization and always-on-top should be checked on a real desktop.
