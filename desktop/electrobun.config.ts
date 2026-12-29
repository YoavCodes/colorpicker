import { version } from "../package.json";

export default {
  app: { name: "Colorpicker", identifier: "com.toinane.colorpicker.webview", version },
  runtime: { rpcTransport: "native" },
  release: { updateAuthority: "none" },
  build: {
    buildFolder: "desktop-build",
    mainProcess: "bun",
    bun: { entrypoint: "src/main.ts" },
    copy: {
      "out/ui": "views/ui",
      ...(process.platform === "linux" ? { "out/picker": "picker" } : {}),
    },
    linux: { bundleCEF: false, icon: "../build/icon.png" },
    mac: { bundleCEF: false },
    win: { bundleCEF: false },
  },
};
