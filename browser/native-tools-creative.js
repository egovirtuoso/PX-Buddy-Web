/* Local tools for game maps, sprite finishing, and reusable UI artwork. */
(() => {
  "use strict";

  const tools = window.PXBUDDY_EXTRA_TOOLS ||= {};
  const imageTool = { category: "Images", acceptsFiles: true, requiresFile: true };

  function wholeOption(text, name, fallback, min, max) {
    const match = new RegExp("\\b" + name + "\\s*=\\s*([^\\s,;]+)", "i").exec(text);
    if (!match) return fallback;
    const value = Number(match[1]);
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new Error(name + " must be a whole number from " + min + " to " + max + ".");
    }
    return value;
  }

  function assetCanvas(width, height) {
    if (width < 1 || height < 1 || width > 8192 || height > 8192 || width * height > 16_000_000) {
      throw new Error("Keep the image under 8192 pixels per side and 16 megapixels overall.");
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  async function readArtwork(context, count) {
    const files = requireLocalFiles(context, count, "image");
    if (files.length !== count) throw new Error("Attach exactly " + count + (count === 1 ? " image." : " images."));
    const canvases = [];
    for (const file of files) {
      let bitmap;
      try { bitmap = await createImageBitmap(file); }
      catch (_error) { throw new Error("Could not read " + file.name + " as an image."); }
      try {
        const canvas = assetCanvas(bitmap.width, bitmap.height);
        canvas.getContext("2d", { willReadFrequently: true }).drawImage(bitmap, 0, 0);
        canvases.push(canvas);
      } finally {
        bitmap.close();
      }
    }
    return canvases;
  }

  function matchDimensions(first, second) {
    if (first.width !== second.width || first.height !== second.height) {
      throw new Error("The two images need identical pixel dimensions.");
    }
  }

  async function pngResult(canvas, title, filename, details = "") {
    return {
      message: title,
      output: canvas.width + " × " + canvas.height + " px" + (details ? " · " + details : ""),
      fileName: filename,
      fileBlob: await canvasToBlob(canvas)
    };
  }

  async function extrudeSheet(text, context) {
    const [source] = await readArtwork(context, 1);
    const width = wholeOption(text, "width", 32, 1, 1024);
    const height = wholeOption(text, "height", width, 1, 1024);
    const margin = wholeOption(text, "margin", 0, 0, 64);
    const gap = wholeOption(text, "gap", 0, 0, 64);
    const padding = wholeOption(text, "padding", 2, 1, 16);
    const columns = Math.floor((source.width - 2 * margin + gap) / (width + gap));
    const rows = Math.floor((source.height - 2 * margin + gap) / (height + gap));
    if (columns < 1 || rows < 1 || columns * rows > 1200) throw new Error("The selected grid must contain between 1 and 1200 full frames.");
    const stepX = width + 2 * padding;
    const stepY = height + 2 * padding;
    const output = assetCanvas(columns * stepX, rows * stepY);
    const target = output.getContext("2d");
    target.imageSmoothingEnabled = false;

    // Stretch only the outside-most source pixel across each new edge and corner.
    const slices = (dimension) => [
      [0, 1, 0, padding],
      [0, dimension, padding, dimension],
      [dimension - 1, 1, padding + dimension, padding]
    ];
    const xs = slices(width);
    const ys = slices(height);
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const sourceX = margin + column * (width + gap);
        const sourceY = margin + row * (height + gap);
        for (const [sx, sw, dx, dw] of xs) {
          for (const [sy, sh, dy, dh] of ys) {
            target.drawImage(source, sourceX + sx, sourceY + sy, sw, sh, column * stepX + dx, row * stepY + dy, dw, dh);
          }
        }
      }
    }
    return pngResult(output, "Extruded the edges of " + columns * rows + " sprite frames.", "extruded-sprite-sheet.png",
      "source frame coordinates start at " + padding + ", " + padding + " · grid stride " + stepX + " × " + stepY + " px");
  }

  async function nineSlicePanel(text, context) {
    const [source] = await readArtwork(context, 1);
    const width = wholeOption(text, "width", 256, 3, 4096);
    const height = wholeOption(text, "height", 144, 3, 4096);
    const borderX = wholeOption(text, "borderx", 8, 1, 1024);
    const borderY = wholeOption(text, "bordery", borderX, 1, 1024);
    if (2 * borderX >= Math.min(width, source.width) || 2 * borderY >= Math.min(height, source.height)) {
      throw new Error("Leave at least one center pixel between the borders in both the source and the output.");
    }
    const output = assetCanvas(width, height);
    const target = output.getContext("2d");
    target.imageSmoothingEnabled = false;
    const splits = (size, border) => [0, border, size - border, size];
    const sx = splits(source.width, borderX);
    const sy = splits(source.height, borderY);
    const dx = splits(width, borderX);
    const dy = splits(height, borderY);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        target.drawImage(source, sx[col], sy[row], sx[col + 1] - sx[col], sy[row + 1] - sy[row],
          dx[col], dy[row], dx[col + 1] - dx[col], dy[row + 1] - dy[row]);
      }
    }
    return pngResult(output, "Resized the panel using nine slices.", "nine-slice-panel.png",
      "preserved " + borderX + " px sides and " + borderY + " px top/bottom");
  }

  async function onionSkin(text, context) {
    const [previous, next] = await readArtwork(context, 2);
    matchDimensions(previous, next);
    const strength = wholeOption(text, "opacity", 55, 10, 90);
    const transparentTint = (canvas, color) => {
      const layer = canvas.getContext("2d");
      layer.globalCompositeOperation = "source-in";
      layer.fillStyle = color;
      layer.fillRect(0, 0, canvas.width, canvas.height);
      layer.globalCompositeOperation = "source-over";
    };
    transparentTint(previous, "#5365da");
    transparentTint(next, "#f46b76");
    const output = assetCanvas(previous.width, previous.height);
    const target = output.getContext("2d");
    target.globalAlpha = strength / 100;
    target.drawImage(previous, 0, 0);
    target.drawImage(next, 0, 0);
    return pngResult(output, "Overlaid two animation frames.", "onion-skin.png", "previous frame in blue · next frame in coral");
  }

  async function extractAlpha(_text, context) {
    const [source] = await readArtwork(context, 1);
    const target = source.getContext("2d");
    const pixels = target.getImageData(0, 0, source.width, source.height);
    for (let offset = 0; offset < pixels.data.length; offset += 4) {
      const alpha = pixels.data[offset + 3];
      pixels.data[offset] = pixels.data[offset + 1] = pixels.data[offset + 2] = alpha;
      pixels.data[offset + 3] = 255;
    }
    target.putImageData(pixels, 0, 0);
    return pngResult(source, "Exported transparency as a grayscale mask.", "alpha-mask.png", "black is transparent · white is opaque");
  }

  async function applyAlpha(text, context) {
    const [source, mask] = await readArtwork(context, 2);
    matchDimensions(source, mask);
    const channel = /\bchannel\s*=\s*([^\s,;]+)/i.exec(text)?.[1].toLowerCase() || "luma";
    if (!["luma", "alpha"].includes(channel)) throw new Error("Choose channel=luma or channel=alpha.");
    const target = source.getContext("2d");
    const output = target.getImageData(0, 0, source.width, source.height);
    const guide = mask.getContext("2d").getImageData(0, 0, mask.width, mask.height).data;
    for (let offset = 0; offset < output.data.length; offset += 4) {
      const alpha = guide[offset + 3] / 255;
      const luma = (.2126 * guide[offset] + .7152 * guide[offset + 1] + .0722 * guide[offset + 2]) / 255;
      output.data[offset + 3] *= channel === "alpha" ? alpha : alpha * luma;
    }
    target.putImageData(output, 0, 0);
    return pngResult(source, "Applied the second image as a transparency mask.", "masked-artwork.png", "used mask " + channel);
  }

  function suppliedPalette(text) {
    const codes = text.match(/#[\da-f]{6}\b|#[\da-f]{3}\b/gi) || [];
    const colors = [...new Set(codes.map((value) => value.length === 4
      ? value.slice(1).toLowerCase().split("").map((character) => character.repeat(2)).join("")
      : value.slice(1).toLowerCase()))];
    if (colors.length < 2 || colors.length > 32) throw new Error("Enter 2–32 unique hex colors, such as #251d43 #9e7ee7 #ffeacb.");
    return colors.map((hex) => [0, 2, 4].map((start) => parseInt(hex.slice(start, start + 2), 16)));
  }

  async function applyPalette(text, context) {
    const colors = suppliedPalette(text);
    const [source] = await readArtwork(context, 1);
    const target = source.getContext("2d");
    const pixels = target.getImageData(0, 0, source.width, source.height);
    const buckets = new Int8Array(32 ** 3).fill(-1);
    const exact = new Map(colors.map(([red, green, blue], index) => [(red << 16) | (green << 8) | blue, index]));

    for (let offset = 0; offset < pixels.data.length; offset += 4) {
      if (!pixels.data[offset + 3]) continue;
      const red = pixels.data[offset], green = pixels.data[offset + 1], blue = pixels.data[offset + 2];
      const key = ((red >> 3) << 10) | ((green >> 3) << 5) | (blue >> 3);
      let index = exact.get((red << 16) | (green << 8) | blue) ?? buckets[key];
      if (index < 0) {
        const r = (red & 248) + 4, g = (green & 248) + 4, b = (blue & 248) + 4;
        let best = Infinity;
        for (const [candidate, [cr, cg, cb]] of colors.entries()) {
          const distance = .2126 * (cr - r) ** 2 + .7152 * (cg - g) ** 2 + .0722 * (cb - b) ** 2;
          if (distance < best) { best = distance; index = candidate; }
        }
        buckets[key] = index;
      }
      pixels.data[offset] = colors[index][0];
      pixels.data[offset + 1] = colors[index][1];
      pixels.data[offset + 2] = colors[index][2];
    }
    target.putImageData(pixels, 0, 0);
    return pngResult(source, "Recolored the artwork using the supplied palette.", "palette-mapped.png", colors.length + " available colors");
  }

  const tileKinds = {
    " ": { type: "void", color: "#1c1a2a", solid: true },
    "#": { type: "wall", color: "#665985", solid: true },
    ".": { type: "floor", color: "#b7a5d4", solid: false },
    "S": { type: "start", color: "#71c8a3", solid: false },
    "G": { type: "goal", color: "#f8cc7e", solid: false },
    "M": { type: "monster", color: "#f08ca9", solid: false },
    "T": { type: "treasure", color: "#8bc4eb", solid: false }
  };

  async function exportTileMap(text, context) {
    const files = Array.from(context?.files || []);
    if (files.length > 1 || files[0]?.size > 32768) throw new Error("Choose one small text map under 32 KB.");
    const sourceText = files.length
      ? typeof files[0].text === "function" ? await files[0].text() : String(files[0].content || "")
      : text;
    if (sourceText.length > 32768) throw new Error("Keep the tile map under 32 KB.");
    const size = wholeOption(text + "\n" + sourceText, "size", 16, 4, 32);
    const rows = sourceText.replace(/^\uFEFF/, "").replace(/^\s*size[ \t]*=[ \t]*\d+[ \t]*(?:\r?\n|$)/i, "").split(/\r?\n/);
    while (rows[0] === "") rows.shift();
    while (rows.at(-1) === "") rows.pop();
    const columns = Math.max(0, ...rows.map((row) => row.length));
    if (!columns || rows.length > 100 || columns > 100) throw new Error("Enter a tile map no larger than 100 rows by 100 columns.");
    const output = assetCanvas(columns * size, rows.length * size);
    const target = output.getContext("2d");
    const markers = [];
    const tiles = rows.map((line, y) => [...line.padEnd(columns)].map((key, x) => {
      const tile = tileKinds[key.toUpperCase()];
      if (!tile) throw new Error("Unknown tile symbol " + JSON.stringify(key) + " at row " + (y + 1) + ", column " + (x + 1) + ".");
      target.fillStyle = tile.color;
      target.fillRect(x * size, y * size, size, size);
      if (!tile.solid && tile.type !== "floor") {
        markers.push({ type: tile.type, x, y });
        target.fillStyle = "#282238";
        const inset = Math.floor(size / 4);
        target.fillRect(x * size + inset, y * size + inset, size - inset * 2, size - inset * 2);
      }
      return tile.type;
    }));
    if (!window.JSZip) throw new Error("The local ZIP library is unavailable.");
    const zip = new window.JSZip();
    const legend = Object.fromEntries(Object.entries(tileKinds).map(([, entry]) => [entry.type, { solid: entry.solid, color: entry.color }]));
    zip.file("tile-map.json", JSON.stringify({ columns, rows: rows.length, tileSize: size, tiles, markers, legend }, null, 2));
    zip.file("tile-map.png", new Uint8Array(await (await canvasToBlob(output)).arrayBuffer()));
    return {
      message: "Exported a tile map and PNG preview.",
      output: columns + " columns × " + rows.length + " rows · " + markers.length + " markers · " + size + " px per tile",
      fileName: "tile-map-assets.zip",
      fileBlob: await zip.generateAsync({ type: "blob", compression: "DEFLATE" })
    };
  }

  Object.assign(tools, {
    "pxb-extrude-sprite-atlas": { ...imageTool, label: "Extrude sprite sheet edges", description: "Avoid texture seams by copying each tile’s outermost pixels into a border. Use width=32 height=32 padding=2, with optional margin= and gap=.", run: extrudeSheet },
    "pxb-nine-slice-panel": { ...imageTool, label: "Resize a nine-slice panel", description: "Keep artwork corners intact while resizing a game panel or button. Use width=256 height=144 borderx=8 bordery=8.", run: nineSlicePanel },
    "pxb-onion-skin-frames": { ...imageTool, label: "Onion-skin two sprite frames", description: "Attach two same-size frames. Compare alignment with the previous frame in blue and the next in coral. Optional opacity=55.", run: onionSkin },
    "pxb-extract-alpha-mask": { ...imageTool, inputRequired: false, label: "Export image transparency as a mask", description: "Turn the image’s alpha channel into a grayscale PNG mask.", run: extractAlpha },
    "pxb-apply-alpha-mask": { ...imageTool, label: "Apply a transparency mask", description: "Attach artwork and a same-size mask. Black makes the artwork transparent and white preserves it. Use channel=alpha to use the mask’s transparency instead.", run: applyAlpha },
    "pxb-apply-sprite-palette": { ...imageTool, inputRequired: true, label: "Map artwork to a custom palette", description: "Attach an image and enter 2–32 hex colors. Replace colors with approximate nearest matches while preserving transparency.", run: applyPalette },
    "pxb-ascii-tile-map": { category: "Design", acceptsFiles: true, label: "Export an ASCII tile map", description: "Paste a map or attach a text file. Use # for walls, . for floor, S for start, G for goal, M for monster, T for treasure, and spaces for void. Optional first line size=16. Exports JSON and PNG.", run: exportTileMap }
  });
})();
