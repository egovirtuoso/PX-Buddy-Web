(() => {
  "use strict";

  const ink = "#2d3053";
  const paper = "#fff3c5";
  const pink = "#e86683";
  const coral = "#ff9b78";
  const violet = "#a18af0";
  const teal = "#62cec2";
  const blue = "#6771c8";
  const palettes = {
    white: { name: "White", mode: "light", tint: "#ececec", pattern: "monochrome",
      colors: ["#f3f3f3", "#ffffff", "#171717", "#484848"] },
    black: { name: "Black", mode: "dark", tint: "#181818", pattern: "monochrome",
      colors: ["#0b0b0b", "#191919", "#f5f5f5", "#d7d7d7"] },
    "pixel-sky": { name: "Pixel Sky", art: "balloon", tint: "#9882d6", pattern: "grid",
      light: ["#eae4f3", "#fffcff", "#29254a", "#6048ae"], dark: ["#171628", "#26213a", "#f4eefe", "#d3beff"] },
    "peach-arcade": { name: "Peach Arcade", art: "car", tint: "#ef8068", pattern: "grid",
      light: ["#f8ded1", "#fff8ef", "#493042", "#ad4058"], dark: ["#271a24", "#392633", "#fff0e7", "#ffa786"] },
    "star-chart": { name: "Star Chart", art: "planet", tint: "#5054bc", pattern: "dots",
      light: ["#d8dff7", "#f8faff", "#293054", "#474bac"], dark: ["#11152c", "#202647", "#ecf1ff", "#b0baff"] },
    "moss-garden": { name: "Moss Garden", art: "dragon", tint: "#448462", pattern: "dots",
      light: ["#dce8d6", "#f7fbf0", "#293b2e", "#346c52"], dark: ["#14241e", "#263a2b", "#eff8df", "#ace19e"] },
    "amber-terminal": { name: "Amber Terminal", art: "satellite", tint: "#c48431", pattern: "lines",
      light: ["#f3e6c8", "#fff9e8", "#3d3020", "#885716"], dark: ["#221d14", "#312a19", "#ffeccc", "#ffc971"] },
    "rose-quartz": { name: "Rose Quartz", art: "brush", tint: "#ce789b", pattern: "dots",
      light: ["#f0dcea", "#fff9fc", "#46283f", "#99476e"], dark: ["#26192a", "#3a2540", "#ffeafd", "#f8b2d2"] },
    "ice-circuit": { name: "Ice Circuit", art: "satellite", tint: "#4d9ebb", pattern: "grid",
      light: ["#d6e9ee", "#f5fcff", "#233c48", "#226d85"], dark: ["#10232d", "#1c3440", "#e2f9ff", "#9be5f6"] },
    "ink-paper": { name: "Ink & Paper", art: "brush", tint: "#827d77", pattern: "lines",
      light: ["#e6e1d7", "#fffcf3", "#292723", "#595249"], dark: ["#20201f", "#30302d", "#f4efe3", "#e3ccb0"] }
  };
  const sprites = new Map();
  let currentPalette = "pixel-sky";
  let currentMode = "light";
  const safePalette = (candidate) => Object.hasOwn(palettes, candidate) ? candidate : "pixel-sky";

  function drawArt(canvas, kind) {
    const ctx = canvas.getContext("2d");
    const pixel = (color, x, y, width = 1, height = 1) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, width, height);
    };
    const shape = (color, points) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fill();
    };
    const star = (x, y, color) => {
      pixel(color, x - 2, y, 5);
      pixel(color, x, y - 2, 1, 5);
    };
    const cloud = (x, y) => {
      pixel(paper, x + 4, y, 6, 2);
      pixel(paper, x + 2, y + 2, 11, 2);
      pixel(paper, x, y + 4, 15, 2);
      pixel(violet, x + 2, y + 6, 11);
    };
    const marks = (accent) => {
      pixel(accent, 8, 7, 7);
      pixel(accent, 8, 8, 1, 4);
      pixel(accent, 86, 34, 7);
      pixel(accent, 92, 30, 1, 4);
      star(24, 10, accent);
      star(78, 11, paper);
      pixel(accent, 80, 27, 2, 2);
      pixel(teal, 17, 28, 2, 2);
      pixel(accent, 31, 33, 3);
    };

    if (kind === "balloon") {
      marks(pink);
      cloud(14, 18);
      cloud(69, 18);
      shape(ink, [[42, 3], [59, 3], [66, 8], [67, 16], [63, 24], [56, 29], [45, 29], [37, 23], [34, 16], [34, 9]]);
      shape(coral, [[42, 5], [58, 5], [64, 9], [65, 16], [61, 23], [55, 27], [45, 27], [39, 22], [36, 16], [36, 9]]);
      shape(pink, [[52, 5], [58, 6], [63, 10], [63, 17], [59, 24], [55, 27], [51, 27], [55, 18], [55, 10]]);
      shape(paper, [[42, 6], [47, 5], [44, 10], [44, 17], [48, 27], [45, 27], [40, 19], [39, 12]]);
      pixel(ink, 45, 29, 1, 5);
      pixel(ink, 55, 29, 1, 5);
      pixel(ink, 44, 34, 13, 5);
      pixel(coral, 46, 35, 9, 3);
    } else if (kind === "planet") {
      marks(violet);
      shape(ink, [[40, 6], [59, 6], [65, 10], [69, 17], [69, 26], [64, 33], [56, 36], [43, 35], [35, 30], [31, 22], [33, 13]]);
      shape(violet, [[41, 8], [59, 8], [65, 13], [67, 19], [66, 26], [61, 32], [54, 34], [43, 33], [37, 29], [33, 21], [35, 14]]);
      shape(blue, [[35, 20], [44, 24], [57, 24], [67, 18], [67, 26], [62, 31], [54, 34], [43, 33], [36, 28]]);
      pixel(paper, 42, 10, 8, 2);
      pixel(paper, 38, 13, 6, 2);
      shape(ink, [[21, 27], [31, 23], [32, 26], [29, 28], [38, 29], [56, 25], [72, 18], [75, 15], [67, 16], [65, 13], [76, 12], [82, 14], [81, 19], [73, 24], [58, 31], [40, 35], [25, 35], [19, 32]]);
      shape(teal, [[22, 28], [31, 25], [27, 30], [38, 31], [56, 27], [74, 19], [78, 15], [68, 15], [77, 13], [80, 15], [78, 19], [71, 23], [57, 29], [40, 33], [26, 33], [21, 31]]);
    } else if (kind === "brush") {
      marks(coral);
      shape(pink, [[15, 34], [29, 28], [42, 27], [44, 31], [31, 33], [25, 37], [18, 37]]);
      shape(ink, [[35, 34], [39, 26], [46, 22], [66, 4], [74, 4], [78, 8], [77, 13], [56, 29], [51, 35], [42, 37], [33, 37]]);
      shape(teal, [[53, 19], [67, 6], [73, 6], [76, 9], [75, 12], [60, 24]]);
      shape(paper, [[45, 24], [53, 18], [61, 24], [54, 30]]);
      shape(coral, [[37, 34], [41, 27], [46, 25], [53, 31], [49, 34], [41, 35]]);
      pixel(pink, 35, 35, 7, 2);
    } else if (kind === "dragon") {
      marks(teal);
      shape(ink, [[15, 26], [25, 25], [30, 28], [40, 22], [34, 9], [44, 11], [51, 17], [58, 20], [58, 10], [66, 11], [70, 5], [74, 8], [74, 13], [81, 16], [79, 22], [70, 22], [67, 30], [62, 36], [52, 36], [50, 32], [41, 34], [33, 34], [25, 31], [21, 29], [14, 31]]);
      shape(teal, [[18, 27], [25, 27], [30, 30], [43, 23], [53, 22], [60, 23], [60, 13], [67, 13], [73, 15], [79, 17], [77, 20], [68, 20], [65, 29], [61, 34], [54, 34], [53, 30], [43, 32], [33, 32], [25, 29]]);
      shape(violet, [[37, 12], [44, 14], [50, 19], [58, 22], [52, 26], [47, 23], [43, 25], [42, 20]]);
      pixel(paper, 70, 16, 3, 3);
      pixel(ink, 72, 16, 1, 2);
      pixel(coral, 84, 19, 5, 2);
      pixel(pink, 89, 17, 3);
    } else if (kind === "car") {
      marks(coral);
      pixel(violet, 9, 31, 15);
      pixel(teal, 14, 23, 11);
      pixel(coral, 16, 35, 31);
      pixel(violet, 58, 35, 30);
      shape(ink, [[22, 20], [34, 19], [44, 11], [62, 11], [70, 18], [81, 20], [84, 24], [84, 31], [20, 31], [20, 24]]);
      shape(pink, [[22, 23], [35, 21], [45, 13], [61, 13], [69, 20], [80, 22], [82, 25], [82, 28], [22, 28]]);
      shape(teal, [[40, 21], [46, 15], [59, 15], [66, 21]]);
      pixel(ink, 53, 15, 2, 6);
      pixel(paper, 76, 23, 5, 2);
      pixel(coral, 25, 22, 12, 2);
      [32, 70].forEach((x) => {
        pixel(ink, x - 4, 26, 9, 8);
        pixel(paper, x - 1, 28, 3, 4);
      });
    } else {
      marks(teal);
      pixel(blue, 21, 26, 64);
      pixel(ink, 29, 19, 44, 11);
      pixel(violet, 31, 21, 12, 7);
      pixel(violet, 58, 21, 13, 7);
      [35, 39, 62, 66].forEach((x) => pixel(blue, x, 21, 1, 7));
      pixel(ink, 43, 14, 15, 20);
      pixel(teal, 45, 16, 11, 16);
      pixel(paper, 48, 19, 5, 5);
      pixel(coral, 49, 10, 3, 3);
      pixel(ink, 50, 13, 1, 3);
      star(73, 10, coral);
    }
  }

  function getSprite(kind) {
    if (!sprites.has(kind)) {
      const canvas = document.createElement("canvas");
      canvas.width = 100;
      canvas.height = 40;
      drawArt(canvas, kind);
      sprites.set(kind, canvas);
    }
    return sprites.get(kind);
  }

  function applyPalette(candidate, mode) {
    currentMode = mode === "dark" ? "dark" : "light";
    const requested = safePalette(candidate);
    currentPalette = palettes[requested].mode ? (currentMode === "dark" ? "black" : "white") : requested;
    const palette = palettes[currentPalette];
    const [base, surface, inkColor, accent] = palette.colors || palette[currentMode];
    const root = document.documentElement.style;
    document.body.dataset.themePalette = currentPalette;
    document.body.dataset.themePattern = palette.pattern;
    root.setProperty("--theme-base", base);
    root.setProperty("--theme-base-2", surface);
    root.setProperty("--theme-text", inkColor);
    root.setProperty("--theme-accent", accent);
    root.setProperty("--theme-scenery-mid", palette.tint);
    document.querySelectorAll("[data-theme-palette-option]").forEach((button) => {
      const id = button.dataset.themePaletteOption;
      const [swatchBase, swatchSurface, , swatchAccent] = palettes[id].colors || palettes[id][currentMode];
      button.setAttribute("aria-pressed", String(id === currentPalette));
      button.style.setProperty("--swatch-base", swatchBase);
      button.style.setProperty("--swatch-surface", swatchSurface);
      button.style.setProperty("--swatch-accent", swatchAccent);
    });
    return currentPalette;
  }

  function setupPicker(onChoose) {
    const picker = document.getElementById("themePaletteCards");
    Object.entries(palettes).forEach(([id, palette]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "theme-palette-card";
      button.dataset.themePaletteOption = id;
      const swatch = document.createElement("span");
      swatch.className = "theme-palette-swatch";
      swatch.setAttribute("aria-hidden", "true");
      if (palette.art) {
        const sample = document.createElement("canvas");
        sample.width = 100;
        sample.height = 40;
        sample.getContext("2d").drawImage(getSprite(palette.art), 0, 0);
        swatch.append(sample);
      }
      const name = document.createElement("strong");
      name.textContent = palette.name;
      button.append(swatch, name);
      button.addEventListener("click", () => onChoose(id, palette.mode || currentMode));
      picker.append(button);
    });
    applyPalette(currentPalette, currentMode);
  }

  const scenery = [
    { kind: "planet", box: [19, 6, 64, 31], x: .58, y: .22, size: 26, alpha: .42 },
    { kind: "satellite", box: [19, 9, 67, 26], x: .84, y: .16, size: 20, alpha: .37 },
    { kind: "balloon", box: [33, 2, 36, 38], x: .16, y: .40, size: 15, alpha: .75, drift: 1 },
    { kind: "dragon", box: [13, 4, 80, 33], x: .67, y: .49, size: 34, alpha: .68, drift: -1 },
    { kind: "brush", box: [13, 3, 67, 36], x: .83, y: .66, size: 23, alpha: .51 },
    { kind: "car", box: [9, 9, 78, 28], x: .23, y: .76, size: 32, alpha: .69, drift: .5 }
  ];

  function drawScenery(context, width, height, minuteOfDay, phase) {
    const themeArt = palettes[currentPalette].art;
    if (!themeArt) return;
    context.save();
    const shift = Math.sin(minuteOfDay * Math.PI / 180) * 11;
    for (const item of scenery) {
      const [sx, sy, sw, sh] = item.box;
      const size = item.size * width / 128;
      const emphasis = item.kind === themeArt ? .19 : 0;
      const duskGlow = phase === "night" && (item.kind === "planet" || item.kind === "satellite") ? .14 : 0;
      context.globalAlpha = Math.min(.95, item.alpha + emphasis + duskGlow);
      const dx = Math.floor(width * item.x + shift * (item.drift || 0) - size * .5);
      const dy = Math.floor(height * item.y);
      context.drawImage(getSprite(item.kind), sx, sy, sw, sh, dx, dy, Math.round(size), Math.round(size * sh / sw));
    }
    context.restore();
  }

  window.PXThemes = { applyPalette, setupPicker, drawScenery, skyTint: () => palettes[currentPalette].tint };
})();
