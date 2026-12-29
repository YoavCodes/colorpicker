"use strict";

// Each profile and reset needs its own mutable tools, history and palettes.
module.exports = function createDefaults(platform = process.platform) {
  const buttonsType = platform === "win32" ? "windows" :
    ["linux", "freebsd", "sunos"].includes(platform) ? "linux" : "osx";
  return {
    colorpicker: {
      tools: ["top", "picker", "tags", "shade", "settings"],
      size: { width: 440, height: 150 },
      buttonsPosition: buttonsType === "osx" ? "left" : "right",
      buttonsType,
      lastColor: "#00AEEF",
      history: [],
      colorfullApp: false,
    },
    colorsbook: {
      colors: {
        flat: [
          "#2196F3",
          "#00BCD4",
          "#4CAF50",
          "#8BC34A",
          "#FFEB3B",
          "#FF9800",
          "#FF5722",
          "#F44336",
          "#673AB7",
          "#3F51B5",
          "#607D8B",
        ],
        pastel: [
          "#7E93C8",
          "#8FC1E2",
          "#AFBBE3",
          "#EFCAC4",
          "#E19494",
          "#F8AF85",
          "#F9C48C",
          "#C2BB9B",
          "#B0D9CD",
          "#6B8790",
          "#AC94C9",
        ],
      },
    },
    picker: {
      realTime: true,
    },
  };
};
