"use strict";

(function exposePixelArt() {
  const SIZE = 32;
  const PALETTE = [
    "#242236", "#5c526d", "#ad8cff", "#b6a5f2", "#f2a7cb", "#f48cb9",
    "#8bbce8", "#95d9bb", "#aaf4dc", "#e8d187", "#f0b274", "#f6e8d5",
    "#ffffff", "#b9c3d9", "#70a9a4", "#d98061"
  ];

  function validColor(color) {
    return typeof color === "string" && /^#[\da-f]{6}$/i.test(color) ? color : "#b6a5f2";
  }

  function shade(hex, amount) {
    const value = parseInt(validColor(hex).slice(1), 16);
    const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => {
      const target = amount > 0 ? 255 : 0;
      return Math.round(channel + (target - channel) * Math.abs(amount));
    });
    return "#" + channels.map((channel) => channel.toString(16).padStart(2, "0")).join("");
  }

  function createStarterSprite(kind, color) {
    const accent = validColor(color);
    const pixels = Array(SIZE * SIZE).fill(null);
    if (kind === "computer") {
      const put = (x, y, value) => {
        if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) pixels[y * SIZE + x] = value;
      };
      const rect = (left, top, width, height, value) => {
        for (let y = top; y < top + height; y += 1) for (let x = left; x < left + width; x += 1) put(x, y, value);
      };
      const outline = "#1d2434", shell = "#dae8f2", shellShade = "#8195aa";
      const screen = shade(accent, -.38), screenLight = shade(accent, .34), ink = "#17293c";
      // Compact CRT monitor with a bright glass screen and unmistakable face.
      rect(3, 3, 26, 21, outline);
      rect(4, 4, 24, 18, shell);
      rect(4, 4, 2, 17, "#ffffff");
      rect(26, 5, 2, 17, shellShade);
      rect(6, 6, 20, 13, outline);
      rect(7, 7, 18, 11, screen);
      rect(8, 7, 5, 1, screenLight);
      rect(7, 8, 1, 3, screenLight);
      rect(11, 10, 2, 2, ink);
      rect(19, 10, 2, 2, ink);
      put(13, 13, ink); put(14, 14, ink); put(15, 14, ink); put(16, 15, ink);
      put(17, 14, ink); put(18, 14, ink); put(19, 13, ink);
      put(10, 14, "#f3a8c7"); put(21, 14, "#f3a8c7");
      rect(23, 20, 1, 1, "#39c3a2"); rect(25, 20, 1, 1, "#f1c66d");
      rect(14, 24, 4, 3, shellShade);
      rect(13, 23, 6, 2, shell);
      rect(10, 27, 12, 2, outline);
      rect(11, 27, 10, 1, shell);
      put(8, 29, outline); put(9, 29, outline); put(22, 29, outline); put(23, 29, outline);
      return pixels;
    }
    const silhouette = new Set();
    const putShapePixel = (x, y) => {
      if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) silhouette.add(y * SIZE + x);
    };
    const ellipse = (cx, cy, rx, ry) => {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          if (dx * dx + dy * dy <= 1) putShapePixel(x, y);
        }
      }
    };
    const triangle = (tipX, tipY, baseY, halfWidth) => {
      for (let y = tipY; y <= baseY; y += 1) {
        const spread = Math.max(1, Math.round(((y - tipY) / (baseY - tipY)) * halfWidth));
        for (let x = tipX - spread; x <= tipX + spread; x += 1) putShapePixel(x, y);
      }
    };

    if (kind === "cloud") {
      ellipse(9, 18, 6, 6);
      ellipse(14, 14, 7, 8);
      ellipse(21, 15, 7, 7);
      ellipse(25, 19, 5, 5);
      ellipse(17, 21, 11, 7);
    } else if (kind === "rabbit") {
      ellipse(16, 20, 10, 9);
      ellipse(11, 7, 3, 7);
      ellipse(21, 7, 3, 7);
    } else if (kind === "cat" || kind === "fox") {
      ellipse(16, 19, 10, 9);
      triangle(9, 5, 14, 5);
      triangle(23, 5, 14, 5);
    } else if (kind === "dog") {
      ellipse(16, 19, 10, 9);
      ellipse(6, 15, 3, 6);
      ellipse(26, 15, 3, 6);
    } else if (kind === "robot") {
      for (let y = 8; y <= 25; y += 1) {
        for (let x = 8; x <= 23; x += 1) {
          const nearCorner = (x < 11 || x > 20) && (y < 11 || y > 22);
          if (!nearCorner) putShapePixel(x, y);
        }
      }
      for (let y = 4; y < 9; y += 1) putShapePixel(16, y);
      putShapePixel(16, 3);
    } else if (kind === "star") {
      const points = [];
      for (let i = 0; i < 10; i += 1) {
        const angle = (-90 + i * 36) * Math.PI / 180;
        const radius = i % 2 === 0 ? 13 : 6;
        points.push([16 + Math.cos(angle) * radius, 17 + Math.sin(angle) * radius]);
      }
      for (let y = 3; y < 31; y += 1) {
        for (let x = 3; x < 30; x += 1) {
          let inside = false;
          for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
            const [xi, yi] = points[i];
            const [xj, yj] = points[j];
            const crosses = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
            if (crosses) inside = !inside;
          }
          if (inside) putShapePixel(x, y);
        }
      }
    } else if (kind === "frog") {
      ellipse(16, 19, 11, 9);
      ellipse(9, 10, 4, 5);
      ellipse(23, 10, 4, 5);
    } else if (kind === "bird" || kind === "owl") {
      ellipse(16, 18, 9, 12);
      if (kind === "owl") {
        triangle(11, 4, 10, 3);
        triangle(21, 4, 10, 3);
      } else {
        triangle(16, 2, 8, 2);
      }
    } else {
      ellipse(16, 17, 11, 11);
    }

    const outline = shade(accent, -.48);
    const highlight = shade(accent, .42);
    const offsets = [-1, 1, -SIZE, SIZE];
    for (const index of silhouette) {
      const x = index % SIZE;
      const y = Math.floor(index / SIZE);
      const edge = offsets.some((offset) => !silhouette.has(index + offset) || (Math.abs(offset) === 1 && ((offset < 0 && x === 0) || (offset > 0 && x === SIZE - 1))));
      if (edge) pixels[index] = outline;
      else if (y < 15 && x < 16 && (x + y * 3) % 11 === 0) pixels[index] = highlight;
      else pixels[index] = accent;
    }

    const paint = (x, y, value) => {
      if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) pixels[y * SIZE + x] = value;
    };
    const ink = "#302b42";
    const cheek = "#f48cb9";
    const faceY = kind === "star" ? 17 : kind === "robot" ? 17 : kind === "bird" || kind === "owl" ? 17 : 18;
    paint(12, faceY, ink);
    paint(13, faceY, ink);
    paint(19, faceY, ink);
    paint(20, faceY, ink);
    paint(10, faceY + 3, cheek);
    paint(11, faceY + 3, cheek);
    paint(21, faceY + 3, cheek);
    paint(22, faceY + 3, cheek);
    paint(15, faceY + 3, ink);
    paint(16, faceY + 4, ink);
    if (kind === "rabbit") {
      paint(11, 6, "#f6c1d5"); paint(11, 7, "#f6c1d5");
      paint(21, 6, "#f6c1d5"); paint(21, 7, "#f6c1d5");
    }
    if (kind === "robot") {
      paint(11, faceY - 1, "#aaf4dc"); paint(20, faceY - 1, "#aaf4dc");
    }
    if (kind === "bird") {
      paint(15, faceY + 2, "#f0b274"); paint(16, faceY + 2, "#f0b274"); paint(17, faceY + 2, "#f0b274");
    }
    return pixels;
  }

  function createPromptSprite(prompt, color, variationSeed = Date.now()) {
    const text = String(prompt || "").toLocaleLowerCase();
    const base = validColor(color);
    const pixels = Array(SIZE * SIZE).fill(null);
    let seed = 2166136261;
    const seedText = text + ":" + String(variationSeed);
    for (let index = 0; index < seedText.length; index += 1) {
      seed ^= seedText.charCodeAt(index);
      seed = Math.imul(seed, 16777619);
    }
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const colorNames = [
      { words: ["lavender", "purple", "violet"], color: "#b6a5f2" },
      { words: ["pink", "rose", "coral"], color: "#f2a7cb" },
      { words: ["blue", "ocean", "ice"], color: "#8bbce8" },
      { words: ["green", "mint", "forest"], color: "#95d9bb" },
      { words: ["orange", "sunset", "amber"], color: "#f0b274" },
      { words: ["yellow", "gold", "sunshine"], color: "#e8d187" },
      { words: ["red", "crimson", "scarlet"], color: "#d98061" },
      { words: ["teal", "turquoise", "aqua"], color: "#70a9a4" },
      { words: ["white", "cream", "ivory"], color: "#f6e8d5" },
      { words: ["gray", "grey", "silver"], color: "#b9c3d9" },
      { words: ["black", "charcoal", "midnight"], color: "#5c526d" }
    ];
    const promptTokens = new Set(text.split(/[^a-z0-9-]+/).filter(Boolean));
    const has = (...words) => words.some((word) => word.includes(" ") ? text.includes(word) : promptTokens.has(word));
    const colorForFeature = (features) => {
      const words = text.match(/[a-z]+/g) || [];
      for (let index = 0; index < words.length; index += 1) {
        const color = colorNames.find((entry) => entry.words.includes(words[index]));
        if (color && features.some((feature) => words.slice(index + 1, index + 4).includes(feature))) return color.color;
      }
      return null;
    };
    const silhouette = new Set();
    const appendage = new Set();
    const addPixel = (x, y, target = silhouette) => {
      const px = Math.round(x);
      const py = Math.round(y);
      if (px >= 0 && py >= 0 && px < SIZE && py < SIZE) target.add(py * SIZE + px);
    };
    const addEllipse = (cx, cy, rx, ry, target = silhouette) => {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          if (dx * dx + dy * dy <= 1) addPixel(x, y, target);
        }
      }
    };
    const addTriangle = (tipX, tipY, baseY, halfWidth, target = silhouette) => {
      const distance = Math.max(1, baseY - tipY);
      for (let y = tipY; y <= baseY; y += 1) {
        const spread = Math.max(1, Math.round(((y - tipY) / distance) * halfWidth));
        for (let x = tipX - spread; x <= tipX + spread; x += 1) addPixel(x, y, target);
      }
    };
    const addStroke = (points, width, target = silhouette) => {
      for (let segment = 0; segment < points.length - 1; segment += 1) {
        const [x1, y1] = points[segment];
        const [x2, y2] = points[segment + 1];
        const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1) * 2;
        for (let step = 0; step <= steps; step += 1) {
          const ratio = step / steps;
          addEllipse(x1 + (x2 - x1) * ratio, y1 + (y2 - y1) * ratio, width, width, target);
        }
      }
    };

    const slender = has("tall", "slender", "skinny", "long-bodied", "elegant");
    const round = has("round", "round-bodied", "chubby", "plump", "squat", "wide", "fluffy", "puffy", "soft");
    const tiny = has("tiny", "small", "little", "miniature");
    const large = has("large", "big", "giant", "chunky");
    const scale = tiny ? .9 : large ? 1.06 : 1;
    let rx = (slender ? 7.8 : round ? 11 : 9.3) * scale;
    let ry = (slender ? 12 : round ? 8.7 : 10.5) * scale;
    const centerX = 16 + (random() - .5) * 1.2;
    const centerY = 18 + (random() - .5) * .8;
    const phase = random() * Math.PI * 2;

    const hasWings = has("wing", "wings", "winged", "flying", "butterfly", "moth", "bat", "dragon", "bird");
    if (hasWings) {
      addEllipse(centerX - rx * .83, centerY - 1, 4.2, 6.8, appendage);
      addEllipse(centerX + rx * .83, centerY - 1, 4.2, 6.8, appendage);
    }
    if (has("tail", "fox", "cat", "dog", "dragon", "lizard", "dinosaur", "raccoon")) {
      const tailTipX = centerX + (has("long tail", "curled tail") ? 15 : 11) * (random() < .5 ? -1 : 1);
      const tailStartX = centerX + (tailTipX > centerX ? rx * .68 : -rx * .68);
      const tailY = centerY + 6 + random() * 2;
      const bendX = tailStartX + (tailTipX - tailStartX) * .65;
      addStroke([[tailStartX, tailY], [bendX, tailY + (random() - .5) * 4], [tailTipX, tailY - (has("curled tail") ? 4 : 0)]], 1.7, appendage);
    }
    const hasEars = has("ear", "ears", "rabbit", "bunny", "hare", "cat", "fox", "bear", "mouse");
    const longEars = (has("long") && has("ear", "ears")) || has("rabbit", "bunny", "hare");
    const pointyEars = (has("pointy", "pointed") && has("ear", "ears")) || has("cat", "fox", "mouse");
    if (hasEars) {
      const earTop = longEars ? 1 : pointyEars ? 4 : 6;
      const earBase = longEars ? 13 : pointyEars ? 13 : 12;
      if (pointyEars || longEars) {
        addTriangle(Math.round(centerX - 5), earTop, earBase, longEars ? 2 : 3, appendage);
        addTriangle(Math.round(centerX + 5), earTop, earBase, longEars ? 2 : 3, appendage);
      } else {
        addEllipse(centerX - 6, 9, 2.5, 4, appendage);
        addEllipse(centerX + 6, 9, 2.5, 4, appendage);
      }
    }
    if (has("horn", "horns", "antler", "antlers", "dragon", "unicorn")) {
      if (has("unicorn", "one horn", "single horn")) addTriangle(Math.round(centerX), 1, 10, 2, appendage);
      else {
        addTriangle(Math.round(centerX - 5), 3, 11, 2, appendage);
        addTriangle(Math.round(centerX + 5), 3, 11, 2, appendage);
      }
    }
    if (has("fin", "fins", "fish", "shark", "aquatic", "ocean", "sea creature")) {
      addTriangle(Math.round(centerX - rx + 2), 14, 22, 4, appendage);
      addTriangle(Math.round(centerX + rx - 2), 14, 22, 4, appendage);
      addTriangle(Math.round(centerX), 27, 31, 5, appendage);
    }
    if (has("antenna", "antennae", "antennaed")) {
      addStroke([[centerX, centerY - ry + 2], [centerX, 4]], 1, appendage);
      addEllipse(centerX, 3, 2, 2, appendage);
    }
    if (has("flower", "petal", "petals", "blossom")) {
      for (let petal = 0; petal < 5; petal += 1) {
        const angle = -Math.PI / 2 + petal * Math.PI * 2 / 5;
        addEllipse(centerX + Math.cos(angle) * 5, 8 + Math.sin(angle) * 4, 2.5, 2.5, appendage);
      }
    }
    if (has("leaf", "leaves", "plant", "sprout", "nature")) {
      addEllipse(centerX - 5, 7, 3, 2, appendage);
      addEllipse(centerX + 5, 7, 3, 2, appendage);
    }

    for (let y = 3; y < 31; y += 1) {
      const dy = (y - centerY) / ry;
      if (Math.abs(dy) > 1.12) continue;
      const organicWidth = rx * Math.sqrt(Math.max(0, 1 - dy * dy));
      for (let x = 3; x < 30; x += 1) {
        const dx = Math.abs(x - centerX);
        const angle = Math.atan2(y - centerY, x - centerX);
        const wobble = Math.sin(angle * 5 + phase) * .45 + Math.sin(angle * 9 - phase * .7) * .24;
        if (dx <= organicWidth + wobble) addPixel(x, y);
      }
    }

    const fullShape = new Set([...silhouette, ...appendage]);
    const outline = shade(base, -.48);
    const highlight = shade(base, .42);
    const darker = shade(base, -.2);
    for (const index of fullShape) {
      const x = index % SIZE;
      const y = Math.floor(index / SIZE);
      const edge = [-1, 1, -SIZE, SIZE].some((offset) => {
        const neighbor = index + offset;
        if (neighbor < 0 || neighbor >= SIZE * SIZE) return true;
        if (Math.abs(offset) === 1 && Math.floor(neighbor / SIZE) !== y) return true;
        return !fullShape.has(neighbor);
      });
      if (edge) pixels[index] = outline;
      else if ((y < centerY - 2 && x < centerX && (x + y * 3) % 7 === 0) || (appendage.has(index) && (x + y) % 4 === 0)) pixels[index] = highlight;
      else pixels[index] = base;
    }

    const paint = (x, y, value) => {
      const px = Math.round(x);
      const py = Math.round(y);
      if (px >= 0 && py >= 0 && px < SIZE && py < SIZE) pixels[py * SIZE + px] = value;
    };
    const faceY = Math.round(centerY + (has("sleepy", "sleeping", "tired") ? 1 : 0));
    const ink = has("gentle", "soft", "sweet") ? "#373447" : "#282536";
    if (has("sleepy", "sleeping", "tired")) {
      for (let x = Math.round(centerX - 5); x <= centerX - 3; x += 1) paint(x, faceY, ink);
      for (let x = Math.round(centerX + 3); x <= centerX + 5; x += 1) paint(x, faceY, ink);
    } else {
      paint(centerX - 4, faceY, ink); paint(centerX - 3, faceY, ink);
      paint(centerX + 3, faceY, ink); paint(centerX + 4, faceY, ink);
    }
    const cheek = has("freckle", "freckles") ? "#d98061" : "#f48cb9";
    paint(centerX - 6, faceY + 3, cheek); paint(centerX - 5, faceY + 3, cheek);
    paint(centerX + 5, faceY + 3, cheek); paint(centerX + 6, faceY + 3, cheek);
    paint(centerX - .5, faceY + 3, ink); paint(centerX, faceY + 4, ink);

    if (has("glasses", "spectacles")) {
      const frame = darker;
      for (let x = Math.round(centerX - 7); x <= centerX - 1; x += 1) {
        paint(x, faceY - 1, frame); paint(x, faceY + 1, frame);
      }
      for (let x = Math.round(centerX + 1); x <= centerX + 7; x += 1) {
        paint(x, faceY - 1, frame); paint(x, faceY + 1, frame);
      }
      paint(centerX, faceY, frame);
    }
    if (has("stripe", "stripes", "striped")) {
      const stripeColor = highlight;
      for (let y = Math.round(centerY - 4); y <= centerY + 4; y += 4) {
        for (let x = Math.round(centerX - rx + 3); x <= centerX + rx - 3; x += 1) {
          if (fullShape.has(y * SIZE + x) && pixels[y * SIZE + x] === base) paint(x, y, stripeColor);
        }
      }
    }
    if (has("spot", "spots", "spotted", "starry", "stars")) {
      const spotColor = colorForFeature(["spot", "spots"]) || (has("star", "stars", "starry") ? highlight : shade(base, .58));
      for (let spot = 0; spot < 5; spot += 1) {
        const x = Math.round(centerX + (random() - .5) * rx * 1.15);
        const y = Math.round(centerY - 5 + random() * 10);
        if (fullShape.has(y * SIZE + x) && y !== faceY) paint(x, y, spotColor);
      }
    }
    if (has("shell", "turtle", "armored")) {
      const shell = shade(base, -.25);
      for (let x = Math.round(centerX - 5); x <= centerX + 5; x += 1) {
        const y = Math.round(centerY + 1 - Math.sqrt(Math.max(0, 25 - (x - centerX) ** 2)) * .35);
        paint(x, y, shell);
        if (x % 2 === 0) paint(x, y + 2, highlight);
      }
    }
    if (has("crown", "royal", "prince", "princess")) {
      const crown = "#e8d187";
      for (let y = 4; y <= 8; y += 1) {
        const spread = Math.max(1, 3 - Math.abs(6 - y));
        for (let x = Math.round(centerX - 4); x <= centerX - 2; x += 1) {
          if (Math.abs(x - (centerX - 4)) <= spread) paint(x, y, crown);
        }
        for (let x = Math.round(centerX + 2); x <= centerX + 4; x += 1) {
          if (Math.abs(x - (centerX + 4)) <= spread) paint(x, y, crown);
        }
      }
      for (let x = Math.round(centerX - 5); x <= centerX + 5; x += 1) paint(x, 9, crown);
    }
    if (has("hat", "cap", "beanie")) {
      for (let y = 4; y <= 8; y += 1) {
        const halfWidth = 6 - Math.abs(6 - y);
        for (let x = Math.round(centerX - halfWidth); x <= centerX + halfWidth; x += 1) paint(x, y, highlight);
      }
      for (let x = Math.round(centerX - 7); x <= centerX + 7; x += 1) paint(x, 9, outline);
    }
    if (has("fire", "flame", "fiery", "ember")) {
      const flame = "#f0b274";
      paint(centerX - 6, 25, flame); paint(centerX - 5, 27, flame);
      paint(centerX + 5, 27, flame); paint(centerX + 6, 25, flame);
      paint(centerX, 28, "#e8d187");
    }
    const earColor = colorForFeature(["ear", "ears"]);
    if (hasEars && earColor) {
      const innerY = longEars ? 7 : 9;
      paint(centerX - 6, innerY, earColor); paint(centerX + 6, innerY, earColor);
      if (longEars) { paint(centerX - 6, innerY + 1, earColor); paint(centerX + 6, innerY + 1, earColor); }
    }
    const wingColor = colorForFeature(["wing", "wings"]);
    if (hasWings && wingColor) {
      paint(centerX - rx - 2, centerY - 1, wingColor); paint(centerX + rx + 2, centerY - 1, wingColor);
      paint(centerX - rx - 1, centerY + 1, wingColor); paint(centerX + rx + 1, centerY + 1, wingColor);
    }
    if (has("moon", "lunar", "crescent", "celestial")) {
      const moonlight = "#f6e8d5";
      [[23, 9], [24, 9], [24, 10], [23, 11], [8, 23], [9, 23], [9, 24]].forEach(([x, y]) => paint(x, y, moonlight));
    }
    return pixels;
  }

  function cleanPixels(pixels, fallbackKind, fallbackColor) {
    const dimension = Array.isArray(pixels) ? Math.sqrt(pixels.length) : 0;
    if (!Number.isInteger(dimension) || ![32, 64, 128].includes(dimension)) {
      return createStarterSprite(fallbackKind || "puff", fallbackColor || "#b6a5f2");
    }
    return pixels.map((pixel) => pixel === null || pixel === "" ? null : (/^#[\da-f]{6}$/i.test(pixel) ? pixel : null));
  }

  function pixelSize(pixels) {
    if (!Array.isArray(pixels)) return SIZE;
    const dimension = Math.sqrt(pixels.length);
    return Number.isInteger(dimension) && [32, 64, 128].includes(dimension) ? dimension : SIZE;
  }

  function resizePixels(pixels, targetSize) {
    const source = cleanPixels(pixels, "puff", "#b6a5f2");
    if (![32, 64, 128].includes(targetSize)) return source;
    const sourceSize = pixelSize(source);
    if (sourceSize === targetSize) return source.slice();
    const output = Array(targetSize * targetSize).fill(null);
    for (let y = 0; y < targetSize; y += 1) {
      const sourceY = Math.min(sourceSize - 1, Math.floor((y + .5) * sourceSize / targetSize));
      for (let x = 0; x < targetSize; x += 1) {
        const sourceX = Math.min(sourceSize - 1, Math.floor((x + .5) * sourceSize / targetSize));
        output[y * targetSize + x] = source[sourceY * sourceSize + sourceX];
      }
    }
    return output;
  }

  function recolorSprite(pixels, oldColor, newColor) {
    const source = cleanPixels(pixels, "puff", oldColor);
    const from = validColor(oldColor);
    const to = validColor(newColor);
    const colorMap = new Map([
      [from.toLowerCase(), to],
      [shade(from, -.48).toLowerCase(), shade(to, -.48)],
      [shade(from, .42).toLowerCase(), shade(to, .42)]
    ]);
    return source.map((pixel) => pixel ? (colorMap.get(pixel.toLowerCase()) || pixel) : null);
  }

  function draw(canvas, pixels, fallbackKind, fallbackColor) {
    if (!canvas) return;
    const safePixels = cleanPixels(pixels, fallbackKind, fallbackColor);
    const dimension = pixelSize(safePixels);
    canvas.width = dimension;
    canvas.height = dimension;
    const context = canvas.getContext("2d", { alpha: true });
    if (!context) return;
    context.clearRect(0, 0, dimension, dimension);
    context.imageSmoothingEnabled = false;
    for (let index = 0; index < safePixels.length; index += 1) {
      const color = safePixels[index];
      if (!color) continue;
      context.fillStyle = color;
      context.fillRect(index % dimension, Math.floor(index / dimension), 1, 1);
    }
  }

  window.PixelArt = { SIZE, PALETTE, cleanPixels, pixelSize, resizePixels, createStarterSprite, createPromptSprite, recolorSprite, draw };
})();
