"use strict";

const runningInElectron = Boolean(window.companionHost);
if (!runningInElectron) document.body.classList.add("browser-preview");

const DEFAULT_PROFILE = {
  id: "pxbuddy-default",
  name: "PX Buddy",
  emoji: "🖥️",
  color: "#39bde5",
  kind: "computer",
  motion: "float",
  pixels: window.PixelArt.createStarterSprite("computer", "#39bde5"),
  generatedPixels: window.PixelArt.createStarterSprite("computer", "#39bde5"),
  model: "pxbuddy-native-pixel",
  vibe: "A cheerful little computer companion",
  prompt: "A cheerful 8-bit computer screen with a bright smiley face.",
  voicePitch: 0,
  petHudStyle: "pixel",
  petHudColor: "#ffdc78",
  petHudScale: 100,
  snack: { name: "Berry bite", pixels: null },
  sourceImage: null,
  imageDetail: 0,
  view: "front"
};
const PROFILE_STORAGE_KEY = "pxbuddy.profiles";
const STARTER_DELETED_STORAGE_KEY = "pxbuddy.starterDeleted";
const DEFAULT_PROFILE_MIGRATION_KEY = "pxbuddy.defaultCompanionVersion";
const LEGACY_DEFAULT_PROFILE_ID = "mallow-default";
const ACTIVE_PROFILE_STORAGE_KEY = "pxbuddy.active";
const ACTIVE_COMPANIONS_STORAGE_KEY = "pxbuddy.desktop-active-companions";
// Shared native sprite generator for companions, snacks, and game creatures.
const NATIVE_SPRITE_MODEL = "pixelart50m";
const APP_SETTINGS_STORAGE_KEY = "pxbuddy.settings.v1";
const LEGACY_PROFILE_STORAGE_KEY = "pipstudio.profiles";
const LEGACY_ACTIVE_PROFILE_STORAGE_KEY = "pipstudio.active";
const CHAT_PROFILE = { ...DEFAULT_PROFILE, id: "pxbuddy-chat", name: "PX Buddy", vibe: "Create a companion to join you on the desktop.", prompt: "" };

function parseCsvText(text, delimiter = ",", preserveEmpty = false) {
  text = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  let closed = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (closed && character !== delimiter && character !== "\n" && character !== "\r") throw Error("Unexpected characters after a quoted CSV field in record " + (rows.length + 1) + ".");
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') { cell += '"'; index += 1; }
      else if (character === '"') { quoted = false; closed = true; }
      else cell += character;
    } else if (character === '"' && !cell) quoted = true;
    else if (character === '"') throw Error("Unexpected quote in CSV record " + (rows.length + 1) + ".");
    else if (character === delimiter) { row.push(cell); cell = ""; closed = false; }
    else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell); rows.push(row); row = []; cell = "";
      closed = false;
      if (rows.length >= 100000 && index + 1 < text.length) throw Error("Split tables over 100,000 records into smaller files.");
    } else cell += character;
  }
  if (quoted) throw Error("Unclosed CSV quote in record " + (rows.length + 1) + ".");
  if (closed || cell || row.length) { row.push(cell); rows.push(row); }
  return preserveEmpty ? rows : rows.filter((entry) => entry.some((value) => value.length));
}

function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function decodeBase64(text) {
  const normalized = text.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!normalized || !/^[A-Za-z0-9+/]*={0,2}$/.test(normalized) || normalized.length % 4 === 1) {
    throw new Error("That does not look like valid Base64 text.");
  }
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, (character) => character.charCodeAt(0)));
}

function convertUnitRequest(text) {
  const match = text.match(/(?:please\s+)?(?:convert\s+)?([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*([a-z°]+)\s+(?:to|in)\s+([a-z°]+)[\s.!?]*$/i);
  if (!match) throw new Error("Write a conversion like ‘convert 12 ft to cm’.");
  const amount = Number(match[1]);
  const normalize = (unit) => unit.toLocaleLowerCase().replace(/°/g, "");
  const aliases = {
    millimeter: ["mm", "millimeter", "millimeters"], centimeter: ["cm", "centimeter", "centimeters"], meter: ["m", "meter", "meters"], kilometer: ["km", "kilometer", "kilometers"],
    inch: ["in", "inch", "inches"], foot: ["ft", "foot", "feet"], yard: ["yd", "yard", "yards"], mile: ["mi", "mile", "miles"],
    milligram: ["mg", "milligram", "milligrams"], gram: ["g", "gram", "grams"], kilogram: ["kg", "kilogram", "kilograms"], pound: ["lb", "lbs", "pound", "pounds"], ounce: ["oz", "ounce", "ounces"],
    milliliter: ["ml", "milliliter", "milliliters"], liter: ["l", "liter", "liters"], gallon: ["gal", "gallon", "gallons"], cup: ["cup", "cups"],
    millisecond: ["ms", "millisecond", "milliseconds"], second: ["s", "sec", "second", "seconds"], minute: ["min", "minute", "minutes"], hour: ["h", "hr", "hour", "hours"], day: ["d", "day", "days"],
    byte: ["b", "byte", "bytes"], kilobyte: ["kb", "kilobyte", "kilobytes"], megabyte: ["mb", "megabyte", "megabytes"], gigabyte: ["gb", "gigabyte", "gigabytes"],
    celsius: ["c", "celsius", "centigrade"], fahrenheit: ["f", "fahrenheit"], kelvin: ["k", "kelvin"]
  };
  const factors = {
    millimeter: ["length", .001], centimeter: ["length", .01], meter: ["length", 1], kilometer: ["length", 1000], inch: ["length", .0254], foot: ["length", .3048], yard: ["length", .9144], mile: ["length", 1609.344],
    milligram: ["mass", .000001], gram: ["mass", .001], kilogram: ["mass", 1], pound: ["mass", .45359237], ounce: ["mass", .028349523125],
    milliliter: ["volume", .001], liter: ["volume", 1], gallon: ["volume", 3.785411784], cup: ["volume", .2365882365],
    millisecond: ["time", .001], second: ["time", 1], minute: ["time", 60], hour: ["time", 3600], day: ["time", 86400],
    byte: ["data", 1], kilobyte: ["data", 1024], megabyte: ["data", 1048576], gigabyte: ["data", 1073741824]
  };
  const findUnit = (value) => {
    const normalized = normalize(value);
    return Object.keys(aliases).find((name) => aliases[name].some((alias) => normalize(alias) === normalized));
  };
  const from = findUnit(match[2]);
  const to = findUnit(match[3]);
  if (!from || !to) throw new Error("I don't recognize one of those units yet.");
  let result;
  if (["celsius", "fahrenheit", "kelvin"].includes(from) || ["celsius", "fahrenheit", "kelvin"].includes(to)) {
    if (!["celsius", "fahrenheit", "kelvin"].includes(from) || !["celsius", "fahrenheit", "kelvin"].includes(to)) throw new Error("Convert temperature to another temperature unit.");
    const celsius = from === "celsius" ? amount : from === "fahrenheit" ? (amount - 32) * 5 / 9 : amount - 273.15;
    result = to === "celsius" ? celsius : to === "fahrenheit" ? celsius * 9 / 5 + 32 : celsius + 273.15;
  } else {
    if (factors[from][0] !== factors[to][0]) throw new Error("Choose units from the same group, such as length or mass.");
    result = amount * factors[from][1] / factors[to][1];
  }
  const display = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 8 }).format(result);
  return { from, to, result: display };
}

const TOOL_REGISTRY = {
  "word-count": {
    label: "Count words",
    description: "Count words and characters in text or an attached text file.",
    run: (text) => {
      const words = text.trim().match(/[\p{L}\p{N}_'-]+/gu) || [];
      const lines = text.length ? text.split(/\r?\n/).length : 0;
      return {
        message: "Here are the counts.",
        output: "Words: " + words.length + "\nCharacters: " + text.length + "\nLines: " + lines
      };
    }
  },
  "character-count": {
    label: "Count characters",
    description: "Count characters, spaces, words, and lines.",
    run: (text) => ({
      message: "Here are the text statistics.",
      output: "Characters: " + text.length + "\nCharacters without spaces: " + text.replace(/\s/g, "").length + "\nWords: " + (text.trim().match(/[\p{L}\p{N}_'-]+/gu) || []).length + "\nLines: " + (text.length ? text.split(/\r?\n/).length : 0)
    })
  },
  "reading-time": {
    label: "Reading time",
    description: "Estimate the reading time at 200 words per minute.",
    run: (text) => {
      const words = text.trim().match(/[\p{L}\p{N}_'-]+/gu) || [];
      const minutes = words.length / 200;
      const estimate = words.length === 0 ? "0 minutes" : minutes < 1 ? "Less than 1 minute" : Math.ceil(minutes) + " minute" + (Math.ceil(minutes) === 1 ? "" : "s");
      return { message: "Estimated reading time: " + estimate + ".", output: "Words: " + words.length + "\nAt 200 words per minute: " + estimate };
    }
  },
  "format-json": {
    label: "Format JSON",
    description: "Validate and pretty-print an attached JSON file or pasted JSON.",
    run: (text) => {
      const pretty = JSON.stringify(JSON.parse(text), null, 2);
      return { message: "That JSON is valid. I formatted it for you.", output: pretty, fileName: "formatted.json", fileText: pretty };
    }
  },
  "minify-json": {
    label: "Minify JSON",
    description: "Validate JSON and remove formatting whitespace.",
    run: (text) => {
      const compact = JSON.stringify(JSON.parse(text));
      return { message: "That JSON is valid and minified.", output: compact, fileName: "minified.json", fileText: compact };
    }
  },
  "clean-text": {
    label: "Clean duplicate lines",
    description: "Remove repeated lines while keeping the first copy.",
    run: (text) => {
      const seen = new Set();
      const cleaned = text.split(/\r?\n/).filter((line) => {
        const key = line.trim().toLocaleLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      }).join("\n");
      return { message: "I removed repeated and blank lines.", output: cleaned, fileName: "cleaned.txt", fileText: cleaned };
    }
  },
  "sort-lines": {
    label: "Sort lines",
    description: "Sort non-empty lines alphabetically and discard blank lines.",
    run: (text) => {
      const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
      const sorted = text.split(/\r?\n/).filter((line) => line.trim()).sort(collator.compare).join("\n");
      return { message: "I sorted the non-empty lines.", output: sorted, fileName: "sorted.txt", fileText: sorted };
    }
  },
  "reverse-lines": {
    label: "Reverse lines",
    description: "Reverse the order of lines.",
    run: (text) => {
      const reversed = text.split(/\r?\n/).reverse().join("\n");
      return { message: "I reversed the line order.", output: reversed, fileName: "reversed.txt", fileText: reversed };
    }
  },
  "remove-empty": {
    label: "Remove blank lines",
    description: "Remove empty or whitespace-only lines.",
    run: (text) => {
      const cleaned = text.split(/\r?\n/).filter((line) => line.trim()).join("\n");
      return { message: "I removed the blank lines.", output: cleaned, fileName: "no-blank-lines.txt", fileText: cleaned };
    }
  },
  "extract-urls": {
    label: "Extract links",
    description: "Find and deduplicate web links in text.",
    run: (text) => {
      const links = Array.from(new Set(text.match(/https?:\/\/[^\s<>"')\]]+/gi) || []));
      const output = links.length ? links.join("\n") : "No web links found.";
      return { message: "I found " + links.length + " unique link" + (links.length === 1 ? "." : "s."), output, fileName: "links.txt", fileText: links.join("\n") };
    }
  },
  "extract-emails": {
    label: "Extract email addresses",
    description: "Find and deduplicate email addresses in text.",
    run: (text) => {
      const addresses = Array.from(new Set(text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []));
      const output = addresses.length ? addresses.join("\n") : "No email addresses found.";
      return { message: "I found " + addresses.length + " unique email address" + (addresses.length === 1 ? "." : "es."), output, fileName: "email-addresses.txt", fileText: addresses.join("\n") };
    }
  },
  "csv-summary": {
    label: "Summarize CSV",
    description: "Inspect CSV rows, columns, empty values, and numeric ranges.",
    run: (text) => {
      const rows = parseCsvText(text);
      if (rows.length < 2) throw new Error("Add a CSV with a header row and at least one data row.");
      const headers = rows[0].map((value, index) => value.trim() || "Column " + (index + 1));
      const dataRows = rows.slice(1);
      const lines = ["Rows: " + dataRows.length + "\nColumns: " + headers.length, "", "Column | Filled | Empty | Numeric range"];
      headers.slice(0, 20).forEach((header, column) => {
        const values = dataRows.map((entry) => (entry[column] || "").trim()).filter(Boolean);
        const numeric = values.map(Number).filter(Number.isFinite);
        const range = numeric.length === values.length && numeric.length
          ? numeric.reduce((result, value) => [Math.min(result[0], value), Math.max(result[1], value)], [Infinity, -Infinity]).join(" to ")
          : "—";
        lines.push(header.slice(0, 36) + " | " + values.length + " | " + (dataRows.length - values.length) + " | " + range);
      });
      if (headers.length > 20) lines.push("… " + (headers.length - 20) + " more columns");
      return { message: "I summarized the CSV locally.", output: lines.join("\n") };
    }
  },
  "base64-encode": {
    label: "Base64 encode",
    description: "Encode text as UTF-8 Base64.",
    run: (text) => {
      const encoded = encodeBase64(text);
      return { message: "Text encoded as Base64.", output: encoded, fileName: "encoded-base64.txt", fileText: encoded };
    }
  },
  "base64-decode": {
    label: "Base64 decode",
    description: "Decode UTF-8 text from Base64.",
    run: (text) => {
      const decoded = decodeBase64(text);
      return { message: "Base64 decoded as UTF-8 text.", output: decoded, fileName: "decoded.txt", fileText: decoded };
    }
  },
  "convert-units": {
    label: "Convert units",
    description: "Convert common length, mass, volume, time, data, and temperature units.",
    run: (text) => {
      const converted = convertUnitRequest(text);
      return {
        message: "Converted that value locally.",
        output: converted.result + " " + converted.to + " (from " + converted.from + ")"
      };
    }
  }
};

function parseMathExpression(source) {
  const tokens = source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[()+\-*/%^]/gi) || [];
  const compact = source.replace(/\s+/g, "");
  if (!tokens.length || tokens.join("").toLocaleLowerCase() !== compact.toLocaleLowerCase() || tokens.length > 400) throw new Error("Use a basic expression with numbers and +, −, ×, ÷, %, and parentheses.");
  let cursor = 0;
  const primary = () => {
    const token = tokens[cursor++];
    if (token === "(") {
      const result = expression();
      if (tokens[cursor++] !== ")") throw new Error("Check the parentheses in that expression.");
      return result;
    }
    const number = Number(token);
    if (!Number.isFinite(number)) throw new Error("That expression contains an invalid number.");
    return number;
  };
  const power = () => {
    let value = unary();
    if (tokens[cursor] === "^") { cursor += 1; value **= power(); }
    return value;
  };
  const unary = () => {
    if (tokens[cursor] === "+") { cursor += 1; return unary(); }
    if (tokens[cursor] === "-") { cursor += 1; return -unary(); }
    return primary();
  };
  const term = () => {
    let value = power();
    while (["*", "/", "%"].includes(tokens[cursor])) {
      const operator = tokens[cursor++];
      const right = power();
      value = operator === "*" ? value * right : operator === "/" ? value / right : value % right;
    }
    return value;
  };
  const expression = () => {
    let value = term();
    while (["+", "-"].includes(tokens[cursor])) {
      const operator = tokens[cursor++];
      const right = term();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  };
  const result = expression();
  if (cursor !== tokens.length || !Number.isFinite(result)) throw new Error("That expression could not be evaluated. Check its format and avoid division by zero.");
  return result;
}

function readNumberList(source) {
  const values = (source.match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/gi) || []).map(Number).filter(Number.isFinite);
  if (!values.length) throw new Error("Add at least one number, separated by spaces, commas, or lines.");
  return values;
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function requireLocalFiles(context, count = 1, kind = "file") {
  const files = Array.from(context?.files || []);
  if (files.length < count) throw new Error("Attach " + (count === 1 ? "a " : "the required number of ") + kind + (count === 1 ? " first." : "s first."));
  if (files.some((file) => Number(file.size) > 50 * 1024 * 1024)) throw new Error("Keep each local file under 50 MB for this tool.");
  return files;
}

function inferFileTool(file) {
  const name = String(file?.name || "").toLocaleLowerCase();
  if (/\.pdf$/.test(name)) return "pdf-info";
  if (/\.(wav|mp3|m4a|aac|ogg|opus|flac|aiff?)$/.test(name) || /^audio\//.test(file?.type || "")) return "audio-info";
  if (/\.(mp4|webm|mov|m4v|ogv)$/.test(name) || /^video\//.test(file?.type || "")) return "video-info";
  if (/\.xlsx$/.test(name) || file?.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") return "xlsx-inspector";
  if (/\.(png|jpe?g|webp|gif|bmp|avif)$/.test(name) || /^image\//.test(file?.type || "")) return "image-info";
  if (/\.zip$/.test(name)) return "zip-inspect";
  if (/\.csv$/.test(name)) return "csv-summary";
  if (/\.json$/.test(name)) return "format-json";
  if (/\.(txt|md|html|css|js|xml|ya?ml|log)$/i.test(name)) return "word-count";
  return "file-info";
}

function restoreCompanionFiles(files) {
  return files.filter(Boolean).map((file) => {
    if (typeof file.dataBase64 !== "string" || !file.dataBase64) {
      return new File([file.content || ""], file.name || "attachment.txt", { type: file.type || "text/plain" });
    }
    const binary = atob(file.dataBase64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new File([bytes], file.name || "attachment.bin", { type: file.type || "application/octet-stream", lastModified: Date.now() });
  });
}

async function loadImageCanvas(file) {
  if (!file || !/^image\//i.test(file.type || "") && !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name || "")) throw new Error("Attach an image file such as PNG, JPG, WebP, GIF, or AVIF.");
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch (_error) { throw new Error("PX Buddy could not decode that image format."); }
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d", { willReadFrequently: true }).drawImage(bitmap, 0, 0);
  bitmap.close?.();
  return canvas;
}

function canvasToBlob(canvas, type = "image/png", quality = .9) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The image could not be exported.")), type, quality));
}

async function imageFileResult(file, canvas, label, type = "image/png", quality = .9) {
  const blob = await canvasToBlob(canvas, type, quality);
  const extension = type === "image/jpeg" ? "jpg" : type.split("/")[1] || "png";
  const stem = (file.name || "image").replace(/\.[^.]+$/, "");
  return { message: label, output: canvas.width + " × " + canvas.height + " · " + Math.round(blob.size / 1024) + " KB", fileName: stem + "-pxbuddy." + extension, fileBlob: blob };
}

function pdfLibrary() {
  if (!window.PDFLib?.PDFDocument) throw new Error("The included local PDF module did not load. Restart PX Buddy and check node_modules.");
  return window.PDFLib;
}

async function loadPdf(file) {
  if (!file || !/\.pdf$/i.test(file.name || "") && file.type !== "application/pdf") throw new Error("Attach a PDF file first.");
  const { PDFDocument } = pdfLibrary();
  try { return await PDFDocument.load(await file.arrayBuffer()); } catch (_error) { throw new Error("This PDF could not be opened. It may be encrypted or damaged."); }
}

async function makePdfFromText(text) {
  if (!text.trim()) throw new Error("Enter the text you want in the PDF.");
  const { PDFDocument, StandardFonts, rgb } = pdfLibrary();
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const safeText = text.replace(/[^\x09\x0A\x0D\x20-\xFF]/g, "?");
  const wrapped = [];
  safeText.split(/\r?\n/).forEach((line) => {
    if (!line) { wrapped.push(""); return; }
    let rest = line;
    while (rest.length > 90) { wrapped.push(rest.slice(0, 90)); rest = rest.slice(90); }
    wrapped.push(rest);
  });
  let page = document.addPage([612, 792]);
  let y = 744;
  for (const line of wrapped) {
    if (y < 48) { page = document.addPage([612, 792]); y = 744; }
    page.drawText(line, { x: 46, y, size: 11, font, color: rgb(.12, .14, .18), maxWidth: 520 });
    y -= 15;
  }
  return new Blob([await document.save()], { type: "application/pdf" });
}

const EXTRA_TOOLS = {
  "uppercase": { label: "Uppercase text", category: "Text", description: "Convert text to uppercase.", run: (text) => ({ message: "Text converted to uppercase.", output: text.toLocaleUpperCase(), fileName: "uppercase.txt", fileText: text.toLocaleUpperCase() }) },
  "lowercase": { label: "Lowercase text", category: "Text", description: "Convert text to lowercase.", run: (text) => ({ message: "Text converted to lowercase.", output: text.toLocaleLowerCase(), fileName: "lowercase.txt", fileText: text.toLocaleLowerCase() }) },
  "title-case": { label: "Title case", category: "Text", description: "Capitalize the first letter of each word.", run: (text) => { const output = text.toLocaleLowerCase().replace(/(^|[\s([{])([\p{L}\p{N}])/gu, (_, prefix, letter) => prefix + letter.toLocaleUpperCase()); return { message: "Title case applied.", output, fileName: "title-case.txt", fileText: output }; } },
  "trim-whitespace": { label: "Trim whitespace", category: "Text", description: "Trim each line and collapse repeated spaces.", run: (text) => { const output = text.split(/\r?\n/).map((line) => line.trim().replace(/[\t ]{2,}/g, " ")).join("\n"); return { message: "Extra whitespace removed.", output, fileName: "trimmed.txt", fileText: output }; } },
  "number-lines": { label: "Number lines", category: "Text", description: "Add line numbers to text.", run: (text) => { const output = text.split(/\r?\n/).map((line, index) => String(index + 1).padStart(3, "0") + "  " + line).join("\n"); return { message: "Line numbers added.", output, fileName: "numbered-lines.txt", fileText: output }; } },
  "unique-words": { label: "Unique words", category: "Text", description: "List unique words in the order they first appear.", run: (text) => { const words = text.match(/[\p{L}\p{N}_'-]+/gu) || []; const unique = Array.from(new Map(words.map((word) => [word.toLocaleLowerCase(), word])).values()); const output = unique.join("\n"); return { message: "Found " + unique.length + " unique words.", output, fileName: "unique-words.txt", fileText: output }; } },
  "word-frequency": { label: "Word frequency", category: "Text", description: "Count how often each word appears.", run: (text) => { const counts = new Map(); (text.match(/[\p{L}\p{N}_'-]+/gu) || []).forEach((word) => counts.set(word.toLocaleLowerCase(), (counts.get(word.toLocaleLowerCase()) || 0) + 1)); const output = Array.from(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([word, count]) => word + " — " + count).join("\n"); return { message: "Counted " + counts.size + " unique words.", output, fileName: "word-frequency.txt", fileText: output }; } },
  "extract-hashtags": { label: "Extract hashtags", category: "Text", description: "Find unique hashtags in text.", run: (text) => { const tags = Array.from(new Set(text.match(/#[\p{L}\p{N}_]+/gu) || [])); const output = tags.join("\n") || "No hashtags found."; return { message: "Found " + tags.length + " hashtag" + (tags.length === 1 ? "." : "s."), output, fileName: "hashtags.txt", fileText: tags.join("\n") }; } },
  "slugify": { label: "Create URL slug", category: "Text", description: "Turn a title into a simple URL-friendly slug.", run: (text) => { const output = text.trim().toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, ""); return { message: "Created a URL slug.", output, fileName: "slug.txt", fileText: output }; } },
  "reverse-text": { label: "Reverse text", category: "Text", description: "Reverse text by Unicode characters.", run: (text) => { const output = Array.from(text).reverse().join(""); return { message: "Text reversed.", output, fileName: "reversed-text.txt", fileText: output }; } },
  "url-encode": { label: "URL encode", category: "Developer", description: "Percent-encode text for use in a URL.", run: (text) => { const output = encodeURIComponent(text); return { message: "URL encoding complete.", output, fileName: "url-encoded.txt", fileText: output }; } },
  "url-decode": { label: "URL decode", category: "Developer", description: "Decode percent-encoded URL text.", run: (text) => { let output; try { output = decodeURIComponent(text.trim().replace(/\+/g, " ")); } catch (_error) { throw new Error("That text contains an invalid percent escape."); } return { message: "URL decoding complete.", output, fileName: "url-decoded.txt", fileText: output }; } },
  "html-escape": { label: "HTML escape", category: "Developer", description: "Escape special characters for safe HTML text.", run: (text) => { const output = text.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]); return { message: "HTML entities escaped.", output, fileName: "escaped.html.txt", fileText: output }; } },
  "html-unescape": { label: "HTML unescape", category: "Developer", description: "Decode common HTML entities locally.", run: (text) => { const area = document.createElement("textarea"); area.innerHTML = text; const output = area.value; return { message: "HTML entities decoded.", output, fileName: "unescaped.txt", fileText: output }; } },
  "json-to-csv": { label: "JSON to CSV", category: "Data", description: "Convert an array of JSON objects to CSV.", run: (text) => { const rows = JSON.parse(text); if (!Array.isArray(rows) || !rows.every((row) => row && typeof row === "object" && !Array.isArray(row))) throw new Error("Provide a JSON array of objects."); const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row)))); const output = [headers.map(csvEscape).join(","), ...rows.map((row) => headers.map((key) => csvEscape(typeof row[key] === "object" && row[key] !== null ? JSON.stringify(row[key]) : row[key])).join(","))].join("\n"); return { message: "Converted JSON rows to CSV.", output, fileName: "converted.csv", fileText: output }; } },
  "csv-to-json": { label: "CSV to JSON", category: "Data", description: "Convert CSV rows to a JSON array of objects.", run: (text) => { const rows = parseCsvText(text); if (rows.length < 2) throw new Error("Add a CSV header and at least one data row."); const headers = rows[0].map((value, index) => value.trim() || "Column " + (index + 1)); if (new Set(headers).size !== headers.length || rows.some(row => row.length !== headers.length)) throw Error("Inconsistent CSV columns. Run Validate CSV before conversion."); const output = JSON.stringify(rows.slice(1).map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] || ""]))), null, 2); return { message: "Converted CSV rows to JSON.", output, fileName: "converted.json", fileText: output }; } },
  "dedupe-csv": { label: "Remove duplicate CSV rows", category: "Data", description: "Remove exact duplicate rows while keeping the first.", run: (text) => { const rows = parseCsvText(text); if (!rows.length) throw new Error("Add CSV text first."); const seen = new Set(); const unique = rows.filter((row) => { const key = JSON.stringify(row); if (seen.has(key)) return false; seen.add(key); return true; }); const output = unique.map((row) => row.map(csvEscape).join(",")).join("\n"); return { message: "Removed " + (rows.length - unique.length) + " duplicate row(s).", output, fileName: "deduplicated.csv", fileText: output }; } },
  "json-stats": { label: "JSON inspector", category: "Data", description: "Validate JSON and report its type, size, and top-level keys.", run: (text) => { const value = JSON.parse(text); const type = Array.isArray(value) ? "array with " + value.length + " items" : value === null ? "null" : typeof value; const keys = value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value) : []; return { message: "JSON is valid.", output: "Type: " + type + "\nCharacters: " + text.length + "\nTop-level keys: " + (keys.join(", ") || "—") }; } },
  "calculator": { label: "Calculator", category: "Utilities", description: "Evaluate a basic arithmetic expression locally.", run: (text) => { const result = parseMathExpression(text); const output = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 12 }).format(result); return { message: "Calculated locally.", output: output }; } },
  "statistics": { label: "Number statistics", category: "Data", description: "Find the count, sum, average, median, minimum, and maximum of numbers.", run: (text) => { const values = readNumberList(text).sort((a, b) => a - b); const sum = values.reduce((total, value) => total + value, 0); const middle = Math.floor(values.length / 2); const median = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2; return { message: "Number summary ready.", output: "Count: " + values.length + "\nSum: " + sum + "\nAverage: " + sum / values.length + "\nMedian: " + median + "\nMinimum: " + values[0] + "\nMaximum: " + values[values.length - 1] }; } },
  "percentage-change": { label: "Percentage change", category: "Utilities", description: "Calculate percent change from an old value to a new value.", run: (text) => { const values = readNumberList(text); if (values.length < 2 || values[0] === 0) throw new Error("Enter the old value, then the new value. The old value cannot be zero."); const change = (values[1] - values[0]) / Math.abs(values[0]) * 100; return { message: "Percentage change calculated.", output: change.toFixed(2) + "%" + (change >= 0 ? " increase" : " decrease") }; } },
  "timestamp": { label: "Timestamp converter", category: "Utilities", description: "Convert a Unix timestamp or date string to local and ISO time.", run: (text) => { const trimmed = text.trim(); const numeric = /^-?\d+(?:\.\d+)?$/.test(trimmed); const value = numeric ? new Date(Number(trimmed) * (trimmed.length > 11 ? 1 : 1000)) : new Date(trimmed); if (Number.isNaN(value.getTime())) throw new Error("Enter a Unix timestamp or recognizable date."); return { message: "Date converted.", output: "Local: " + value.toLocaleString() + "\nISO: " + value.toISOString() + "\nUnix seconds: " + Math.floor(value.getTime() / 1000) }; } },
  "uuid-generator": { label: "UUID generator", category: "Security", description: "Generate a random version 4 UUID on this device.", inputRequired: false, run: () => { const output = crypto.randomUUID(); return { message: "Generated a UUID locally.", output, fileName: "uuid.txt", fileText: output }; } },
  "password-generator": { label: "Password generator", category: "Security", description: "Generate a random 20-character password using the browser cryptographic random source.", inputRequired: false, run: () => { const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*+-_"; const random = crypto.getRandomValues(new Uint32Array(20)); const output = Array.from(random, (value) => chars[value % chars.length]).join(""); return { message: "Generated a password locally. Keep it private.", output, fileName: "generated-password.txt", fileText: output }; } },
  "sha256": { label: "SHA-256 hash", category: "Security", description: "Calculate the SHA-256 digest of text on this device.", run: async (text) => { const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)); const output = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join(""); return { message: "SHA-256 digest calculated locally.", output, fileName: "sha256.txt", fileText: output }; } },
  "contrast-ratio": { label: "Color contrast ratio", category: "Design", description: "Calculate WCAG contrast for two hex colors, written as #000000 #ffffff.", run: (text) => { const colors = text.match(/#?[\da-f]{3,8}\b/gi) || []; if (colors.length < 2) throw new Error("Enter two hex colors, for example #222222 #ffffff."); const rgb = (hex) => { let value = hex.replace(/^#/, ""); if (value.length === 3) value = value.split("").map((part) => part + part).join(""); if (!/^[\da-f]{6}$/i.test(value)) throw new Error("Use six-digit hex colors such as #ffffff."); return [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16) / 255).map((channel) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4); }; const luminance = (color) => { const parts = rgb(color); return .2126 * parts[0] + .7152 * parts[1] + .0722 * parts[2]; }; const vals = colors.slice(0, 2).map(luminance).sort((a, b) => b - a); const ratio = (vals[0] + .05) / (vals[1] + .05); return { message: "Contrast calculated.", output: ratio.toFixed(2) + ":1\nWCAG AA normal text: " + (ratio >= 4.5 ? "Pass" : "Does not pass") + "\nWCAG AA large text: " + (ratio >= 3 ? "Pass" : "Does not pass") }; } },
  "color-info": { label: "Color inspector", category: "Design", description: "Show RGB and HSL values for a hex color.", run: (text) => { let hex = (text.match(/#?[\da-f]{3,8}\b/i) || [])[0] || ""; hex = hex.replace(/^#/, ""); if (hex.length === 3) hex = hex.split("").map((part) => part + part).join(""); if (!/^[\da-f]{6}$/i.test(hex)) throw new Error("Enter a color like #8a65d6."); const rgb = [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16)); const [r, g, b] = rgb.map((value) => value / 255); const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min; let h = 0; if (delta) h = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4; h = (h * 60 + 360) % 360; const l = (max + min) / 2; const s = delta ? delta / (1 - Math.abs(2 * l - 1)) : 0; return { message: "Color values converted.", output: "HEX: #" + hex.toLocaleUpperCase() + "\nRGB: " + rgb.join(", ") + "\nHSL: " + Math.round(h) + "°, " + Math.round(s * 100) + "%, " + Math.round(l * 100) + "%" }; } },
  "html-to-text": { label: "HTML to text", category: "Text", description: "Extract readable text from an HTML snippet without running its scripts.", run: (text) => { const doc = new DOMParser().parseFromString(text, "text/html"); doc.querySelectorAll("script,style,noscript").forEach((node) => node.remove()); const output = (doc.body.textContent || "").replace(/[\t ]+/g, " ").replace(/\n\s*\n+/g, "\n").trim(); return { message: "Text extracted from HTML.", output, fileName: "extracted-text.txt", fileText: output }; } },
  "text-to-html": { label: "Text to HTML", category: "Developer", description: "Wrap plain text lines in safe HTML paragraphs.", run: (text) => { const escaped = text.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]); const output = "<!doctype html>\n<meta charset=\"utf-8\">\n" + escaped.split(/\r?\n/).map((line) => "<p>" + line + "</p>").join("\n"); return { message: "Created a safe HTML document.", output, fileName: "text.html", fileText: output }; } },
  "image-info": { label: "Image inspector", category: "Images", description: "Read image dimensions, format, and file size locally.", requiresFile: true, inputRequired: false, acceptsFiles: true, run: async (_text, context) => { const file = requireLocalFiles(context, 1, "image")[0]; const bitmap = await createImageBitmap(file); const output = "File: " + file.name + "\nFormat: " + (file.type || "unknown") + "\nDimensions: " + bitmap.width + " × " + bitmap.height + "\nSize: " + formatBytes(file.size); bitmap.close?.(); return { message: "Image inspected on this device.", output }; } },
  "image-resize": { label: "Resize image", category: "Images", description: "Resize a local image to width × height while preserving your chosen dimensions.", requiresFile: true, acceptsFiles: true, run: async (text, context) => { const file = requireLocalFiles(context, 1, "image")[0]; const canvas = await loadImageCanvas(file); const match = text.match(/(\d{1,5})\s*[x×]\s*(\d{1,5})/i); if (!match) throw new Error("Enter target dimensions like 640x480."); const width = Math.max(1, Math.min(8192, Number(match[1]))); const height = Math.max(1, Math.min(8192, Number(match[2]))); const output = document.createElement("canvas"); output.width = width; output.height = height; output.getContext("2d").drawImage(canvas, 0, 0, width, height); return imageFileResult(file, output, "Image resized locally.", file.type === "image/jpeg" ? "image/jpeg" : "image/png"); } },
  "image-convert": { label: "Convert image format", category: "Images", description: "Convert an image to PNG, JPEG, or WebP.", requiresFile: true, acceptsFiles: true, run: async (text, context) => { const file = requireLocalFiles(context, 1, "image")[0]; const canvas = await loadImageCanvas(file); const format = /webp/i.test(text) ? "image/webp" : /jpe?g/i.test(text) ? "image/jpeg" : "image/png"; return imageFileResult(file, canvas, "Image converted locally to " + format.split("/")[1].toUpperCase() + ".", format); } },
  "image-compress": { label: "Compress image", category: "Images", description: "Compress a local image as JPEG or WebP with a quality value from 10 to 100.", requiresFile: true, acceptsFiles: true, run: async (text, context) => { const file = requireLocalFiles(context, 1, "image")[0]; const canvas = await loadImageCanvas(file); const qualityMatch = text.match(/\b(\d{1,3})\s*%?/); const quality = Math.max(10, Math.min(100, Number(qualityMatch?.[1] || 78))) / 100; const type = /webp/i.test(text) ? "image/webp" : "image/jpeg"; return imageFileResult(file, canvas, "Image compressed locally at " + Math.round(quality * 100) + "% quality.", type, quality); } },
  "image-grayscale": { label: "Grayscale image", category: "Images", description: "Convert a local image to grayscale.", requiresFile: true, inputRequired: false, acceptsFiles: true, run: async (_text, context) => { const file = requireLocalFiles(context, 1, "image")[0]; const canvas = await loadImageCanvas(file); const ctx = canvas.getContext("2d", { willReadFrequently: true }); const data = ctx.getImageData(0, 0, canvas.width, canvas.height); for (let i = 0; i < data.data.length; i += 4) { const gray = Math.round(.2126 * data.data[i] + .7152 * data.data[i + 1] + .0722 * data.data[i + 2]); data.data[i] = data.data[i + 1] = data.data[i + 2] = gray; } ctx.putImageData(data, 0, 0); return imageFileResult(file, canvas, "Grayscale image created locally."); } },
  "image-pixelate": { label: "Pixelate image", category: "Images", description: "Create a pixelated copy using an adjustable block size.", requiresFile: true, acceptsFiles: true, run: async (text, context) => { const file = requireLocalFiles(context, 1, "image")[0]; const source = await loadImageCanvas(file); const match = text.match(/\b(\d{1,2})\b/); const block = Math.max(2, Math.min(64, Number(match?.[1] || 8))); const small = document.createElement("canvas"); small.width = Math.max(1, Math.round(source.width / block)); small.height = Math.max(1, Math.round(source.height / block)); small.getContext("2d").drawImage(source, 0, 0, small.width, small.height); const output = document.createElement("canvas"); output.width = source.width; output.height = source.height; const ctx = output.getContext("2d"); ctx.imageSmoothingEnabled = false; ctx.drawImage(small, 0, 0, output.width, output.height); return imageFileResult(file, output, "Image pixelated locally with " + block + " px blocks."); } },
  "image-rotate": { label: "Rotate image", category: "Images", description: "Rotate a local image 90, 180, or 270 degrees.", requiresFile: true, acceptsFiles: true, run: async (text, context) => { const file = requireLocalFiles(context, 1, "image")[0]; const source = await loadImageCanvas(file); const match = text.match(/\b(90|180|270)\b/); const angle = Number(match?.[1] || 90); const swap = angle === 90 || angle === 270; const output = document.createElement("canvas"); output.width = swap ? source.height : source.width; output.height = swap ? source.width : source.height; const ctx = output.getContext("2d"); ctx.translate(output.width / 2, output.height / 2); ctx.rotate(angle * Math.PI / 180); ctx.drawImage(source, -source.width / 2, -source.height / 2); return imageFileResult(file, output, "Image rotated locally by " + angle + "°."); } },
  "pdf-info": { label: "PDF inspector", category: "PDF", description: "Read page count and document metadata from a local PDF.", requiresFile: true, inputRequired: false, acceptsFiles: true, run: async (_text, context) => { const file = requireLocalFiles(context, 1, "PDF")[0]; const pdf = await loadPdf(file); const output = "File: " + file.name + "\nPages: " + pdf.getPageCount() + "\nTitle: " + (pdf.getTitle() || "—") + "\nAuthor: " + (pdf.getAuthor() || "—") + "\nSize: " + formatBytes(file.size); return { message: "PDF inspected locally.", output }; } },
  "pdf-merge": { label: "Merge PDFs", category: "PDF", description: "Combine two or more local PDF files into one PDF.", requiresFile: true, acceptsFiles: true, inputRequired: false, run: async (_text, context) => { const files = requireLocalFiles(context, 2, "PDF"); const { PDFDocument } = pdfLibrary(); const merged = await PDFDocument.create(); for (const file of files) { const source = await loadPdf(file); const pages = await merged.copyPages(source, source.getPageIndices()); pages.forEach((page) => merged.addPage(page)); } const blob = new Blob([await merged.save()], { type: "application/pdf" }); return { message: "Merged " + files.length + " PDFs locally.", output: "Pages: " + merged.getPageCount(), fileName: "merged.pdf", fileBlob: blob }; } },
  "pdf-split": { label: "Split PDF pages", category: "PDF", description: "Save selected page numbers or ranges from a local PDF, such as 1-3,5.", requiresFile: true, acceptsFiles: true, run: async (text, context) => { const file = requireLocalFiles(context, 1, "PDF")[0]; const source = await loadPdf(file); const pages = new Set(); const rangeText = text.trim() || "1"; rangeText.split(/[,;\s]+/).forEach((part) => { const match = part.match(/^(\d+)(?:-(\d+))?$/); if (!match) throw new Error("Enter page numbers like 1-3,5."); const start = Number(match[1]), end = Number(match[2] || match[1]); if (start < 1 || end < start || end > source.getPageCount()) throw new Error("Page range is outside this PDF's page count."); for (let page = start; page <= end; page += 1) pages.add(page - 1); }); const { PDFDocument } = pdfLibrary(); const outputDoc = await PDFDocument.create(); for (const page of await outputDoc.copyPages(source, Array.from(pages).sort((a,b)=>a-b))) outputDoc.addPage(page); const blob = new Blob([await outputDoc.save()], { type: "application/pdf" }); return { message: "Saved the selected PDF pages locally.", output: "Pages: " + outputDoc.getPageCount(), fileName: "split-pages.pdf", fileBlob: blob }; } },
  "pdf-rotate": { label: "Rotate PDF pages", category: "PDF", description: "Rotate every page in a PDF by 90, 180, or 270 degrees.", requiresFile: true, acceptsFiles: true, run: async (text, context) => { const file = requireLocalFiles(context, 1, "PDF")[0]; const pdf = await loadPdf(file); const match = text.match(/\b(90|180|270)\b/); const turn = Number(match?.[1] || 90); const { degrees } = pdfLibrary(); pdf.getPages().forEach((page) => page.setRotation(degrees((page.getRotation().angle + turn) % 360))); const blob = new Blob([await pdf.save()], { type: "application/pdf" }); return { message: "Rotated " + pdf.getPageCount() + " PDF pages locally.", fileName: "rotated.pdf", fileBlob: blob }; } },
  "pdf-create": { label: "Create PDF from text", category: "PDF", description: "Create a printable PDF from pasted text on this device.", run: async (text) => ({ message: "Created a PDF locally.", output: "Your text is ready to download as a PDF.", fileName: "px-buddy-document.pdf", fileBlob: await makePdfFromText(text) }) },
  "zip-inspect": { label: "Inspect ZIP archive", category: "Files", description: "List files stored inside a local ZIP archive.", requiresFile: true, inputRequired: false, acceptsFiles: true, run: async (_text, context) => { if (!window.JSZip) throw new Error("The included local ZIP module did not load. Restart PX Buddy and check node_modules."); const file = requireLocalFiles(context, 1, "ZIP archive")[0]; const archive = await window.JSZip.loadAsync(file); const names = Object.values(archive.files).filter((entry) => !entry.dir).map((entry) => entry.name); return { message: "ZIP contents listed locally.", output: "Files: " + names.length + "\n" + names.slice(0, 200).join("\n") }; } },
  "zip-create": { label: "Create ZIP archive", category: "Files", description: "Bundle attached local files into a ZIP archive.", requiresFile: true, inputRequired: false, acceptsFiles: true, run: async (_text, context) => { if (!window.JSZip) throw new Error("The included local ZIP module did not load. Restart PX Buddy and check node_modules."); const files = requireLocalFiles(context, 1, "file"); const archive = new window.JSZip(); files.forEach((file, index) => archive.file(file.name || "file-" + (index + 1), file)); const blob = await archive.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } }); return { message: "Created a ZIP archive locally.", output: files.length + " file(s) · " + formatBytes(blob.size), fileName: "px-buddy-archive.zip", fileBlob: blob }; } },
  "file-info": { label: "File inspector", category: "Files", description: "Read the name, type, extension, and size of a local file.", requiresFile: true, inputRequired: false, acceptsFiles: true, run: async (_text, context) => { const file = requireLocalFiles(context, 1, "file")[0]; const output = "Name: " + file.name + "\nType: " + (file.type || "unknown") + "\nSize: " + formatBytes(file.size) + "\nLast modified: " + (file.lastModified ? new Date(file.lastModified).toLocaleString() : "unknown"); return { message: "File details read locally.", output }; } }
};
Object.assign(TOOL_REGISTRY, EXTRA_TOOLS);
Object.assign(TOOL_REGISTRY, window.PXBUDDY_EXTRA_TOOLS || {});
registerBuddyTools(TOOL_REGISTRY);

function enablePxbFileWorkflow(toolId, extensions, mode) {
  const tool = TOOL_REGISTRY[toolId];
  if (!tool || typeof tool.run !== "function") return;
  const originalRun = tool.run;
  tool.acceptsFiles = true;
  tool.run = async (text, context = {}) => {
    const files = Array.isArray(context.files) ? context.files : [];
    if (!files.length) return originalRun(text, context);
    const supported = (file) => extensions.some((extension) => file.name?.toLocaleLowerCase().endsWith(extension) || (extension === ".csv" && file.type === "text/csv") || (extension === ".json" && file.type === "application/json") || (extension === ".svg" && file.type === "image/svg+xml"));
    if (files.some((file) => !supported(file))) throw new Error("Attach " + extensions.join(" or ") + " file(s) for this tool.");
    let input = text;
    if (mode === "csv-compare" || mode === "json-merge") {
      if (files.length !== 2) throw Error("Attach exactly two files for this tool.");
      input = (await Promise.all(files.map(file => file.text()))).join("\n---\n");
    } else {
      if (files.length !== 1) throw Error("Attach one file for this tool.");
      const body = await files[0].text();
      if (mode === "csv-config") input = text.split(/\r?\n\s*\r?\n/)[0].trim() + "\n\n" + body;
      else input = body;
    }
    return originalRun(input, context);
  };
}

enablePxbFileWorkflow("pxb-csv-unique-values", [".csv"], "csv-config");
enablePxbFileWorkflow("pxb-csv-key-audit", [".csv"], "csv-config");
enablePxbFileWorkflow("pxb-csv-date-audit", [".csv"], "csv-config");
enablePxbFileWorkflow("pxb-csv-header-audit", [".csv"], "csv-header");
enablePxbFileWorkflow("pxb-csv-quote-normalize", [".csv"], "csv-normalize");
enablePxbFileWorkflow("pxb-csv-row-compare", [".csv"], "csv-compare");
enablePxbFileWorkflow("pxb-json-merge", [".json"], "json-merge");
enablePxbFileWorkflow("pxb-svg-report", [".svg"], "svg-report");

const TOOL_CATEGORY_ICONS = { all: "▦", favorites: "★", Text: "Aa", Studio: "✎", Developer: "</>", Web: "↗", Data: "▤", Images: "▧", PDF: "PDF", Design: "◈", Files: "▱", Utilities: "⌘", Security: "◉", Business: "▣", Social: "✳", Media: "♫", Career: "CV", Education: "✎", Planning: "▣", Accessibility: "◎" };
Object.entries(TOOL_REGISTRY).forEach(([id, tool]) => {
  if (!tool.category) tool.category = ["format-json", "minify-json", "base64-encode", "base64-decode"].includes(id) ? "Developer" : id === "csv-summary" ? "Data" : id === "convert-units" ? "Utilities" : "Text";
  if (!tool.keywords) tool.keywords = (id + " " + tool.label + " " + tool.description).toLocaleLowerCase();
});

// Sort the display list once, leaving registry order and command matching intact.
const toolNameOrder = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const alphabeticalTools = Object.entries(TOOL_REGISTRY)
  .filter(([, tool]) => typeof tool.run === "function")
  .sort(([, a], [, b]) => toolNameOrder.compare(a.label, b.label));
const alphabeticalCategories = [...new Set(alphabeticalTools.map(([, tool]) => tool.category))]
  .sort(toolNameOrder.compare);

const namedTools = new Map();
for (const [id, tool] of Object.entries(TOOL_REGISTRY)) {
  if (typeof tool.run !== "function") continue;
  namedTools.set(id, id);
  const key = tool.label.toLocaleLowerCase();
  if (!namedTools.has(key)) namedTools.set(key, id);
}

const emojiByPrompt = [
  { words: ["cat", "kitten", "feline"], emoji: "🐱" },
  { words: ["dog", "puppy", "canine"], emoji: "🐶" },
  { words: ["rabbit", "bunny", "hare"], emoji: "🐰" },
  { words: ["fox"], emoji: "🦊" },
  { words: ["owl"], emoji: "🦉" },
  { words: ["dragon"], emoji: "🐉" },
  { words: ["robot", "android", "machine"], emoji: "🤖" },
  { words: ["frog"], emoji: "🐸" },
  { words: ["bird", "parrot"], emoji: "🐦" },
  { words: ["star", "space", "moon", "planet"], emoji: "🌙" },
  { words: ["cloud", "sky"], emoji: "☁️" },
  { words: ["bear"], emoji: "🐻" },
  { words: ["fish", "ocean", "sea"], emoji: "🐠" }
];

const ALLOWED_KINDS = ["custom", "cloud", "puff", "rabbit", "cat", "fox", "dog", "owl", "robot", "star", "frog", "bird", "computer"];
const ALLOWED_MOTIONS = ["float", "bounce", "breathe"];
const COLOR_NAMES = {
  "#b6a5f2": "Lavender",
  "#f2a7cb": "Rose",
  "#8bbce8": "Sky blue",
  "#95d9bb": "Mint",
  "#f0b274": "Peach",
  "#e8d187": "Sunshine"
};

const colorsByPrompt = [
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

const elements = {
  screens: Array.from(document.querySelectorAll(".screen")),
  tabs: Array.from(document.querySelectorAll(".view-tab")),
  skyCanvas: document.getElementById("skyCanvas"),
  skyClock: document.getElementById("skyClock"),
  skyPhase: document.getElementById("skyPhase"),
  companionSize: document.getElementById("companionSize"),
  companionSizeValue: document.getElementById("companionSizeValue"),
  programVolume: document.getElementById("programVolume"),
  programVolumeValue: document.getElementById("programVolumeValue"),
  refreshInterface: document.getElementById("refreshInterface"),
  activeAvatar: document.getElementById("activeAvatar"),
  activeAvatarWrap: document.getElementById("activeAvatarWrap"),
  activeName: document.getElementById("activeName"),
  activeVibe: document.getElementById("activeVibe"),
  messages: document.getElementById("messages"),
  chatSuggestions: document.getElementById("chatSuggestions"),
  chatForm: document.getElementById("chatForm"),
  chatInput: document.getElementById("chatInput"),
  attachButton: document.getElementById("attachButton"),
  fileInput: document.getElementById("fileInput"),
  attachmentList: document.getElementById("attachmentList"),
  chatCard: document.querySelector(".chat-card"),
  studioPrompt: document.getElementById("studioPrompt"),
  studioPromptHint: document.getElementById("studioPromptHint"),
  ideaSubject: document.getElementById("ideaSubject"),
  ideaSilhouette: document.getElementById("ideaSilhouette"),
  ideaPose: document.getElementById("ideaPose"),
  ideaOutfit: document.getElementById("ideaOutfit"),
  ideaExpression: document.getElementById("ideaExpression"),
  ideaMarkings: document.getElementById("ideaMarkings"),
  ideaAccessory: document.getElementById("ideaAccessory"),
  ideaPalette: document.getElementById("ideaPalette"),
  composePrompt: document.getElementById("composePrompt"),
  surprisePrompt: document.getElementById("surprisePrompt"),
  studioName: document.getElementById("studioName"),
  createPreview: document.getElementById("createPreview"),
  companionFacing: document.getElementById("companionFacing"),
  previewCard: document.getElementById("previewCard"),
  previewAvatar: document.getElementById("previewAvatar"),
  previewAvatarWrap: document.getElementById("previewAvatarWrap"),
  previewLoading: document.getElementById("previewLoading"),
  previewElapsed: document.getElementById("previewElapsed"),
  themeButtons: Array.from(document.querySelectorAll("[data-theme-option]")),
  previewName: document.getElementById("previewName"),
  previewVibe: document.getElementById("previewVibe"),
  previewStatus: document.getElementById("previewStatus"),
  expandPreview: document.getElementById("expandPreview"),
  companionPreviewDialog: document.getElementById("companionPreviewDialog"),
  expandedPreviewAvatar: document.getElementById("expandedPreviewAvatar"),
  expandedPreviewName: document.getElementById("expandedPreviewName"),
  expandedPreviewVibe: document.getElementById("expandedPreviewVibe"),
  closeExpandedPreview: document.getElementById("closeExpandedPreview"),
  pixelCanvas: document.getElementById("pixelCanvas"),
  pixelResolutionLabel: document.getElementById("pixelResolutionLabel"),
  editorResolution: document.getElementById("editorResolution"),
  brushSize: document.getElementById("brushSize"),
  pixelEditorHint: document.getElementById("pixelEditorHint"),
  pixelPalette: document.getElementById("pixelPalette"),
  spriteImportInput: document.getElementById("spriteImportInput"),
  importSpriteImage: document.getElementById("importSpriteImage"),
  importDetail: document.getElementById("importDetail"),
  importDetailValue: document.getElementById("importDetailValue"),
  removeImageBackground: document.getElementById("removeImageBackground"),
  modelPaletteSwatches: document.getElementById("modelPaletteSwatches"),
  replacementColor: document.getElementById("replacementColor"),
  replaceModelColor: document.getElementById("replaceModelColor"),
  customColor: document.getElementById("customColor"),
  undoPixel: document.getElementById("undoPixel"),
  redoPixel: document.getElementById("redoPixel"),
  mirrorPixels: document.getElementById("mirrorPixels"),
  clearPixels: document.getElementById("clearPixels"),
  exportSprite: document.getElementById("exportSprite"),
  flipHorizontal: document.getElementById("flipHorizontal"),
  flipVertical: document.getElementById("flipVertical"),
  rotateSprite: document.getElementById("rotateSprite"),
  centerSprite: document.getElementById("centerSprite"),
  restoreGenerated: document.getElementById("restoreGenerated"),
  extractPalette: document.getElementById("extractPalette"),
  applyPalette: document.getElementById("applyPalette"),
  exportScale: document.getElementById("exportScale"),
  copyPrompt: document.getElementById("copyPrompt"),
  paletteSourceNote: document.getElementById("paletteSourceNote"),
  referenceInput: document.getElementById("referenceInput"),
  referenceOverlay: document.getElementById("referenceOverlay"),
  referenceFileLabel: document.getElementById("referenceFileLabel"),
  referenceSettings: document.getElementById("referenceSettings"),
  referenceOpacity: document.getElementById("referenceOpacity"),
  toggleReference: document.getElementById("toggleReference"),
  removeReference: document.getElementById("removeReference"),
  toggleDesktopCompanion: document.getElementById("toggleDesktopCompanion"),
  supportCreator: document.getElementById("supportCreator"),
  supportBack: document.getElementById("supportBack"),
  openSupportPage: document.getElementById("openSupportPage"),
  openSupportSettings: document.getElementById("openSupportSettings"),
  supportLinksSettings: document.getElementById("supportLinksSettings"),
  supportPageUrl: document.getElementById("supportPageUrl"),
  saveSupportLinks: document.getElementById("saveSupportLinks"),
  supportLinksStatus: document.getElementById("supportLinksStatus"),
  supportPageNote: document.getElementById("supportPageNote"),
  gameCanvas: document.getElementById("gameCanvas"),
  gameScore: document.getElementById("gameScore"),
  gameBest: document.getElementById("gameBest"),
  gameOverlay: document.getElementById("gameOverlay"),
  gameOverlayTitle: document.getElementById("gameOverlayTitle"),
  gameOverlayMessage: document.getElementById("gameOverlayMessage"),
  gameJump: document.getElementById("gameJump"),
  gameRestart: document.getElementById("gameRestart"),
  catchCanvas: document.getElementById("catchCanvas"),
  catchScore: document.getElementById("catchScore"),
  catchBest: document.getElementById("catchBest"),
  catchOverlay: document.getElementById("catchOverlay"),
  catchOverlayTitle: document.getElementById("catchOverlayTitle"),
  catchOverlayMessage: document.getElementById("catchOverlayMessage"),
  catchStart: document.getElementById("catchStart"),
  catchRestart: document.getElementById("catchRestart"),
  pongCanvas: document.getElementById("pongCanvas"),
  pongPlayerScore: document.getElementById("pongPlayerScore"),
  pongRivalScore: document.getElementById("pongRivalScore"),
  pongOverlay: document.getElementById("pongOverlay"),
  pongOverlayTitle: document.getElementById("pongOverlayTitle"),
  pongOverlayMessage: document.getElementById("pongOverlayMessage"),
  pongStart: document.getElementById("pongStart"),
  pongRestart: document.getElementById("pongRestart"),
  battlePlayer: document.getElementById("battlePlayer"),
  battleOpponent: document.getElementById("battleOpponent"),
  battlePlayerType: document.getElementById("battlePlayerType"),
  battleOpponentType: document.getElementById("battleOpponentType"),
  battlePlayerAttack: document.getElementById("battlePlayerAttack"),
  battleOpponentAttack: document.getElementById("battleOpponentAttack"),
  duelBackdrop: document.getElementById("duelBackdrop"),
  battlePlayerName: document.getElementById("battlePlayerName"),
  battleOpponentName: document.getElementById("battleOpponentName"),
  battlePlayerLevel: document.getElementById("battlePlayerLevel"),
  battleOpponentLevel: document.getElementById("battleOpponentLevel"),
  battlePlayerXp: document.getElementById("battlePlayerXp"),
  battleOpponentXp: document.getElementById("battleOpponentXp"),
  battlePlayerProgress: document.getElementById("battlePlayerProgress"),
  battleOpponentProgress: document.getElementById("battleOpponentProgress"),
  battlePlayerHealthLabel: document.getElementById("battlePlayerHealthLabel"),
  battleOpponentHealthLabel: document.getElementById("battleOpponentHealthLabel"),
  battlePlayerElement: document.getElementById("battlePlayerElement"),
  battleOpponentElement: document.getElementById("battleOpponentElement"),
  battlePlayerHealth: document.getElementById("battlePlayerHealth"),
  battleOpponentHealth: document.getElementById("battleOpponentHealth"),
  battlePlayerEnergy: document.getElementById("battlePlayerEnergy"),
  battleOpponentEnergy: document.getElementById("battleOpponentEnergy"),
  battlePlayerSprite: document.getElementById("battlePlayerSprite"),
  battleOpponentSprite: document.getElementById("battleOpponentSprite"),
  battlePlayerMove: document.getElementById("battlePlayerMove"),
  battleOpponentMove: document.getElementById("battleOpponentMove"),
  battleRound: document.getElementById("battleRound"),
  battleLog: document.getElementById("battleLog"),
  battleStart: document.getElementById("battleStart"),
  battleTournament: document.getElementById("battleTournament"),
  pairCanvas: document.getElementById("pairCanvas"),
  pairsOverlay: document.getElementById("pairsOverlay"),
  pairsOverlayTitle: document.getElementById("pairsOverlayTitle"),
  pairsOverlayMessage: document.getElementById("pairsOverlayMessage"),
  pairsMoves: document.getElementById("pairsMoves"),
  pairsRestart: document.getElementById("pairsRestart"),
  settingsDownloadLocation: document.getElementById("settingsDownloadLocation"),
  chooseDownloadDirectory: document.getElementById("chooseDownloadDirectory"),
  resetDownloadDirectory: document.getElementById("resetDownloadDirectory"),
  bubbleStyle: document.getElementById("bubbleStyle"),
  bubbleAccent: document.getElementById("bubbleAccent"),
  bubbleTextSize: document.getElementById("bubbleTextSize"),
  bubbleTextSizeValue: document.getElementById("bubbleTextSizeValue"),
  bubbleOpacity: document.getElementById("bubbleOpacity"),
  bubbleOpacityValue: document.getElementById("bubbleOpacityValue"),
  settingsBubblePreview: document.getElementById("settingsBubblePreview"),
  settingsSound: document.getElementById("settingsSound"),
  settingsVoice: document.getElementById("settingsVoice"),
  settingsReduceMotion: document.getElementById("settingsReduceMotion"),
  renameCompanion: document.getElementById("renameCompanion"),
  renameDialog: document.getElementById("renameDialog"),
  deleteCompanionDialog: document.getElementById("deleteCompanionDialog"),
  deleteCompanionForm: document.getElementById("deleteCompanionForm"),
  deleteCompanionNote: document.getElementById("deleteCompanionNote"),
  cancelDeleteCompanion: document.getElementById("cancelDeleteCompanion"),
  renameForm: document.getElementById("renameForm"),
  renameInput: document.getElementById("renameInput"),
  cancelRename: document.getElementById("cancelRename"),
  chatToolCount: document.getElementById("chatToolCount"),
  chatToolCategories: document.getElementById("chatToolCategories"),
  toolSearch: document.getElementById("toolSearch"),
  toolCategoryTiles: document.getElementById("toolCategoryTiles"),
  toolCategoryBack: document.getElementById("toolCategoryBack"),
  nativeToolsLayout: document.getElementById("nativeToolsLayout"),
  toolLibraryHeading: document.getElementById("toolLibraryHeading"),
  toolLibraryList: document.getElementById("toolLibraryList"),
  toolRunnerCategory: document.getElementById("toolRunnerCategory"),
  toolRunnerTitle: document.getElementById("toolRunnerTitle"),
  toolRunnerDescription: document.getElementById("toolRunnerDescription"),
  toolRunnerInput: document.getElementById("toolRunnerInput"),
  toolAttachFiles: document.getElementById("toolAttachFiles"),
  toolAttachmentList: document.getElementById("toolAttachmentList"),
  runNativeTool: document.getElementById("runNativeTool"),
  toolRunnerResult: document.getElementById("toolRunnerResult"),
  petHudStyle: document.getElementById("petHudStyle"),
  petHudColor: document.getElementById("petHudColor"),
  petHudScale: document.getElementById("petHudScale"),
  companionVoicePitch: document.getElementById("companionVoicePitch"),
  companionVoicePitchValue: document.getElementById("companionVoicePitchValue"),
  previewCompanionVoice: document.getElementById("previewCompanionVoice"),
  petSnackPrompt: document.getElementById("petSnackPrompt"),
  petSnackPreview: document.getElementById("petSnackPreview"),
  petSnackName: document.getElementById("petSnackName"),
  generateSnack: document.getElementById("generateSnack"),
  saveCompanion: document.getElementById("saveCompanion"),
  savedList: document.getElementById("savedList"),
  savedCount: document.getElementById("savedCount"),
  toast: document.getElementById("toast"),
  browserCompanionLayer: document.getElementById("browserCompanionLayer"),
  browserCompanion: document.getElementById("browserCompanion"),
  browserCompanionCanvas: document.getElementById("browserCompanionCanvas"),
  browserCompanionBubble: document.getElementById("browserCompanionBubble"),
  browserCompanionClose: document.getElementById("browserCompanionClose"),
  browserCompanionMenu: document.getElementById("browserCompanionMenu"),
  browserCompanionAttach: document.getElementById("browserCompanionAttach"),
  browserCompanionFileInput: document.getElementById("browserCompanionFileInput"),
  browserCompanionFiles: document.getElementById("browserCompanionFiles"),
  browserCompanionCreator: document.getElementById("browserCompanionCreator"),
  browserCompanionChat: document.getElementById("browserCompanionChat"),
  browserCompanionHide: document.getElementById("browserCompanionHide"),
  browserCompanionName: document.getElementById("browserCompanionName"),
  browserCompanionStatus: document.getElementById("browserCompanionStatus"),
  browserCompanionForm: document.getElementById("browserCompanionForm"),
  browserCompanionInput: document.getElementById("browserCompanionInput")
};

function saveCompanionButtonLabel() {
  return runningInElectron ? "Save & show on desktop" : "Save and show in browser";
}

elements.saveCompanion.textContent = saveCompanionButtonLabel();

let modelColorSelection = null;
let importedImageSource = "";
let importedDetailTimer = 0;
let importedDetailToken = 0;
let browserCompanionPosition = null;
let browserCompanionDrag = null;
let browserCompanionMotion = { vy: 0, vx: 0, nextWalkAt: 0, walkUntil: 0 };
let browserCompanionFrame = 0;
// The optional across-tabs extension marks the page before or alongside its
// postMessage handshake. Keep the built-in browser companion hidden whenever
// that extension owns the page, preventing duplicate sprites.
let browserExtensionPresent = Boolean(document.documentElement?.getAttribute("data-px-buddy-extension-present") || document.getElementById("px-buddy-extension-host"));
const defaultAppSettings = { downloadDirectory: "", sound: true, voice: false, programVolume: window.PXProgramAudio.defaultVolume, companionSize: 100, ...window.PXBubbleAppearance.defaults, reduceMotion: false, theme: "light", themePalette: "pixel-sky" };
let appSettings = Object.assign({}, defaultAppSettings);
let settingsHydrated = false;
let settingsSaveTimer = null;
let settingsChangedBeforeHydration = false;
let voicePreviewContext = null;
try { appSettings = Object.assign(appSettings, JSON.parse(localStorage.getItem(APP_SETTINGS_STORAGE_KEY) || "{}")); } catch (_error) {}

const arcadeAudioStorageKey = "pxbuddy.arcade.audio";
const arcadeAudio = { music: false, sfx: false, musicVolume: 80, sfxVolume: 100 };
const clampArcadeVolume = (value) => Math.max(0, Math.min(100, Math.round(value)));
try {
  const saved = JSON.parse(localStorage.getItem(arcadeAudioStorageKey) || "{}");
  arcadeAudio.music = saved?.music === true;
  arcadeAudio.sfx = saved?.sfx === true;
  for (const key of ["musicVolume", "sfxVolume"]) {
    if (Number.isFinite(saved?.[key])) arcadeAudio[key] = clampArcadeVolume(saved[key]);
  }
} catch (_error) {}

const arcadeAudioControls = [
  { channel: "music", name: "music", icon: "♫", id: "arcadeMusic" },
  { channel: "sfx", name: "sound effects", icon: "◖", id: "arcadeSfx" }
];

function saveArcadeAudioPreferences() {
  try { localStorage.setItem(arcadeAudioStorageKey, JSON.stringify(arcadeAudio)); } catch (_error) {}
}

function applyArcadeAudioPreferences() {
  const master = appSettings.sound !== false;
  window.PXArcadeAudio.setMixer({
    musicEnabled: master && !arcadeAudio.music,
    sfxEnabled: master && !arcadeAudio.sfx,
    musicVolume: arcadeAudio.musicVolume / 100,
    sfxVolume: arcadeAudio.sfxVolume / 100
  });
  for (const { channel, name, icon, id } of arcadeAudioControls) {
    const button = document.getElementById(id + "Toggle");
    const slider = document.getElementById(id + "Volume");
    const volume = arcadeAudio[channel + "Volume"];
    const muted = !master || arcadeAudio[channel];
    button.setAttribute("aria-pressed", String(muted));
    button.setAttribute("aria-label", (muted ? "Unmute " : "Mute ") + name);
    button.title = master ? button.getAttribute("aria-label") : "Sound is off in Settings";
    button.querySelector("span").textContent = muted ? "×" : icon;
    slider.value = String(volume);
    slider.setAttribute("aria-valuetext", volume + "%");
    document.getElementById(id + "VolumeValue").value = volume + "%";
  }
}

function persistAppSettings() {
  settingsSaveTimer = null;
  try { localStorage.setItem(APP_SETTINGS_STORAGE_KEY, JSON.stringify(appSettings)); } catch (_error) {}
  if (settingsHydrated && window.companionHost?.updateSettings) {
    window.companionHost.updateSettings(appSettings).then((result) => {
      if (result?.downloadDirectory && appSettings.downloadDirectory !== result.downloadDirectory) {
        appSettings.downloadDirectory = result.downloadDirectory;
        elements.settingsDownloadLocation.textContent = result.downloadDirectory;
      }
    }).catch(() => {});
  }
}

function scheduleSettingsSave(immediately = false) {
  if (!settingsHydrated) settingsChangedBeforeHydration = true;
  clearTimeout(settingsSaveTimer);
  if (immediately) persistAppSettings();
  else settingsSaveTimer = setTimeout(persistAppSettings, 110);
}

function applyBubblePreview() {
  const appearance = window.PXBubbleAppearance.apply(elements.settingsBubblePreview, appSettings);
  elements.bubbleTextSizeValue.textContent = appearance.bubbleTextSize + " px";
  elements.bubbleOpacityValue.textContent = appearance.bubbleOpacity + "%";
  document.body.classList.toggle("reduce-motion", appSettings.reduceMotion === true);
}

function applyProgramVolume(value) {
  const volume = window.PXProgramAudio.normalizeVolume(value);
  const label = volume + "%";
  appSettings.programVolume = volume;
  window.PXProgramAudio.setVolume(volume);
  elements.programVolume.value = String(volume);
  elements.programVolume.setAttribute("aria-valuetext", label);
  elements.programVolumeValue.value = label;
}

function applyCompanionSize(value) {
  const size = Math.max(60, Math.min(160, Math.round(Number(value) || 100)));
  appSettings.companionSize = size;
  if (elements.companionSize) {
    elements.companionSize.value = String(size);
    elements.companionSize.setAttribute("aria-valuetext", size + "%");
  }
  if (elements.companionSizeValue) elements.companionSizeValue.value = size + "%";
  document.documentElement.style.setProperty("--browser-companion-scale", String(size / 100));
  // Keep the in-browser speech bubble anchored to the resized sprite while it
  // is open. The desktop overlay performs the same layout update through its
  // native window bounds.
  if (!runningInElectron && typeof applyBrowserCompanionPosition === "function") applyBrowserCompanionPosition();
}

function renderSettingsControls() {
  const appearance = window.PXBubbleAppearance.normalize(appSettings);
  elements.bubbleStyle.value = appearance.bubbleStyle;
  elements.bubbleAccent.value = appearance.bubbleAccent;
  elements.bubbleTextSize.value = String(appearance.bubbleTextSize);
  elements.bubbleOpacity.value = String(appearance.bubbleOpacity);
  elements.settingsSound.checked = appSettings.sound !== false;
  applyProgramVolume(appSettings.programVolume);
  applyArcadeAudioPreferences();
  elements.settingsVoice.checked = appSettings.voice === true;
  elements.settingsReduceMotion.checked = appSettings.reduceMotion === true;
  elements.settingsDownloadLocation.textContent = appSettings.downloadDirectory || "System Downloads";
  applyCompanionSize(appSettings.companionSize);
  applyBubblePreview();
}

function readSettingsControls(event) {
  appSettings.bubbleStyle = elements.bubbleStyle.value;
  appSettings.bubbleAccent = elements.bubbleAccent.value;
  appSettings.bubbleTextSize = Number(elements.bubbleTextSize.value);
  appSettings.bubbleOpacity = Number(elements.bubbleOpacity.value);
  appSettings.sound = elements.settingsSound.checked;
  applyArcadeAudioPreferences();
  appSettings.voice = elements.settingsVoice.checked;
  appSettings.reduceMotion = elements.settingsReduceMotion.checked;
  applyBubblePreview();
  scheduleSettingsSave(event.type === "change");
}

function playAppTone(notes) {
  window.PXArcadeAudio.playEffects(notes);
}

function applyInterfaceTheme(theme) {
  const selectedTheme = theme === "dark" ? "dark" : "light";
  document.body.dataset.theme = selectedTheme;
  document.documentElement.style.colorScheme = selectedTheme;
  elements.themeButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.themeOption === selectedTheme));
  });
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = selectedTheme === "dark" ? "#171a21" : "#ffffff";
  appSettings.theme = selectedTheme;
  appSettings.themePalette = window.PXThemes.applyPalette(appSettings.themePalette, selectedTheme);
  try { localStorage.setItem("pxbuddy.theme", selectedTheme); } catch (_error) { /* Preferences may be disabled. */ }
}

window.PXThemes.setupPicker((palette, mode) => {
  appSettings.themePalette = palette;
  applyInterfaceTheme(mode);
  renderGameLibraryPreviews();
  updateSkyClock();
  scheduleSettingsSave(true);
});
let initialTheme = "light";
try { initialTheme = appSettings.theme === "dark" || localStorage.getItem("pxbuddy.theme") === "dark" ? "dark" : "light"; } catch (_error) { /* Use the default theme. */ }
applyInterfaceTheme(initialTheme);
elements.themeButtons.forEach((button) => button.addEventListener("click", () => {
  applyInterfaceTheme(button.dataset.themeOption);
  renderGameLibraryPreviews();
  updateSkyClock();
  scheduleSettingsSave(true);
}));

renderSettingsControls();
window.companionHost?.getSettings().then((remote) => {
  if (remote && typeof remote === "object") {
    appSettings = settingsChangedBeforeHydration
      ? Object.assign({}, defaultAppSettings, remote, appSettings, { downloadDirectory: remote.downloadDirectory })
      : Object.assign({}, defaultAppSettings, appSettings, remote);
  }
  settingsHydrated = true;
  renderSettingsControls();
  applyInterfaceTheme(appSettings.theme);
  updateSkyClock();
  if (settingsChangedBeforeHydration) scheduleSettingsSave(true);
}).catch(() => { settingsHydrated = true; });
function readProgramVolume(event) {
  applyProgramVolume(elements.programVolume.valueAsNumber);
  scheduleSettingsSave(event.type === "change");
}
elements.programVolume.addEventListener("input", readProgramVolume);
elements.programVolume.addEventListener("change", readProgramVolume);
elements.companionSize?.addEventListener("input", (event) => {
  applyCompanionSize(event.target.value);
  publishExtensionProfile();
  scheduleSettingsSave(false);
});
elements.companionSize?.addEventListener("change", (event) => {
  applyCompanionSize(event.target.value);
  publishExtensionProfile();
  scheduleSettingsSave(true);
});
[
  elements.bubbleStyle, elements.bubbleAccent, elements.bubbleTextSize, elements.bubbleOpacity,
  elements.settingsSound, elements.settingsVoice, elements.settingsReduceMotion
].forEach((control) => {
  control?.addEventListener("input", readSettingsControls);
  control?.addEventListener("change", readSettingsControls);
});
elements.chooseDownloadDirectory.addEventListener("click", async () => {
  if (!window.companionHost?.chooseDownloadDirectory) { showToast("Choose a download folder in the PX Buddy desktop app"); return; }
  const result = await window.companionHost.chooseDownloadDirectory();
  if (!result?.ok) return;
  appSettings.downloadDirectory = result.directory || "";
  renderSettingsControls();
  scheduleSettingsSave();
  showToast("Download folder updated");
});
elements.resetDownloadDirectory.addEventListener("click", async () => {
  const result = await window.companionHost?.resetDownloadDirectory?.();
  if (!result?.ok) return;
  appSettings.downloadDirectory = result.directory || "";
  renderSettingsControls();
  scheduleSettingsSave();
  showToast("Using the system Downloads folder");
});

const SKY_SCENES = {
  dawn: { label: "Dawn", colors: ["#463c82", "#c66f9b", "#ffd08a"], stars: 8, cloud: "#ffe2bf", far: "#a75c87", near: "#79466f" },
  day: { label: "Day", colors: ["#68b8ed", "#a6dcf5", "#e5f7ff"], stars: 0, cloud: "#f9fdff", far: "#65b8cb", near: "#37948e" },
  noon: { label: "Noon", colors: ["#4cabe8", "#8cd5f5", "#e5fbff"], stars: 0, cloud: "#ffffff", far: "#70c3ca", near: "#43a69c" },
  dusk: { label: "Dusk", colors: ["#392d72", "#c35e88", "#ffb86c"], stars: 10, cloud: "#ffc1a2", far: "#84517e", near: "#563c71" },
  night: { label: "Night", colors: ["#111c4a", "#253767", "#46547b"], stars: 34, cloud: "#909dc7", far: "#303e68", near: "#202e55" }
};

let lastSkySceneKey = "";

function getSkyPhase(minutes) {
  if (minutes >= 300 && minutes < 420) return "dawn";
  if (minutes >= 420 && minutes < 660) return "day";
  if (minutes >= 660 && minutes < 840) return "noon";
  if (minutes >= 840 && minutes < 1020) return "day";
  if (minutes >= 1020 && minutes < 1200) return "dusk";
  return "night";
}

function mixHexColors(first, second, amount) {
  const a = first.match(/[\da-f]{2}/gi).map((part) => parseInt(part, 16));
  const b = second.match(/[\da-f]{2}/gi).map((part) => parseInt(part, 16));
  return "#" + a.map((channel, index) => Math.round(channel + (b[index] - channel) * amount).toString(16).padStart(2, "0")).join("");
}

function drawPixelCloud(context, x, y, scale, color, shadow) {
  context.fillStyle = shadow;
  context.fillRect(x + scale, y + 3 * scale, 15 * scale, 4 * scale);
  context.fillRect(x + 4 * scale, y + scale, 8 * scale, 3 * scale);
  context.fillRect(x + 2 * scale, y + 2 * scale, 12 * scale, 4 * scale);
  context.fillStyle = color;
  context.fillRect(x + 2 * scale, y + 2 * scale, 12 * scale, 3 * scale);
  context.fillRect(x + 5 * scale, y, 6 * scale, 3 * scale);
  context.fillRect(x, y + 3 * scale, 16 * scale, 2 * scale);
}

function drawPixelSky(now, phase) {
  const canvas = elements.skyCanvas;
  const context = canvas?.getContext("2d");
  if (!context) return;
  const scene = SKY_SCENES[phase];
  const width = canvas.width;
  const height = canvas.height;
  context.imageSmoothingEnabled = false;
  const tint = window.PXThemes.skyTint();

  for (let y = 0; y < height; y += 1) {
    const blend = (y / (height - 1)) * (scene.colors.length - 1);
    const segment = Math.min(scene.colors.length - 2, Math.floor(blend));
    const sky = mixHexColors(scene.colors[segment], scene.colors[segment + 1], blend - segment);
    context.fillStyle = mixHexColors(sky, tint, .24);
    context.fillRect(0, y, width, 1);
  }

  for (let index = 0; index < scene.stars; index += 1) {
    const x = (index * 37 + 13) % width;
    const y = (index * 19 + 5) % 39;
    const size = index % 7 === 0 ? 2 : 1;
    context.fillStyle = index % 3 === 0 ? "#fff3bd" : "#ffffff";
    context.fillRect(x, y, size, size);
  }

  const minuteOfDay = now.getHours() * 60 + now.getMinutes();
  if (phase === "night") {
    const moonX = (Math.floor(minuteOfDay / 10) * 7 + 90) % width;
    const moonY = 15 + (now.getHours() % 3) * 2;
    const moonRows = [3, 5, 7, 7, 5, 3];
    moonRows.forEach((rowWidth, row) => context.fillRect(moonX + Math.floor((7 - rowWidth) / 2), moonY + row, rowWidth, 1));
    context.fillStyle = scene.colors[0];
    context.fillRect(moonX + 3, moonY, 4, 2);
    context.fillRect(moonX + 5, moonY + 2, 2, 2);
  } else {
    const daylight = Math.max(0, Math.min(1, (minuteOfDay - 300) / 840));
    const sunX = Math.round(7 + daylight * (width - 19));
    const sunY = Math.round(28 - Math.sin(daylight * Math.PI) * 17);
    const sunRows = [5, 9, 11, 13, 13, 11, 9, 5];
    context.fillStyle = phase === "dawn" || phase === "dusk" ? "#ffdd82" : "#fff0a1";
    sunRows.forEach((rowWidth, row) => context.fillRect(sunX + Math.floor((13 - rowWidth) / 2), sunY + row, rowWidth, 1));
    context.fillStyle = "rgba(255,255,255,.3)";
    context.fillRect(sunX + 3, sunY + 2, 3, 1);
  }

  const drift = Math.floor(minuteOfDay / 12) % width;
  drawPixelCloud(context, (14 + drift) % width, 34, 1, scene.cloud, scene.far);
  drawPixelCloud(context, (78 + Math.floor(drift * .55)) % width, 24, 1, scene.cloud, scene.far);

  context.fillStyle = scene.far;
  context.fillRect(0, 62, width, 10);
  context.fillRect(0, 59, 16, 3);
  context.fillRect(25, 58, 13, 4);
  context.fillRect(52, 60, 18, 3);
  context.fillRect(91, 57, 15, 5);
  context.fillRect(115, 60, 13, 3);
  context.fillStyle = scene.near;
  context.fillRect(0, 67, width, 5);
  context.fillRect(8, 64, 14, 4);
  context.fillRect(39, 65, 18, 3);
  context.fillRect(76, 63, 11, 5);
  context.fillRect(103, 65, 25, 4);
  window.PXThemes.drawScenery(context, width, height, minuteOfDay, phase);
}

function updateSkyClock() {
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  const phase = getSkyPhase(minutes);
  const timeText = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit"
  }).format(now);
  elements.skyClock.textContent = timeText;
  elements.skyClock.dateTime = now.toISOString();
  elements.skyClock.setAttribute("aria-label", "Local time " + timeText);
  elements.skyPhase.textContent = SKY_SCENES[phase].label + " sky";
  elements.skyPhase.title = "Sky scene follows this computer's local time.";
  document.body.dataset.skyPhase = phase;

  const sceneKey = appSettings.themePalette + ":" + phase + ":" + now.getHours() + ":" + now.getMinutes();
  if (sceneKey !== lastSkySceneKey) {
    lastSkySceneKey = sceneKey;
    drawPixelSky(now, phase);
  }
}

updateSkyClock();
setInterval(updateSkyClock, 1000);
window.addEventListener("focus", updateSkyClock);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) updateSkyClock();
});

function readProfiles() {
  try {
    const currentValue = localStorage.getItem(PROFILE_STORAGE_KEY);
    const legacyValue = localStorage.getItem(LEGACY_PROFILE_STORAGE_KEY);
    const stored = JSON.parse(currentValue || legacyValue || "[]");
    if (!currentValue && legacyValue) localStorage.setItem(PROFILE_STORAGE_KEY, legacyValue);
    return Array.isArray(stored) ? stored : [];
  } catch (_error) {
    return [];
  }
}

let profilesChangedBeforeHydration = false;
function persistProfilesLocally(nextProfiles, isMigration = false) {
  const snapshot = nextProfiles.map(normalizeProfile);
  if (!isMigration) profilesChangedBeforeHydration = true;
  if (!window.PXBuddyLocalData?.set) {
    try { localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(snapshot)); return Promise.resolve(true); }
    catch (_error) { showToast("PX Buddy could not save these companions in this browser"); return Promise.resolve(false); }
  }
  return window.PXBuddyLocalData.set("companions.profiles", snapshot).then(() => {
    const compact = snapshot.map((profile) => ({ ...profile, sourceImage: null }));
    try { localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(compact)); } catch (_error) {}
    return true;
  }).catch(() => {
    try { localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(snapshot)); return true; }
    catch (_error) { showToast("PX Buddy could not save these companions. Download a backup and free browser storage."); return false; }
  });
}

function readActiveProfileId() {
  const currentValue = localStorage.getItem(ACTIVE_PROFILE_STORAGE_KEY);
  const legacyValue = localStorage.getItem(LEGACY_ACTIVE_PROFILE_STORAGE_KEY);
  if (!currentValue && legacyValue) localStorage.setItem(ACTIVE_PROFILE_STORAGE_KEY, legacyValue);
  const id = currentValue || legacyValue;
  if (id === LEGACY_DEFAULT_PROFILE_ID) {
    localStorage.setItem(ACTIVE_PROFILE_STORAGE_KEY, DEFAULT_PROFILE.id);
    return DEFAULT_PROFILE.id;
  }
  return id;
}

function normalizeProfile(profile) {
  const value = Object.assign({}, DEFAULT_PROFILE, profile || {});
  value.color = /^#[\da-f]{6}$/i.test(value.color) ? value.color : DEFAULT_PROFILE.color;
  value.kind = ALLOWED_KINDS.includes(value.kind) ? value.kind : "custom";
  value.motion = ALLOWED_MOTIONS.includes(value.motion) ? value.motion : "float";
  value.voicePitch = window.PXCompanionVoice.normalizePitch(value.voicePitch);
  value.pixels = Array.isArray(profile?.pixels)
    ? window.PixelArt.cleanPixels(profile.pixels, value.kind, value.color)
    : window.PixelArt.createStarterSprite(value.kind, value.color);
  value.generatedPixels = Array.isArray(profile?.generatedPixels)
    ? window.PixelArt.cleanPixels(profile.generatedPixels, "custom", value.color)
    : value.kind === "custom" ? value.pixels.slice() : null;
  value.petHudStyle = ["pixel", "glass", "compact"].includes(profile?.petHudStyle) ? profile.petHudStyle : "pixel";
  value.petHudColor = /^#[\da-f]{6}$/i.test(profile?.petHudColor || "") ? profile.petHudColor : "#ffdc78";
  value.petHudScale = Math.max(75, Math.min(125, Number(profile?.petHudScale) || 100));
  const snackPixels = Array.isArray(profile?.snack?.pixels) && profile.snack.pixels.length === 256
    ? profile.snack.pixels.map((pixel) => pixel === null || pixel === "" ? null : (typeof pixel === "string" && /^#[\da-f]{6}$/i.test(pixel) ? pixel : null))
    : makeSnackPixels("berry bite");
  value.snack = { name: String(profile?.snack?.name || "Berry bite").trim().slice(0, 32) || "Berry bite", pixels: snackPixels };
  value.sourceImage = typeof profile?.sourceImage === "string" && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/i.test(profile.sourceImage) && profile.sourceImage.length <= 2500000 ? profile.sourceImage : null;
  value.imageDetail = Math.max(0, Math.min(100, Number(profile?.imageDetail) || 0));
  value.view = profile?.view === "back" ? "back" : "front";
  return value;
}

function makeSnackPixels(description) {
  const text = String(description || "").toLocaleLowerCase();
  const pixels = Array(16 * 16).fill(null);
  const set = (x, y, color) => { if (x >= 0 && x < 16 && y >= 0 && y < 16) pixels[y * 16 + x] = color; };
  const row = (y, left, right, color) => { for (let x = left; x <= right; x += 1) set(x, y, color); };
  if (/fish|salmon|tuna|sushi/.test(text)) {
    [[6,10],[4,11],[3,12],[4,12],[3,13],[4,13],[5,14],[6,14]].forEach(([x,y])=>set(x,y,"#d98061"));
    [[7,7,11],[6,6,12],[5,7,13],[4,8,12],[5,9,11]].forEach(([y,l,r])=>row(y,l,r,"#e99768"));
    set(7,8,"#f6e8d5"); set(8,7,"#5c526d"); set(9,9,"#f6c782"); set(10,8,"#f6e8d5");
  } else if (/cake|cupcake|muffin|pie|tart/.test(text)) {
    row(4,7,8,"#aaf4dc"); row(5,6,9,"#95d9bb"); row(6,5,10,"#f48cb9");
    for(let y=7;y<=11;y+=1) row(y,4,11,y>=10?"#d98061":"#f6e8d5");
    row(12,3,12,"#5c526d"); row(13,4,11,"#ad8cff"); set(8,3,"#f48cb9");
  } else if (/cookie|biscuit|cracker/.test(text)) {
    [[6,9],[5,10],[4,11],[5,12],[6,12],[7,13],[8,13],[9,12],[10,12],[11,11],[12,10],[12,9],[11,8],[10,7],[9,6],[8,6],[7,7]].forEach(([x,y])=>set(x,y,"#d69a58"));
    [[7,8],[10,9],[8,11],[5,10]].forEach(([x,y])=>set(x,y,"#5c526d")); set(7,7,"#f6c782");
  } else if (/apple|pear|fruit/.test(text)) {
    for(let y=6;y<=12;y+=1){const width=y<8?3:y<11?4:3; row(y,8-width,8+width,"#e25f61");}
    set(8,5,"#5c526d"); set(8,4,"#8b6c4b"); set(9,5,"#95d9bb"); set(6,8,"#f6e8d5");
  } else if (/berry|strawberry|blueberry|grape/.test(text)) {
    [[6,7,9],[7,6,10],[8,5,11],[9,5,11],[10,6,10],[11,7,9],[12,8,8]].forEach(([y,l,r])=>row(y,l,r,"#df5470"));
    row(5,7,9,"#95d9bb"); set(6,4,"#95d9bb"); set(9,4,"#95d9bb"); set(7,8,"#f6e8d5"); set(8,6,"#f6a0aa");
  } else {
    row(7,4,5,"#ad8cff"); row(8,3,12,"#f48cb9"); row(9,2,13,"#f6e8d5"); row(10,3,12,"#f48cb9"); row(11,4,5,"#ad8cff"); row(7,10,11,"#ad8cff");
    set(7,9,"#f6c782"); set(8,8,"#f6c782"); set(9,10,"#95d9bb");
  }
  return pixels;
}

function drawSnack(canvas, pixels) {
  if (!canvas) return;
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, 16, 16);
  (Array.isArray(pixels) ? pixels : makeSnackPixels("berry bite")).forEach((color, index) => {
    if (typeof color !== "string") return;
    context.fillStyle = color;
    context.fillRect(index % 16, Math.floor(index / 16), 1, 1);
  });
}

function shrinkSnackPixels(source) {
  const size = Math.sqrt(source.length);
  if (!Number.isInteger(size) || size < 16) return makeSnackPixels("berry bite");
  return Array.from({ length: 256 }, (_unused, index) => {
    const x = index % 16;
    const y = Math.floor(index / 16);
    const sx = Math.min(size - 1, Math.floor((x + .5) * size / 16));
    const sy = Math.min(size - 1, Math.floor((y + .5) * size / 16));
    return source[sy * size + sx] || null;
  });
}

let starterDeleted = localStorage.getItem(STARTER_DELETED_STORAGE_KEY) === "true";
let storedProfiles = readProfiles();
try {
  if (localStorage.getItem(DEFAULT_PROFILE_MIGRATION_KEY) !== "1") {
    const oldStarter = storedProfiles.find((profile) => profile?.id === LEGACY_DEFAULT_PROFILE_ID || profile?.id === DEFAULT_PROFILE.id);
    const migratedStarter = {
      ...DEFAULT_PROFILE,
      ...(oldStarter || {}),
      id: DEFAULT_PROFILE.id,
      name: DEFAULT_PROFILE.name,
      emoji: DEFAULT_PROFILE.emoji,
      color: DEFAULT_PROFILE.color,
      kind: DEFAULT_PROFILE.kind,
      pixels: DEFAULT_PROFILE.pixels.slice(),
      generatedPixels: DEFAULT_PROFILE.generatedPixels.slice(),
      model: DEFAULT_PROFILE.model,
      vibe: DEFAULT_PROFILE.vibe,
      prompt: DEFAULT_PROFILE.prompt,
      sourceImage: null,
      imageDetail: 0,
      view: "front"
    };
    storedProfiles = storedProfiles.filter((profile) => profile?.id !== LEGACY_DEFAULT_PROFILE_ID && profile?.id !== DEFAULT_PROFILE.id);
    storedProfiles.unshift(migratedStarter);
    starterDeleted = false;
    persistProfilesLocally(storedProfiles, true);
    localStorage.setItem(STARTER_DELETED_STORAGE_KEY, "false");
    localStorage.removeItem("pxbuddy.defaultName");
    const activeId = localStorage.getItem(ACTIVE_PROFILE_STORAGE_KEY) || localStorage.getItem(LEGACY_ACTIVE_PROFILE_STORAGE_KEY);
    if (activeId === LEGACY_DEFAULT_PROFILE_ID) localStorage.setItem(ACTIVE_PROFILE_STORAGE_KEY, DEFAULT_PROFILE.id);
    const activeIds = JSON.parse(localStorage.getItem(ACTIVE_COMPANIONS_STORAGE_KEY) || "[]");
    if (Array.isArray(activeIds) && activeIds.includes(LEGACY_DEFAULT_PROFILE_ID)) {
      localStorage.setItem(ACTIVE_COMPANIONS_STORAGE_KEY, JSON.stringify(activeIds.map((id) => id === LEGACY_DEFAULT_PROFILE_ID ? DEFAULT_PROFILE.id : id)));
    }
    localStorage.setItem(DEFAULT_PROFILE_MIGRATION_KEY, "1");
  }
} catch (_error) { /* Keep the in-memory default available if storage cannot be updated. */ }
let profiles = storedProfiles.filter((profile) => !starterDeleted || profile?.id !== DEFAULT_PROFILE.id).map(normalizeProfile);
const activeProfileId = readActiveProfileId();
let activeProfile = normalizeProfile(profiles.find((profile) => profile.id === activeProfileId)
  || (activeProfileId === DEFAULT_PROFILE.id && !starterDeleted ? DEFAULT_PROFILE : profiles[0])
  || (starterDeleted ? CHAT_PROFILE : DEFAULT_PROFILE));
let desktopCompanionIds = new Set();
try {
  const storedActive = JSON.parse(localStorage.getItem(ACTIVE_COMPANIONS_STORAGE_KEY) || "[]");
  if (Array.isArray(storedActive)) desktopCompanionIds = new Set(storedActive.filter(hasSavedCompanion).slice(0, 6));
} catch (_error) { desktopCompanionIds = new Set(); }
if (!desktopCompanionIds.size && hasSavedCompanion(activeProfile.id)) desktopCompanionIds.add(activeProfile.id);
let draftProfile = null;
let attachedFiles = [];
let toastTimer = null;
let drawingTool = "pencil";
let selectedPixelColor = activeProfile.color;
let currentPixelPalette = window.PixelArt.PALETTE.slice();
let extractedPixelPalette = [];
let currentPixels = window.PixelArt.cleanPixels(activeProfile.pixels, activeProfile.kind, activeProfile.color);
const EMPTY_PIXEL_ART = Array(32 * 32).fill(null);
let isPainting = false;
let mirrorPainting = false;
let drawHistory = [];
let redoHistory = [];
let referenceObjectUrl = null;
let overlayVisible = true;
let localModelReady = false;
let localModelError = "The included local model is not available.";
let localModelReadyFor = "";
let imageGenerationInProgress = false;

function updateLocalModelGuidance() {
  elements.studioPromptHint.textContent = "Start with one clear subject, then add a pose, expression, clothing, and one or two memorable details.";
}

updateLocalModelGuidance();

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elements.toast.classList.remove("visible"), 2400);
}

function drawProfileCanvas(element, profile) {
  const normalized = normalizeProfile(profile);
  element.dataset.kind = normalized.kind;
  element.dataset.motion = normalized.motion;
  const smoothImage = normalized.sourceImage && normalized.imageDetail >= 95;
  element.dataset.renderMode = smoothImage ? "image" : "pixel";
  if (smoothImage) {
    element.width = 128;
    element.height = 128;
    const context = element.getContext("2d");
    context.clearRect(0, 0, element.width, element.height);
    const image = new Image();
    image.onload = () => {
      if (element.dataset.sourceImage !== normalized.sourceImage) return;
      context.imageSmoothingEnabled = true;
      context.drawImage(image, 0, 0, element.width, element.height);
    };
    element.dataset.sourceImage = normalized.sourceImage;
    image.src = normalized.sourceImage;
  } else {
    element.width = 32;
    element.height = 32;
    element.dataset.sourceImage = "";
    window.PixelArt.draw(element, normalized.pixels, normalized.kind, normalized.color);
  }
}

function setAvatar(element, wrap, profile) {
  drawProfileCanvas(element, profile);
  if (wrap) wrap.title = profile.prompt || "Companion";
}

function hasSavedCompanion(id) {
  return typeof id === "string" && ((!starterDeleted && id === DEFAULT_PROFILE.id) || profiles.some((profile) => profile.id === id));
}

function allSavedProfiles() {
  const customProfiles = profiles.filter((profile) => profile.id !== DEFAULT_PROFILE.id).map(normalizeProfile);
  if (starterDeleted) return customProfiles;
  const defaultProfile = normalizeProfile(profiles.find((profile) => profile.id === DEFAULT_PROFILE.id) || DEFAULT_PROFILE);
  return [defaultProfile, ...customProfiles];
}

function syncDesktopProfiles() {
  const available = allSavedProfiles();
  let desktopProfiles = available.filter((profile) => desktopCompanionIds.has(profile.id));
  if (!desktopProfiles.length && available.length) {
    const replacement = available.find((profile) => profile.id === activeProfile.id) || available[0];
    desktopCompanionIds.add(replacement.id);
    desktopProfiles = [replacement];
  }
  elements.toggleDesktopCompanion.disabled = !desktopProfiles.length;
  try { localStorage.setItem(ACTIVE_COMPANIONS_STORAGE_KEY, JSON.stringify(Array.from(desktopCompanionIds))); } catch (_error) {}
  if (window.companionHost?.publishProfiles) window.companionHost.publishProfiles(activeProfile, desktopProfiles);
  else window.companionHost?.publishProfile(activeProfile);
}

function toggleDesktopCompanion(profile) {
  if (desktopCompanionIds.has(profile.id)) {
    if (desktopCompanionIds.size <= 1) { showToast("Keep at least one buddy active on the desktop"); return; }
    desktopCompanionIds.delete(profile.id);
  } else {
    if (desktopCompanionIds.size >= 6) { showToast("The desktop party is limited to six buddies so it fits on screen"); return; }
    desktopCompanionIds.add(profile.id);
  }
  syncDesktopProfiles();
  renderSavedProfiles();
  showToast(profile.name + (desktopCompanionIds.has(profile.id) ? " joined the desktop party" : " left the desktop party"));
}

function setActiveProfile(profile) {
  activeProfile = normalizeProfile(profile);
  localStorage.setItem(ACTIVE_PROFILE_STORAGE_KEY, profile.id);
  elements.activeName.textContent = activeProfile.name;
  elements.activeVibe.textContent = activeProfile.vibe;
  elements.chatInput.placeholder = "Ask " + activeProfile.name + " to do something…";
  elements.renameCompanion.disabled = !hasSavedCompanion(activeProfile.id);
  setAvatar(elements.activeAvatar, elements.activeAvatarWrap, activeProfile);
  renderBrowserCompanion();
  updateMessageAvatars();
  updateChatMessageNames();
  syncDesktopProfiles();
  renderSavedProfiles();
  drawSidekickGame();
  renderBattleProfiles();
  renderGameLibraryPreviews();
  publishExtensionProfile();
}

// The optional MV3 companion extension listens for this small, pixel-only
// profile snapshot. It lets the companion follow the active buddy into other
// ordinary browser tabs without exposing the full PX Buddy app state.
function publishExtensionProfile() {
  if (runningInElectron || !activeProfile) return;
  try {
    window.postMessage({
      source: "px-buddy",
      type: "profile",
      profile: {
        id: activeProfile.id,
        name: activeProfile.name,
        vibe: activeProfile.vibe,
        kind: activeProfile.kind,
        color: activeProfile.color,
        size: Math.max(60, Math.min(160, Math.round(Number(appSettings.companionSize) || 100))),
        pixels: Array.isArray(activeProfile.pixels) ? activeProfile.pixels.slice(0, 1024) : []
      }
    }, "*");
  } catch (_error) {}
}

function browserCompanionClampPosition(x, y) {
  const width = 104, height = 116;
  return {
    x: Math.max(8, Math.min(Math.max(8, window.innerWidth - width - 8), Number(x) || 0)),
    y: Math.max(58, Math.min(Math.max(58, window.innerHeight - height - 8), Number(y) || 0))
  };
}

function positionBrowserCompanionBubble() {
  if (!elements.browserCompanionBubble || elements.browserCompanionBubble.hidden || !browserCompanionPosition) return;
  const bubbleWidth = Math.min(276, Math.max(210, window.innerWidth - 24));
  const bubbleHeight = elements.browserCompanionBubble.offsetHeight || 180;
  const left = Math.max(8, Math.min(window.innerWidth - bubbleWidth - 8, browserCompanionPosition.x - 78));
  const top = Math.max(8, browserCompanionPosition.y - bubbleHeight - 8);
  elements.browserCompanionBubble.style.left = left + "px";
  elements.browserCompanionBubble.style.top = top + "px";
}

function renderBrowserCompanion() {
  if (runningInElectron || !elements.browserCompanionLayer || !activeProfile) return;
  // The extension can inject just after this page's app bootstrap. Re-check
  // its marker here as well as in the message bridge so the built-in browser
  // sprite never remains visible beside the extension-owned sprite.
  if (!browserExtensionPresent && (document.documentElement?.getAttribute("data-px-buddy-extension-present") || document.getElementById("px-buddy-extension-host"))) browserExtensionPresent = true;
  if (browserExtensionPresent) {
    elements.browserCompanionLayer.hidden = true;
    return;
  }
  if (!browserCompanionPosition) {
    try {
      const saved = JSON.parse(localStorage.getItem("pxbuddy.browserCompanionPosition") || "null");
      browserCompanionPosition = browserCompanionClampPosition(saved?.x ?? window.innerWidth - 132, saved?.y ?? window.innerHeight - 140);
    } catch (_error) {
      browserCompanionPosition = browserCompanionClampPosition(window.innerWidth - 132, window.innerHeight - 140);
    }
  } else browserCompanionPosition = browserCompanionClampPosition(browserCompanionPosition.x, browserCompanionPosition.y);
  elements.browserCompanionLayer.hidden = false;
  applyBrowserCompanionPosition();
  elements.browserCompanionName.textContent = activeProfile.name;
  elements.browserCompanion.setAttribute("aria-label", "Open " + activeProfile.name + " options");
  drawProfileCanvas(elements.browserCompanionCanvas, activeProfile);
}

function applyBrowserCompanionPosition() {
  if (!elements.browserCompanion || !browserCompanionPosition) return;
  elements.browserCompanion.style.left = browserCompanionPosition.x + "px";
  elements.browserCompanion.style.top = browserCompanionPosition.y + "px";
  positionBrowserCompanionBubble();
}

function startBrowserCompanionMotion() {
  if (runningInElectron || browserCompanionFrame) return;
  let previous = performance.now();
  const tick = (now) => {
    const delta = Math.min(.05, Math.max(0, (now - previous) / 1000));
    previous = now;
    if (browserCompanionPosition && !browserCompanionDrag) {
      const groundY = Math.max(58, window.innerHeight - 124);
      if (browserCompanionPosition.y < groundY - .5) {
        browserCompanionMotion.vy = Math.min(1100, browserCompanionMotion.vy + 1500 * delta);
        browserCompanionPosition.y = Math.min(groundY, browserCompanionPosition.y + browserCompanionMotion.vy * delta);
      } else {
        browserCompanionPosition.y = groundY;
        browserCompanionMotion.vy = 0;
        if (now >= browserCompanionMotion.nextWalkAt) {
          browserCompanionMotion.vx = (Math.random() < .5 ? -1 : 1) * (18 + Math.random() * 20);
          browserCompanionMotion.walkUntil = now + 1300 + Math.random() * 2300;
          browserCompanionMotion.nextWalkAt = browserCompanionMotion.walkUntil + 700 + Math.random() * 1700;
        }
        if (now < browserCompanionMotion.walkUntil) {
          browserCompanionPosition.x += browserCompanionMotion.vx * delta;
          const edge = browserCompanionClampPosition(browserCompanionPosition.x, groundY);
          if (edge.x !== browserCompanionPosition.x) browserCompanionMotion.vx *= -1;
          browserCompanionPosition.x = edge.x;
        } else browserCompanionMotion.vx = 0;
      }
      applyBrowserCompanionPosition();
    }
    browserCompanionFrame = window.requestAnimationFrame(tick);
  };
  browserCompanionFrame = window.requestAnimationFrame(tick);
}

function showBrowserCompanionBubble() {
  if (!elements.browserCompanionBubble) return;
  elements.browserCompanionName.textContent = activeProfile.name;
  elements.browserCompanionStatus.textContent = "What can I help with?";
  elements.browserCompanionBubble.hidden = false;
  positionBrowserCompanionBubble();
  elements.browserCompanionInput.focus();
}

function hideBrowserCompanionBubble() {
  if (elements.browserCompanionBubble) elements.browserCompanionBubble.hidden = true;
}

function setupBrowserCompanion() {
  if (runningInElectron || !elements.browserCompanion) return;
  renderBrowserCompanion();
  elements.browserCompanion.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const rect = elements.browserCompanion.getBoundingClientRect();
    browserCompanionDrag = { pointerId: event.pointerId, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top, moved: false };
    elements.browserCompanion.setPointerCapture?.(event.pointerId);
    elements.browserCompanion.dataset.dragging = "true";
  });
  elements.browserCompanion.addEventListener("pointermove", (event) => {
    if (!browserCompanionDrag || event.pointerId !== browserCompanionDrag.pointerId) return;
    const next = browserCompanionClampPosition(event.clientX - browserCompanionDrag.offsetX, event.clientY - browserCompanionDrag.offsetY);
    if (Math.abs(next.x - browserCompanionPosition.x) + Math.abs(next.y - browserCompanionPosition.y) > 3) browserCompanionDrag.moved = true;
    browserCompanionPosition = next;
    renderBrowserCompanion();
  });
  elements.browserCompanion.addEventListener("pointerup", (event) => {
    if (!browserCompanionDrag || event.pointerId !== browserCompanionDrag.pointerId) return;
    const moved = browserCompanionDrag.moved;
    browserCompanionDrag = null;
    elements.browserCompanion.dataset.dragging = "false";
    try { localStorage.setItem("pxbuddy.browserCompanionPosition", JSON.stringify(browserCompanionPosition)); } catch (_error) {}
    if (!moved) showBrowserCompanionBubble();
  });
  elements.browserCompanion.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); showBrowserCompanionBubble(); }
  });
  elements.browserCompanionClose.addEventListener("click", hideBrowserCompanionBubble);
  elements.browserCompanionMenu.addEventListener("click", () => { hideBrowserCompanionBubble(); switchView("companionView"); });
  elements.browserCompanionCreator.addEventListener("click", () => { hideBrowserCompanionBubble(); openStudioMenu(); });
  elements.browserCompanionChat.addEventListener("click", () => { hideBrowserCompanionBubble(); switchView("companionView"); elements.chatInput.focus(); });
  elements.browserCompanionHide.addEventListener("click", hideBrowserCompanionBubble);
  elements.browserCompanionAttach.addEventListener("click", () => elements.browserCompanionFileInput.click());
  elements.browserCompanionFileInput.addEventListener("change", () => {
    const files = Array.from(elements.browserCompanionFileInput.files || []);
    if (files.length) {
      addFiles(files);
      elements.browserCompanionFiles.textContent = files.length + " file" + (files.length === 1 ? "" : "s") + " attached";
      elements.browserCompanionFiles.hidden = false;
    }
    elements.browserCompanionFileInput.value = "";
  });
  elements.browserCompanionForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const prompt = elements.browserCompanionInput.value.trim();
    if (!prompt) return;
    elements.chatInput.value = prompt;
    elements.chatForm.requestSubmit();
    elements.browserCompanionInput.value = "";
    elements.browserCompanionStatus.textContent = "Sent to Chat — I’m working on it.";
    setTimeout(hideBrowserCompanionBubble, 850);
  });
  window.addEventListener("resize", renderBrowserCompanion);
  startBrowserCompanionMotion();
}

if (!runningInElectron && document.documentElement) {
  const hideBuiltInBrowserCompanionIfExtensionPresent = () => {
    const present = Boolean(document.documentElement.getAttribute("data-px-buddy-extension-present") || document.getElementById("px-buddy-extension-host"));
    if (!present) return false;
    browserExtensionPresent = true;
    if (elements.browserCompanionLayer) elements.browserCompanionLayer.hidden = true;
    return true;
  };
  // The content script can run before this app's bootstrap code. Check once now
  // and again shortly after load so the in-page fallback never coexists with it.
  hideBuiltInBrowserCompanionIfExtensionPresent();
  if (typeof MutationObserver === "undefined") {
    window.setTimeout(hideBuiltInBrowserCompanionIfExtensionPresent, 0);
    window.setTimeout(hideBuiltInBrowserCompanionIfExtensionPresent, 250);
  } else {
    const extensionPresenceObserver = new MutationObserver(hideBuiltInBrowserCompanionIfExtensionPresent);
    extensionPresenceObserver.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-px-buddy-extension-present"] });
  }
}

function renderGameLibraryPreviews() {
  const dark = document.body.dataset.theme === "dark";
  document.querySelectorAll("[data-game-preview]").forEach((canvas) => {
    window.PXArcadeArt.poster(canvas, canvas.dataset.gamePreview, dark);
  });
  const selectedArt = document.querySelector("[data-game-preview='" + selectedGameId + "']");
  const detailsArt = document.getElementById("gameDetailsArt");
  if (selectedArt && detailsArt) {
    const context = detailsArt.getContext("2d");
    context.imageSmoothingEnabled = false;
    context.drawImage(selectedArt, 0, 0, detailsArt.width, detailsArt.height);
  }
}

function updateMessageAvatars() {
  document.querySelectorAll(".assistant-message .message-avatar").forEach((canvas) => {
    window.PixelArt.draw(canvas, activeProfile.pixels, activeProfile.kind, activeProfile.color);
  });
}

const GAME_BEST_KEY = "px-buddy-sidekick-sprint-best-v1";
const sprintGame = { state: "ready", raf: 0, previous: 0, score: 0, best: Math.max(0, Number(localStorage.getItem(GAME_BEST_KEY) || 0) || 0), playerY: sprintMetrics().playerGroundY, velocityY: 0, obstacles: [], spawnIn: 1.4, elapsed: 0 };
const sprintEffects = window.PXArcadeEffects.canvasBurst();
const auxiliaryEffects = window.PXArcadeEffects.canvasBurst();
const gameSprite = document.createElement("canvas");
gameSprite.width = 32;
gameSprite.height = 32;

function sprintMetrics(canvas = elements.gameCanvas) {
  const width = canvas?.width || 480, height = canvas?.height || 720;
  const ground = Math.round(height * .78);
  const spriteSize = Math.max(48, Math.round(Math.min(width * .18, height * .1)));
  return { width, height, scaleX: width / 480, scaleY: height / 720, ground, playerX: Math.round(width * .18), spriteSize, playerGroundY: ground - spriteSize };
}

function drawSidekickGame(elapsed = 0) {
  const canvas = elements.gameCanvas;
  if (!canvas) return;
  window.PXArcadeArt.sprint(canvas, activeProfile, sprintMetrics(canvas), sprintGame.playerY,
    sprintGame.obstacles, sprintGame.elapsed, document.body.dataset.theme === "dark");
  return sprintEffects.draw(canvas.getContext("2d"), elapsed);
}

function resetSidekickGame(start = false) {
  sprintEffects.clear();
  sprintGame.state = start ? "running" : "ready";
  sprintGame.score = 0; sprintGame.elapsed = 0; sprintGame.playerY = sprintMetrics().playerGroundY; sprintGame.velocityY = 0; sprintGame.obstacles = []; sprintGame.spawnIn = 1.25; sprintGame.previous = 0;
  elements.gameScore.textContent = "0";
  elements.gameBest.textContent = String(sprintGame.best);
  elements.gameOverlay.hidden = start;
  elements.gameOverlayTitle.textContent = "Ready?";
  elements.gameOverlayMessage.textContent = "Press Space or tap Jump to start.";
  elements.gameJump.textContent = start ? "Jump" : "Start running";
  drawSidekickGame();
  if (start) startSidekickGame();
}

function jumpSidekick() {
  if (sprintGame.state === "ready" || sprintGame.state === "over") { resetSidekickGame(true); return; }
  if (sprintGame.state === "running" && sprintGame.playerY >= sprintMetrics().playerGroundY - 1) {
    const metrics = sprintMetrics();
    sprintGame.velocityY = -490 * metrics.scaleY;
    sprintEffects.emit(metrics.playerX + metrics.spriteSize / 2, metrics.ground - 5, "#d2ae9d", 7);
    playAppTone([540, 720]);
  }
}

function finishSidekickGame() {
  sprintGame.state = "over";
  const metrics = sprintMetrics();
  sprintEffects.emit(metrics.playerX + metrics.spriteSize / 2, sprintGame.playerY + metrics.spriteSize / 2, "#ff986d", 15);
  playAppTone([440, 392, 330]);
  sprintGame.best = Math.max(sprintGame.best, sprintGame.score);
  try { localStorage.setItem(GAME_BEST_KEY, String(sprintGame.best)); } catch (_error) {}
  elements.gameBest.textContent = String(sprintGame.best);
  elements.gameOverlayTitle.textContent = "Nice run!";
  elements.gameOverlayMessage.textContent = "You scored " + sprintGame.score + ". Press Space or tap Run again.";
  elements.gameOverlay.hidden = false;
  elements.gameJump.textContent = "Run again";
}

function tickSidekickGame(timestamp) {
  sprintGame.raf = 0;
  if (!isGamePlaying("sprint")) return;
  const dt = sprintGame.previous ? Math.min(.05, (timestamp - sprintGame.previous) / 1000) : 0;
  sprintGame.previous = timestamp;
  if (sprintGame.state === "running") {
    const metrics = sprintMetrics();
    sprintGame.elapsed += dt;
    sprintGame.velocityY += 1250 * metrics.scaleY * dt;
    sprintGame.playerY += sprintGame.velocityY * dt;
    if (sprintGame.playerY > metrics.playerGroundY) {
      if (sprintGame.velocityY > 130) sprintEffects.emit(metrics.playerX + metrics.spriteSize / 2, metrics.ground - 5, "#cfad9e", 6);
      sprintGame.playerY = metrics.playerGroundY;
      sprintGame.velocityY = 0;
    }
    sprintGame.spawnIn -= dt;
    if (sprintGame.spawnIn <= 0) {
      const height = (35 + Math.floor(Math.random() * 29)) * metrics.scaleY;
      sprintGame.obstacles.push({ x: metrics.width + 20, width: Math.max(20, Math.round(metrics.width * .07)) + Math.floor(Math.random() * 12 * metrics.scaleX), height: Math.round(height * .8), passed: false });
      sprintGame.spawnIn = 1.05 + Math.random() * .75;
    }
    const speed = Math.min(510 * metrics.scaleX, (300 + sprintGame.elapsed * 5) * metrics.scaleX);
    sprintGame.obstacles.forEach((obstacle) => { obstacle.x -= speed * dt; });
    sprintGame.obstacles = sprintGame.obstacles.filter((obstacle) => obstacle.x > -55);
    sprintGame.score = Math.floor(sprintGame.elapsed * 10);
    elements.gameScore.textContent = String(sprintGame.score);
    const playerLeft = metrics.playerX + metrics.spriteSize * .15, playerRight = metrics.playerX + metrics.spriteSize * .85, playerBottom = sprintGame.playerY + metrics.spriteSize * .9;
    const hit = sprintGame.obstacles.some((obstacle) => playerRight > obstacle.x + 3 && playerLeft < obstacle.x + obstacle.width - 3 && playerBottom > metrics.ground - obstacle.height + 5);
    if (hit) finishSidekickGame();
  }
  const effectsActive = drawSidekickGame(dt);
  if (sprintGame.state === "running" || effectsActive) sprintGame.raf = requestAnimationFrame(tickSidekickGame);
}

function startSidekickGame() {
  if (selectedGameId === "sprint") {
    if (sprintGame.state === "running" && !sprintGame.raf) sprintGame.raf = requestAnimationFrame(tickSidekickGame);
    return;
  }
  if (["catch", "pong"].includes(selectedGameId)) {
    drawAuxArcade(performance.now());
    if (auxArcade.running && !auxArcade.raf) auxArcade.raf = requestAnimationFrame(tickAuxArcade);
  }
}

function stopSidekickGame() {
  if (sprintGame.raf) cancelAnimationFrame(sprintGame.raf);
  sprintGame.raf = 0;
  if (auxArcade.raf) cancelAnimationFrame(auxArcade.raf);
  auxArcade.raf = 0;
  sprintGame.previous = 0;
  auxArcade.previous = 0;
  auxArcade.keys.clear();
}

const auxArcade = { raf: 0, previous: 0, running: false, keys: new Set(), score: 0, best: 0, misses: 0, spawnIn: .5, playerX: 360, playerY: 210, items: [], birdY: 145, birdVy: 0, pipes: [], pipeIn: 0, paddleY: 120, rivalY: 120, ballX: 360, ballY: 150, ballVx: 240, ballVy: 120, playerScore: 0, rivalScore: 0 };
const pongTrail = [];
function resetAuxArcade(gameId, start = false) {
  if (auxArcade.raf) cancelAnimationFrame(auxArcade.raf);
  auxArcade.raf = 0;
  auxiliaryEffects.clear();
  pongTrail.length = 0;
  auxArcade.running = start; auxArcade.previous = 0; auxArcade.keys.clear();
  if (gameId === "catch") {
    auxArcade.score = 0; auxArcade.misses = 0; auxArcade.pipeIn = 0; auxArcade.birdY = Math.round(elements.catchCanvas.height * .44); auxArcade.birdVy = 0; auxArcade.pipes = [];
    try { auxArcade.best = Number(localStorage.getItem("pxbuddy.skyFlap.best") || localStorage.getItem("pxbuddy.starCatch.best")) || 0; } catch (_error) { auxArcade.best = 0; }
    elements.catchScore.textContent = "0"; elements.catchBest.textContent = String(auxArcade.best);
    elements.catchOverlay.hidden = start; elements.catchOverlayTitle.textContent = "Ready?";
    elements.catchOverlayMessage.textContent = "Press Space, ↑, or tap to flap.";
    elements.catchStart.textContent = start ? "Flap" : "Start flapping";
  } else if (gameId === "pong") {
    auxArcade.playerScore = 0; auxArcade.rivalScore = 0; auxArcade.paddleY = 120; auxArcade.rivalY = 120; auxArcade.ballX = 360; auxArcade.ballY = 150; auxArcade.ballVx = 240 * (Math.random() < .5 ? 1 : -1); auxArcade.ballVy = (Math.random() - .5) * 220;
    elements.pongPlayerScore.textContent = "0"; elements.pongRivalScore.textContent = "0";
    elements.pongOverlay.hidden = start; elements.pongOverlayTitle.textContent = "Ready?";
    elements.pongOverlayMessage.textContent = "Move with ↑ ↓ or W / S, or point at the paddle.";
    elements.pongStart.textContent = start ? "Rallying…" : "Start rally";
  }
  if (start) auxArcade.raf = requestAnimationFrame(tickAuxArcade); else drawAuxArcade(performance.now());
}

function drawAuxArcade(timestamp) {
  const gameId = selectedGameId;
  const canvas = gameId === "catch" ? elements.catchCanvas : gameId === "pong" ? elements.pongCanvas : null;
  if (!canvas) return;
  const context = canvas.getContext("2d"), width = canvas.width, height = canvas.height, dark = document.body.dataset.theme === "dark";
  const dt = auxArcade.previous ? Math.max(0, Math.min(.05, (timestamp - auxArcade.previous) / 1000)) : 0;
  auxArcade.previous = timestamp;
  if (gameId === "catch") {
    const heightScale = height / 720;
    const widthScale = width / 480;
    const spriteSize = Math.max(38, Math.round(Math.min(width * .12, height * .085)));
    const birdX = Math.round(width * .22);
    const pipeWidth = Math.max(44, Math.round(Math.min(width * .13, height * .12)));
    if (auxArcade.running) {
      auxArcade.birdVy += 680 * heightScale * dt;
      auxArcade.birdY += auxArcade.birdVy * dt;
      auxArcade.pipeIn -= dt;
      if (auxArcade.pipeIn <= 0) {
        const gap = Math.round(height * .20);
        const previousTop = auxArcade.pipes.at(-1)?.top ?? height * .37;
        const top = Math.max(height * .15, Math.min(height * .64, previousTop + (Math.random() - .5) * height * .18));
        auxArcade.pipes.push({ x: width + 20, top, gap, width: pipeWidth, passed: false });
        auxArcade.pipeIn = 1.42;
      }
      let hitPipe = false;
      for (const pipe of auxArcade.pipes) {
        pipe.x -= 175 * widthScale * dt;
        if (!pipe.passed && pipe.x + pipe.width <= birdX + spriteSize * .35) {
          pipe.passed = true;
          auxArcade.score += 1;
          elements.catchScore.textContent = String(auxArcade.score);
          playAppTone([659, 784]);
        }
        const inset = spriteSize * .16;
        const hitX = birdX + spriteSize - inset > pipe.x && birdX + inset < pipe.x + pipeWidth;
        const hitY = auxArcade.birdY + inset < pipe.top || auxArcade.birdY + spriteSize - inset > pipe.top + pipe.gap;
        if (hitX && hitY) { hitPipe = true; break; }
      }
      auxArcade.pipes = auxArcade.pipes.filter((pipe) => pipe.x > -pipeWidth - 8);
      if (hitPipe || auxArcade.birdY < -16 || auxArcade.birdY > height - spriteSize - 16) {
        const crashY = Math.min(height - spriteSize - 16, Math.max(0, auxArcade.birdY));
        auxiliaryEffects.emit(birdX + spriteSize / 2, crashY + spriteSize / 2, "#ffae95", 14);
        auxArcade.birdY = crashY;
        auxArcade.running = false;
        auxArcade.best = Math.max(auxArcade.best, auxArcade.score);
        try { localStorage.setItem("pxbuddy.skyFlap.best", String(auxArcade.best)); } catch (_error) {}
        elements.catchBest.textContent = String(auxArcade.best);
        elements.catchOverlayTitle.textContent = "Skyline crash";
        elements.catchOverlayMessage.textContent = "You passed " + auxArcade.score + " pipe" + (auxArcade.score === 1 ? "." : "s.");
        elements.catchStart.textContent = "Play again";
        elements.catchOverlay.hidden = false;
        playAppTone([392, 330]);
      }
    }
    window.PXArcadeArt.flap(canvas, activeProfile, auxArcade.birdY, auxArcade.pipes, dark, birdX, spriteSize);
  } else {
    const sky = context.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, dark ? "#344258" : "#9cdaed");
    sky.addColorStop(1, dark ? "#687784" : "#e5f1e6");
    context.fillStyle = sky;
    context.fillRect(0, 0, width, height);
    context.fillStyle = dark ? "rgba(255,255,255,.08)" : "rgba(255,255,255,.45)";
    context.fillRect(width / 2 - 1, 0, 2, height);
    for (let y = 10; y < height; y += 19) context.fillRect(width / 2 - 2, y, 4, 8);
    if (auxArcade.running) {
      const up = auxArcade.keys.has("ArrowUp") || auxArcade.keys.has("w") || auxArcade.keys.has("W");
      const down = auxArcade.keys.has("ArrowDown") || auxArcade.keys.has("s") || auxArcade.keys.has("S");
      if (up) auxArcade.paddleY -= 280 * dt;
      if (down) auxArcade.paddleY += 280 * dt;
      auxArcade.paddleY = Math.max(35, Math.min(height - 35, auxArcade.paddleY));
      auxArcade.rivalY += (auxArcade.ballY - auxArcade.rivalY) * Math.min(1, dt * 2.25);
      auxArcade.ballX += auxArcade.ballVx * dt;
      auxArcade.ballY += auxArcade.ballVy * dt;
      if (auxArcade.ballY < 8 || auxArcade.ballY > height - 8) {
        auxArcade.ballY = Math.max(8, Math.min(height - 8, auxArcade.ballY));
        auxArcade.ballVy *= -1;
      }
      if (auxArcade.ballVx < 0 && auxArcade.ballX < 78 && Math.abs(auxArcade.ballY - auxArcade.paddleY) < 45) {
        auxArcade.ballX = 78;
        auxArcade.ballVx = Math.abs(auxArcade.ballVx) * 1.04;
        auxArcade.ballVy += (auxArcade.ballY - auxArcade.paddleY) * 2;
        auxiliaryEffects.emit(auxArcade.ballX, auxArcade.ballY, "#d8c3ff", 7);
        playAppTone([546]);
      }
      if (auxArcade.ballVx > 0 && auxArcade.ballX > width - 78 && Math.abs(auxArcade.ballY - auxArcade.rivalY) < 45) {
        auxArcade.ballX = width - 78;
        auxArcade.ballVx = -Math.abs(auxArcade.ballVx) * 1.03;
        auxArcade.ballVy += (auxArcade.ballY - auxArcade.rivalY) * 1.7;
        auxiliaryEffects.emit(auxArcade.ballX, auxArcade.ballY, "#ffae8c", 7);
        playAppTone([442]);
      }
      if (auxArcade.ballX < 0 || auxArcade.ballX > width) {
        const playerWon = auxArcade.ballX > width;
        if (playerWon) auxArcade.playerScore += 1;
        else auxArcade.rivalScore += 1;
        auxiliaryEffects.emit(Math.max(10, Math.min(width - 10, auxArcade.ballX)), auxArcade.ballY, "#ffd57b", 12);
        pongTrail.length = 0;
        elements.pongPlayerScore.textContent = String(auxArcade.playerScore);
        elements.pongRivalScore.textContent = String(auxArcade.rivalScore);
        playAppTone(playerWon ? [659, 784] : [392, 330]);
        auxArcade.ballX = width / 2;
        auxArcade.ballY = height / 2;
        auxArcade.ballVx = (playerWon ? -1 : 1) * (240 + Math.random() * 45);
        auxArcade.ballVy = (Math.random() - .5) * 220;
        if (auxArcade.playerScore >= 7 || auxArcade.rivalScore >= 7) {
          auxArcade.running = false;
          elements.pongOverlayTitle.textContent = auxArcade.playerScore >= 7 ? "You win the rally!" : "Rival takes the match";
          elements.pongOverlayMessage.textContent = auxArcade.playerScore + " – " + auxArcade.rivalScore;
          elements.pongStart.textContent = "Play again";
          elements.pongOverlay.hidden = false;
        }
      }
      window.PXArcadeEffects.recordPongTrail(pongTrail, auxArcade.ballX, auxArcade.ballY);
    }
    window.PXArcadeEffects.drawPongTrail(context, pongTrail, 12);
    context.fillStyle=dark?"#e9eff8":"#384c4c";context.fillRect(68,auxArcade.paddleY-28,9,56);context.fillRect(width-77,auxArcade.rivalY-28,9,56);
    context.fillStyle = "#ffe181";
    context.fillRect(auxArcade.ballX-6,auxArcade.ballY-6,12,12);
    window.PixelArt.draw(gameSprite,activeProfile.pixels,activeProfile.kind,activeProfile.color);context.imageSmoothingEnabled=false;context.drawImage(gameSprite,16,auxArcade.paddleY-20,42,42);context.imageSmoothingEnabled=true;
  }
  return auxiliaryEffects.draw(context, dt);
}

function tickAuxArcade(timestamp) {
  auxArcade.raf = 0;
  if (!isGamePlaying() || !["catch", "pong"].includes(selectedGameId)) return;
  const effectsActive = drawAuxArcade(timestamp);
  if (auxArcade.running || effectsActive) auxArcade.raf = requestAnimationFrame(tickAuxArcade);
}

function flapSky() {
  if (!isGamePlaying("catch")) return;
  if (!auxArcade.running) startArcadeRound("catch");
  const heightScale = elements.catchCanvas.height / 720;
  const spriteSize = Math.max(38, Math.round(Math.min(elements.catchCanvas.width * .12, elements.catchCanvas.height * .085)));
  auxArcade.birdVy = -255 * heightScale;
  auxiliaryEffects.emit(elements.catchCanvas.width * .22 + spriteSize / 2, auxArcade.birdY + spriteSize / 2, "#f7d36b", 5);
  playAppTone([620, 790]);
}

function startAuxArcadeFromPointer(event, kind) {
  if (!isGamePlaying(kind)) return;
  const canvas = kind === "catch" ? elements.catchCanvas : elements.pongCanvas;
  const rect = canvas.getBoundingClientRect();
  if (kind === "catch") flapSky();
  else auxArcade.paddleY = (event.clientY - rect.top) / rect.height * canvas.height;
}
function startArcadeRound(kind) {
  if (kind === "sprint") resetSidekickGame(true);
  else resetAuxArcade(kind, true);
  if (auxArcade.keys.size) auxArcade.keys.clear();
  document.getElementById("arcadeGameBody").focus({ preventScroll: true });
}
elements.catchStart.addEventListener("click", () => {
  flapSky();
  document.getElementById("arcadeGameBody").focus({ preventScroll: true });
});
elements.catchRestart.addEventListener("click", () => { startArcadeRound("catch"); document.getElementById("arcadeGameBody").focus({ preventScroll: true }); });
elements.pongStart?.addEventListener("click", () => startArcadeRound("pong"));
elements.pongRestart?.addEventListener("click", () => startArcadeRound("pong"));
elements.catchCanvas.addEventListener("pointerdown", event => startAuxArcadeFromPointer(event, "catch"));
elements.pongCanvas?.addEventListener("pointermove", event => startAuxArcadeFromPointer(event, "pong"));
document.addEventListener("keyup", (event) => auxArcade.keys.delete(event.key));
window.addEventListener("blur", () => auxArcade.keys.clear());

// Touch controls for Buddy Maze. A swipe steers toward its dominant axis.
// A short tap chooses the nearest cardinal direction from the board center.
let mazePointerStart = null;
elements.pairCanvas?.addEventListener("pointerdown", (event) => {
  if (!isGamePlaying("pairs")) return;
  event.preventDefault();
  const rect = elements.pairCanvas.getBoundingClientRect();
  mazePointerStart = { id:event.pointerId, x:event.clientX, y:event.clientY, rect };
  elements.pairCanvas.setPointerCapture?.(event.pointerId);
});
elements.pairCanvas?.addEventListener("pointerup", (event) => {
  const start = mazePointerStart;
  if (!start || event.pointerId !== start.id) return;
  mazePointerStart = null;
  const dx = event.clientX - start.x, dy = event.clientY - start.y;
  let direction;
  if (Math.hypot(dx, dy) > 22) {
    direction = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
  } else {
    const x = (event.clientX - start.rect.left) / start.rect.width - .5;
    const y = (event.clientY - start.rect.top) / start.rect.height - .5;
    direction = Math.abs(x) > Math.abs(y) ? [Math.sign(x) || 1, 0] : [0, Math.sign(y) || 1];
  }
  if (direction) moveMazePlayer(...direction);
});
elements.pairCanvas?.addEventListener("pointercancel", () => { mazePointerStart = null; });

function resizeArcadeCanvas(stage) {
  const canvas = stage.querySelector("canvas#gameCanvas, canvas#pairCanvas, canvas#catchCanvas, canvas#duelBackdrop, canvas#pongCanvas");
  if (!canvas) return;
  const rect = stage.getBoundingClientRect();
  if (rect.width < 80 || rect.height < 80) return;
  const density = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(1100000 / (rect.width * rect.height)));
  const nextWidth = Math.max(1, Math.round(rect.width * density));
  const nextHeight = Math.max(1, Math.round(rect.height * density));
  if (canvas.width === nextWidth && canvas.height === nextHeight) return;

  const oldWidth = canvas.width || 480;
  const oldHeight = canvas.height || 720;
  const sx = nextWidth / oldWidth;
  const sy = nextHeight / oldHeight;
  if (canvas === elements.gameCanvas) {
    sprintGame.playerY *= sy;
    sprintGame.velocityY *= sy;
    sprintGame.obstacles.forEach((obstacle) => { obstacle.x *= sx; obstacle.width *= sx; obstacle.height *= sy; });
  } else if (canvas === elements.catchCanvas) {
    auxArcade.birdY *= sy;
    auxArcade.birdVy *= sy;
    auxArcade.pipes.forEach((pipe) => { pipe.x *= sx; pipe.width *= sx; pipe.top *= sy; pipe.gap *= sy; });
  } else if (canvas === elements.pongCanvas) {
    auxArcade.playerX *= sx; auxArcade.playerY *= sy;
    auxArcade.paddleY *= sy; auxArcade.rivalY *= sy;
    auxArcade.ballX *= sx; auxArcade.ballY *= sy;
    auxArcade.ballVx *= sx; auxArcade.ballVy *= sy;
  }
  canvas.width = nextWidth;
  canvas.height = nextHeight;
  sprintEffects.clear();
  auxiliaryEffects.clear();
  if (canvas === elements.gameCanvas && selectedGameId === "sprint") drawSidekickGame();
  else if (canvas === elements.catchCanvas && selectedGameId === "catch") drawAuxArcade(performance.now());
  else if (canvas === elements.pairCanvas && selectedGameId === "pairs") drawMazeGame();
  else if (canvas === elements.duelBackdrop && selectedGameId === "battler") {
    window.PXArcadeArt.backdrop(canvas, "battler", document.body.dataset.theme === "dark");
    renderBattleProfiles();
  }
  else if (canvas === elements.pongCanvas && selectedGameId === "pong") drawAuxArcade(performance.now());
}

const arcadeStageObserver = new ResizeObserver((entries) => {
  entries.forEach(({ target }) => resizeArcadeCanvas(target));
});
document.querySelectorAll("#gamePlay .game-stage, #gamePlay .battle-arena").forEach((stage) => arcadeStageObserver.observe(stage));

elements.gameJump.addEventListener("click", () => {
  jumpSidekick();
  document.getElementById("arcadeGameBody").focus({ preventScroll: true });
});
elements.gameRestart.addEventListener("click", () => startArcadeRound("sprint"));
elements.gameCanvas.addEventListener("pointerdown", jumpSidekick);
document.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || !isGamePlaying()) return;
  if (event.key === "Escape") {
    event.preventDefault();
    leaveArcadeGame();
    return;
  }
  if (event.target instanceof Element && event.target.closest("button, input, textarea, select, [contenteditable]")) return;
  if (selectedGameId === "sprint" && [" ", "ArrowUp", "w", "W"].includes(event.key)) { event.preventDefault(); jumpSidekick(); }
  else if (selectedGameId === "pairs") {
    const mazeKeys = { ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0], ArrowRight: [1, 0], d: [1, 0], D: [1, 0], ArrowUp: [0, -1], w: [0, -1], W: [0, -1], ArrowDown: [0, 1], s: [0, 1], S: [0, 1] };
    if (mazeKeys[event.key]) { event.preventDefault(); moveMazePlayer(...mazeKeys[event.key]); }
  } else if (selectedGameId === "catch" && [" ", "ArrowUp", "w", "W"].includes(event.key)) {
    event.preventDefault();
    if (!event.repeat) flapSky();
  } else if (selectedGameId === "pong") {
    if (event.key === " " && !auxArcade.running) { event.preventDefault(); startArcadeRound("pong"); }
    else if (["ArrowUp", "ArrowDown", "w", "W", "s", "S"].includes(event.key)) { event.preventDefault(); auxArcade.keys.add(event.key); }
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopSidekickGame();
  else if (isGamePlaying()) startSidekickGame();
});

let selectedGameId = "sprint";
const gameBrowse = document.getElementById("gameBrowse");
const gameDetails = document.getElementById("gameDetails");
const gamePlay = document.getElementById("gamePlay");
const arcadeGameBody = document.getElementById("arcadeGameBody");
let gameLibraryScroll = 0;
let cleanupAdventure = null;
let arcadeBattleMode = "manual";

function isGamePlaying(kind = selectedGameId) {
  return !gamePlay.hidden && !document.getElementById("gamesView").hidden && kind === selectedGameId;
}
const BATTLE_ELEMENTS = [
  { name: "Swarm", color: "#70a84b", words: ["Sting", "Hive", "Chitin", "Silk"], moves: ["Rush", "Swarm", "Volley", "Barrage"] },
  { name: "Umbral", color: "#6555a6", words: ["Shade", "Dusk", "Eclipse", "Gloom"], moves: ["Crescent", "Veil", "Burst", "Surge"] },
  { name: "Wyrm", color: "#4baec4", words: ["Scale", "Drake", "Aether", "Wyrm"], moves: ["Roar", "Spiral", "Crash", "Nova"] },
  { name: "Volt", color: "#e4c93a", words: ["Spark", "Arc", "Static", "Thunder"], moves: ["Bolt", "Surge", "Flash", "Pulse"] },
  { name: "Fae", color: "#e36d9d", words: ["Glimmer", "Charm", "Petal", "Wish"], moves: ["Twinkle", "Waltz", "Burst", "Nova"] },
  { name: "Brawl", color: "#c47738", words: ["Knuckle", "Comet", "Rumble", "Crest"], moves: ["Smash", "Rush", "Combo", "Impact"] },
  { name: "Inferno", color: "#ef6845", words: ["Ember", "Cinder", "Pyre", "Flare"], moves: ["Burst", "Blaze", "Storm", "Surge"] },
  { name: "Aerial", color: "#80b9cf", words: ["Gale", "Cloud", "Breeze", "Cyclone"], moves: ["Dive", "Rush", "Spiral", "Burst"] },
  { name: "Spectral", color: "#7567aa", words: ["Phantom", "Wraith", "Ectoplasm", "Haunt"], moves: ["Wail", "Veil", "Drift", "Pulse"] },
  { name: "Plant", color: "#4fa56d", words: ["Thorn", "Briar", "Vine", "Petal"], moves: ["Bloom", "Barrage", "Whip", "Surge"] },
  { name: "Terra", color: "#a9824a", words: ["Fault", "Clay", "Dust", "Quake"], moves: ["Tremor", "Crash", "Roll", "Burst"] },
  { name: "Frost", color: "#91ccdf", words: ["Rime", "Glacier", "Snow", "Crystal"], moves: ["Flurry", "Shatter", "Glide", "Burst"] },
  { name: "Neutral", color: "#a29aa1", words: ["Pixel", "Buddy", "Star", "Motion"], moves: ["Jolt", "Dash", "Burst", "Bop"] },
  { name: "Toxin", color: "#9260a8", words: ["Venom", "Miasma", "Spore", "Acid"], moves: ["Mist", "Sting", "Cloud", "Surge"] },
  { name: "Mind", color: "#d05293", words: ["Thought", "Orbit", "Dream", "Focus"], moves: ["Pulse", "Wave", "Beam", "Burst"] },
  { name: "Stone", color: "#ad725d", words: ["Boulder", "Flint", "Granite", "Pebble"], moves: ["Crash", "Tumble", "Smash", "Roll"] },
  { name: "Alloy", color: "#739b91", words: ["Chrome", "Gear", "Steel", "Circuit"], moves: ["Clang", "Drive", "Lance", "Surge"] },
  { name: "Hydro", color: "#4389d7", words: ["Tide", "Current", "Ripple", "Wave"], moves: ["Torrent", "Splash", "Surge", "Crash"] }
];
const battlerProgress = window.PXBuddyProgression.create(localStorage, hasSavedCompanion);

function makeDuelState() {
  return {
    mode: "idle", player: null, opponent: null, playerConfig: null, opponentConfig: null,
    playerHp: 100, opponentHp: 100, playerMaxHp: 100, opponentMaxHp: 100,
    playerLevel: 1, opponentLevel: 1, playerEnergy: 100, opponentEnergy: 100,
    playerGuard: false, opponentGuard: false, rounds: [], roundIndex: 0,
    wins: 0, turn: 0, roundComplete: false
  };
}

let battleState = makeDuelState();
let battleTurnToken = 0;
let battleTimer = 0;
let pairState = { deck: [], open: [], matched: new Set(), moves: 0, locked: false };

function battleElement(name) { return BATTLE_ELEMENTS.find((element) => element.name === name) || BATTLE_ELEMENTS.find((element) => element.name === "Neutral"); }

function setupBattleElementSelect(select) {
  if (!select || select.options.length) return;
  select.add(new Option("Choose an element…", ""));
  BATTLE_ELEMENTS.forEach((element) => {
    const option = new Option(element.name, element.name);
    option.style.color = element.color;
    option.style.fontWeight = "700";
    select.add(option);
  });
}

function renderBattleProfiles() {
  if (!elements.battlePlayer || !elements.battleOpponent) return;
  const all = allSavedProfiles();
  setupBattleElementSelect(elements.battlePlayerType);
  setupBattleElementSelect(elements.battleOpponentType);
  const currentPlayer = elements.battlePlayer.value || activeProfile.id;
  const currentOpponent = elements.battleOpponent.value || all.find((profile) => profile.id !== currentPlayer)?.id || currentPlayer;
  const fill = (select, selectedId, excludeId) => {
    select.replaceChildren();
    all.filter((profile) => profile.id !== excludeId || all.length === 1).forEach((profile) => {
      const { level } = battlerProgress.getProgress(profile.id);
      select.add(new Option(profile.name + " · Lv. " + level, profile.id));
    });
    if (Array.from(select.options).some((option) => option.value === selectedId)) select.value = selectedId;
  };
  fill(elements.battlePlayer, currentPlayer, "");
  fill(elements.battleOpponent, currentOpponent, elements.battlePlayer.value);
  if (!elements.battleOpponent.options.length) fill(elements.battleOpponent, currentPlayer, "");
  const enough = all.length > 1;
  elements.battleStart.disabled = !enough;
  elements.battleTournament.disabled = !enough;
  if (!enough) elements.battleLog.textContent = "Save at least two companions to start a battle.";
  updateBattleFighters();
}

function duelMaxHp(level) {
  return 100 + Math.min(60, (level - 1) * 3);
}

function renderDuelProgress(profile, side) {
  const progress = battlerProgress.getProgress(profile.id);
  const prefix = side === "player" ? "battlePlayer" : "battleOpponent";
  const maxed = progress.xpToNextLevel === 0;
  elements[prefix + "Level"].textContent = "Lv. " + progress.level;
  const meter = elements[prefix + "Xp"];
  meter.max = maxed ? 1 : progress.xpToNextLevel;
  meter.value = maxed ? 1 : progress.xpIntoLevel;
  meter.setAttribute("aria-label", profile.name + " experience");
  elements[prefix + "Progress"].textContent =
    (maxed ? "Max level" : progress.xpIntoLevel + " / " + progress.xpToNextLevel + " XP")
    + " · " + progress.wins + (progress.wins === 1 ? " win" : " wins");
  const maxHp = battleState[side] ? battleState[side + "MaxHp"] : duelMaxHp(progress.level);
  const hp = battleState[side] ? battleState[side + "Hp"] : maxHp;
  elements[prefix + "HealthLabel"].textContent = hp + " / " + maxHp + " HP";
  elements[prefix + "Health"].style.width = (hp / maxHp * 100) + "%";
}

function prepareDuelRound() {
  for (const side of ["player", "opponent"]) {
    const level = battlerProgress.getProgress(battleState[side].id).level;
    battleState[side + "Level"] = level;
    battleState[side + "MaxHp"] = battleState[side + "Hp"] = duelMaxHp(level);
    battleState[side + "Energy"] = 100;
    battleState[side + "Guard"] = false;
  }
  battleState.turn = 0;
  battleState.roundComplete = false;
}

function updateBattleFighters() {
  const all = allSavedProfiles();
  const player = all.find((profile) => profile.id === (battleState.player?.id || elements.battlePlayer.value)) || activeProfile;
  const opponent = all.find((profile) => profile.id === (battleState.opponent?.id || elements.battleOpponent.value)) || all.find((profile) => profile.id !== player.id) || player;
  const playerElement = battleElement(battleState.playerConfig?.element || elements.battlePlayerType.value);
  const opponentElement = battleElement(battleState.opponentConfig?.element || elements.battleOpponentType.value);
  elements.battlePlayerName.textContent = player.name;
  elements.battleOpponentName.textContent = opponent.name;
  elements.battlePlayerElement.textContent = playerElement.name;
  elements.battleOpponentElement.textContent = opponentElement.name;
  elements.battlePlayerElement.style.setProperty("--battle-element-color", playerElement.color);
  elements.battleOpponentElement.style.setProperty("--battle-element-color", opponentElement.color);
  window.PixelArt.draw(elements.battlePlayerSprite, player.pixels, player.kind, player.color);
  window.PixelArt.draw(elements.battleOpponentSprite, opponent.pixels, opponent.kind, opponent.color);
  elements.battlePlayerSprite.dataset.view = player.view || "front";
  elements.battleOpponentSprite.dataset.view = opponent.view || "front";
  elements.battlePlayerSprite.dataset.facing = "right";
  elements.battleOpponentSprite.dataset.facing = "left";
  elements.battlePlayerSprite.style.setProperty("--battle-element-color", playerElement.color);
  elements.battleOpponentSprite.style.setProperty("--battle-element-color", opponentElement.color);
  renderDuelProgress(player, "player");
  renderDuelProgress(opponent, "opponent");
  elements.battlePlayerEnergy.style.width = battleState.playerEnergy + "%";
  elements.battleOpponentEnergy.style.width = battleState.opponentEnergy + "%";
  elements.battlePlayerEnergy.style.background = playerElement.color;
  elements.battleOpponentEnergy.style.background = opponentElement.color;
}

function randomBattleInt(maximum) { return Math.floor(Math.random() * maximum); }

function generateBattleAttack(config) {
  const element = battleElement(config.element);
  const theme = String(config.attackTheme || "Pixel").trim().slice(0, 32);
  const key = theme.toLocaleLowerCase();
  const themeAliases = [
    { matches: /bone|skull|skeleton|marrow|rib/i, words: ["Marrow", "Ossuary", "Ribcage", "Spine", "Skull"] },
    { matches: /plant|leaf|flower|vine|root/i, words: ["Thorn", "Briar", "Root", "Petal", "Vine"] },
    { matches: /moon|star|space|cosmic/i, words: ["Lunar", "Comet", "Orbit", "Astral", "Meteor"] },
    { matches: /water|wave|ocean|tide/i, words: ["Tidal", "Riptide", "Undertow", "Current", "Breaker"] },
    { matches: /fire|flame|ember|lava/i, words: ["Cinder", "Pyre", "Flare", "Kindling", "Inferno"] },
    { matches: /ice|frost|snow/i, words: ["Rime", "Glacier", "Hail", "Crystal", "Snowfall"] },
    { matches: /bug|bee|wing|insect/i, words: ["Hive", "Chitin", "Stinger", "Silk", "Cocoon"] },
    { matches: /ghost|spirit|haunt/i, words: ["Phantom", "Wraith", "Haunt", "Ectoplasm", "Specter"] },
    { matches: /rock|stone|boulder|gem/i, words: ["Granite", "Flint", "Boulder", "Quartz", "Pebble"] },
    { matches: /electric|lightning|spark|bolt/i, words: ["Static", "Thunder", "Arc", "Spark", "Voltage"] }
  ];
  const alias = themeAliases.find((entry) => entry.matches.test(key));
  const words = alias?.words || theme.split(/\s+/).map((word) => word.replace(/[^\p{L}\p{N}-]/gu, "").slice(0, 16)).filter(Boolean);
  const sourceWord = words[randomBattleInt(words.length)] || element.words[randomBattleInt(element.words.length)];
  const usesElementWord = Math.random() < .48;
  const prefix = usesElementWord ? element.words[randomBattleInt(element.words.length)] : sourceWord;
  const suffix = element.moves[randomBattleInt(element.moves.length)];
  const patterns = [prefix + " " + suffix, sourceWord + " " + element.words[randomBattleInt(element.words.length)] + " " + suffix, prefix + " " + suffix];
  return patterns[randomBattleInt(patterns.length)];
}

function battleAction(side) {
  const hp = battleState[side + "Hp"], energy = battleState[side + "Energy"];
  const roll = Math.random();
  if (hp < battleState[side + "MaxHp"] * .32 && roll < .29) return "guard";
  if (energy < 24) return roll < .7 ? "charge" : "attack";
  if (roll < .17) return "guard";
  if (roll < .3) return "charge";
  if (energy >= 42 && roll > .77) return "special";
  return "attack";
}

function applyBattleAction(side, action) {
  const other = side === "player" ? "opponent" : "player";
  const name = battleState[side].name;
  const config = battleState[side + "Config"];
  const element = battleElement(config.element);
  const avatar = elements[side === "player" ? "battlePlayerSprite" : "battleOpponentSprite"];
  const target = elements[side === "player" ? "battleOpponentSprite" : "battlePlayerSprite"];
  if (action === "guard") {
    battleState[side + "Guard"] = true;
    window.PXArcadeEffects.battleEffect("guard", avatar, null, element.color);
    return name + " guards in a " + element.name + " glow.";
  }
  if (action === "charge") {
    battleState[side + "Energy"] = Math.min(100, battleState[side + "Energy"] + 25);
    window.PXArcadeEffects.battleEffect("charge", avatar, null, element.color);
    return name + " gathers " + element.name + " energy.";
  }
  const special = action === "special" && battleState[side + "Energy"] >= 42;
  const baseDamage = special ? 22 + randomBattleInt(13) : 12 + randomBattleInt(10);
  const difference = battleState[side + "Level"] - battleState[other + "Level"];
  const rawDamage = Math.max(4, baseDamage + Math.max(-8, Math.min(8, difference)));
  if (special) battleState[side + "Energy"] -= 42;
  else battleState[side + "Energy"] = Math.min(100, battleState[side + "Energy"] + 7);
  const guarded = battleState[other + "Guard"];
  const damage = guarded ? Math.max(2, Math.ceil(rawDamage * .28)) : rawDamage;
  battleState[other + "Guard"] = false;
  battleState[other + "Hp"] = Math.max(0, battleState[other + "Hp"] - damage);
  window.PXArcadeEffects.battleEffect("attack", avatar, target, element.color, { damage, guarded, powerful: special });
  if (!document.hidden && isGamePlaying("battler") && arcadeBattleMode === "auto") {
    playAppTone(special ? [392, 587, 783] : [587, 440]);
  }
  const move = generateBattleAttack(config);
  return name + " uses " + move + " for " + damage + " damage" + (special ? "!" : ".");
}

function endBattleRound(playerWon) {
  if (battleState.mode === "idle" || battleState.roundComplete) return;
  battleState.roundComplete = true;
  window.clearTimeout(battleTimer);
  const winner = playerWon ? battleState.player : battleState.opponent;
  const winnerSprite = playerWon ? elements.battlePlayerSprite : elements.battleOpponentSprite;
  const winnerType = battleElement(playerWon ? battleState.playerConfig.element : battleState.opponentConfig.element);
  window.PXArcadeEffects.battleEffect("victory", winnerSprite, null, winnerType.color);
  battleState.wins += playerWon ? 1 : 0;
  const award = battlerProgress.awardVictory(winner.id, playerWon ? battleState.opponentLevel : battleState.playerLevel);
  const levelUp = award && award.after.level > award.before.level;
  const progressNote = !award ? " Progress could not be saved."
    : (award.xpGained ? " +" + award.xpGained + " XP." : "")
      + (levelUp ? " Level up to " + award.after.level + "!" : "");
  const victory = winner.name + " wins!" + progressNote;
  elements.battleLog.textContent = victory;
  renderBattleProfiles();
  elements.battleRound.textContent = playerWon ? "VICTORY" : "MATCH COMPLETE";
  if (!document.hidden && isGamePlaying("battler") && arcadeBattleMode === "auto") {
    playAppTone(levelUp ? [523, 659, 784, 1047] : playerWon ? [659, 784, 988] : [392, 330]);
  }
  if (battleState.mode === "tournament" && playerWon && battleState.roundIndex + 1 < battleState.rounds.length) {
    battleTimer = window.setTimeout(() => {
      battleState.roundIndex += 1;
      const next = battleState.rounds[battleState.roundIndex];
      battleState.opponent = next.profile; battleState.opponentConfig = next.config;
      prepareDuelRound();
      elements.battleRound.textContent = "ROUND " + (battleState.roundIndex + 1) + " / " + battleState.rounds.length;
      elements.battleLog.textContent = "Next challenger: " + battleState.opponent.name + ".";
      updateBattleFighters();
      const token = ++battleTurnToken;
      battleTimer = window.setTimeout(() => runAutonomousBattle(token), 900);
    }, 1000);
    return;
  }
  if (playerWon) {
    try { localStorage.setItem("pxbuddy.battler.wins", String(Number(localStorage.getItem("pxbuddy.battler.wins") || 0) + battleState.wins)); } catch (_error) {}
    if (battleState.mode === "tournament") {
      elements.battleRound.textContent = "TOURNAMENT WON";
      elements.battleLog.textContent = battleState.player.name + " won all " + battleState.wins + " matches." + progressNote;
    }
  }
  battleState.mode = "idle";
}

function runAutonomousBattle(token) {
  if (token !== battleTurnToken || battleState.mode === "idle" || battleState.roundComplete) return;
  battleState.turn += 1;
  const order = Math.random() < .5 ? ["player", "opponent"] : ["opponent", "player"];
  const log = [];
  order.forEach((side) => {
    const other = side === "player" ? "opponent" : "player";
    if (battleState[other + "Hp"] <= 0 || battleState[side + "Hp"] <= 0) return;
    let action = battleAction(side);
    if (action === "special" && battleState[side + "Energy"] < 42) action = "attack";
    const message = applyBattleAction(side, action);
    if (side === "player") elements.battlePlayerMove.textContent = message;
    else elements.battleOpponentMove.textContent = message;
    log.push(message);
  });
  updateBattleFighters();
  elements.battleRound.textContent = "TURN " + battleState.turn;
  elements.battleLog.textContent = log.join(" ");
  if (battleState.playerHp <= 0 || battleState.opponentHp <= 0) { endBattleRound(battleState.opponentHp <= 0); return; }
  battleTimer = window.setTimeout(() => runAutonomousBattle(token), 950);
}

function battleSetupConfig(mode = "single") {
  return {
    mode,
    player: { element: elements.battlePlayerType.value, attackTheme: elements.battlePlayerAttack.value.trim().slice(0, 32) },
    opponent: { element: elements.battleOpponentType.value, attackTheme: elements.battleOpponentAttack.value.trim().slice(0, 32) }
  };
}

function startBattle(mode) {
  if (!isGamePlaying("battler") || arcadeBattleMode !== "auto") return;
  const all = allSavedProfiles();
  const player = all.find((profile) => profile.id === elements.battlePlayer.value) || activeProfile;
  const selectedOpponent = all.find((profile) => profile.id === elements.battleOpponent.value && profile.id !== player.id);
  if (all.length < 2 || !selectedOpponent) { elements.battleLog.textContent = "Choose two different saved companions to battle."; return; }
  const config = battleSetupConfig(mode);
  if (!battleElement(config.player.element) || !config.player.element || !config.opponent.element) { elements.battleLog.textContent = "Choose an element for each companion first."; return; }
  if (!config.player.attackTheme || !config.opponent.attackTheme) { elements.battleLog.textContent = "Enter an attack theme for both companions, such as Bones or Moonlight."; return; }
  window.clearTimeout(battleTimer); battleTurnToken += 1;
  const rounds = mode === "tournament" ? [selectedOpponent, ...all.filter((profile) => profile.id !== player.id && profile.id !== selectedOpponent.id)].map((profile) => ({
    profile,
    config: profile.id === selectedOpponent.id ? config.opponent : { element: BATTLE_ELEMENTS[randomBattleInt(BATTLE_ELEMENTS.length)].name, attackTheme: profile.kind || "Pixel magic" }
  })) : [{ profile: selectedOpponent, config: config.opponent }];
  battleState = {
    ...makeDuelState(), mode, player, opponent: rounds[0].profile,
    playerConfig: config.player, opponentConfig: rounds[0].config, rounds
  };
  prepareDuelRound();
  elements.battleRound.textContent = mode === "tournament" ? "ROUND 1 / " + rounds.length : "READY";
  elements.battlePlayerMove.textContent = "Preparing " + config.player.attackTheme + " attacks…";
  elements.battleOpponentMove.textContent = "Preparing " + config.opponent.attackTheme + " attacks…";
  elements.battleLog.textContent = player.name + " vs " + selectedOpponent.name + " — the duel is starting!";
  updateBattleFighters(); playAppTone([523, 659, 784]);
  const token = battleTurnToken;
  battleTimer = window.setTimeout(() => runAutonomousBattle(token), 850);
}

let MAZE_MAP = [];
const MAZE_DIRECTIONS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
let mazeTickTimer = 0;
function generateMazeMap() {
  const width = 17, height = 25;
  const grid = Array.from({ length: height }, () => Array(width).fill("#"));
  const carve = (x, y) => { grid[y][x] = "."; };
  const shuffle = (items) => items.sort(() => Math.random() - .5);
  const stack = [[1, 1]];
  carve(1, 1);
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const choices = shuffle(MAZE_DIRECTIONS.map(([dx, dy]) => [x + dx * 2, y + dy * 2, dx, dy])
      .filter(([nx, ny]) => nx > 0 && nx < width - 1 && ny > 0 && ny < height - 1 && grid[ny][nx] === "#"));
    if (!choices.length) { stack.pop(); continue; }
    const [nx, ny, dx, dy] = choices[0];
    carve(x + dx, y + dy); carve(nx, ny); stack.push([nx, ny]);
  }
  // A Pac-Man-style side tunnel is always present. Horizontal wrap is handled
  // by mazeOpen/mazeStep, so entering either edge exits on the opposite side.
  const tunnelY = Math.floor(height / 2) | 1;
  for (let x = 0; x < width; x += 1) grid[tunnelY][x] = ".";
  // Add a few randomized loops so each maze is less corridor-like than a pure
  // backtracker tree while preserving the guaranteed tunnel.
  for (let i = 0; i < 7; i += 1) {
    const x = 2 + Math.floor(Math.random() * (width - 4));
    const y = 2 + Math.floor(Math.random() * (height - 4));
    if (x % 2 === 0 && y % 2 === 0) {
      const joinsHorizontal = grid[y][x - 1] === "." && grid[y][x + 1] === ".";
      const joinsVertical = grid[y - 1][x] === "." && grid[y + 1][x] === ".";
      if (joinsHorizontal || joinsVertical) grid[y][x] = ".";
    }
  }
  return grid.map((row) => row.join(""));
}
function mazeOpen(x, y) {
  const width = MAZE_MAP[0]?.length || 0;
  if (!width || y < 0 || y >= MAZE_MAP.length) return false;
  if (x < 0) x = width - 1;
  if (x >= width) x = 0;
  return MAZE_MAP[y]?.[x] === ".";
}
function mazeStep(x, y, dx, dy) {
  const width = MAZE_MAP[0]?.length || 0;
  let nx = x + dx, ny = y + dy;
  if (nx < 0) nx = width - 1;
  if (nx >= width) nx = 0;
  return mazeOpen(nx, ny) ? [nx, ny] : null;
}
const MAZE_ENEMY_COLORS = ["#e8798d", "#f0a65d", "#8f83e8", "#67c7ef", "#7fd19b", "#ef78bd", "#d9c260"];
function randomMazeEnemyColor() {
  return MAZE_ENEMY_COLORS[Math.floor(Math.random() * MAZE_ENEMY_COLORS.length)];
}
function mazeEntityPosition(entity) {
  const direction = entity.direction || [0, 0];
  return { x: entity.x + direction[0] * (entity.progress || 0), y: entity.y + direction[1] * (entity.progress || 0) };
}
function mazeHorizontalDistance(a, b) {
  const width = pairState.width || MAZE_MAP[0]?.length || 0;
  const direct = Math.abs(a - b);
  return width ? Math.min(direct, width - direct) : direct;
}
function resetMazeEnemy(enemy) {
  enemy.x = pairState.width - 2;
  enemy.y = pairState.height - 2;
  enemy.progress = 0;
  enemy.direction = null;
}
function chooseMazeEnemyDirection(enemy) {
  const options = MAZE_DIRECTIONS.filter(([dx, dy]) => mazeStep(enemy.x, enemy.y, dx, dy));
  if (!options.length) { enemy.direction = null; return; }
  const reverse = enemy.direction ? [-enemy.direction[0], -enemy.direction[1]] : null;
  const forward = options.filter(([dx, dy]) => !reverse || dx !== reverse[0] || dy !== reverse[1]);
  const candidates = forward.length ? forward : options;
  candidates.sort((a, b) => {
    const nextA = mazeStep(enemy.x, enemy.y, a[0], a[1]);
    const nextB = mazeStep(enemy.x, enemy.y, b[0], b[1]);
    const distanceA = nextA ? mazeHorizontalDistance(nextA[0], pairState.x) + Math.abs(nextA[1] - pairState.y) : Infinity;
    const distanceB = nextB ? mazeHorizontalDistance(nextB[0], pairState.x) + Math.abs(nextB[1] - pairState.y) : Infinity;
    return distanceA - distanceB + (Math.random() - .5) * 2.8;
  });
  enemy.direction = candidates[0];
}
function checkMazeCollisions() {
  if (!pairState.enemies?.length || pairState.over) return;
  const player = mazeEntityPosition({ x: pairState.x, y: pairState.y, direction: pairState.playerDirection, progress: pairState.playerProgress });
  for (const enemy of pairState.enemies) {
    const position = mazeEntityPosition(enemy);
    const horizontal = mazeHorizontalDistance(position.x, player.x);
    if (Math.hypot(horizontal, position.y - player.y) > .46) continue;
    if (pairState.powerUntil > Date.now()) {
      pairState.score += 50;
      resetMazeEnemy(enemy);
      playAppTone([784, 988]);
    } else {
      finishMaze("Caught!", "A chaser found your buddy. Try another route.", [330, 262, 220]);
      break;
    }
  }
}
function collectMazeCell() {
  const pellet = pairState.x + ":" + pairState.y;
  if (pairState.pellets.delete(pellet)) { pairState.score += 10; playAppTone([659, 784]); }
  if (pairState.power?.has(pellet)) { pairState.power.delete(pellet); pairState.powerUntil = Date.now() + 6500; pairState.score += 25; playAppTone([988, 784]); }
  if (pairState.pellets.size === 0) finishMaze("Maze cleared!", "Your buddy found every pellet.", [659, 784, 988]);
}
function finishMaze(title, message, tones = [440, 392, 330]) {
  pairState.running = false;
  pairState.over = true;
  elements.pairsOverlay.hidden = false;
  elements.pairsOverlayTitle.textContent = title;
  elements.pairsOverlayMessage.textContent = message;
  playAppTone(tones);
}
function stepMazeGhost(deltaMs = 16) {
  if (!isGamePlaying("pairs") || !pairState.running || pairState.over) return;
  pairState.enemies.forEach((enemy) => {
    if (!enemy.direction || !mazeStep(enemy.x, enemy.y, ...enemy.direction)) chooseMazeEnemyDirection(enemy);
    if (!enemy.direction) return;
    enemy.progress += enemy.speed * deltaMs / 1000;
    while (enemy.progress >= 1 && !pairState.over) {
      const next = mazeStep(enemy.x, enemy.y, ...enemy.direction);
      if (!next) { enemy.progress = 0; enemy.direction = null; break; }
      [enemy.x, enemy.y] = next;
      enemy.progress -= 1;
      chooseMazeEnemyDirection(enemy);
    }
  });
  checkMazeCollisions();
}

function startPairsGame() {
  window.clearInterval(mazeTickTimer);
  MAZE_MAP = generateMazeMap();
  const width = MAZE_MAP[0].length, height = MAZE_MAP.length, tunnelY = Math.floor(height / 2) | 1;
  const enemyColors = [...MAZE_ENEMY_COLORS].sort(() => Math.random() - .5).slice(0, 3);
  pairState = {
    x: 1, y: 1, width, height, playerDirection: null, pendingDirection: null, playerProgress: 0,
    enemies: [
      { x: width - 2, y: height - 2, direction: null, progress: 0, speed: 2.15, color: enemyColors[0] },
      { x: width - 2, y: 1, direction: null, progress: 0, speed: 1.95, color: enemyColors[1] },
      { x: 1, y: height - 2, direction: null, progress: 0, speed: 1.8, color: enemyColors[2] }
    ],
    score: 0, pellets: new Set(), power: new Set(["0:" + tunnelY, (width - 1) + ":" + tunnelY]), powerUntil: 0,
    running: false, over: false, lastMove: performance.now()
  };
  MAZE_MAP.forEach((row, y) => Array.from(row).forEach((tile, x) => { if (tile === ".") pairState.pellets.add(x + ":" + y); }));
  mazeTickTimer = window.setInterval(() => {
    const now = performance.now();
    const delta = Math.min(60, Math.max(0, now - pairState.lastMove || 16));
    pairState.lastMove = now;
    stepMazePlayer(delta);
    stepMazeGhost(delta);
    drawMazeGame();
  }, 16);
  elements.pairsMoves.textContent = "SCORE 0";
  elements.pairsOverlay.hidden = false;
  elements.pairsOverlayTitle.textContent = "Ready?";
  elements.pairsOverlayMessage.textContent = "Choose a direction; your buddy glides until the maze turns them. Three chasers are on patrol.";
  drawMazeGame();
}

function moveMazePlayer(dx, dy) {
  if (!isGamePlaying("pairs")) return;
  if (!pairState.running || pairState.over) { pairState.running = true; elements.pairsOverlay.hidden = true; elements.pairsRestart.textContent = "Restart maze"; }
  pairState.pendingDirection = [dx, dy];
}
function stepMazePlayer(deltaMs = 16) {
  if (!isGamePlaying("pairs") || !pairState.running || pairState.over) return;
  if (pairState.pendingDirection && mazeStep(pairState.x, pairState.y, ...pairState.pendingDirection)) {
    pairState.playerDirection = pairState.pendingDirection;
  }
  if (!pairState.playerDirection) return;
  if (!mazeStep(pairState.x, pairState.y, ...pairState.playerDirection)) { pairState.playerDirection = null; return; }
  pairState.playerProgress += 2.85 * deltaMs / 1000;
  while (pairState.playerProgress >= 1 && pairState.playerDirection && !pairState.over) {
    const next = mazeStep(pairState.x, pairState.y, ...pairState.playerDirection);
    if (!next) { pairState.playerProgress = 0; pairState.playerDirection = null; break; }
    [pairState.x, pairState.y] = next;
    pairState.playerProgress -= 1;
    collectMazeCell();
    if (pairState.pendingDirection && mazeStep(pairState.x, pairState.y, ...pairState.pendingDirection)) pairState.playerDirection = pairState.pendingDirection;
    if (!mazeStep(pairState.x, pairState.y, ...pairState.playerDirection)) pairState.playerDirection = null;
  }
  checkMazeCollisions();
}

function drawMazeGame() {
  const canvas = elements.pairCanvas;
  if (!canvas || !MAZE_MAP.length) return;
  const player = mazeEntityPosition({ x: pairState.x, y: pairState.y, direction: pairState.playerDirection, progress: pairState.playerProgress });
  const enemies = (pairState.enemies || []).map((enemy) => ({ ...mazeEntityPosition(enemy), color: enemy.color, direction: enemy.direction }));
  window.PXArcadeArt.maze(canvas, MAZE_MAP, activeProfile, player, enemies,
    pairState.pellets, pairState.power, pairState.powerUntil > Date.now());
  elements.pairsMoves.textContent = "SCORE " + pairState.score;
}

function selectGame(gameId) {
  const card = Array.from(document.querySelectorAll("[data-game-select]")).find((item) => item.dataset.gameSelect === gameId);
  if (!card) return;
  if (isGamePlaying()) leaveArcadeGame(false);
  if (!gameBrowse.hidden) gameLibraryScroll = gameBrowse.closest("main").scrollTop;
  selectedGameId = gameId;
  gameDetails.dataset.game = gameId;
  document.getElementById("gameDetailsName").textContent = card.querySelector("strong").textContent;
  document.getElementById("gameDetailsDescription").textContent = card.querySelector("small").textContent;
  renderGameLibraryPreviews();
  gameBrowse.hidden = true;
  gameDetails.hidden = false;
  gameDetails.closest("main").scrollTop = 0;
  document.getElementById("launchArcadeGame").focus({ preventScroll: true });
}

function showGameLibrary(focus = true) {
  gameDetails.hidden = true;
  gameBrowse.hidden = false;
  if (!focus) return;
  gameBrowse.closest("main").scrollTop = gameLibraryScroll;
  gameBrowse.querySelector("[data-game-select='" + selectedGameId + "']")?.focus({ preventScroll: true });
}

function saveArcadeCompanion(incoming) {
  if (!incoming?.id || incoming.id === DEFAULT_PROFILE.id || !isNativeSprite(incoming.pixels)) return false;
  if (profiles.some((profile) => profile.id === incoming.id)) return true;
  const profile = normalizeProfile({ ...incoming, kind: "custom", name: String(incoming.name || "New Buddy").trim().slice(0, 24) });
  const next = [profile, ...profiles];
  persistProfilesLocally(next);
  profiles = next;
  renderSavedProfiles();
  renderBattleProfiles();
  renderGameLibraryPreviews();
  showToast(profile.name + " was added to Your Companions");
  return true;
}

function setArcadeBattleMode(mode) {
  arcadeBattleMode = mode;
  document.getElementById("manualBattleMount").hidden = mode !== "manual";
  document.getElementById("autonomousBattlePanel").hidden = mode !== "auto";
  document.querySelectorAll("[data-battle-mode]").forEach((button) =>
    button.setAttribute("aria-pressed", String(button.dataset.battleMode === mode)));
  if (mode === "manual") {
    resetBattleSelection();
    cleanupAdventure?.refreshProgress?.();
  }
  else {
    window.PXArcadeArt.backdrop(document.getElementById("duelBackdrop"), "battler");
    renderBattleProfiles();
  }
}

function launchArcadeGame() {
  if (gameDetails.hidden || isGamePlaying()) return;
  gameDetails.hidden = true;
  gamePlay.hidden = false;
  gamePlay.dataset.game = selectedGameId;
  document.body.classList.add("arcade-playing");
  document.getElementById("arcadePlayingTitle").textContent = document.getElementById("gameDetailsName").textContent;
  arcadeGameBody.querySelectorAll("[data-game-panel]").forEach((panel) => { panel.hidden = panel.dataset.gamePanel !== selectedGameId; });
  window.PXArcadeAudio.setGame(selectedGameId, true);

  if (selectedGameId === "sprint") resetSidekickGame(false);
  if (["catch", "pong"].includes(selectedGameId)) resetAuxArcade(selectedGameId);
  if (selectedGameId === "pairs") startPairsGame();
  if (selectedGameId === "battler" || selectedGameId === "dungeon") {
    const mount = document.getElementById(selectedGameId === "battler" ? "manualBattleMount" : "dungeonGameMount");
    if (selectedGameId === "battler") setArcadeBattleMode("manual");
    cleanupAdventure = window.PXAdventure.mount(mount, selectedGameId, {
      profile: activeProfile,
      profiles: allSavedProfiles(),
      saveCompanion: saveArcadeCompanion,
      generateArt: (prompt, signal) => requestLocalCompanionArt(prompt, "front", signal),
      getProgress: battlerProgress.getProgress,
      awardVictory: battlerProgress.awardVictory,
      playTone: playAppTone,
      onExit: leaveArcadeGame
    });
  }
  gamePlay.closest("main").scrollTop = 0;
  requestAnimationFrame(() => document.querySelectorAll("#gamePlay .game-stage, #gamePlay .battle-arena").forEach(resizeArcadeCanvas));
  arcadeGameBody.focus({ preventScroll: true });
}

function leaveArcadeGame(focus = true) {
  if (gamePlay.hidden) return;
  gamePlay.hidden = true;
  document.body.classList.remove("arcade-playing");
  window.PXArcadeAudio.setGame(null);
  stopSidekickGame();
  window.clearInterval(mazeTickTimer);
  resetBattleSelection();
  pairState = { deck: [], open: [], matched: new Set(), moves: 0, locked: false };
  cleanupAdventure?.();
  cleanupAdventure = null;
  showGameLibrary(focus);
}

document.querySelectorAll("[data-game-select]").forEach((button) => button.addEventListener("click", () => selectGame(button.dataset.gameSelect)));
document.getElementById("gameDetailsBack").addEventListener("click", () => showGameLibrary());
document.getElementById("launchArcadeGame").addEventListener("click", launchArcadeGame);
document.getElementById("leaveArcadeGame").addEventListener("click", () => leaveArcadeGame());
document.querySelectorAll("[data-battle-mode]").forEach((button) => button.addEventListener("click", () => setArcadeBattleMode(button.dataset.battleMode)));
for (const { id, channel } of arcadeAudioControls) {
  document.getElementById(id + "Toggle").addEventListener("click", () => {
    if (appSettings.sound === false) { showToast("Enable 8-bit sound in Settings first"); return; }
    arcadeAudio[channel] = !arcadeAudio[channel];
    saveArcadeAudioPreferences();
    applyArcadeAudioPreferences();
  });
  const slider = document.getElementById(id + "Volume");
  slider.addEventListener("input", () => {
    arcadeAudio[channel + "Volume"] = slider.valueAsNumber;
    applyArcadeAudioPreferences();
  });
  slider.addEventListener("change", saveArcadeAudioPreferences);
}
elements.battleStart.addEventListener("click", () => startBattle("single"));
elements.battleTournament.addEventListener("click", () => startBattle("tournament"));
function resetBattleSelection() {
  window.clearTimeout(battleTimer);
  battleTurnToken += 1;
  battleState = makeDuelState();
  elements.battleRound.textContent = "READY";
  elements.battlePlayerMove.textContent = "Waiting for battle";
  elements.battleOpponentMove.textContent = "Waiting for battle";
  elements.battleLog.textContent = "Choose two companions, their element types, and attack themes.";
}
elements.battlePlayer.addEventListener("change", () => { resetBattleSelection(); renderBattleProfiles(); });
elements.battleOpponent.addEventListener("change", () => { resetBattleSelection(); updateBattleFighters(); });
elements.battlePlayerType.addEventListener("change", updateBattleFighters);
elements.battleOpponentType.addEventListener("change", updateBattleFighters);
elements.pairsRestart.addEventListener("click", () => { startPairsGame(); document.getElementById("arcadeGameBody").focus({ preventScroll: true }); });

const STUDIO_DOCUMENTS_KEY = "pxbuddy.studio.documents.v1";
const STUDIO_MAX_DOCUMENTS = 30;
const STUDIO_MAX_DOCUMENT_CHARS = 125000;
const STUDIO_ALLOWED_TAGS = new Set(["P", "DIV", "BR", "STRONG", "B", "EM", "I", "U", "S", "H1", "H2", "H3", "UL", "OL", "LI", "BLOCKQUOTE", "A", "PRE", "CODE"]);
let studioDocuments = loadStudioDocuments();
let studioDocumentsRevision = 0;
let studioActiveDocumentId = "";
let studioAutosaveTimer = 0;
let studioToolFiles = [];
let studioLastToolOutput = "";
let studioCurrentMode = "document";
let studioAudioWorkspace = null;
let studioImageWorkspace = null;

function loadStudioDocuments() {
  try {
    const saved = JSON.parse(localStorage.getItem(STUDIO_DOCUMENTS_KEY) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter((doc) => doc && typeof doc.id === "string" && typeof doc.title === "string" && typeof doc.html === "string")
      .slice(0, STUDIO_MAX_DOCUMENTS).map((doc) => ({ ...doc, html: sanitizeStudioHtml(doc.html), updatedAt: Number(doc.updatedAt) || Date.now() })).filter((doc) => doc.html.length <= STUDIO_MAX_DOCUMENT_CHARS);
  } catch (_error) { return []; }
}

function sanitizeStudioHtml(html) {
  const parsed = new DOMParser().parseFromString(String(html || ""), "text/html");
  const output = document.createElement("div");
  const blocked = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH", "FORM", "INPUT", "BUTTON", "VIDEO", "AUDIO", "TEMPLATE"]);
  const copyNode = (source, target) => {
    if (source.nodeType === Node.TEXT_NODE) { target.appendChild(document.createTextNode(source.nodeValue || "")); return; }
    if (source.nodeType !== Node.ELEMENT_NODE) return;
    const tag = source.tagName.toUpperCase();
    if (blocked.has(tag)) return;
    const safeTag = STUDIO_ALLOWED_TAGS.has(tag) ? tag.toLowerCase() : "";
    const destination = safeTag ? document.createElement(safeTag) : target;
    if (tag === "A") {
      const href = source.getAttribute("href") || "";
      try {
        const url = new URL(href, location.href);
        if (["https:", "http:", "mailto:", "#"].some((protocol) => protocol === "#" ? href.startsWith("#") : url.protocol === protocol)) {
          destination.setAttribute("href", href);
          destination.setAttribute("rel", "noopener noreferrer");
        }
      } catch (_error) { /* Ignore malformed or unsafe links. */ }
    }
    if (safeTag) target.appendChild(destination);
    Array.from(source.childNodes).forEach((child) => copyNode(child, destination));
  };
  Array.from(parsed.body.childNodes).forEach((child) => copyNode(child, output));
  return output.innerHTML;
}

function studioEscapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function studioInlineMarkdown(value) {
  let text = studioEscapeHtml(value);
  text = text.replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_]+)__/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
    .replace(/(^|[^_])_([^_]+)_/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noopener noreferrer">$1</a>');
  return text;
}

function studioMarkdownToHtml(markdown) {
  const lines = String(markdown || "").replace(/\r/g, "").split("\n");
  const output = [];
  let paragraph = [];
  let listType = "";
  const flushParagraph = () => { if (paragraph.length) output.push("<p>" + paragraph.map(studioInlineMarkdown).join("<br>") + "</p>"); paragraph = []; };
  const closeList = () => { if (listType) output.push("</" + listType + ">"); listType = ""; };
  lines.forEach((line) => {
    const heading = line.match(/^\s{0,3}(#{1,3})\s+(.+)$/);
    const list = line.match(/^\s*(?:([-*+])|(\d+)\.)\s+(.+)$/);
    if (!line.trim()) { flushParagraph(); closeList(); return; }
    if (heading) { flushParagraph(); closeList(); const level = heading[1].length; output.push("<h" + level + ">" + studioInlineMarkdown(heading[2]) + "</h" + level + ">"); return; }
    if (/^\s*>/.test(line)) { flushParagraph(); closeList(); output.push("<blockquote><p>" + studioInlineMarkdown(line.replace(/^\s*>\s?/, "")) + "</p></blockquote>"); return; }
    if (list) {
      flushParagraph();
      const nextType = list[1] ? "ul" : "ol";
      if (listType !== nextType) { closeList(); output.push("<" + nextType + ">"); listType = nextType; }
      output.push("<li>" + studioInlineMarkdown(list[3]) + "</li>");
      return;
    }
    closeList(); paragraph.push(line);
  });
  flushParagraph(); closeList();
  return sanitizeStudioHtml(output.join(""));
}

function studioEditorText() {
  const editor = document.getElementById("studioDocumentEditor");
  return editor ? (editor.innerText || editor.textContent || "").replace(/\r/g, "").trimEnd() : "";
}

function studioWordCount(text) { return (String(text).match(/[\p{L}\p{N}]+(?:['’_-][\p{L}\p{N}]+)*/gu) || []).length; }

function updateStudioCounts() {
  const text = studioEditorText();
  const words = studioWordCount(text);
  const wordEl = document.getElementById("studioWordCount");
  const charEl = document.getElementById("studioCharCount");
  const pageEl = document.getElementById("studioPageCount");
  if (wordEl) wordEl.textContent = words + " word" + (words === 1 ? "" : "s");
  if (charEl) charEl.textContent = text.length.toLocaleString() + " characters";
  if (pageEl) pageEl.textContent = "≈ " + Math.max(1, Math.ceil(words / 500)) + " PAGE" + (words > 500 ? "S" : "");
}

function renderStudioDocumentLists() {
  const picker = document.getElementById("studioDocumentPicker");
  const recent = document.getElementById("studioRecentDocuments");
  if (!picker || !recent) return;
  const ordered = [...studioDocuments].sort((a, b) => b.updatedAt - a.updatedAt);
  picker.replaceChildren();
  ordered.forEach((doc) => {
    const option = document.createElement("option");
    option.value = doc.id;
    option.textContent = doc.title || "Untitled document";
    picker.appendChild(option);
  });
  if (studioActiveDocumentId) picker.value = studioActiveDocumentId;
  recent.replaceChildren();
  ordered.slice(0, 12).forEach((doc) => {
    const row = document.createElement("div"); row.className = "studio-recent-row";
    const open = document.createElement("button"); open.type = "button"; open.className = "studio-recent-open";
    const title = document.createElement("strong"); title.textContent = doc.title || "Untitled document";
    const date = document.createElement("small"); date.textContent = new Date(doc.updatedAt).toLocaleString();
    open.append(title, date); open.addEventListener("click", () => openStudioDocument(doc.id));
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "studio-recent-delete"; remove.textContent = "×"; remove.title = "Delete saved draft"; remove.setAttribute("aria-label", "Delete " + (doc.title || "untitled document"));
    remove.addEventListener("click", () => { studioDocuments = studioDocuments.filter((entry) => entry.id !== doc.id); if (studioActiveDocumentId === doc.id) studioCreateDocument(); else { persistStudioDocuments(); renderStudioDocumentLists(); } });
    row.append(open, remove); recent.appendChild(row);
  });
  const count = document.getElementById("studioRecentCount");
  if (count) count.textContent = ordered.length + " saved";
}

function persistStudioDocuments() {
  const savedDocuments = studioDocuments.slice(0, STUDIO_MAX_DOCUMENTS);
  const revision = ++studioDocumentsRevision;
  if (window.PXBuddyLocalData?.set) {
    window.PXBuddyLocalData.set("studio.documents", savedDocuments).then(() => {
      if (revision === studioDocumentsRevision) {
        try { localStorage.removeItem(STUDIO_DOCUMENTS_KEY); } catch (_error) {}
      }
    }).catch(() => {
      try { localStorage.setItem(STUDIO_DOCUMENTS_KEY, JSON.stringify(savedDocuments)); }
      catch (_error) { if (revision === studioDocumentsRevision) studioSetStatus("Draft storage is full. Download a backup or remove older drafts."); }
    });
    return true;
  }
  try { localStorage.setItem(STUDIO_DOCUMENTS_KEY, JSON.stringify(savedDocuments)); }
  catch (_error) { studioSetStatus("Draft storage is full"); return false; }
  return true;
}

// Don't persist a blank draft while IndexedDB is still opening.
async function restoreStudioDocuments() {
  const panels = ["studioDocumentMode", "studioPdfMode"].map(id => document.getElementById(id));
  panels.forEach(panel => { panel.inert = true; });
  try {
    const saved = await window.PXBuddyLocalData?.get("studio.documents");
    if (Array.isArray(saved)) {
      const byId = new Map(studioDocuments.map(doc => [doc.id,doc]));
      for (const doc of saved) {
        if (!doc || typeof doc.id !== "string" || typeof doc.title !== "string" ||
            typeof doc.html !== "string" || doc.html.length > STUDIO_MAX_DOCUMENT_CHARS) continue;
        const updatedAt = Number(doc.updatedAt) || 0;
        if ((byId.get(doc.id)?.updatedAt ?? -1) < updatedAt)
          byId.set(doc.id, {...doc, updatedAt, html:sanitizeStudioHtml(doc.html)});
      }
      studioDocuments = [...byId.values()].sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,STUDIO_MAX_DOCUMENTS);
    }
  } catch (error) {
    console.warn("Could not read Studio drafts. Using local backups.", error);
  } finally {
    panels.forEach(panel => { panel.inert = false; });
  }
  if (studioDocuments.length) openStudioDocument(studioDocuments[0].id);
  else { renderStudioDocumentLists(); updateStudioCounts(); }
}

function studioSetStatus(message) {
  const status = document.getElementById("studioDocumentStatus");
  if (status) status.textContent = message;
}

function studioCurrentDocument() {
  return studioDocuments.find((doc) => doc.id === studioActiveDocumentId) || null;
}

function saveStudioDocument(showMessage = true) {
  clearTimeout(studioAutosaveTimer);
  studioAutosaveTimer = 0;
  const editor = document.getElementById("studioDocumentEditor");
  const titleInput = document.getElementById("studioDocumentTitle");
  if (!editor || !titleInput) return;
  const title = titleInput.value.trim().slice(0, 100) || "Untitled document";
  titleInput.value = title;
  const body = sanitizeStudioHtml(editor.innerHTML);
  if (body.length > STUDIO_MAX_DOCUMENT_CHARS) { studioSetStatus("Document is too large to save locally"); return; }
  const existingIndex = studioDocuments.findIndex((doc) => doc.id === studioActiveDocumentId);
  const doc = { id: studioActiveDocumentId || (crypto.randomUUID?.() || "doc-" + Date.now()), title, html: body, updatedAt: Date.now() };
  studioActiveDocumentId = doc.id;
  if (existingIndex >= 0) studioDocuments.splice(existingIndex, 1);
  studioDocuments.unshift(doc);
  studioDocuments = studioDocuments.slice(0, STUDIO_MAX_DOCUMENTS);
  const saved = persistStudioDocuments();
  renderStudioDocumentLists();
  studioSetStatus(saved ? "Saved on this device" : "Could not save draft");
  updateStudioCounts();
  updateStudioPdfPreview();
  if (showMessage && saved) showToast("Studio draft saved on this device");
}

function openStudioDocument(id) {
  const doc = studioDocuments.find((entry) => entry.id === id);
  if (!doc) return;
  if (studioActiveDocumentId && studioActiveDocumentId !== id) saveStudioDocument(false);
  clearTimeout(studioAutosaveTimer);
  studioActiveDocumentId = doc.id;
  document.getElementById("studioDocumentTitle").value = doc.title;
  document.getElementById("studioDocumentEditor").innerHTML = sanitizeStudioHtml(doc.html);
  document.getElementById("studioDocumentPicker").value = doc.id;
  studioSetStatus("Opened local draft");
  updateStudioCounts();
  updateStudioPdfPreview();
  renderStudioDocumentLists();
}

function studioCreateDocument(title = "Untitled document", html = "<p><br></p>") {
  const doc = { id: crypto.randomUUID?.() || "doc-" + Date.now(), title, html: sanitizeStudioHtml(html), updatedAt: Date.now() };
  studioActiveDocumentId = doc.id;
  document.getElementById("studioDocumentTitle").value = title;
  document.getElementById("studioDocumentEditor").innerHTML = doc.html || "<p><br></p>";
  studioDocuments.unshift(doc);
  studioDocuments = studioDocuments.slice(0, STUDIO_MAX_DOCUMENTS);
  persistStudioDocuments();
  renderStudioDocumentLists();
  updateStudioCounts();
  studioSetStatus("New local draft");
  updateStudioPdfPreview();
  document.getElementById("studioDocumentTitle").focus();
}

function studioHtmlToMarkdown(html) {
  const parsed = new DOMParser().parseFromString(sanitizeStudioHtml(html), "text/html");
  const inline = (node) => Array.from(node.childNodes).map((child) => {
    if (child.nodeType === Node.TEXT_NODE) return child.nodeValue || "";
    if (child.nodeType !== Node.ELEMENT_NODE) return "";
    const body = inline(child);
    switch (child.tagName) {
      case "STRONG": case "B": return "**" + body + "**";
      case "EM": case "I": return "*" + body + "*";
      case "CODE": return "`" + body + "`";
      case "A": return "[" + body + "](" + (child.getAttribute("href") || "") + ")";
      case "BR": return "\n";
      default: return body;
    }
  }).join("");
  const block = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue.trim();
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const body = inline(node).trim();
    if (node.tagName === "H1") return "# " + body;
    if (node.tagName === "H2") return "## " + body;
    if (node.tagName === "H3") return "### " + body;
    if (node.tagName === "BLOCKQUOTE") return body.split("\n").map((line) => "> " + line).join("\n");
    if (node.tagName === "UL" || node.tagName === "OL") return Array.from(node.children).map((child, index) => (node.tagName === "UL" ? "- " : (index + 1) + ". ") + inline(child).trim()).join("\n");
    return body;
  };
  return Array.from(parsed.body.children).map(block).filter(Boolean).join("\n\n");
}

function studioFileStem() {
  return (document.getElementById("studioDocumentTitle").value.trim() || "px-buddy-document").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").replace(/\s+/g, "-").slice(0, 80) || "px-buddy-document";
}

async function makeStudioPdf() {
  const { PDFDocument, StandardFonts, rgb } = pdfLibrary();
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const title = document.getElementById("studioDocumentTitle").value.trim() || "Untitled document";
  const editor = document.getElementById("studioDocumentEditor");
  const blocks = Array.from(editor.children).map((node) => ({ text: (node.innerText || node.textContent || "").replace(/\s+$/g, ""), heading: /^H[1-3]$/.test(node.tagName), size: node.tagName === "H1" ? 19 : node.tagName === "H2" ? 15 : node.tagName === "H3" ? 12 : 10 }));
  const pageChoice = document.getElementById("studioPdfPageSize")?.value || "letter";
  const pageDimensions = pageChoice === "a4" ? [595.28, 841.89] : pageChoice === "a5" ? [419.53, 595.28] : [612, 792];
  const landscape = document.getElementById("studioPdfOrientation")?.value === "landscape";
  const pageSize = landscape ? [pageDimensions[1], pageDimensions[0]] : pageDimensions;
  const marginChoice = document.getElementById("studioPdfMargins")?.value || "normal";
  const margin = marginChoice === "narrow" ? 30 : marginChoice === "wide" ? 72 : 48;
  const maxWidth = pageSize[0] - margin * 2;
  let page = pdf.addPage(pageSize);
  let y = pageSize[1] - margin;
  const ensurePage = (height) => { if (y < margin + height) { page = pdf.addPage(pageSize); y = pageSize[1] - margin; } };
  const drawWrapped = (line, size, font, indent = 0) => {
    const safe = String(line).replace(/[^\x09\x0A\x0D\x20-\xFF]/g, "?");
    const words = safe.split(/\s+/); let current = "";
    words.forEach((word) => {
      const candidate = current ? current + " " + word : word;
      if (current && font.widthOfTextAtSize(candidate, size) > maxWidth - indent) { ensurePage(size + 6); page.drawText(current, { x: margin + indent, y, size, font, color: rgb(.12, .14, .19) }); y -= size + 5; current = word; }
      else current = candidate;
    });
    if (current) { ensurePage(size + 6); page.drawText(current, { x: margin + indent, y, size, font, color: rgb(.12, .14, .19) }); y -= size + 5; }
  };
  drawWrapped(title, 22, bold); y -= 12;
  (blocks.length ? blocks : [{ text: studioEditorText(), heading: false, size: 10 }]).forEach((block) => {
    if (!block.text) { y -= 8; return; }
    drawWrapped(block.text, block.size, block.heading ? bold : regular);
    y -= block.heading ? 6 : 4;
  });
  return new Blob([await pdf.save()], { type: "application/pdf" });
}

function studioXmlEscape(value) { return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;"); }

async function makeStudioDocx() {
  if (!window.JSZip) throw new Error("The included local DOCX package tool did not load. Restart PX Buddy and check node_modules.");
  const zip = new window.JSZip();
  const title = document.getElementById("studioDocumentTitle").value.trim() || "Untitled document";
  const editor = document.getElementById("studioDocumentEditor");
  const blocks = Array.from(editor.children).map((node) => ({ tag: node.tagName, text: node.innerText || node.textContent || "" }));
  const paragraphs = blocks.map(({ tag, text }) => {
    const style = tag === "H1" ? '<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' : tag === "H2" ? '<w:pPr><w:pStyle w:val="Heading2"/></w:pPr>' : "";
    const runs = String(text).split("\n").map((line, index) => (index ? "<w:r><w:br/></w:r>" : "") + '<w:r><w:t xml:space="preserve">' + studioXmlEscape(line) + "</w:t></w:r>").join("");
    return "<w:p>" + style + runs + "</w:p>";
  }).join("");
  zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  zip.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file("word/_rels/document.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  zip.file("word/styles.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style></w:styles>');
  zip.file("word/document.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>' + studioXmlEscape(title) + "</w:t></w:r></w:p>" + paragraphs + '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>');
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", compression: "DEFLATE", compressionOptions: { level: 5 } });
}

async function exportStudioDocument() {
  const format = document.getElementById("studioExportFormat").value;
  const title = document.getElementById("studioDocumentTitle").value.trim() || "Untitled document";
  const text = studioEditorText();
  let blob, extension;
  if (format === "pdf") { blob = await makeStudioPdf(); extension = "pdf"; }
  else if (format === "docx") { blob = await makeStudioDocx(); extension = "docx"; }
  else if (format === "md") { blob = new Blob([studioHtmlToMarkdown(document.getElementById("studioDocumentEditor").innerHTML)], { type: "text/markdown;charset=utf-8" }); extension = "md"; }
  else if (format === "html") {
    const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + studioEscapeHtml(title) + "</title></head><body><h1>" + studioEscapeHtml(title) + "</h1>" + sanitizeStudioHtml(document.getElementById("studioDocumentEditor").innerHTML) + "</body></html>";
    blob = new Blob([html], { type: "text/html;charset=utf-8" }); extension = "html";
  } else { blob = new Blob([text], { type: "text/plain;charset=utf-8" }); extension = "txt"; }
  await saveBlobFile(studioFileStem() + "." + extension, blob);
  studioSetStatus("Exported " + extension.toUpperCase());
}

async function importStudioFile(file) {
  if (!file) return;
  if (file.size > 20 * 1024 * 1024) throw new Error("Studio imports are limited to 20 MB.");
  const lowerName = file.name.toLocaleLowerCase();
  let html = "", title = file.name.replace(/\.[^.]+$/, "") || "Imported document";
  if (lowerName.endsWith(".docx")) {
    if (!window.JSZip) throw new Error("The included local DOCX package tool did not load.");
    const zip = await window.JSZip.loadAsync(file);
    const entry = zip.file("word/document.xml");
    if (!entry) throw new Error("That DOCX file has no main document content.");
    const documentXml = await entry.async("string");
    if (documentXml.length > 2 * 1024 * 1024) throw new Error("That DOCX document is too large to import into Studio.");
    const xml = new DOMParser().parseFromString(documentXml, "application/xml");
    if (xml.querySelector("parsererror")) throw new Error("That DOCX document could not be read.");
    const paragraphs = Array.from(xml.getElementsByTagNameNS("*", "p")).map((paragraph) => {
      const style = paragraph.getElementsByTagNameNS("*", "pStyle")[0]?.getAttribute("val") || "";
      const parts = Array.from(paragraph.getElementsByTagNameNS("*", "t")).map((node) => node.textContent || "");
      const text = parts.join("");
      const tag = /^Heading1$/i.test(style) ? "h1" : /^Heading2$/i.test(style) ? "h2" : "p";
      return "<" + tag + ">" + studioEscapeHtml(text) + "</" + tag + ">";
    });
    html = paragraphs.join("");
  } else {
    const content = await file.text();
    if (/\.(html?|xhtml)$/i.test(lowerName)) {
      const parsed = new DOMParser().parseFromString(content, "text/html");
      title = (parsed.title || title).trim();
      html = sanitizeStudioHtml(parsed.body.innerHTML);
    } else if (/\.(md|markdown)$/i.test(lowerName)) html = studioMarkdownToHtml(content);
    else html = "<p>" + studioEscapeHtml(content.replace(/\r/g, "")).replace(/\n/g, "<br>") + "</p>";
  }
  if (html.length > STUDIO_MAX_DOCUMENT_CHARS) throw new Error("That document is too large for the local Studio editor.");
  studioCreateDocument(title.slice(0, 100), html || "<p><br></p>");
  saveStudioDocument(false);
  studioSetStatus("Imported locally from " + file.name);
}

function renderStudioToolPicker() {
  const picker = document.getElementById("studioToolPicker");
  const category = document.getElementById("studioToolCategory");
  const count = document.getElementById("studioToolCount");
  if (!picker || !category) return;
  const tools = alphabeticalTools;
  if (count) count.textContent = tools.length + " local tools";
  const currentCategory = category.value;
  category.replaceChildren(new Option("All categories", ""));
  alphabeticalCategories.forEach(name => category.add(new Option(name, name)));
  if (Array.from(category.options).some((option) => option.value === currentCategory)) category.value = currentCategory;
  const query = document.getElementById("studioToolSearch").value.trim().toLocaleLowerCase();
  const filter = category.value;
  const matching = tools.filter(([id, tool]) => (!filter || tool.category === filter) && (!query || (id + " " + tool.label + " " + tool.description + " " + tool.category + " " + (tool.keywords || "")).toLocaleLowerCase().includes(query)));
  picker.replaceChildren();
  matching.forEach(([id, tool]) => {
    const option = new Option(tool.label + " · " + tool.category, id);
    option.title = tool.description;
    picker.add(option);
  });
  const chosen = matching.some(([id]) => id === picker.dataset.selectedTool) ? picker.dataset.selectedTool : matching[0]?.[0] || "";
  picker.value = chosen;
  if (chosen) picker.dataset.selectedTool = chosen;
  updateStudioToolDescription();
}

function updateStudioToolDescription() {
  const tool = TOOL_REGISTRY[document.getElementById("studioToolPicker")?.value];
  const description = document.getElementById("studioToolDescription");
  if (description) description.textContent = tool ? tool.description + (tool.requiresFile ? " Attach the required local file(s) before running." : "") : "No local tools match your search.";
  const run = document.getElementById("studioRunTool");
  if (run) run.disabled = !tool;
}

function renderStudioToolFiles() {
  const list = document.getElementById("studioToolFileList");
  if (!list) return;
  list.replaceChildren(); list.hidden = studioToolFiles.length === 0;
  studioToolFiles.forEach((file, index) => {
    const item = document.createElement("span"); item.textContent = "▤ " + file.name + " · " + formatBytes(file.size);
    const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "×"; remove.setAttribute("aria-label", "Remove " + file.name);
    remove.addEventListener("click", () => { studioToolFiles.splice(index, 1); renderStudioToolFiles(); });
    item.appendChild(remove); list.appendChild(item);
  });
}

async function runStudioTool() {
  const id = document.getElementById("studioToolPicker").value;
  const tool = TOOL_REGISTRY[id];
  if (!tool || typeof tool.run !== "function") return;
  const input = document.getElementById("studioToolInput").value;
  const resultView = document.getElementById("studioToolResult");
  if (tool.requiresFile && !studioToolFiles.length) { resultView.hidden = false; resultView.textContent = "Attach a local file for this tool first."; return; }
  if (tool.inputRequired !== false && !tool.requiresFile && !input.trim() && !studioToolFiles.length) { resultView.hidden = false; resultView.textContent = "Enter input, use the document text, or attach a file."; return; }
  const run = document.getElementById("studioRunTool"); run.disabled = true;
  resultView.hidden = false; resultView.textContent = "Working locally…";
  try {
    let text = input;
    if (!text.trim() && studioToolFiles.length && studioToolFiles.every((file) => /\.(txt|md|json|csv|tsv|srt|vtt|html|css|js|xml|ya?ml|log)$/i.test(file.name))) text = (await getInputText("", studioToolFiles)).text;
    const result = await tool.run(text, { files: studioToolFiles, interactive:true });
    studioLastToolOutput = typeof result?.output === "string" ? result.output : typeof result?.fileText === "string" ? result.fileText : "";
    resultView.replaceChildren();
    const message = document.createElement("p"); message.className = "studio-tool-result-message"; message.textContent = result?.message || "Tool complete."; resultView.appendChild(message);
    if (typeof result?.output === "string") { const output = document.createElement("pre"); output.textContent = result.output; resultView.appendChild(output); }
    if (typeof result?.fileText === "string") {
      const saveText = document.createElement("button"); saveText.type = "button"; saveText.className = "studio-action-button"; saveText.textContent = "Save " + (result.fileName || "result.txt");
      saveText.addEventListener("click", () => saveTextFile(result.fileName || "result.txt", result.fileText)); resultView.appendChild(saveText);
    }
    if (result?.fileBlob instanceof Blob) {
      const saveFile = document.createElement("button"); saveFile.type = "button"; saveFile.className = "studio-action-button"; saveFile.textContent = "Save " + (result.fileName || "result file");
      saveFile.addEventListener("click", () => saveBlobFile(result.fileName || "result.bin", result.fileBlob)); resultView.appendChild(saveFile);
    }
    if (studioLastToolOutput) {
      const insert = document.createElement("button"); insert.type = "button"; insert.className = "studio-action-button"; insert.textContent = "Insert result in document";
      insert.addEventListener("click", () => {
        const paragraph = document.createElement("pre"); paragraph.textContent = studioLastToolOutput;
        document.getElementById("studioDocumentEditor").appendChild(paragraph); updateStudioCounts(); scheduleStudioAutosave(); showToast("Tool result added to the document");
      }); resultView.appendChild(insert);
    }
  } catch (error) { resultView.textContent = error instanceof Error ? error.message : "That local tool could not complete the request."; }
  finally { run.disabled = false; }
}

function scheduleStudioAutosave() {
  updateStudioCounts(); studioSetStatus("Unsaved changes");
  updateStudioPdfPreview();
  clearTimeout(studioAutosaveTimer);
  studioAutosaveTimer = setTimeout(() => saveStudioDocument(false), 650);
}

function switchStudioMode(mode) {
  if (!["image", "document", "pdf", "audio"].includes(mode)) return;
  studioCurrentMode = mode;
  document.getElementById("documentStudioView").dataset.workspace = mode;
  document.querySelectorAll("[data-studio-mode]").forEach((button) => {
    const selected = button.dataset.studioMode === mode;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-selected", String(selected));
  });
  document.getElementById("studioImageMode").hidden = mode !== "image";
  document.getElementById("studioDocumentMode").hidden = mode !== "document";
  document.getElementById("studioPdfMode").hidden = mode !== "pdf";
  document.getElementById("studioAudioMode").hidden = mode !== "audio";
  studioAudioWorkspace?.setActive(mode === "audio" && !document.getElementById("documentStudioView").hidden);
  studioImageWorkspace?.setActive(mode === "image" && !document.getElementById("documentStudioView").hidden);
  try { localStorage.setItem("pxbuddy.studio.last-mode", mode); } catch (_error) {}
  if (mode === "pdf") updateStudioPdfPreview();
}

function getStudioPdfPageDimensions() {
  const choice = document.getElementById("studioPdfPageSize")?.value || "letter";
  const dimensions = choice === "a4" ? [595.28, 841.89] : choice === "a5" ? [419.53, 595.28] : [612, 792];
  return document.getElementById("studioPdfOrientation")?.value === "landscape" ? [dimensions[1], dimensions[0]] : dimensions;
}

function updateStudioPdfPreview() {
  const title = document.getElementById("studioPdfPreviewTitle");
  const text = document.getElementById("studioPdfPreviewText");
  const page = document.querySelector(".studio-pdf-preview");
  if (!title || !text || !page) return;
  title.textContent = document.getElementById("studioDocumentTitle")?.value.trim() || "Untitled document";
  text.textContent = studioEditorText().slice(0, 3600) || "Your document text will appear here.";
  const [width, height] = getStudioPdfPageDimensions();
  page.style.aspectRatio = width + " / " + height;
  page.dataset.orientation = width > height ? "landscape" : "portrait";
}

function initializeStudioWorkspaces() {
  studioAudioWorkspace = window.PXAudioStudio.init(document.getElementById("studioAudioMode"), saveBlobFile);
  studioImageWorkspace = window.PXImageStudio.init(document.getElementById("studioImageMode"), saveBlobFile);
  document.querySelectorAll("[data-studio-mode]").forEach((button) => button.addEventListener("click", () => switchStudioMode(button.dataset.studioMode)));
  let initialMode = "document";
  try { const saved = localStorage.getItem("pxbuddy.studio.last-mode"); if (["image", "document", "pdf", "audio"].includes(saved)) initialMode = saved; } catch (_error) {}
  switchStudioMode(initialMode);
  ["studioPdfPageSize", "studioPdfOrientation", "studioPdfMargins"].forEach((id) => document.getElementById(id).addEventListener("change", updateStudioPdfPreview));
  document.getElementById("studioPdfEditDocument").addEventListener("click", () => { switchStudioMode("document"); document.getElementById("studioDocumentEditor").focus(); });
  document.getElementById("studioPdfExport").addEventListener("click", () => { document.getElementById("studioExportFormat").value = "pdf"; exportStudioDocument().catch((error) => showToast(error instanceof Error ? error.message : "The PDF could not be exported.")); });
  updateStudioPdfPreview();
}

function initializeDocumentStudio() {
  if (!document.getElementById("studioDocumentEditor")) return;
  const editor = document.getElementById("studioDocumentEditor");
  document.getElementById("studioNewDocument").addEventListener("click", () => {
    if (studioAutosaveTimer) saveStudioDocument(false);
    studioCreateDocument();
  });
  document.getElementById("studioOpenDocument").addEventListener("click", () => document.getElementById("studioOpenInput").click());
  document.getElementById("studioOpenInput").addEventListener("change", async (event) => {
    try { await importStudioFile(event.target.files?.[0]); }
    catch (error) { showToast(error instanceof Error ? error.message : "That document could not be opened."); }
    finally { event.target.value = ""; }
  });
  document.getElementById("studioSaveDocument").addEventListener("click", () => saveStudioDocument(true));
  document.getElementById("studioExportDocument").addEventListener("click", () => exportStudioDocument().catch((error) => showToast(error instanceof Error ? error.message : "The document could not be exported.")));
  document.getElementById("studioDocumentPicker").addEventListener("change", (event) => openStudioDocument(event.target.value));
  document.getElementById("studioDocumentTitle").addEventListener("input", scheduleStudioAutosave);
  editor.addEventListener("input", scheduleStudioAutosave);
  editor.addEventListener("paste", (event) => {
    event.preventDefault();
    const text = event.clipboardData?.getData("text/plain") || "";
    document.execCommand("insertText", false, text);
  });
  editor.addEventListener("drop", (event) => {
    event.preventDefault();
    if (event.dataTransfer?.files?.length) { showToast("Use Open or Attach files to add documents to Studio"); return; }
    const text = event.dataTransfer?.getData("text/plain") || "";
    if (text) document.execCommand("insertText", false, text);
  });
  document.querySelectorAll("[data-studio-command]").forEach((button) => button.addEventListener("mousedown", (event) => event.preventDefault()));
  document.querySelectorAll("[data-studio-command]").forEach((button) => button.addEventListener("click", () => {
    const command = button.dataset.studioCommand;
    document.execCommand(command, false, button.dataset.studioValue || null);
    editor.focus(); scheduleStudioAutosave();
  }));
  document.querySelectorAll("[data-studio-block]").forEach((button) => button.addEventListener("mousedown", (event) => event.preventDefault()));
  document.querySelectorAll("[data-studio-block]").forEach((button) => button.addEventListener("click", () => {
    document.execCommand("formatBlock", false, button.dataset.studioBlock); editor.focus(); scheduleStudioAutosave();
  }));
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === "s" && !document.getElementById("documentStudioView").hidden && ["document", "pdf"].includes(studioCurrentMode)) { event.preventDefault(); saveStudioDocument(true); }
  });
  document.getElementById("studioUseDocumentText").addEventListener("click", () => { document.getElementById("studioToolInput").value = studioEditorText(); document.getElementById("studioToolInput").focus(); });
  document.getElementById("studioAttachToolFiles").addEventListener("click", () => document.getElementById("studioToolFiles").click());
  document.getElementById("studioToolFiles").addEventListener("change", (event) => { studioToolFiles.push(...Array.from(event.target.files || [])); renderStudioToolFiles(); event.target.value = ""; });
  document.getElementById("studioToolSearch").addEventListener("input", renderStudioToolPicker);
  document.getElementById("studioToolCategory").addEventListener("change", renderStudioToolPicker);
  document.getElementById("studioToolPicker").addEventListener("change", (event) => { event.target.dataset.selectedTool = event.target.value; updateStudioToolDescription(); });
  document.getElementById("studioRunTool").addEventListener("click", runStudioTool);
  void restoreStudioDocuments();
  window.addEventListener("pagehide", () => {
    if (!studioAutosaveTimer) return;
    saveStudioDocument(false);
    // A closing tab may not finish the asynchronous write.
    try { localStorage.setItem(STUDIO_DOCUMENTS_KEY, JSON.stringify(studioDocuments)); } catch {}
  });
  renderStudioToolPicker();
  initializeStudioWorkspaces();
}

function switchView(viewId) {
  if (viewId !== "gamesView" && !gamePlay.hidden) leaveArcadeGame(false);
  elements.screens.forEach((screen) => {
    const active = screen.id === viewId;
    screen.hidden = !active;
    screen.classList.toggle("active", active);
  });
  elements.tabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.view === viewId));
  studioAudioWorkspace?.setActive(viewId === "documentStudioView" && studioCurrentMode === "audio");
  studioImageWorkspace?.setActive(viewId === "documentStudioView" && studioCurrentMode === "image");
  if (viewId === "toolsView") renderNativeToolLibrary();
  if (viewId === "documentStudioView") { renderStudioDocumentLists(); renderStudioToolPicker(); }
}

const SUPPORT_LINKS_STORAGE_KEY = "pxbuddy.supportLinks.v1";
const DEFAULT_SUPPORT_URL = "https://ko-fi.com/egovirtuoso";
function cleanSupportUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch (_error) { return null; }
}
function loadSupportLinks() {
  try {
    const saved = JSON.parse(localStorage.getItem(SUPPORT_LINKS_STORAGE_KEY) || "{}");
    return { tipPage: cleanSupportUrl(saved.tipPage) || DEFAULT_SUPPORT_URL };
  } catch (_error) { return { tipPage: DEFAULT_SUPPORT_URL }; }
}
let supportLinks = loadSupportLinks();
function updateSupportPage() {
  if (!elements.supportPageUrl) return;
  elements.supportPageUrl.value = supportLinks.tipPage;
  elements.openSupportPage.disabled = !supportLinks.tipPage;
  elements.openSupportPage.textContent = supportLinks.tipPage ? "Open support page ↗" : "Set up a support link";
  elements.supportPageNote.textContent = supportLinks.tipPage ? "Your support page will open in your browser." : "Add your public tip-page URL in Settings to activate this button.";
}
function saveSupportLinks() {
  const tipPage = cleanSupportUrl(elements.supportPageUrl.value);
  if (tipPage === null) {
    elements.supportLinksStatus.textContent = "Enter a valid HTTPS link, or leave the field blank.";
    elements.supportLinksStatus.dataset.state = "error";
    return;
  }
  supportLinks = { tipPage };
  try { localStorage.setItem(SUPPORT_LINKS_STORAGE_KEY, JSON.stringify(supportLinks)); }
  catch (_error) { elements.supportLinksStatus.textContent = "Could not save links in this browser profile."; return; }
  elements.supportLinksStatus.textContent = "Links saved on this device.";
  elements.supportLinksStatus.dataset.state = "success";
  updateSupportPage();
}
async function openCreatorLink(url) {
  if (!url) return;
  try {
    if (window.companionHost?.openExternal) await window.companionHost.openExternal(url);
    else window.open(url, "_blank", "noopener,noreferrer");
  } catch (_error) { showToast("Could not open that link. Check it in Settings."); }
}

let selectedNativeToolId = null;
let selectedNativeToolCategory = "overview";
const TOOL_FAVORITES_STORAGE_KEY = "px-buddy-native-tool-favorites-v1";
function loadToolFavorites() {
  try {
    const saved = JSON.parse(localStorage.getItem(TOOL_FAVORITES_STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string" && TOOL_REGISTRY[id]) : [];
  } catch (_error) { return []; }
}
let favoriteToolIds = new Set(loadToolFavorites());
function toggleToolFavorite(toolId) {
  if (favoriteToolIds.has(toolId)) favoriteToolIds.delete(toolId);
  else favoriteToolIds.add(toolId);
  try { localStorage.setItem(TOOL_FAVORITES_STORAGE_KEY, JSON.stringify(Array.from(favoriteToolIds))); } catch (_error) {}
  renderNativeToolLibrary();
  renderChatToolCategories();
}

function nativeToolCatalog() {
  const tools = alphabeticalTools;
  const counts = new Map();
  for (const [, tool] of tools) counts.set(tool.category, (counts.get(tool.category) || 0) + 1);
  const categories = alphabeticalCategories;
  return {
    tools,
    categories,
    tiles: [
      { id: "all", label: "All tools", count: tools.length },
      { id: "favorites", label: "Favorites", count: tools.filter(([id]) => favoriteToolIds.has(id)).length },
      ...categories.map((category) => ({ id: category, label: category, count: counts.get(category) }))
    ]
  };
}

function makeToolCategoryTile(item, onSelect) {
  const tile = document.createElement("button");
  tile.type = "button";
  tile.className = "tool-category-tile";
  const icon = document.createElement("span");
  icon.className = "tool-category-icon";
  icon.dataset.category = item.id.toLocaleLowerCase();
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = TOOL_CATEGORY_ICONS[item.id] || "•";
  const copy = document.createElement("span");
  copy.className = "tool-category-tile-copy";
  const label = document.createElement("span");
  label.className = "tool-category-tile-name";
  label.textContent = item.label;
  const count = document.createElement("span");
  count.className = "tool-category-tile-count";
  count.textContent = item.count + " tool" + (item.count === 1 ? "" : "s");
  copy.append(label, count);
  tile.append(icon, copy);
  tile.addEventListener("click", () => onSelect(item.id));
  return tile;
}

function openToolCategoryFromChat(category) {
  selectedNativeToolCategory = category;
  elements.toolSearch.value = "";
  switchView("toolsView");
  const heading = elements.toolLibraryHeading;
  if (category !== "overview" && heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  document.getElementById("toolsView").closest("main").scrollTop = 0;
}

function renderChatToolCategories() {
  const { tools, tiles } = nativeToolCatalog();
  elements.chatToolCount.textContent = tools.length + " total";
  elements.chatToolCategories.replaceChildren(...tiles.map((item) =>
    makeToolCategoryTile(item, openToolCategoryFromChat)));
}

function renderNativeToolLibrary() {
  if (!elements.toolLibraryList || !elements.toolCategoryTiles) return;
  const { tools, categories, tiles } = nativeToolCatalog();
  const toolCountNote = document.getElementById("nativeToolsNote");
  if (toolCountNote) toolCountNote.textContent = tools.length + " runnable local tools across " + categories.length + " categories. Inputs stay on this device.";
  const search = elements.toolSearch.value.trim().toLocaleLowerCase();
  const overview = selectedNativeToolCategory === "overview" && !search;
  const searchOverview = selectedNativeToolCategory === "overview" && Boolean(search);
  elements.toolCategoryTiles.hidden = !overview;
  elements.toolCategoryBack.hidden = overview;
  elements.toolLibraryList.hidden = overview;
  elements.nativeToolsLayout.classList.toggle("category-overview", overview);
  elements.toolCategoryTiles.replaceChildren();
  if (overview) {
    elements.toolCategoryTiles.append(...tiles.map((item) => makeToolCategoryTile(item, (id) => {
      selectedNativeToolCategory = id;
      renderNativeToolLibrary();
    })));
  }
  const matches = tools.filter(([id, tool]) => {
    const inCategory = searchOverview || selectedNativeToolCategory === "all"
      ? true
      : selectedNativeToolCategory === "favorites"
        ? favoriteToolIds.has(id)
        : tool.category === selectedNativeToolCategory;
    return inCategory && (!search || (id + " " + tool.keywords + " " + tool.category + " " + tool.label).toLocaleLowerCase().includes(search));
  });
  if (elements.toolLibraryHeading) {
    const heading = overview ? "Choose a category" : searchOverview ? "Search results" : selectedNativeToolCategory === "all" ? "All tools" : selectedNativeToolCategory === "favorites" ? "Favorites" : selectedNativeToolCategory;
    elements.toolLibraryHeading.textContent = heading + " · " + matches.length + (matches.length === 1 ? " tool" : " tools");
  }
  elements.toolLibraryList.replaceChildren();
  if (overview) return;
  if (!matches.length) {
    const empty = document.createElement("p");
    empty.className = "native-tools-empty";
    empty.textContent = "No installed local tools match that search.";
    elements.toolLibraryList.appendChild(empty);
    return;
  }
  matches.forEach(([id, tool]) => {
    const card = document.createElement("article");
    card.className = "native-tool-card" + (id === selectedNativeToolId ? " selected" : "");
    const header = document.createElement("div");
    header.className = "native-tool-card-header";
    const categoryIcon = document.createElement("span");
    categoryIcon.className = "native-tool-card-icon";
    categoryIcon.dataset.category = tool.category.toLocaleLowerCase();
    categoryIcon.textContent = TOOL_CATEGORY_ICONS[tool.category] || "•";
    categoryIcon.setAttribute("aria-hidden", "true");
    const category = document.createElement("span");
    category.className = "native-tool-category";
    category.textContent = tool.category;
    const favorite = document.createElement("button");
    favorite.type = "button";
    favorite.className = "tool-favorite-button" + (favoriteToolIds.has(id) ? " is-favorite" : "");
    favorite.setAttribute("aria-label", (favoriteToolIds.has(id) ? "Remove " : "Add ") + tool.label + (favoriteToolIds.has(id) ? " from favorites" : " to favorites"));
    favorite.setAttribute("aria-pressed", String(favoriteToolIds.has(id)));
    favorite.textContent = favoriteToolIds.has(id) ? "★" : "☆";
    favorite.addEventListener("click", () => toggleToolFavorite(id));
    header.append(categoryIcon, category, favorite);
    const open = document.createElement("button");
    open.type = "button";
    open.className = "native-tool-card-open";
    open.setAttribute("aria-pressed", String(id === selectedNativeToolId));
    const title = document.createElement("strong");
    title.textContent = tool.label;
    const description = document.createElement("span");
    description.className = "native-tool-card-description";
    description.textContent = tool.description;
    open.append(title, description);
    open.addEventListener("click", () => selectNativeTool(id));
    card.append(header, open);
    elements.toolLibraryList.appendChild(card);
  });
}

elements.toolCategoryBack.addEventListener("click", () => {
  selectedNativeToolCategory = "overview";
  elements.toolSearch.value = "";
  renderNativeToolLibrary();
});

function selectNativeTool(toolId) {
  const tool = TOOL_REGISTRY[toolId];
  if (!tool) return;
  selectedNativeToolId = toolId;
  elements.toolRunnerCategory.textContent = tool.category.toLocaleUpperCase() + " · LOCAL TOOL";
  elements.toolRunnerTitle.textContent = tool.label;
  elements.toolRunnerDescription.textContent = tool.description;
  elements.toolRunnerInput.disabled = tool.inputRequired === false;
  elements.toolRunnerInput.placeholder = tool.placeholder || (tool.inputRequired === false ? "This tool generates its result without input." : "Paste text, data, or a value for this tool…");
  elements.runNativeTool.disabled = false;
  elements.runNativeTool.textContent = tool.buttonLabel || (tool.inputRequired === false ? "Generate" : "Run tool");
  elements.toolRunnerResult.hidden = true;
  renderNativeToolLibrary();
}

async function runSelectedNativeTool() {
  const tool = TOOL_REGISTRY[selectedNativeToolId];
  if (!tool) return;
  let text = elements.toolRunnerInput.value;
  if (!tool.acceptsFiles) {
    try {
      if (!text.trim() && attachedFiles.length) text = (await getInputText("", attachedFiles)).text;
    } catch (error) {
      elements.toolRunnerResult.hidden = false;
      elements.toolRunnerResult.textContent = error instanceof Error ? error.message : "That file could not be read locally.";
      return;
    }
  }
  if (tool.requiresFile && !attachedFiles.length) {
    showToast("Attach a local file for “" + tool.label + "”.");
    return;
  }
  if (tool.inputRequired !== false && !tool.requiresFile && !text.trim() && !(tool.acceptsFiles && attachedFiles.length)) {
    showToast("Enter text or data for “" + tool.label + "”.");
    elements.toolRunnerInput.focus();
    return;
  }
  elements.runNativeTool.disabled = true;
  elements.toolRunnerResult.hidden = false;
  elements.toolRunnerResult.textContent = "Working locally…";
  try {
    const result = await tool.run(text, { files: attachedFiles, interactive:true });
    elements.toolRunnerResult.replaceChildren();
    const message = document.createElement("p");
    message.className = "native-tool-result-message";
    message.textContent = result.message || "Done.";
    elements.toolRunnerResult.appendChild(message);
    if (typeof result.output === "string") {
      const output = document.createElement("pre");
      output.textContent = result.output;
      elements.toolRunnerResult.appendChild(output);
    }
    if (typeof result.fileText === "string") {
      const save = document.createElement("button");
      save.type = "button";
      save.className = "mini-tool-button";
      save.textContent = "Save " + (result.fileName || "result.txt");
      save.addEventListener("click", () => saveTextFile(result.fileName || "result.txt", result.fileText));
      elements.toolRunnerResult.appendChild(save);
    }
    if (result.fileBlob instanceof Blob) {
      const save = document.createElement("button");
      save.type = "button";
      save.className = "mini-tool-button";
      save.textContent = "Save " + (result.fileName || "result");
      save.addEventListener("click", () => saveBlobFile(result.fileName || "result.bin", result.fileBlob));
      elements.toolRunnerResult.appendChild(save);
    }
  } catch (error) {
    elements.toolRunnerResult.textContent = error instanceof Error ? error.message : "That tool could not complete the request.";
  } finally {
    elements.runNativeTool.disabled = false;
  }
}

const chatPreviewUrls = new Set();
const pendingPreviewUrls = new Set();
const chatImageDialog = document.getElementById("chatImageDialog");
const chatImageName = document.getElementById("chatImageName");
const chatImageFull = document.getElementById("chatImageFull");
const chatImageFilename = /\.(?:png|jpe?g|webp|gif|bmp|avif|ico|svg)$/i;

function releaseImagePreviews(urls) {
  for (const url of urls) URL.revokeObjectURL(url);
  urls.clear();
}

function makeChatImagePreview(blob, name, urls, compact = false) {
  if (!(blob instanceof Blob) || !blob.size || !(/^image\//i.test(blob.type) || chatImageFilename.test(name))) return null;
  const imageBlob = /\.svg$/i.test(name) && blob.type !== "image/svg+xml"
    ? blob.slice(0, blob.size, "image/svg+xml")
    : blob;
  const url = URL.createObjectURL(imageBlob);
  urls.add(url);
  const preview = document.createElement("button");
  preview.className = "chat-image-preview" + (compact ? " chat-image-preview-compact" : "");
  preview.type = "button";
  preview.setAttribute("aria-label", "Enlarge " + name);
  const image = document.createElement("img");
  image.alt = compact ? "" : name;
  image.decoding = "async";
  image.addEventListener("error", () => {
    URL.revokeObjectURL(url);
    urls.delete(url);
    preview.remove();
  }, { once: true });
  if (!compact) {
    const caption = document.createElement("span");
    caption.textContent = name;
    preview.append(image, caption);
  } else {
    preview.appendChild(image);
  }
  preview.addEventListener("click", () => {
    chatImageName.textContent = name;
    chatImageFull.alt = name;
    chatImageFull.src = url;
    chatImageDialog.showModal();
  });
  image.src = url;
  return preview;
}

chatImageDialog.addEventListener("close", () => chatImageFull.removeAttribute("src"));
chatImageDialog.addEventListener("click", (event) => {
  if (event.target === chatImageDialog) {
    const rect = chatImageDialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) chatImageDialog.close();
  }
});

function appendMessage(role, text, toolResult, files = []) {
  elements.chatSuggestions.hidden = true;
  const article = document.createElement("article");
  article.className = "message " + (role === "user" ? "user-message" : "assistant-message");

  if (role !== "user") {
    const avatar = document.createElement("canvas");
    avatar.className = "message-avatar";
    avatar.width = window.PixelArt.SIZE;
    avatar.height = window.PixelArt.SIZE;
    window.PixelArt.draw(avatar, activeProfile.pixels, activeProfile.kind, activeProfile.color);
    article.appendChild(avatar);
  }

  const body = document.createElement("div");
  body.className = "message-body";

  if (role !== "user") {
    const name = document.createElement("div");
    name.className = "message-name";
    const timestamp = document.createElement("span");
    timestamp.textContent = "just now";
    name.append(activeProfile.name + " ", timestamp);
    body.appendChild(name);
  }

  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  body.appendChild(paragraph);

  const previews = files.map((file) => makeChatImagePreview(file, file.name, chatPreviewUrls)).filter(Boolean);
  if (toolResult) {
    const blob = toolResult.fileBlob instanceof Blob ? toolResult.fileBlob
      : typeof toolResult.fileText === "string" && /\.svg$/i.test(toolResult.fileName || "")
        ? new Blob([toolResult.fileText], { type: "image/svg+xml" })
        : null;
    const preview = makeChatImagePreview(blob, toolResult.fileName || "Image result", chatPreviewUrls);
    if (preview) previews.push(preview);
  }
  if (previews.length) {
    const gallery = document.createElement("div");
    gallery.className = "chat-image-gallery";
    gallery.append(...previews);
    body.appendChild(gallery);
  }

  if (toolResult) {
    const chip = document.createElement("div");
    chip.className = "tool-run";
    chip.textContent = "✓  " + toolResult.label;
    body.appendChild(chip);

    if (typeof toolResult.output === "string") {
      const output = document.createElement("pre");
      output.className = "tool-output";
      output.textContent = toolResult.output;
      body.appendChild(output);
    }

    if (toolResult.fileText) {
      const download = document.createElement("button");
      download.className = "download-result";
      download.type = "button";
      download.textContent = "Save " + toolResult.fileName;
      download.addEventListener("click", () => saveTextFile(toolResult.fileName, toolResult.fileText));
      body.appendChild(download);
    }
    if (toolResult.fileBlob instanceof Blob) {
      const download = document.createElement("button");
      download.className = "download-result";
      download.type = "button";
      download.textContent = "Save " + (toolResult.fileName || "result");
      download.addEventListener("click", () => saveBlobFile(toolResult.fileName || "result.bin", toolResult.fileBlob));
      body.appendChild(download);
    }
  }

  article.appendChild(body);
  elements.messages.appendChild(article);
  elements.messages.scrollTop = elements.messages.scrollHeight;
}

function updateChatMessageNames() {
  if (!elements.messages || !activeProfile) return;
  elements.messages.querySelectorAll(".assistant-message .message-name").forEach((name) => {
    const timestamp = name.querySelector("span");
    const authorText = activeProfile.name + " ";
    if (timestamp) {
      if (name.firstChild?.nodeType === Node.TEXT_NODE) name.firstChild.textContent = authorText;
      else name.insertBefore(document.createTextNode(authorText), timestamp);
    } else {
      name.textContent = activeProfile.name + " · just now";
    }
  });
}

function saveTextFile(name, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  saveBlobFile(name, blob);
}

async function saveBlobFile(name, blob) {
  if (window.companionHost?.saveFile) {
    try {
      const result = await window.companionHost.saveFile(name, new Uint8Array(await blob.arrayBuffer()), blob.type || "application/octet-stream");
      if (!result?.ok) throw new Error(result?.error || "Could not save the file.");
      showToast("Saved to your PX Buddy download folder");
      return true;
    } catch (error) {
      showToast(String(error?.message || "Could not save the file."));
      return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function renderAttachments() {
  if (typeof buddyAssistant !== "undefined") refreshToolMatches();
  elements.attachmentList.replaceChildren();
  releaseImagePreviews(pendingPreviewUrls);
  elements.attachmentList.hidden = attachedFiles.length === 0;
  if (elements.toolAttachmentList) {
    elements.toolAttachmentList.replaceChildren();
    elements.toolAttachmentList.hidden = attachedFiles.length === 0;
    attachedFiles.forEach((file, index) => {
      const item = document.createElement("span");
      item.textContent = "▤ " + file.name + " · " + formatBytes(file.size);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.setAttribute("aria-label", "Remove " + file.name);
      remove.textContent = "×";
      remove.addEventListener("click", () => { attachedFiles.splice(index, 1); renderAttachments(); });
      item.appendChild(remove);
      elements.toolAttachmentList.appendChild(item);
    });
  }
  attachedFiles.forEach((file, index) => {
    const item = document.createElement("div");
    item.className = "attachment";
    const icon = document.createElement("span");
    icon.textContent = file.name.toLowerCase().endsWith(".json") ? "{ }" : "▤";
    const name = document.createElement("span");
    name.className = "attachment-name";
    name.textContent = file.name + " · " + formatBytes(file.size);
    const remove = document.createElement("button");
    remove.className = "attachment-remove";
    remove.type = "button";
    remove.title = "Remove " + file.name;
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      attachedFiles.splice(index, 1);
      renderAttachments();
    });
    item.append(makeChatImagePreview(file, file.name, pendingPreviewUrls, true) || icon, name, remove);
    elements.attachmentList.appendChild(item);
  });
}

function addFiles(fileList) {
  const nextFiles = Array.from(fileList || []);
  const alreadyAdded = new Set(attachedFiles.map((file) => file.name + ":" + file.size + ":" + file.lastModified));
  nextFiles.forEach((file) => {
    const key = file.name + ":" + file.size + ":" + file.lastModified;
    if (!alreadyAdded.has(key)) attachedFiles.push(file);
  });
  renderAttachments();
  if (nextFiles.length) showToast("Added " + nextFiles.length + " file" + (nextFiles.length === 1 ? "" : "s") + " locally");
}

async function getInputText(fallbackText, sourceFiles = attachedFiles) {
  if (!sourceFiles.length) return { text: fallbackText, sourceName: "pasted-text" };
  const totalBytes = sourceFiles.reduce((total, file) => total + (Number(file.size) || 0), 0);
  if (totalBytes > 2 * 1024 * 1024) throw new Error("Keep text attachments under 2 MB total.");
  for (const file of sourceFiles) {
    if (!/\.(txt|md|json|csv|tsv|srt|vtt|html|css|js|xml|ya?ml|log)$/i.test(file.name)) {
      throw new Error("That local tool reads text files such as TXT, Markdown, JSON, CSV, or SRT. Use the matching image, PDF, or ZIP tool for those file types.");
    }
    if (Number(file.size) > 1024 * 1024) throw new Error("Each attached text file must be under 1 MB.");
  }
  const contents = await Promise.all(sourceFiles.map((file) => typeof file.text === "function" ? file.text() : file.content || ""));
  return {
    text: contents.map((content, index) => sourceFiles.length > 1 ? "--- " + sourceFiles[index].name + " ---\n" + content : content).join("\n\n"),
    sourceName: sourceFiles.length === 1 ? sourceFiles[0].name : sourceFiles.length + " attached files"
  };
}

function getNamedTool(prompt) {
  const name = prompt.split(/[:\n]/, 1)[0].trim().toLocaleLowerCase();
  return namedTools.get(name) || namedTools.get(name.replace(/^(?:please\s+)?(?:run|use)\s+/, ""));
}

function chooseTool(prompt, sourceFiles = attachedFiles) {
  const namedTool = getNamedTool(prompt);
  if (namedTool) return namedTool;
  const text = prompt.toLocaleLowerCase();
  const hasPdf = sourceFiles.some((file) => /\.pdf$/i.test(file.name));
  const hasImage = sourceFiles.some((file) => /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name) || /^image\//.test(file.type || ""));
  const hasZip = sourceFiles.some((file) => /\.zip$/i.test(file.name));
  const hasCsv = sourceFiles.some((file) => /\.csv$/i.test(file.name));
  const hasXlsx = sourceFiles.some((file) => /\.xlsx$/i.test(file.name) || file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  const hasAudio = sourceFiles.some((file) => /\.(wav|mp3|m4a|aac|ogg|opus|flac|aiff?)$/i.test(file.name) || /^audio\//.test(file.type || ""));
  const hasVideo = sourceFiles.some((file) => /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name) || /^video\//.test(file.type || ""));
  if (hasAudio) {
    if (/quiet regions|find silence|detect silence/.test(text)) return "pxb-audio-quiet-regions";
    if (/remove dc offset|center.*waveform/.test(text)) return "pxb-audio-center-waveform";
    if (/rms level|audio signal report|full-scale samples/.test(text)) return "pxb-audio-signal-report";
    if (/\b(?:lowpass|highpass|bandpass|notch)\b/.test(text)) return "pxb-audio-frequency-filter";
    if (/split stereo|separate stereo channels/.test(text)) return "pxb-audio-split-stereo";
    if (/swap stereo|swap audio channels/.test(text)) return "pxb-audio-swap-stereo";
  }
  if (/generate.*(?:arcade|8-bit) sound effect/.test(text)) return "pxb-arcade-sfx-generator";
  if (/(?:create|export|make).*beat grid/.test(text)) return "pxb-audio-beat-grid";
  if (/(?:create|export|make).*audio label track/.test(text)) return "pxb-audio-label-track";
  if (/make.*bullets|bullets from lines/.test(text)) return "pxb-list-to-bullets";
  if (/number each line|numbered list from lines/.test(text)) return "pxb-list-to-numbered";
  if (/html meta tags|meta tags.*html/.test(text)) return "pxb-meta-tags";
  if (/format http headers|check http headers/.test(text)) return "pxb-http-header";
  if (/sort.*json array|sort array values/.test(text)) return "pxb-json-array-sort";
  if (/unique.*csv values|unique values in.*csv/.test(text)) return "pxb-csv-unique-values";
  if (/repeated csv headers|audit csv headers/.test(text)) return "pxb-csv-header-audit";
  if (/normalize csv quoting|normalize.*csv quotes/.test(text)) return "pxb-csv-quote-normalize";
  if (/roll (?:some )?dice|dice roll|roll \d*d\d*/.test(text)) return "pxb-dice";
  if (/convert.*number.*roman|roman numeral.*from number/.test(text)) return "pxb-roman-numeral";
  if (/extract color codes/.test(text)) return "pxb-color-list";
  if (/extract phone numbers|find phone numbers/.test(text)) return "pxb-extract-phone";
  if (/suggest.*file names|clean up.*filenames/.test(text)) return "pxb-filename-cleanup";
  if (/inspect.*svg|svg report/.test(text)) return "pxb-svg-report";
  if (/flash ?cards?|study deck/.test(text)) return "pxb-study-cards";
  if (/study plan|plan.*study sessions/.test(text)) return "pxb-study-plan";
  if (/quiz prompts|self.check.*notes/.test(text)) return "pxb-quiz-outline";
  if (/rubric/.test(text)) return "pxb-rubric";
  if (/meeting agenda|make.*agenda/.test(text)) return "pxb-meeting-agenda";
  if (/project.*(?:breakdown|checklist|steps)/.test(text)) return "pxb-project-breakdown";
  if (/decision matrix/.test(text)) return "pxb-decision-matrix";
  if (/weekly planner|plan my week/.test(text)) return "pxb-weekly-planner";
  if (/habit tracker/.test(text)) return "pxb-habit-tracker";
  if (/decision log/.test(text)) return "pxb-decision-log";
  if (/action items|pull.*next steps/.test(text)) return "pxb-action-items";
  if (/job.*keywords|keywords.*job description/.test(text)) return "pxb-job-keywords";
  if (/interview.*practice|practice.*interview/.test(text)) return "pxb-interview-practice";
  if (/alt.?text checklist|image description checklist/.test(text)) return "pxb-alt-text-checklist";
  if (/reading order checklist|accessibility.*checklist/.test(text)) return "pxb-reading-order-review";
  if (/sort lines by length|shortest line first|longest line first/.test(text)) return "pxb-sort-lines-length";
  if (/extract quoted phrases|pull.*quotes/.test(text)) return "pxb-extract-quoted";
  if (/convert csv.*markdown|csv.*markdown table/.test(text)) return "pxb-csv-markdown-table";
  if (/markdown table.*csv|convert.*table.*csv/.test(text)) return "pxb-markdown-table-csv";
  if (/monthly calendar|calendar for (?:a )?month/.test(text)) return "pxb-month-calendar";
  if (/time.block schedule|schedule.*focus blocks/.test(text)) return "pxb-time-blocks";
  if (/turn lines into (?:a )?checklist|make.*checkboxes/.test(text)) return "pxb-text-checklist";
  if (/format.*citation|source citation/.test(text)) return "pxb-citation-builder";
  if (/split.*reading sections|reading chunks/.test(text)) return "pxb-reading-chunks";
  if (/clean.*file names|filename suggestions/.test(text)) return "pxb-filename-cleanup";
  if (/remove trailing whitespace|trim ends of lines/.test(text)) return "pxb-trailing-whitespace";
  if (/count sentences|sentence count/.test(text)) return "pxb-sentence-count";
  if (/count paragraphs|paragraph count/.test(text)) return "pxb-paragraph-count";
  if (/compare two lists|list differences/.test(text)) return "pxb-compare-lists";
  if (/find ipv4|extract ipv4|ip address patterns/.test(text)) return "pxb-ipv4-extract";
  if (/check email format|validate email syntax/.test(text)) return "pxb-email-format-check";
  if (/check url format|validate url|is this url formatted/.test(text)) return "pxb-url-format-check";
  if (/extract (?:the )?domains|extract host names/.test(text)) return "pxb-domain-extract";
  if (/gitignore|\.gitignore/.test(text)) return "pxb-gitignore-starter";
  if (/http status code|status code meaning/.test(text)) return "pxb-http-status-lookup";
  if (/mime type|file mime/.test(text)) return "pxb-mime-lookup";
  if (/split.*json array|chunk.*json array/.test(text)) return "pxb-json-array-chunk";
  if (/unique.*json array|remove duplicate json array/.test(text)) return "pxb-json-array-unique";
  if (/json.*query string|json to url parameters/.test(text)) return "pxb-json-query-string";
  if (/query.*json|query string.*json/.test(text)) return "pxb-query-json";
  if (/packing list|organize.*packing/.test(text)) return "pxb-packing-list";
  if (/sort.*event timeline|event timeline/.test(text)) return "pxb-event-timeline";
  if (/priority matrix|urgent.*important matrix/.test(text)) return "pxb-priority-matrix";
  if (/focus sessions|pomodoro.*schedule/.test(text)) return "pxb-focus-sessions";
  if (/sort tasks by due date|prioritize.*due date/.test(text)) return "pxb-due-date-sort";
  if (/inspect file type hints|file mime type hints/.test(text) && sourceFiles.length) return "pxb-file-type-review";
  if (/compare.*file sizes|largest attached file/.test(text) && sourceFiles.length) return "pxb-file-size-compare";
  if (/duotone/.test(text) && hasImage) return "pxb-image-duotone";
  if (/soft reflection|image reflection/.test(text) && hasImage) return "pxb-image-reflection";
  if (/center.*image.*canvas|pad image/.test(text) && hasImage) return "pxb-image-center-pad";
  if (/flatten.*checkerboard|checkerboard.*transparen/.test(text) && hasImage) return "pxb-image-flatten-alpha";
  if (/audit.*links.*html|html.*link accessibility/.test(text)) return "pxb-html-link-audit";
  if (/scan.*secret|check.*api keys in text/.test(text)) return "pxb-secret-pattern-scan";
  if (/privacy review checklist/.test(text)) return "pxb-privacy-checklist";
  if (/summarize.*markdown checklist|unchecked tasks/.test(text)) return "pxb-checkbox-progress";
  if (/plain markdown outline|heading outline/.test(text)) return "pxb-markdown-outline";
  if (/audit form labels|form accessibility/.test(text)) return "pxb-html-form-audit";
  if (/heading hierarchy|html headings audit/.test(text)) return "pxb-html-heading-hierarchy";
  if (/inspect svg|svg report/.test(text)) return "pxb-svg-report";
  if (/merge two json objects|merge json objects/.test(text)) return "pxb-json-merge";
  if (/check.*csv.*key column|duplicate csv keys/.test(text)) return "pxb-csv-key-audit";
  if (/check iso dates.*csv|validate.*csv date/.test(text)) return "pxb-csv-date-audit";
  if (/compare rows.*csv|csv row comparison/.test(text)) return "pxb-csv-row-compare";
  if (/byte.for.byte|binary file comparison/.test(text) && sourceFiles.length > 1) return "pxb-binary-file-compare";
  if (/zip path review|parent.folder paths.*zip/.test(text) && hasZip) return "pxb-zip-path-review";
  if (/crop transparent margins|alpha bounds/.test(text) && hasImage) return "pxb-image-alpha-bounds";
  if (/solid silhouette/.test(text) && hasImage) return "pxb-image-silhouette";
  if (/overlay.*pixel grid/.test(text) && hasImage) return "pxb-image-grid-overlay";
  if (/reduce.*(?:image )?palette|compact image palette/.test(text) && hasImage) return "pxb-image-palette-reduce";
  if (/average.*csv column|average column/.test(text) && (hasCsv || /---/.test(prompt))) return "csv-average-column";
  if (/min(?:imum)?.*max(?:imum)?.*csv|csv.*(?:min|max).*column/.test(text) && hasCsv) return "csv-min-max-column";
  if (/csv.*(?:ndjson|json lines)|(?:ndjson|json lines).*csv/.test(text)) return "csv-to-ndjson";
  if (/compare.*csv headers|csv.*header comparison/.test(text) && sourceFiles.filter((f) => /\.csv$/i.test(f.name)).length > 1) return "csv-compare-headers";
  if (/align.*columns|align.*table/.test(text)) return "text-align-columns";
  if (/extract initials|make initials/.test(text)) return "text-initials";
  if (/show whitespace|visualize whitespace|visible spaces/.test(text)) return "text-show-whitespace";
  if (/audit.*markdown headings|heading.*audit/.test(text)) return "markdown-heading-audit";
  if (/quote.*sql identifiers|quote sql names|sql.*identifier quoting/.test(text)) return "sql-quote-identifiers";
  if (/css media query|responsive media query/.test(text)) return "css-media-query";
  if (/aspect.?ratio css|css.*aspect ratio/.test(text)) return "css-aspect-ratio";
  if (/day of year|ordinal day/.test(text)) return "date-day-of-year";
  if (/days until|countdown.*date/.test(text)) return "date-days-until";
  if (/inventory reorder|reorder point/.test(text)) return "inventory-reorder-point";
  if (/create.*calendar event|generate.*ics|icalendar event/.test(text)) return "ics-event-generator";
  if (/vignette/.test(text) && hasImage) return "image-vignette";
  if (/threshold.*black and white|pure black and white/.test(text) && hasImage) return "image-threshold";
  if (/validate.*webvtt|check.*vtt|vtt.*validate/.test(text)) return "vtt-validator";
  if (/file extension report|count files by extension|summarize.*extensions/.test(text) && sourceFiles.length) return "file-extension-report";
  if (/combine.*csv tables|stack.*csv tables/.test(text) && (sourceFiles.filter((f) => /\.csv$/i.test(f.name)).length > 1 || /===/.test(prompt))) return "csv-union";
  if (/combine.*csv tables|union.*csv/.test(text) && (sourceFiles.filter((f) => /\.csv$/i.test(f.name)).length > 1 || /===/.test(prompt))) return "csv-union";
  if (/round.*csv column|round column/.test(text) && (hasCsv || /---/.test(prompt))) return "csv-round-column";
  if (/csv.*xml|convert.*csv.*xml/.test(text) && hasCsv) return "csv-to-xml";
  if (/list.*links.*html|extract.*links.*html|html link report/.test(text)) return "html-link-report";
  if (/css variables|custom properties/.test(text) && /list|report|inspect|find/.test(text)) return "css-variable-report";
  if (/markdown.*links|list.*links.*markdown/.test(text)) return "markdown-link-report";
  if (/@mentions|extract.*mentions/.test(text)) return "text-extract-mentions";
  if (/remove html comments|strip html comments/.test(text)) return "html-comments-remove";
  if (/encode.*file.*base64|file.*base64.*encode/.test(text) && sourceFiles.length) return "file-base64-encode";
  if (/rename plan|plan.*rename files|normalize.*file names/.test(text) && sourceFiles.length) return "file-rename-plan";
  if (/weekday.*date|day of week|which weekday/.test(text)) return "date-weekday";
  if (/leap year/.test(text)) return "leap-year-checker";
  if (/number.*words|spell.*number/.test(text)) return "number-to-words";
  if (/temperature|celsius.*fahrenheit|fahrenheit.*celsius|kelvin.*celsius/.test(text)) return "temperature-converter";
  if (/savings goal|how long.*save|save.*target/.test(text)) return "savings-goal-calculator";
  if (/split.*image.*tiles|image.*grid tiles|tile.*image/.test(text) && hasImage) return "image-split-grid";
  if (/film grain|grain.*image/.test(text) && hasImage) return "image-film-grain";
  if (/vtt.*srt|webvtt.*subrip|convert.*vtt/.test(text)) return "vtt-to-srt";
  if (/timecode.*seconds|seconds.*timecode|convert.*timecode/.test(text)) return "timecode-to-seconds";
  if (/css grid generator|generate.*css grid/.test(text)) return "css-grid-generator";
  if (/css flex.*generator|generate.*flexbox/.test(text)) return "css-flex-generator";
  if (/donut chart|doughnut chart/.test(text)) return "svg-donut-chart";
  if (/remove emoji|strip emoji/.test(text)) return "text-remove-emoji";
  if (/keyword frequency|keyword density|seo keyword report/.test(text)) return "text-keyword-density";
  if (/reverse sentence order|reverse sentences/.test(text)) return "text-reverse-sentences";
  if (/make an acronym|create acronyms/.test(text)) return "text-acronym-maker";
  if (/sum.*csv column|sum column|total.*column/.test(text) && (hasCsv || /---/.test(prompt))) return "csv-sum-column";
  if (/count.*csv values|value counts.*csv|frequency.*csv column/.test(text) && hasCsv) return "csv-value-counts";
  if (/join.*csv|merge.*csv.*key/.test(text) && sourceFiles.filter((f) => /\.csv$/i.test(f.name)).length > 1) return "csv-join-key";
  if (/json.*typescript|typescript.*json|interface.*from json/.test(text)) return "json-to-typescript";
  if (/inspect.*url|url.*query.*parameters/.test(text)) return "url-query-inspector";
  if (/build.*url.*query|url.*query.*builder/.test(text)) return "url-query-builder";
  if (/unicode.*(?:inspect|code point)|inspect.*unicode/.test(text)) return "unicode-inspector";
  if (/px.*rem|rem.*px/.test(text)) return "css-px-rem";
  if (/inspect uuid|validate uuid|uuid version/.test(text)) return "uuid-inspector";
  if (/tint.*image|image tint/.test(text) && hasImage) return "image-tint";
  if (/blend.*images|overlay.*image/.test(text) && hasImage) return "image-overlay";
  if (/duplicate.*pdf pages|copy.*pdf pages/.test(text) && hasPdf) return "pdf-duplicate-pages";
  if (/blank.*cover.*pdf|pdf.*blank.*cover/.test(text) && hasPdf) return "pdf-add-cover-page";
  if (/blank.*pdf page|add.*blank.*page/.test(text) && hasPdf) return "pdf-add-blank-page";
  if (/svg.*bar chart|bar chart.*svg/.test(text)) return "svg-bar-chart";
  if (/iso week|week number.*date/.test(text)) return "date-week-number";
  if (/unit price|price per unit|compare.*package sizes/.test(text)) return "unit-price-comparison";
  if (/validate.*srt|check.*subtitle|subtitle.*validation/.test(text)) return "srt-validator";
  if (/table of contents|markdown toc|toc from headings/.test(text)) return "markdown-toc";
  if (/sentence case/.test(text)) return "text-sentence-case";
  if (/wrap text to width|wrap.*text|line wrap/.test(text)) return "text-wrap-width";
  if (/duplicate paragraphs|dedupe paragraphs/.test(text)) return "text-dedupe-paragraphs";
  if (/compare two text blocks|compare.*text blocks/.test(text)) return "text-compare-blocks";
  if (/filter csv rows|filter rows.*csv/.test(text) && (hasCsv || /---/.test(prompt))) return "csv-filter-rows";
  if (/sample.*csv|first \d+.*csv rows/.test(text) && hasCsv) return "csv-sample-rows";
  if (/list.*json.*paths|json.*leaf paths/.test(text)) return "json-leaf-paths";
  if (/escape.*regex|regex.*escape/.test(text)) return "regex-escape";
  if (/escape.*xml|xml.*escape/.test(text)) return "xml-escape";
  if (/unescape.*xml|xml.*unescape/.test(text)) return "xml-unescape";
  if (/password strength|strength.*password|estimate.*password/.test(text)) return "password-strength-estimator";
  if (/multiple uuids|batch.*uuid|uuid.*batch/.test(text)) return "uuid-batch";
  if (/sha.?512/.test(text)) return "sha512";
  if (/random integer|random number between|pick.*integer/.test(text)) return "random-integer";
  if (/number base|binary.*hex|decimal.*binary/.test(text)) return "number-base-converter";
  if (/roman numeral/.test(text)) return "roman-numeral-converter";
  if (/add.*days.*date|subtract.*days.*date|date.*days=/.test(text)) return "date-add-days";
  if (/business days|weekdays between/.test(text)) return "business-days-between";
  if (/random choice|random list item|pick one at random/.test(text)) return "random-picker";
  if (/ordered dither|dither image/.test(text) && hasImage) return "image-dither";
  if (/fill transparent|transparent.*background color/.test(text) && hasImage) return "image-alpha-matte";
  if (/contact sheet.*images|image.*contact sheet|thumbnail sheet/.test(text) && hasImage) return "image-thumbnail-sheet";
  if (/pdf page report|report pdf page sizes/.test(text) && hasPdf) return "pdf-info-report";
  if (/fluid type|css clamp|responsive font size/.test(text)) return "css-clamp-generator";
  if (/svg.*(?:color )?swatches|color.*swatch.*svg/.test(text)) return "svg-color-swatches";
  if (/shift.*subtitle|subtitle.*offset|srt.*shift/.test(text)) return "srt-shift";
  if (/srt.*vtt|convert.*subrip.*webvtt/.test(text)) return "srt-to-vtt";
  if (/content calendar|social.*calendar/.test(text)) return "social-content-calendar";
  if (/hourly pay|overtime pay|gross pay/.test(text)) return "hourly-pay-calculator";
  if (/budget variance|planned.*actual.*budget/.test(text)) return "budget-variance";
  if (/star interview|situation.*task.*action.*result/.test(text)) return "career-star-outline";
  if (/line endings|crlf|normalize.*line breaks/.test(text)) return "line-ending-converter";
  if (/qr code|generate qr|make a qr/.test(text)) return "qr-code-generator";
  if (/invoice/.test(text) && /(make|create|generate|pdf)/.test(text)) return "invoice-generator";
  if (/receipt/.test(text) && /(make|create|generate|pdf)/.test(text)) return "receipt-generator";
  if (/cover letter|cover-letter/.test(text)) return "career-cover-letter-outline";
  if (/resume.*(?:bullet|format)|format.*resume bullet/.test(text)) return "career-action-bullets";
  if (/resume.*(?:check|review|section)|check.*resume/.test(text)) return "career-resume-checklist";
  if (/scientific calculator|calculate.*(?:sin|cos|tan|sqrt|log)|(?:sin|cos|tan|sqrt|log)\s*\(/.test(text)) return "scientific-calculator";
  if (/time ?zone|convert time.*(?:zone|location)/.test(text)) return "timezone-converter";
  if (/aspect ratio|ratio.*(?:image|dimension)/.test(text)) return "aspect-ratio";
  if (/csv.*(?:bar )?chart|chart.*csv/.test(text)) return "csv-chart-svg";
  if (/html table|table.*html/.test(text) && hasCsv) return "csv-html-table";
  if (/missing.*(?:csv|value)|blank cell/.test(text) && hasCsv) return "csv-missing-values";
  if (/analy[sz]e csv|profile csv|csv analyzer/.test(text) && hasCsv) return "csv-profile";
  if (/clean csv|csv cleaner/.test(text) && hasCsv) return "csv-clean";
  if (/select columns|keep columns/.test(text) && hasCsv) return "csv-select-columns";
  if (/rename.*column/.test(text) && hasCsv) return "csv-rename-column";
  if (/split.*column/.test(text) && hasCsv) return "csv-split-column";
  if (/sort.*(?:csv|rows)|sort rows by/.test(text) && hasCsv) return "csv-sort";
  if (/group.*summari[sz]e|summari[sz]e.*by column/.test(text) && hasCsv) return "csv-group-summary";
  if (/csv.*tsv|tsv.*csv/.test(text)) return /tsv.*csv/.test(text) ? "tsv-to-csv" : "csv-to-tsv";
  if (/expense report|summari[sz]e expenses/.test(text) && hasCsv) return "expense-summary";
  if (/amortization schedule|loan schedule/.test(text)) return "loan-amortization";
  if (/json schema|schema.*json/.test(text)) return "json-schema";
  if (/json pointer|query json path|read json path/.test(text)) return "json-pointer";
  if (/ndjson.*json|json.*ndjson/.test(text)) return /ndjson.*json/.test(text) ? "ndjson-to-json" : "json-to-ndjson";
  if (/flatten.*(?:json|config)|json.*(?:env|key.value)/.test(text)) return "flatten-to-env";
  if (/yaml.*json|json.*yaml/.test(text)) return /yaml.*json/.test(text) ? "yaml-to-json-basic" : "json-to-yaml";
  if (/json.*unescape|unescape.*json/.test(text)) return "json-unescape";
  if (/json.*escape|string.*escape/.test(text)) return "json-escape";
  if (/minify.*sql|sql.*minify/.test(text)) return "sql-minify";
  if (/minify.*css|css.*minify/.test(text)) return "css-minify";
  if (/format.*xml|pretty.*xml/.test(text)) return "xml-format";
  if (/sanitize.*svg|clean.*svg/.test(text)) return "svg-sanitize";
  if (/uuid.?v7|time.?ordered uuid/.test(text)) return "uuid-v7";
  if (/nano.?id/.test(text)) return "nano-id";
  if (/common regex|regex examples|regex patterns/.test(text)) return "regex-pattern-library";
  if (/hmac/.test(text)) return "hmac-sha256";
  if (/hash.*(?:all|multiple|algorithms)|multi.*hash/.test(text)) return "multi-hash";
  if (/color harmony|complementary color|triadic color|analogous color/.test(text)) return "color-harmony";
  if (/convert.*color|color.*format/.test(text)) return "color-converter";
  if (/type scale|font scale/.test(text)) return "type-scale-css";
  if (/border radius|rounded corner css/.test(text)) return "border-radius-css";
  if (/lorem ipsum|placeholder text/.test(text)) return "lorem-ipsum";
  if (/markdown.*html|convert.*markdown/.test(text)) return "markdown-html";
  if (/strip markdown|markdown.*plain text/.test(text)) return "markdown-strip";
  if (/markdown table|table.*markdown/.test(text)) return "markdown-table";
  if (/change.*case|camel.?case|snake.?case|kebab.?case|pascal.?case/.test(text)) return "change-case";
  if (/remove diacritics|strip accents/.test(text)) return "remove-diacritics";
  if (/analy[sz]e text|text analyzer|readability score/.test(text)) return "text-analyzer-pro";
  if (/repeated words|duplicate words/.test(text)) return "dedupe-words";
  if (/reverse word order/.test(text)) return "reverse-word-order";
  if (/sort paragraphs/.test(text)) return "sort-paragraphs";
  if (/social character count|character limit.*(?:social|platform)|post.*character limit/.test(text)) return "social-character-counter";
  if (/format.*caption|caption.*format/.test(text)) return "social-caption-format";
  if (/resize.*(?:instagram|youtube|linkedin|story|social)|social.*image size/.test(text) && hasImage) return "social-image-size";
  if (/price discount|discount.*(?:price|tax)/.test(text)) return "price-discount";
  if (/tip.*split|split.*bill/.test(text)) return "tip-split";
  if (/commission/.test(text)) return "sales-commission";
  if (/markup calculator|calculate.*markup/.test(text)) return "markup-calculator";
  if (/file.*checksum|checksum.*file|hash.*attached file/.test(text)) return "file-hash";
  if (/manifest.*files|file manifest/.test(text) && sourceFiles.length) return "file-manifest";
  if (/compare.*files|file.*compare/.test(text) && sourceFiles.length > 1) return "file-compare";
  if (/extract.*zip|unzip.*selected|select.*zip entries/.test(text) && hasZip) return "zip-extract-selection";
  if (/fill.*pdf.*form|pdf form.*fill/.test(text) && hasPdf) return "pdf-fill-form";
  if (/list.*pdf form|pdf.*form fields/.test(text) && hasPdf) return "pdf-form-fields";
  if (/edit pdf metadata|pdf metadata/.test(text) && hasPdf) return "pdf-set-metadata";
  if (/pdf header|pdf footer/.test(text) && hasPdf) return "pdf-header-footer";
  if (/typed signature|sign pdf/.test(text) && hasPdf) return "pdf-typed-signature";
  if (/rotate selected pages/.test(text) && hasPdf) return "pdf-rotate-selected";
  if (/split pdf every/.test(text) && hasPdf) return "pdf-split-every";
  if (/images to pdf|image.*pdf/.test(text) && hasImage) return "image-to-pdf";
  if (/resize.*percent|scale.*percent/.test(text) && hasImage) return "image-resize-percent";
  if (/(?:remove|erase|delete|clear|cut out|strip).*\b(?:bg|background)\b|transparent background|make.*background.*transparent|cut ?out|isolate.*subject/.test(text) && hasImage) return "image-remove-background";
  if (/brightness|contrast.*saturation|adjust.*image/.test(text) && hasImage) return "image-adjust";
  if (/padding|border.*image/.test(text) && hasImage) return "image-border";
  if (/round.*corner/.test(text) && hasImage) return "image-round-corners";
  if (/replace.*image color/.test(text) && hasImage) return "image-replace-color";
  if (/image color histogram|common image colors/.test(text) && hasImage) return "image-color-histogram";
  if (/remove.*(?:image )?metadata/.test(text) && hasImage) return "image-remove-metadata";
  if (/image.*base64/.test(text) && hasImage) return "image-to-base64";
  if (/crop.*aspect|crop.*portrait|crop.*landscape/.test(text) && hasImage) return "image-crop-aspect";
  if (/posterize/.test(text) && hasImage) return "image-posterize";
  if (/resize.*(?:platform|social)|instagram.*(?:story|square)|youtube thumbnail/.test(text) && hasImage) return "social-image-size";
  if (/audio.*(?:inspect|info|metadata)|inspect.*audio/.test(text) && hasAudio) return "audio-info";
  if (/trim.*audio|audio.*trim/.test(text) && hasAudio) return "audio-trim";
  if (/volume|gain.*audio|audio.*gain/.test(text) && hasAudio) return "audio-volume";
  if (/fade.*audio|audio.*fade/.test(text) && hasAudio) return "audio-fade";
  if (/normalize.*audio/.test(text) && hasAudio) return "audio-normalize";
  if (/waveform/.test(text) && hasAudio) return "audio-waveform-svg";
  if (/video.*(?:inspect|info|metadata)|inspect.*video/.test(text) && hasVideo) return "video-info";
  if (/extract.*frame|frame.*video/.test(text) && hasVideo) return "video-frame";
  if (/storyboard|contact sheet.*video/.test(text) && hasVideo) return "video-storyboard";
  if (/all.*(?:sheets|worksheets).*csv|export.*sheets.*csv/.test(text) && hasXlsx) return "xlsx-sheets-to-csv-zip";
  if (/merge.*(?:sheets|worksheets)|combine.*(?:sheets|worksheets)/.test(text) && hasXlsx) return "xlsx-merge-sheets";
  if (/xlsx.*json|excel.*json|workbook.*json/.test(text) && hasXlsx) return "xlsx-to-json";
  if (/xlsx.*csv|excel.*csv|workbook.*csv|sheet.*csv/.test(text) && hasXlsx) return "xlsx-to-csv";
  if (/(inspect|list|open|read).*(xlsx|excel|workbook)|xlsx inspector/.test(text) && hasXlsx) return "xlsx-inspector";
  if (/csv.*xlsx|csv.*excel|create.*workbook/.test(text) && hasCsv) return sourceFiles.filter((file) => /\.csv$/i.test(file.name)).length > 1 ? "multi-csv-to-xlsx" : "csv-to-xlsx";
  if (/json.*xlsx|json.*excel/.test(text)) return "json-to-xlsx";
  if (/csv.*xlsx|csv.*excel/.test(text) && !hasCsv) return "csv-to-xlsx";
  if (/page numbers|number.*pages/.test(text) && /pdf/.test(text)) return "pdf-page-numbers";
  if (/remove|delete|drop/.test(text) && /pages/.test(text) && /pdf/.test(text)) return "pdf-remove-pages";
  if (/reorder|rearrange/.test(text) && /pages/.test(text) && /pdf/.test(text)) return "pdf-reorder-pages";
  if (/watermark/.test(text) && /pdf/.test(text)) return "pdf-watermark";
  if (/optimi[sz]e|compress/.test(text) && /pdf/.test(text)) return "pdf-compress";
  if (/crop|square crop/.test(text) && (/(image|photo|picture)/.test(text) || hasImage)) return "image-crop";
  if (/flip|mirror/.test(text) && (/(image|photo|picture)/.test(text) || hasImage)) return "image-flip";
  if (/extract.*palette|palette.*image|dominant colors/.test(text) && hasImage) return "image-palette";
  if (/watermark/.test(text) && hasImage) return "image-watermark";
  if (/invert.*colou?r|negative image/.test(text) && hasImage) return "image-invert";
  if (/flatten.*json/.test(text)) return "json-flatten";
  if (/sort.*json.*keys|sort json keys/.test(text)) return "json-sort-keys";
  if (/compare.*json|json.*diff/.test(text)) return "json-diff";
  if (/transpose.*csv|transpose.*spreadsheet/.test(text)) return "csv-transpose";
  if (/filter.*csv|csv.*filter/.test(text) || (hasCsv && /\w\s*=\s*\w/.test(prompt))) return "csv-filter";
  if (/json.*xml|convert.*xml/.test(text) && /json/.test(text)) return "json-to-xml";
  if (/xml.*json|convert.*json/.test(text) && /xml/.test(text)) return "xml-to-json";
  if (/regex|regular expression/.test(text)) return "regex-tester";
  if (/diff|compare/.test(text) && !/json/.test(text) && /---|text|code|file/.test(text)) return "diff-checker";
  if (/jwt|token.*decode|decode.*token/.test(text)) return "jwt-decoder";
  if (/clean.*url|strip.*tracking|remove.*tracking/.test(text)) return "url-cleaner";
  if (/hex.*encode|encode.*hex/.test(text)) return "hex-encode";
  if (/hex.*decode|decode.*hex/.test(text)) return "hex-decode";
  if (/csv.*sql|sql.*insert/.test(text)) return "csv-to-sql";
  if (/format sql|format.*query/.test(text)) return "sql-format";
  if (/wrap.*text|line wrap/.test(text)) return "wrap-text";
  if (/unwrap|join wrapped lines/.test(text)) return "unwrap-text";
  if (/find and replace|replace text/.test(text)) return "find-replace";
  if (/extract numbers|find numbers in/.test(text)) return "extract-numbers";
  if (/remove punctuation/.test(text)) return "remove-punctuation";
  if (/passphrase/.test(text)) return "passphrase-generator";
  if (/random key|secret key|generate.*256.*bit/.test(text)) return "secret-key-generator";
  if (/redact|mask.*personal|remove.*personal information/.test(text)) return "text-redactor";
  if (/profit margin|markup|gross margin/.test(text)) return "profit-margin";
  if (/break.?even/.test(text)) return "break-even";
  if (/loan payment|mortgage payment|loan calculator/.test(text)) return "loan-payment";
  if (/sales tax|add tax|tax calculator/.test(text)) return "sales-tax";
  if (/compound interest|compound growth/.test(text)) return "compound-interest";
  if (/split.*(?:thread|posts|post)|thread splitter/.test(text)) return "thread-splitter";
  if (/format.*hashtags|hashtag block/.test(text)) return "hashtag-format";
  if (/tone generator|generate.*tone|make.*tone/.test(text)) return "tone-generator";
  if (/white noise|noise generator|generate.*noise/.test(text)) return "noise-generator";
  if (/random string|random.*characters/.test(text)) return "random-string";
  if (/date difference|days between dates/.test(text)) return "date-difference";
  if (/merge|combine|join/.test(text) && (/pdf/.test(text) || sourceFiles.length > 1 && sourceFiles.every((file) => /\.pdf$/i.test(file.name)))) return "pdf-merge";
  if (/split|extract pages/.test(text) && /pdf|pages/.test(text)) return "pdf-split";
  if (/rotate/.test(text) && /pdf/.test(text)) return "pdf-rotate";
  if (/create|make|export|save/.test(text) && /pdf/.test(text)) return "pdf-create";
  if ((/inspect document|page count|metadata|info|details/.test(text) && hasPdf) || /pdf inspector|inspect pdf|pdf page count/.test(text)) return "pdf-info";
  if (/resize/.test(text) && (/(image|photo|picture)/.test(text) || hasImage)) return "image-resize";
  if (/compress/.test(text) && (/(image|photo|picture)/.test(text) || hasImage)) return "image-compress";
  if (/convert/.test(text) && (/(image|photo|png|webp|jpe?g)/.test(text) || hasImage)) return "image-convert";
  if (/grayscale|greyscale|black and white/.test(text) && (/(image|photo|picture)/.test(text) || hasImage)) return "image-grayscale";
  if (/pixelate|pixelated/.test(text) && (/(image|photo|picture)/.test(text) || hasImage)) return "image-pixelate";
  if (/rotate/.test(text) && (/(image|photo|picture)/.test(text) || hasImage)) return "image-rotate";
  if (/image metadata|inspect image|image dimensions/.test(text) || (hasImage && /metadata|inspect|dimensions|properties/.test(text))) return "image-info";
  if (/zip|archive/.test(text) && /(create|make|bundle|compress)/.test(text)) return "zip-create";
  if (/zip|archive/.test(text) && /(list|inspect|contents|files)/.test(text) || (hasZip && /list|inspect|contents/.test(text))) return "zip-inspect";
  if (/signature|identify.*file type|detect.*file type|file header/.test(text)) return "file-signature";
  if (/hex viewer|hex dump|inspect.*bytes/.test(text)) return "hex-viewer";
  if (/file inspector|file metadata|inspect file/.test(text)) return "file-info";
  if (/password generator|generate (?:a )?password|make (?:a )?password/.test(text)) return "password-generator";
  if (/uuid|unique id/.test(text)) return "uuid-generator";
  if (/sha.?256|hash this|hash text/.test(text)) return "sha256";
  if (/contrast ratio|check contrast/.test(text)) return "contrast-ratio";
  if (/color inspector|convert (?:this )?color|rgb.*hsl|hex.*hsl/.test(text)) return "color-info";
  if (/json to csv|convert.*json.*csv/.test(text)) return "json-to-csv";
  if (/csv to json|convert.*csv.*json/.test(text)) return "csv-to-json";
  if (/dedupe csv|duplicate csv rows|remove duplicate rows/.test(text)) return "dedupe-csv";
  if (/json inspector|inspect json|json stats/.test(text)) return "json-stats";
  if (/calculate|calculator|evaluate|what is [\d.]+\s*(?:[+\-*/^%()]|\d)/.test(text)) return "calculator";
  if (/statistics|median|average|mean|summarize numbers/.test(text)) return "statistics";
  if (/percentage change|percent change/.test(text)) return "percentage-change";
  if (/timestamp|unix time|convert.*date/.test(text)) return "timestamp";
  if (/uppercase|upper case|all caps/.test(text)) return "uppercase";
  if (/lowercase|lower case/.test(text)) return "lowercase";
  if (/title case|capitalize each word/.test(text)) return "title-case";
  if (/trim whitespace|extra spaces|normalize whitespace/.test(text)) return "trim-whitespace";
  if (/number lines|line numbers/.test(text)) return "number-lines";
  if (/unique words|distinct words/.test(text)) return "unique-words";
  if (/word frequency|frequency of words/.test(text)) return "word-frequency";
  if (/hashtags/.test(text)) return "extract-hashtags";
  if (/slugify|url slug|make.*slug/.test(text)) return "slugify";
  if (/reverse text|reverse these characters/.test(text)) return "reverse-text";
  if (/url encode|percent.encode/.test(text)) return "url-encode";
  if (/url decode|decode.*percent/.test(text)) return "url-decode";
  if (/html escape|escape.*html/.test(text)) return "html-escape";
  if (/html unescape|decode.*html entities/.test(text)) return "html-unescape";
  if (/html to text|extract text from html/.test(text)) return "html-to-text";
  if (/text to html|make.*html/.test(text)) return "text-to-html";
  if (/word count|count words|how many words|count the words/.test(text)) return "word-count";
  if (/character count|count characters|characters without spaces/.test(text)) return "character-count";
  if (/reading time|how long to read|read aloud time/.test(text)) return "reading-time";
  if (/minify|compact json/.test(text) && (/json/.test(text) || sourceFiles.some((file) => /\.json$/i.test(file.name)))) return "minify-json";
  if (/format|pretty.?print|indent|validate/.test(text) && (/json/.test(text) || sourceFiles.some((file) => /\.json$/i.test(file.name)))) return "format-json";
  if (/clean (?:up )?(?:text|lines|list)|duplicate lines|dedup|repeated lines/.test(text)) return "clean-text";
  if (/sort lines|alphabetize lines/.test(text)) return "sort-lines";
  if (/reverse lines|reverse line order/.test(text)) return "reverse-lines";
  if (/remove (?:blank|empty) lines|delete empty lines/.test(text)) return "remove-empty";
  if (/extract (?:links|urls)|find (?:links|urls)|pull.*urls/.test(text)) return "extract-urls";
  if (/extract emails|find emails|email addresses/.test(text)) return "extract-emails";
  if ((/csv|spreadsheet|column summary/.test(text) || hasCsv) && /summari[sz]e|summary|analy[sz]e|inspect|profile/.test(text)) return "csv-summary";
  if (/base64.*(?:encode|to)|encode.*base64/.test(text)) return "base64-encode";
  if (/base64.*(?:decode|from)|decode.*base64/.test(text)) return "base64-decode";
  return null;
}


const buddyAssistant = createBuddyAssistant(TOOL_REGISTRY, chooseTool, inferFileTool);
const toolMatches = document.getElementById("toolMatches");
elements.chatInput.addEventListener("input", refreshToolMatches);
function refreshToolMatches() {
  const value = elements.chatInput.value;
  const searching = value.startsWith("/") && !/[:\n]/.test(value);
  const choices = searching ? buddyAssistant.search(value.length === 1 ? "text" : value)
    : !value.trim() ? buddyAssistant.fileChoices(attachedFiles) : [];
  choices.sort((a,b) => toolNameOrder.compare(a.title,b.title));
  if (searching || choices.length) elements.chatSuggestions.hidden = true;
  toolMatches.hidden = !choices.length;
  toolMatches.replaceChildren(...choices.map(({id,title}) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = title;
    button.title = TOOL_REGISTRY[id].description;
    button.addEventListener("click", () => {
      elements.chatInput.value = "/" + title + ": ";
      toolMatches.hidden = true;
      elements.chatInput.focus();
      showToast(TOOL_REGISTRY[id].description);
    });
    return button;
  }));
}

async function runPlan(plan, files, interactive = false) {
  let step = "";
  try {
    if (plan.error) throw Error(plan.error);
    let text = plan.text, result;
    const labels = plan.ids.map(id => TOOL_REGISTRY[id].label);
    const sourceName = files.map(f=>f.name).join(", ") || "pasted-text";
    for (const [i,id] of plan.ids.entries()) {
      const tool = TOOL_REGISTRY[id];
      step = tool.label;
      if (i) {
        const data = result.fileText ?? result.output;
        if (result.fileBlob instanceof Blob) {
          files = [new File([result.fileBlob], result.fileName || "result.bin", {type:result.fileBlob.type})];
          text = "";
        } else if (typeof data === "string") {
          files = [];
          text = data;
        } else throw Error("The previous tool did not return reusable data.");
      }
      if (tool.requiresFile && !files.length) throw Error("Attach a file. " + tool.description);
      if (!tool.acceptsFiles && files.length) {
        if (files.length > 1 && !["word-count","character-count","reading-time"].includes(id))
          throw Error("Use one text attachment at a time to keep its structure intact.");
        text = (await getInputText("", files)).text;
      }
      if (tool.inputRequired !== false && !text.trim() && !files.length)
        throw Error("Add your input after a colon or attach a file. " + tool.description);
      result = await tool.run(text,{files,interactive:interactive && plan.ids.length === 1});
      if (result.canceled) { appendMessage("assistant",result.message); return result.message; }
    }
    const message = result.message || "Done.";
    appendMessage("assistant", message, {...result,label:labels.join(" → "),sourceName});
    const preview = typeof result.output === "string" && !/\.svg$/i.test(result.fileName || "") ? result.output : "";
    return message + (preview ? "\n" + preview.slice(0, 1600) : "") +
      (result.fileBlob || result.fileText ? "\nOpen Chat to save " + (result.fileName || "the result") + "." : preview.length > 1600 ? "\nSee Chat for the rest." : "");
  } catch (error) {
    const reply = (step ? step + " — " : "") + (error.message || "Could not complete the request.");
    appendMessage("assistant",reply);
    return reply;
  }
}

const companionReplies = {
  joke: [
    "Why did the pixel go to school? It wanted to be a little brighter!",
    "What do you call a sleepy robot? A nap-kin. I made that one up in my workshop.",
    "Why did the computer bring a sweater? It left its Windows open.",
    "What did one pixel say to the other? ‘We make a great picture together.’",
    "Why was the calendar so popular? It had lots of dates.",
    "What do you call a friendly little bug? A cuddle-pillar.",
    "Why did the book join the gym? It wanted a stronger spine.",
    "What is a cloud’s favorite snack? A byte of sunshine.",
    "Why did the pencil feel calm? It knew it could draw a line.",
    "What do you call a tiny space explorer? A pocket-ronaut."
  ],
  fact: [
    "Honeybees use a waggle dance to show other bees where food is. Tiny choreography with a very useful purpose!",
    "Octopuses have three hearts, and two of them help move blood through the gills.",
    "A day on Venus is longer than its year because Venus rotates very slowly.",
    "Some sea otters hold paws while resting so they don’t drift apart.",
    "The first computer mouse was made of wood.",
    "A group of flamingos is called a flamboyance.",
    "Bananas are berries in botanical terms, while strawberries are not true berries.",
    "The Moon moves away from Earth by a few centimeters each year."
  ],
  riddle: [
    ["What has keys but can’t open a lock?", "A piano!"],
    ["What gets wetter the more it dries?", "A towel!"],
    ["What has a face and two hands but no arms or legs?", "A clock!"],
    ["What has many teeth but cannot bite?", "A comb!"],
    ["What can travel around the world while staying in one corner?", "A postage stamp!"]
  ],
  story: [
    "At the edge of a cloud forest, a tiny lantern keeper found a star that had fallen into a puddle. They carried it uphill, and by sunrise it had learned to glow again. The star left a little sparkle on the keeper’s hat as a thank-you.",
    "A shy fox found a map tucked inside an old library book. It led to a hill where the wind played music through hollow reeds. The fox returned every evening, bringing a new friend to listen.",
    "A small robot was built to sort buttons, but it secretly collected the colorful ones. One day it arranged them into a rainbow for its maker, who smiled and gave the robot a garden to look after."
  ]
};
let previousReplyKeys = new Map();
function chooseVariedReply(kind) {
  const bank = companionReplies[kind];
  let index = Math.floor(Math.random() * bank.length);
  if (bank.length > 1 && index === previousReplyKeys.get(kind)) index = (index + 1 + Math.floor(Math.random() * (bank.length - 1))) % bank.length;
  previousReplyKeys.set(kind, index);
  return Array.isArray(bank[index]) ? bank[index].join("\n") : bank[index];
}

function getCompanionConversationReply(prompt) {
  const text = String(prompt || "").toLocaleLowerCase();
  if (/\b(joke|make me laugh|something funny)\b/.test(text)) return chooseVariedReply("joke");
  if (/\b(riddle|brain teaser|puzzle me)\b/.test(text)) return chooseVariedReply("riddle");
  if (/\b(fun fact|interesting fact|tell me a fact|did you know)\b/.test(text)) return chooseVariedReply("fact");
  if (/\b(tell me a story|short story|make up a story)\b/.test(text)) return chooseVariedReply("story");
  if (/\b(hello|hi|hey|good morning|good evening)\b/.test(text)) return ["Hey there! What are you in the mood to do?", "Hi! I’m glad you stopped by. Want a joke, a game, or help with a task?", "Hello, friend! I’m ready when you are."][Math.floor(Math.random() * 3)];
  if (/\b(how are you|how's it going|how are things)\b/.test(text)) return ["Doing well—my pixels are all in a row today. How are you?", "I’m feeling curious and ready to help. What’s on your mind?", "Pretty good! I’ve been looking forward to a little project."][Math.floor(Math.random() * 3)];
  if (/\b(thank you|thanks|thx)\b/.test(text)) return ["You’re welcome! Happy to help.", "Anytime. That was a nice little task.", "Glad I could help! Want to try anything else?"][Math.floor(Math.random() * 3)];
  if (/\b(sad|upset|bad day|lonely|stressed)\b/.test(text)) return ["I’m sorry it’s a tough moment. Want to tell me what happened, or would a small distraction help?", "That sounds like a lot. We can take it one step at a time. Want a joke, a riddle, or just a listening ear?", "I’m here with you. You don’t have to solve everything all at once."][Math.floor(Math.random() * 3)];
  if (/\b(who are you|what are you)\b/.test(text)) return "I’m your PX Buddy companion. I can chat, share jokes and riddles, play Sidekick Sprint, and run the local tools in the Tools tab.";
  return null;
}

function isGameRequest(prompt) {
  return /\b(play|start|open|launch|go to)\b.*\b(game|games|sprint|sidekick|dungeon|battler|sky flap|buddy maze|star catch|pixel pairs)\b|\b(let's play|lets play|play a game)\b/i.test(prompt || "");
}

function openRequestedGame(prompt) {
  switchView("gamesView");
  const game = [
    [/dungeon/i, "dungeon"], [/battler|monster ladder/i, "battler"],
    [/sky flap|star catch|flappy bird/i, "catch"], [/buddy maze|pixel pairs|pac.?man/i, "pairs"], [/sprint|sidekick/i, "sprint"]
  ].find(([pattern]) => pattern.test(prompt));
  if (!game) return "The game library is open. Pick a game to get started.";
  selectGame(game[1]);
  return document.getElementById("gameDetailsName").textContent + " is ready. Select Play Game to open it.";
}

async function submitChat(event) {
  event.preventDefault();
  const prompt = elements.chatInput.value.trim();
  const sourceFiles = attachedFiles;
  if (!prompt && !sourceFiles.length) return;
  const plan = buddyAssistant.plan(prompt, sourceFiles);
  appendMessage("user", describeChatRequest(prompt, sourceFiles), null, sourceFiles);
  if (plan?.error) {
    appendMessage("assistant", plan.error);
    elements.chatInput.focus();
    return;
  }
  elements.chatInput.value = "";
  attachedFiles = [];
  elements.fileInput.value = "";
  renderAttachments();

  toolMatches.hidden = true;
  if (plan) {
    await runPlan(plan, sourceFiles, true);
  } else if (/what can you do|help|tools/.test(prompt.toLocaleLowerCase())) {
    appendMessage("assistant", "Type / to search all tools. Send a name followed by a colon and your input, or attach a file. Chain up to five steps, e.g. Remove duplicate lines then Sort lines: red\nblue\nred. I can also chat, tell jokes and open games.");
  } else if (/studio|creator|make a companion|create a companion|new companion/.test(prompt.toLocaleLowerCase())) {
    switchView("studioView");
    appendMessage("assistant", "Let’s make one! I opened Companion Creator. Describe their look, then generate a preview.");
    elements.studioPrompt.focus();
  } else if (isGameRequest(prompt)) {
    appendMessage("assistant", openRequestedGame(prompt));
  } else {
    const reply = getCompanionConversationReply(prompt);
    appendMessage("assistant", reply || "I’m here to chat and play, and I can run tools installed inside PX Buddy. Try asking for a joke, riddle, fun fact, short story, or Sidekick Sprint—or browse the Tools tab for a specific task.");
  }
}

function describeChatRequest(prompt, files) {
  const message = prompt || (files.length === 1 ? "Please look at the attached file." : "Please look at the attached files.");
  const count = files.length;
  return count ? message + " · " + count + " file" + (count === 1 ? "" : "s") + " attached" : message;
}

async function processOverlayPrompt(request) {
  const requestId = typeof request?.requestId === "string" ? request.requestId : "";
  const prompt = typeof request?.prompt === "string" ? request.prompt.trim().slice(0, 600) : "";
  const sourceFiles = restoreCompanionFiles(Array.isArray(request?.files) ? request.files.slice(0, 3) : []);
  if (!requestId || (!prompt && !sourceFiles.length)) return;

  appendMessage("user", describeChatRequest(prompt, sourceFiles), null, sourceFiles);
  let response = "";
  const plan = buddyAssistant.plan(prompt, sourceFiles);
  if (plan) {
    response = await runPlan(plan, sourceFiles);
  } else if (/what can you do|help|tools/.test(prompt.toLocaleLowerCase())) {
    response = "I can chat, share jokes and riddles, tell short stories, play Sidekick Sprint, and run local tools. Open Tools to browse categories or attach a supported file and ask me to work on it.";
    appendMessage("assistant", response);
  } else if (/studio|creator|make a companion|create a companion|new companion/.test(prompt.toLocaleLowerCase())) {
    response = "Open Companion Creator when you want to make or edit a friend. You can keep chatting with me here.";
    appendMessage("assistant", response);
  } else if (isGameRequest(prompt)) {
    response = openRequestedGame(prompt);
    appendMessage("assistant", response);
  } else {
    response = getCompanionConversationReply(prompt) || "I can chat, share jokes and riddles, tell short stories, play Sidekick Sprint, and run tools built into PX Buddy. What would you like to try?";
    appendMessage("assistant", response);
  }

  window.companionHost?.replyToCompanionPrompt(requestId, response);
  return response;
}

function inferEmoji(prompt) {
  const normalized = prompt.toLocaleLowerCase();
  const match = emojiByPrompt.find((entry) => entry.words.some((word) => normalized.includes(word)));
  return match ? match.emoji : "✨";
}

function inferColor(prompt) {
  const normalized = prompt.toLocaleLowerCase();
  const colorWords = colorsByPrompt.flatMap((entry) => entry.words.map((word) => ({ word, color: entry.color })));
  const bodyColorPatterns = [
    /\b(?:body|fur|coat|skin|main color)\s+(?:is\s+)?([a-z]+)\b/i,
    /\b([a-z]+)\s+(?:colored\s+)?(?:body|fur|coat|skin)\b/i
  ];
  for (const pattern of bodyColorPatterns) {
    const match = normalized.match(pattern);
    if (!match) continue;
    const namedColor = colorWords.find((entry) => entry.word === match[1]);
    if (namedColor) return namedColor.color;
  }
  const tokens = normalized.match(/[a-z]+/g) || [];
  const featureWords = new Set(["ear", "ears", "spot", "spots", "wing", "wings", "tail", "horn", "horns", "fin", "fins", "scarf", "hat", "shell", "stripe", "stripes", "eye", "eyes", "cheek", "cheeks", "belly"]);
  for (let index = 0; index < tokens.length; index += 1) {
    const namedColor = colorWords.find((entry) => entry.word === tokens[index]);
    if (!namedColor) continue;
    const modifiesFeature = tokens.slice(index + 1, index + 4).some((word) => featureWords.has(word));
    if (!modifiesFeature) return namedColor.color;
  }
  return "#b6a5f2";
}

function inferName(prompt) {
  const match = prompt.match(/\b(?:named|called|name is)\s+([\p{L}][\p{L}'-]{1,20})/iu);
  return match ? match[1] : "";
}

function inferVibe(prompt) {
  const normalized = prompt.toLocaleLowerCase();
  const traits = ["calm", "curious", "playful", "cozy", "brave", "gentle", "silly", "helpful", "creative", "cheerful", "quiet", "kind"];
  const found = traits.filter((trait) => normalized.includes(trait)).slice(0, 2);
  if (found.length === 2) return "A " + found[0] + " and " + found[1] + " little companion";
  if (found.length === 1) return "A " + found[0] + " little companion";
  return "A companion made from your idea";
}

function drawPixelCanvas() {
  const pixels = draftProfile ? currentPixels : EMPTY_PIXEL_ART;
  const dimension = window.PixelArt.pixelSize(pixels);
  window.PixelArt.draw(elements.pixelCanvas, pixels, draftProfile?.kind || activeProfile.kind, draftProfile?.color || activeProfile.color);
  elements.pixelResolutionLabel.textContent = dimension + " × " + dimension;
  elements.pixelCanvas.setAttribute("aria-label", dimension + " by " + dimension + " pixel art canvas");
  elements.pixelCanvas.closest(".pixel-canvas-frame").style.setProperty("--pixel-resolution", String(dimension));
  if (draftProfile) elements.editorResolution.value = String(dimension);
  if (draftProfile) {
    draftProfile.pixels = currentPixels.slice();
    window.PixelArt.draw(elements.previewAvatar, currentPixels, draftProfile.kind, draftProfile.color);
  }
  renderPixelPalette();
  renderModelColorPalette();
}

function updateHistoryButtons() {
  const canDraw = Boolean(draftProfile);
  elements.undoPixel.disabled = !draftProfile || drawHistory.length === 0;
  elements.redoPixel.disabled = !draftProfile || redoHistory.length === 0;
  document.querySelectorAll("[data-draw-tool], [data-pixel-color]").forEach((button) => { button.disabled = !canDraw; });
  elements.customColor.disabled = !canDraw;
  elements.mirrorPixels.disabled = !canDraw;
  elements.clearPixels.disabled = !canDraw;
  elements.exportSprite.disabled = !canDraw;
  elements.flipHorizontal.disabled = !canDraw;
  elements.flipVertical.disabled = !canDraw;
  elements.rotateSprite.disabled = !canDraw;
  elements.centerSprite.disabled = !canDraw;
  elements.restoreGenerated.disabled = !canDraw || !Array.isArray(draftProfile?.generatedPixels);
  elements.applyPalette.disabled = !canDraw || extractedPixelPalette.length === 0;
  elements.pixelCanvas.setAttribute("aria-disabled", String(!canDraw));
  elements.pixelCanvas.style.cursor = canDraw ? "crosshair" : "not-allowed";
  elements.pixelEditorHint.textContent = canDraw ? "Drag to paint · mirror adds symmetry" : "Create a preview to unlock the pixel tools.";
}

function updateAppearanceButtons() {
  document.querySelectorAll("#characterOptions [data-motion]").forEach((button) => {
    const selected = Boolean(draftProfile && button.dataset.motion === draftProfile.motion);
    button.classList.toggle("selected", selected);
    button.disabled = !draftProfile;
    button.setAttribute("aria-pressed", String(selected));
  });
  const settingsProfile = draftProfile || activeProfile;
  showVoicePitch(settingsProfile.voicePitch);
  elements.companionFacing.value = settingsProfile.view || "front";
  elements.petHudStyle.value = settingsProfile.petHudStyle || "pixel";
  elements.petHudColor.value = settingsProfile.petHudColor || "#ffdc78";
  elements.petHudScale.value = String(settingsProfile.petHudScale || 100);
  elements.petSnackPrompt.value = settingsProfile.snack?.name || "Berry bite";
  elements.petSnackName.textContent = settingsProfile.snack?.name || "Berry bite";
  drawSnack(elements.petSnackPreview, settingsProfile.snack?.pixels);
}

function showVoicePitch(pitch) {
  elements.companionVoicePitch.value = String(pitch);
  const label = pitch === 0 ? "Default" : (pitch > 0 ? "+" : "−") + Math.abs(pitch) + " st";
  elements.companionVoicePitchValue.value = label;
  elements.companionVoicePitch.setAttribute("aria-valuetext", pitch === 0
    ? "Default pitch"
    : Math.abs(pitch) + " semitones " + (pitch > 0 ? "higher" : "lower"));
}

function updateVoicePitch() {
  const pitch = window.PXCompanionVoice.normalizePitch(Number(elements.companionVoicePitch.value));
  if (!draftProfile) renderPreview(activeProfile);
  draftProfile = { ...draftProfile, voicePitch: pitch };
  showVoicePitch(pitch);
  elements.saveCompanion.disabled = false;
}

function previewVoice() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) {
    showToast("Voice preview is unavailable in this window");
    return;
  }
  if (!voicePreviewContext) voicePreviewContext = new Audio();
  window.PXCompanionVoice.play(voicePreviewContext, Number(elements.companionVoicePitch.value), "Hello! Ready for a little adventure?");
}

function selectPixelColor(color) {
  selectedPixelColor = /^#[\da-f]{6}$/i.test(color) ? color : activeProfile.color;
  elements.customColor.value = selectedPixelColor;
  document.querySelectorAll("[data-pixel-color]").forEach((button) => {
    const selected = button.dataset.pixelColor.toLowerCase() === selectedPixelColor.toLowerCase();
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function renderPixelPalette() {
  elements.pixelPalette.replaceChildren();
  currentPixelPalette = Array.from(new Set(currentPixels.filter((color) => typeof color === "string" && /^#[\da-f]{6}$/i.test(color))));
  currentPixelPalette.forEach((color) => {
    const swatch = document.createElement("button");
    swatch.type = "button";
    swatch.className = "pixel-swatch";
    swatch.dataset.pixelColor = color;
    swatch.style.setProperty("--swatch-color", color);
    swatch.setAttribute("aria-label", "Paint " + (COLOR_NAMES[color] || color));
    swatch.setAttribute("aria-pressed", "false");
    swatch.addEventListener("click", () => selectPixelColor(color));
    elements.pixelPalette.appendChild(swatch);
  });
  const activeColor = draftProfile?.color || activeProfile.color;
  selectPixelColor(currentPixelPalette.includes(activeColor) ? activeColor : currentPixelPalette[0] || activeColor);
  updateHistoryButtons();
}

function renderModelColorPalette() {
  if (!elements.modelPaletteSwatches) return;
  const counts = new Map();
  currentPixels.forEach((color) => { if (color) counts.set(color.toLowerCase(), (counts.get(color.toLowerCase()) || 0) + 1); });
  const colors = Array.from(counts).sort((a, b) => b[1] - a[1]).slice(0, 12);
  if (modelColorSelection && !counts.has(modelColorSelection.toLowerCase())) modelColorSelection = null;
  elements.modelPaletteSwatches.replaceChildren();
  colors.forEach(([color, count]) => {
    const swatch = document.createElement("button");
    swatch.type = "button";
    swatch.className = "model-color-swatch" + (modelColorSelection === color ? " selected" : "");
    swatch.style.setProperty("--model-color", color);
    swatch.title = color.toUpperCase() + " · " + count + " pixels";
    swatch.setAttribute("aria-label", "Select sprite color " + color + ", used " + count + " times");
    swatch.setAttribute("aria-pressed", String(modelColorSelection === color));
    swatch.addEventListener("click", () => {
      modelColorSelection = color;
      if (elements.replacementColor.value.toLowerCase() === color) elements.replacementColor.value = "#f2a7cb";
      renderModelColorPalette();
    });
    elements.modelPaletteSwatches.appendChild(swatch);
  });
  elements.replaceModelColor.disabled = !draftProfile || !modelColorSelection || colors.length < 2;
}

function pixelizeImportedImage(file, requestedDetail = 50) {
  return new Promise(async (resolve, reject) => {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
      if (bitmap.width * bitmap.height > 80000000) throw new Error("That image is too large to pixelize here. Try one under 80 megapixels.");
      const detail = Math.max(0, Math.min(100, Number(requestedDetail) || 0));
      const resolution = Math.max(8, Math.min(32, Math.round(8 + detail * .24)));
      const canvas = document.createElement("canvas");
      canvas.width = resolution;
      canvas.height = resolution;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.clearRect(0, 0, resolution, resolution);
      const scale = Math.min(resolution / bitmap.width, resolution / bitmap.height);
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      context.imageSmoothingEnabled = detail >= 60;
      context.imageSmoothingQuality = detail >= 80 ? "high" : "medium";
      context.drawImage(bitmap, Math.round((resolution - width) / 2), Math.round((resolution - height) / 2), width, height);
      const image = context.getImageData(0, 0, resolution, resolution);
      const raw = Array.from({ length: resolution * resolution }, (_, index) => {
        const offset = index * 4;
        return image.data[offset + 3] < 40 ? null : [image.data[offset], image.data[offset + 1], image.data[offset + 2], image.data[offset + 3]];
      });
      const paletteBins = new Map();
      raw.forEach((pixel) => {
        if (!pixel) return;
        const key = pixel.slice(0, 3).map((channel) => Math.round(channel / 16)).join(":");
        const entry = paletteBins.get(key) || { count: 0, rgb: [0, 0, 0] };
        entry.count += 1;
        entry.rgb = entry.rgb.map((value, channel) => value + pixel[channel]);
        paletteBins.set(key, entry);
      });
      const paletteLimit = Math.max(4, Math.min(32, Math.round(4 + detail * .28)));
      const palette = Array.from(paletteBins.values()).sort((a, b) => b.count - a.count).slice(0, paletteLimit).map((entry) => entry.rgb.map((value) => value / entry.count));
      if (!palette.length) throw new Error("No visible pixels were found in that image.");
      const reducedPixels = raw.map((pixel) => {
        if (!pixel) return null;
        let best = palette[0], bestDistance = Infinity;
        palette.forEach((color) => {
          const distance = (pixel[0] - color[0]) ** 2 + (pixel[1] - color[1]) ** 2 + (pixel[2] - color[2]) ** 2;
          if (distance < bestDistance) { bestDistance = distance; best = color; }
        });
        return "#" + best.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("");
      });
      const pixels = Array.from({ length: 32 * 32 }, (_, index) => {
        const x = index % 32, y = Math.floor(index / 32);
        return reducedPixels[Math.min(resolution - 1, Math.floor(y * resolution / 32)) * resolution + Math.min(resolution - 1, Math.floor(x * resolution / 32))];
      });
      const sourceCanvas = document.createElement("canvas");
      const sourceSize = 256;
      sourceCanvas.width = sourceSize;
      sourceCanvas.height = sourceSize;
      const sourceContext = sourceCanvas.getContext("2d");
      sourceContext.clearRect(0, 0, sourceSize, sourceSize);
      sourceContext.imageSmoothingEnabled = true;
      sourceContext.imageSmoothingQuality = "high";
      const sourceScale = Math.min(sourceSize / bitmap.width, sourceSize / bitmap.height);
      const sourceWidth = Math.max(1, Math.round(bitmap.width * sourceScale));
      const sourceHeight = Math.max(1, Math.round(bitmap.height * sourceScale));
      sourceContext.drawImage(bitmap, Math.round((sourceSize - sourceWidth) / 2), Math.round((sourceSize - sourceHeight) / 2), sourceWidth, sourceHeight);
      resolve({ pixels, sourceImage: sourceCanvas.toDataURL("image/png"), detail });
    } catch (error) { reject(error); }
    finally { bitmap?.close?.(); }
  });
}

async function importSpriteImage(file) {
  if (!file) return;
  if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type)) { showToast("Choose a PNG, JPG, WebP, or GIF image"); return; }
  try {
    const detail = Number(elements.importDetail?.value ?? 50);
    let input = file;
    if (elements.removeImageBackground.checked) {
      const source = await loadImageCanvas(file);
      const cutout = await window.PXCutout.edit(source);
      if (!cutout) return;
      input = cutout.canvas;
    }
    const imported = await pixelizeImportedImage(input, detail);
    const pixels = imported.pixels;
    elements.editorResolution.value = "32";
    const name = (file.name || "New Buddy").replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 24) || "New Buddy";
    const profile = {
      id: "imported-" + Date.now(), name,
      emoji: "✨", color: pixels.find(Boolean) || "#b6a5f2", kind: "custom", motion: "float",
      pixels, generatedPixels: pixels.slice(), vibe: "A pixel companion made from your image",
      prompt: "Pixelized from " + (file.name || "an image"),
      sourceImage: imported.sourceImage,
      imageDetail: detail,
      petHudStyle: elements.petHudStyle.value || "pixel", petHudColor: elements.petHudColor.value || "#ffdc78",
      petHudScale: Number(elements.petHudScale.value) || 100, snack: (draftProfile || activeProfile).snack
    };
    elements.studioName.value = name;
    renderPreview(profile);
    elements.previewStatus.textContent = detail >= 95 ? "IMAGE IMPORTED · ORIGINAL DETAIL" : "IMAGE PIXELIZED · " + detail + "% DETAIL";
    showToast(detail >= 95 ? "Original image companion ready · smooth mode" : "Image turned into an editable companion at " + detail + "% detail");
  } catch (error) { showToast(String(error?.message || "That image could not be pixelized.").slice(0, 150)); }
  finally { elements.spriteImportInput.value = ""; }
}

async function refreshImportedImageDetail(detail) {
  if (!importedImageSource || !draftProfile?.sourceImage) return;
  const token = ++importedDetailToken;
  try {
    const response = await fetch(importedImageSource);
    const imported = await pixelizeImportedImage(await response.blob(), detail);
    if (token !== importedDetailToken || !draftProfile) return;
    currentPixels = imported.pixels.slice();
    draftProfile.pixels = currentPixels.slice();
    draftProfile.generatedPixels = currentPixels.slice();
    draftProfile.sourceImage = imported.sourceImage;
    draftProfile.imageDetail = imported.detail;
    draftProfile.color = currentPixels.find(Boolean) || draftProfile.color;
    setAvatar(elements.previewAvatar, elements.previewAvatarWrap, draftProfile);
    drawPixelCanvas();
    renderPixelPalette();
    renderModelColorPalette();
    updateAppearanceButtons();
    elements.previewStatus.textContent = detail >= 95 ? "IMAGE IMPORTED · ORIGINAL DETAIL" : "IMAGE PIXELIZED · " + detail + "% DETAIL";
    elements.saveCompanion.disabled = false;
  } catch (error) {
    if (token === importedDetailToken) showToast(String(error?.message || "Could not update image detail.").slice(0, 150));
  }
}

function scheduleImportedImageDetail(detail) {
  window.clearTimeout(importedDetailTimer);
  importedDetailTimer = window.setTimeout(() => refreshImportedImageDetail(detail), 70);
}

function replaceSelectedModelColor() {
  if (!draftProfile || !modelColorSelection) return;
  const source = modelColorSelection.toLowerCase();
  const target = elements.replacementColor.value.toLowerCase();
  if (!/^#[\da-f]{6}$/i.test(target) || source === target) { showToast("Choose a different replacement color"); return; }
  rememberPixels();
  currentPixels = currentPixels.map((color) => color?.toLowerCase() === source ? target : color);
  draftProfile.pixels = currentPixels.slice();
  modelColorSelection = target;
  drawPixelCanvas();
  renderPixelPalette();
  showToast("Replaced " + source + " across the companion");
}

function rememberPixels() {
  drawHistory.push(currentPixels.slice());
  if (drawHistory.length > 30) drawHistory.shift();
  redoHistory = [];
  updateHistoryButtons();
}

function setDrawingTool(tool) {
  drawingTool = tool;
  document.querySelectorAll("[data-draw-tool]").forEach((button) => {
    const selected = button.dataset.drawTool === tool;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function updateDraftCustomization(field, value) {
  if (!draftProfile) return;
  if (field === "kind") {
    rememberPixels();
    if (draftProfile.kind === "custom") draftProfile.generatedPixels = currentPixels.slice();
    const nextPixels = value === "custom"
      ? (draftProfile.generatedPixels || draftProfile.pixels).slice()
      : window.PixelArt.createStarterSprite(value, draftProfile.color);
    currentPixels = window.PixelArt.resizePixels(nextPixels, window.PixelArt.pixelSize(currentPixels));
    elements.previewStatus.textContent = value === "custom" ? "AI-GENERATED PIXELS" : "SHAPE PRESET";
  } else if (field === "color") {
    rememberPixels();
    currentPixels = window.PixelArt.recolorSprite(currentPixels, draftProfile.color, value);
    if (draftProfile.kind !== "custom" && Array.isArray(draftProfile.generatedPixels)) {
      draftProfile.generatedPixels = window.PixelArt.recolorSprite(draftProfile.generatedPixels, draftProfile.color, value);
    }
    selectPixelColor(value);
  }
  draftProfile = Object.assign({}, draftProfile, { [field]: value, pixels: currentPixels.slice() });
  setAvatar(elements.previewAvatar, elements.previewAvatarWrap, draftProfile);
  drawPixelCanvas();
  updateAppearanceButtons();
}

function pixelIndexAt(event) {
  const bounds = elements.pixelCanvas.getBoundingClientRect();
  const size = window.PixelArt.pixelSize(currentPixels);
  const x = Math.max(0, Math.min(size - 1, Math.floor(((event.clientX - bounds.left) / bounds.width) * size)));
  const y = Math.max(0, Math.min(size - 1, Math.floor(((event.clientY - bounds.top) / bounds.height) * size)));
  return { x, y, index: y * size + x };
}

function paintPixel(x, y, color) {
  const size = window.PixelArt.pixelSize(currentPixels);
  const brushSize = Math.max(1, Math.min(8, Number(elements.brushSize.value) || 1));
  const offset = Math.floor(brushSize / 2);
  const positions = new Set();
  for (let brushY = 0; brushY < brushSize; brushY += 1) {
    for (let brushX = 0; brushX < brushSize; brushX += 1) {
      const px = x + brushX - offset;
      const py = y + brushY - offset;
      if (px < 0 || py < 0 || px >= size || py >= size) continue;
      positions.add(py * size + px);
      if (mirrorPainting) positions.add(py * size + (size - 1 - px));
    }
  }
  let changed = false;
  positions.forEach((index) => {
    if (currentPixels[index] === color) return;
    currentPixels[index] = color;
    changed = true;
  });
  if (changed) drawPixelCanvas();
}

function fillPixels(startX, startY, color) {
  const size = window.PixelArt.pixelSize(currentPixels);
  const startIndex = startY * size + startX;
  const target = currentPixels[startIndex];
  if (target === color) return false;
  const pending = [startIndex];
  const visited = new Uint8Array(size * size);
  while (pending.length) {
    const index = pending.pop();
    if (visited[index] || currentPixels[index] !== target) continue;
    visited[index] = 1;
    currentPixels[index] = color;
    const x = index % size;
    const y = Math.floor(index / size);
    if (x > 0) pending.push(index - 1);
    if (x < size - 1) pending.push(index + 1);
    if (y > 0) pending.push(index - size);
    if (y < size - 1) pending.push(index + size);
  }
  return true;
}

function undoPixels() {
  if (!drawHistory.length) return;
  redoHistory.push(currentPixels.slice());
  currentPixels = drawHistory.pop();
  drawPixelCanvas();
  updateHistoryButtons();
}

function redoPixels() {
  if (!redoHistory.length) return;
  drawHistory.push(currentPixels.slice());
  currentPixels = redoHistory.pop();
  drawPixelCanvas();
  updateHistoryButtons();
}

function setReferenceImage(file) {
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type) || file.size > 12 * 1024 * 1024) {
    showToast("Choose a PNG, JPG, or WebP image under 12 MB");
    elements.referenceInput.value = "";
    return;
  }
  if (referenceObjectUrl) URL.revokeObjectURL(referenceObjectUrl);
  referenceObjectUrl = URL.createObjectURL(file);
  elements.referenceOverlay.src = referenceObjectUrl;
  elements.referenceOverlay.hidden = false;
  elements.referenceOverlay.style.opacity = String(Number(elements.referenceOpacity.value) / 100);
  elements.referenceSettings.hidden = false;
  elements.referenceFileLabel.textContent = file.name;
  elements.referenceInput.value = "";
  showToast("Reference loaded locally for tracing");
}

function removeReferenceImage() {
  if (referenceObjectUrl) URL.revokeObjectURL(referenceObjectUrl);
  referenceObjectUrl = null;
  elements.referenceOverlay.removeAttribute("src");
  elements.referenceOverlay.hidden = true;
  elements.referenceSettings.hidden = true;
  elements.referenceFileLabel.textContent = "Optional · PNG, JPG, WebP";
}

function renderPreview(profile) {
  const creatingFromStarter = profile.id === CHAT_PROFILE.id;
  draftProfile = normalizeProfile(creatingFromStarter
    ? { ...DEFAULT_PROFILE, id: "companion-" + crypto.randomUUID(), name: "New Buddy", prompt: "" }
    : profile);
  importedImageSource = draftProfile.sourceImage || "";
  if (draftProfile.sourceImage && elements.importDetail) {
    elements.importDetail.value = String(draftProfile.imageDetail);
    if (elements.importDetailValue) elements.importDetailValue.textContent = draftProfile.imageDetail + "%";
  }
  currentPixels = draftProfile.pixels.slice();
  modelColorSelection = null;
  drawHistory = [];
  redoHistory = [];
  elements.previewName.textContent = draftProfile.name;
  elements.previewVibe.textContent = draftProfile.vibe;
  elements.companionFacing.value = draftProfile.view || "front";
  setAvatar(elements.previewAvatar, elements.previewAvatarWrap, draftProfile);
  selectPixelColor(draftProfile.color);
  elements.previewStatus.textContent = draftProfile.sourceImage ? "IMPORTED IMAGE" : "COMPANION PREVIEW";
  if (creatingFromStarter || draftProfile.id === activeProfile.id) elements.studioName.value = draftProfile.name;
  drawPixelCanvas();
  updateAppearanceButtons();
  updateHistoryButtons();
  elements.saveCompanion.disabled = false;
}

function openExpandedPreview() {
  const profile = normalizeProfile(draftProfile || activeProfile);
  elements.expandedPreviewName.textContent = profile.name;
  elements.expandedPreviewVibe.textContent = profile.vibe;
  drawProfileCanvas(elements.expandedPreviewAvatar, profile);
  if (!elements.companionPreviewDialog.open) elements.companionPreviewDialog.showModal();
}

async function refreshLocalImageStatus() {
  if (!runningInElectron) {
    // Browsers cannot load the Node ONNX runtime, so keep generation local by
    // using PX Buddy's native prompt-to-pixel renderer as the browser fallback.
    localModelReady = true;
    localModelReadyFor = NATIVE_SPRITE_MODEL;
    localModelError = "Browser fallback renderer active.";
    return true;
  }
  try {
    const modelId = NATIVE_SPRITE_MODEL;
    const status = await window.companionHost.getLocalImageStatus(modelId);
    localModelReady = status.ready === true;
    localModelReadyFor = localModelReady ? modelId : "";
    localModelError = status.error || "The included local model files are missing.";
    return localModelReady;
  } catch (error) {
    localModelReady = false;
    localModelReadyFor = "";
    localModelError = String(error?.message || "Could not read the included local model.");
    return false;
  }
}

function createBrowserGeneratedSprite(prompt, view = "front") {
  const text = String(prompt || "companion");
  let hash = 2166136261;
  for (const character of text) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  const lower = text.toLowerCase();
  const matchedColor = colorsByPrompt.find((entry) => entry.words.some((word) => lower.includes(word)));
  const palette = window.PixelArt.PALETTE || ["#b6a5f2"];
  const color = matchedColor?.color || palette[(hash >>> 4) % palette.length] || "#b6a5f2";
  const direction = view === "back" ? ", rear view, facing away" : ", front view, face visible";
  const pixels = window.PixelArt.createPromptSprite(text + direction, color, hash);
  return { pixels, generatedPixels: pixels.slice(), color, kind: "custom", model: "browser-prompt-pixel" };
}

function composeStudioPrompt() {
  const pieces = [
    elements.ideaSubject.value.trim(),
    elements.ideaPose.value,
    elements.ideaSilhouette.value.trim(),
    elements.ideaOutfit.value.trim() ? "wearing " + elements.ideaOutfit.value.trim() : "",
    elements.ideaMarkings.value.trim() ? "with " + elements.ideaMarkings.value.trim() : "",
    elements.ideaAccessory.value.trim() ? "with " + elements.ideaAccessory.value.trim() : "",
    elements.ideaExpression.value,
    elements.ideaPalette.value
  ].filter(Boolean);
  if (!pieces.length) {
    showToast("Add a character idea or choose a few details first");
    elements.ideaSubject.focus();
    return;
  }
  elements.studioPrompt.value = pieces.join(" ");
  elements.studioPrompt.dispatchEvent(new Event("input", { bubbles: true }));
  elements.promptBuilder.open = false;
  showToast("Prompt built from your design choices");
}

function surpriseStudioPrompt() {
  const pick = (values) => values[Math.floor(Math.random() * values.length)];
  elements.ideaSubject.value = pick(["a moonlit fox ranger", "a tiny robot gardener", "a dragon librarian", "a forest spirit", "a starship pilot", "a brave mushroom knight", "a seaside baker", "a friendly cave explorer"]);
  elements.ideaSilhouette.value = pick(["small and round", "tall with broad shoulders", "short with oversized ears", "slim with a long tail", "compact with little wings", "soft and fluffy"]);
  elements.ideaPose.value = pick(Array.from(elements.ideaPose.options).slice(1).map((option) => option.value));
  elements.ideaOutfit.value = pick(["a patchwork travel cloak", "bright overalls and a scarf", "light explorer armor", "a striped sweater", "a hood with tiny ear shapes", "a short cape with a simple clasp"]);
  elements.ideaExpression.value = pick(Array.from(elements.ideaExpression.options).slice(1).map((option) => option.value));
  elements.ideaMarkings.value = pick(["gold freckles and dark outlines", "striped sleeves and bright trim", "small star markings", "soft spots and a light belly", "metallic edge highlights", "two-tone fur with a bright tuft"]);
  elements.ideaAccessory.value = pick(["a tiny lantern", "a leaf-shaped satchel", "a wooden staff", "a book with a star on it", "a little flower", "a round shield"]);
  elements.ideaPalette.value = pick(Array.from(elements.ideaPalette.options).slice(1).map((option) => option.value));
  composeStudioPrompt();
}

function updateEditorResolution() {
  const targetSize = Number(elements.editorResolution.value);
  if (!draftProfile || ![32, 64, 128].includes(targetSize)) return;
  const oldSize = window.PixelArt.pixelSize(currentPixels);
  if (oldSize === targetSize) return;
  rememberPixels();
  currentPixels = window.PixelArt.resizePixels(currentPixels, targetSize);
  if (Array.isArray(draftProfile.generatedPixels)) {
    draftProfile.generatedPixels = window.PixelArt.resizePixels(draftProfile.generatedPixels, targetSize);
  }
  drawPixelCanvas();
  updateHistoryButtons();
  showToast("Editing canvas resized to " + targetSize + " × " + targetSize);
}

function transformSprite(operation) {
  if (!draftProfile) return;
  const size = window.PixelArt.pixelSize(currentPixels);
  const output = Array(size * size).fill(null);
  if (operation === "center") {
    let minX = size;
    let minY = size;
    let maxX = -1;
    let maxY = -1;
    currentPixels.forEach((pixel, index) => {
      if (!pixel) return;
      const x = index % size;
      const y = Math.floor(index / size);
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    });
    if (maxX < minX) return;
    const offsetX = Math.floor((size - (maxX - minX + 1)) / 2) - minX;
    const offsetY = Math.floor((size - (maxY - minY + 1)) / 2) - minY;
    currentPixels.forEach((pixel, index) => {
      if (!pixel) return;
      const x = index % size + offsetX;
      const y = Math.floor(index / size) + offsetY;
      if (x >= 0 && y >= 0 && x < size && y < size) output[y * size + x] = pixel;
    });
  } else {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const source = currentPixels[y * size + x];
        const target = operation === "flip-h" ? [size - 1 - x, y]
          : operation === "flip-v" ? [x, size - 1 - y]
            : [size - 1 - y, x];
        output[target[1] * size + target[0]] = source;
      }
    }
  }
  rememberPixels();
  currentPixels = output;
  drawPixelCanvas();
}

function colorDistance(left, right) {
  const a = [parseInt(left.slice(1, 3), 16), parseInt(left.slice(3, 5), 16), parseInt(left.slice(5, 7), 16)];
  const b = [parseInt(right.slice(1, 3), 16), parseInt(right.slice(3, 5), 16), parseInt(right.slice(5, 7), 16)];
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

function extractSpritePalette() {
  const histogram = new Map();
  const image = elements.referenceOverlay;
  if (!image.hidden && image.complete && image.naturalWidth > 0) {
    const sample = document.createElement("canvas");
    sample.width = 64;
    sample.height = 64;
    const context = sample.getContext("2d", { willReadFrequently: true });
    const scale = Math.min(64 / image.naturalWidth, 64 / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.drawImage(image, (64 - width) / 2, (64 - height) / 2, width, height);
    const data = context.getImageData(0, 0, 64, 64).data;
    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] < 112) continue;
      const quantize = (channel) => Math.max(0, Math.min(255, Math.round(channel / 32) * 32));
      const color = "#" + [quantize(data[index]), quantize(data[index + 1]), quantize(data[index + 2])]
        .map((channel) => channel.toString(16).padStart(2, "0")).join("");
      histogram.set(color, (histogram.get(color) || 0) + 1);
    }
  } else {
    const source = draftProfile ? currentPixels : activeProfile.pixels;
    source.forEach((color) => { if (color) histogram.set(color, (histogram.get(color) || 0) + 1); });
  }
  const candidates = Array.from(histogram.entries()).sort((a, b) => b[1] - a[1]).map(([color]) => color);
  extractedPixelPalette = [];
  for (const color of candidates) {
    if (extractedPixelPalette.every((existing) => colorDistance(color, existing) > 1500)) extractedPixelPalette.push(color);
    if (extractedPixelPalette.length >= 12) break;
  }
  if (!extractedPixelPalette.length) extractedPixelPalette = window.PixelArt.PALETTE.slice(0, 8);
  currentPixelPalette = extractedPixelPalette.slice();
  elements.paletteSourceNote.textContent = "Extracted " + extractedPixelPalette.length + " local colors from " + ((!image.hidden && image.complete && image.naturalWidth > 0) ? "your reference image." : "the current sprite.");
  renderPixelPalette();
  showToast("Palette extracted on this PC");
}

function applySpritePalette() {
  if (!draftProfile || !extractedPixelPalette.length) return;
  rememberPixels();
  currentPixels = currentPixels.map((color) => {
    if (!color) return null;
    let nearest = extractedPixelPalette[0];
    let distance = colorDistance(color, nearest);
    for (const candidate of extractedPixelPalette.slice(1)) {
      const nextDistance = colorDistance(color, candidate);
      if (nextDistance < distance) { nearest = candidate; distance = nextDistance; }
    }
    return nearest;
  });
  drawPixelCanvas();
  showToast("Your sprite now uses the extracted palette");
}

function exportSpritePng() {
  if (!draftProfile) return;
  const size = window.PixelArt.pixelSize(currentPixels);
  const scale = Number(elements.exportScale.value) || 4;
  const canvas = document.createElement("canvas");
  canvas.width = size * scale;
  canvas.height = size * scale;
  const context = canvas.getContext("2d");
  context.imageSmoothingEnabled = false;
  currentPixels.forEach((color, index) => {
    if (!color) return;
    context.fillStyle = color;
    context.fillRect((index % size) * scale, Math.floor(index / size) * scale, scale, scale);
  });
  canvas.toBlob((blob) => {
    if (!blob) { showToast("Could not export this sprite"); return; }
    const safeName = (draftProfile.name || "px-buddy-sprite").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || "px-buddy-sprite";
    saveBlobFile(safeName + "-" + (size * scale) + "px.png", blob);
  }, "image/png");
}

async function copyStudioPrompt() {
  const prompt = elements.studioPrompt.value.trim();
  if (!prompt) { showToast("Write or build a prompt first"); return; }
  try {
    await navigator.clipboard.writeText(prompt);
    showToast("Prompt copied to clipboard");
  } catch (_error) {
    showToast("Clipboard access is unavailable here");
  }
}

function isNativeSprite(pixels) {
  return Array.isArray(pixels) && pixels.length === 32 * 32
    && pixels.some((pixel) => pixel !== null)
    && pixels.every((pixel) => pixel === null || (typeof pixel === "string" && /^#[\da-f]{6}$/i.test(pixel)));
}

async function requestLocalCompanionArt(prompt, view = "front", signal) {
  const host = window.companionHost;
  if (!host?.generateCompanionImage) {
    if (!runningInElectron) return createBrowserGeneratedSprite(prompt, view);
    throw new Error("Open the PX Buddy desktop app to draw this creature.");
  }
  signal?.throwIfAborted();
  const direction = view === "back"
    ? ", rear view, character facing away from the viewer, back visible, no face"
    : ", front view, character facing toward the viewer, face visible";
  const requestId = signal ? crypto.randomUUID() : undefined;
  const abort = () => host.cancelCompanionImage?.(requestId);
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const generated = await host.generateCompanionImage(prompt.slice(0, 1200 - direction.length) + direction, NATIVE_SPRITE_MODEL, undefined, requestId);
    signal?.throwIfAborted();
    if (!isNativeSprite(generated?.pixels)) throw new Error("The image engine returned an empty or invalid sprite. Try generating it again.");
    return generated;
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}

async function createPreview() {
  if (imageGenerationInProgress) return;
  const prompt = elements.studioPrompt.value.trim();
  if (!prompt) {
    showToast("Write a short description first");
    elements.studioPrompt.focus();
    return;
  }
  if (prompt.length > 1200) {
    showToast("Keep the description under 1,200 characters");
    return;
  }
  imageGenerationInProgress = true;
  elements.saveCompanion.disabled = true;
  const modelId = NATIVE_SPRITE_MODEL;
  const generationStartedAt = performance.now();
  let elapsedTimer = null;
  try {
    if ((!localModelReady || localModelReadyFor !== modelId) && !await refreshLocalImageStatus()) {
      showToast(localModelError || "The included local model is not available.");
      return;
    }

    elements.createPreview.disabled = true;
    elements.expandPreview.disabled = true;
    elements.previewCard.setAttribute("aria-busy", "true");
    elements.previewAvatar.hidden = true;
    elements.previewLoading.hidden = false;
    elements.createPreview.innerHTML = "<span>✧</span> Making your companion…";
    elements.previewStatus.textContent = "GENERATING ART";
    elements.previewElapsed.hidden = false;
    elements.previewElapsed.textContent = "0.0s elapsed";
    elapsedTimer = window.setInterval(() => {
      elements.previewElapsed.textContent = ((performance.now() - generationStartedAt) / 1000).toFixed(1) + "s elapsed";
    }, 1000);

    const view = elements.companionFacing.value === "back" ? "back" : "front";
    const generated = await requestLocalCompanionArt(prompt, view);
    const elapsedSeconds = ((performance.now() - generationStartedAt) / 1000).toFixed(1);
    const timings = generated.timings || {};
    const timingParts = [];
    if (timings.provider) timingParts.push(timings.provider);
    if (timings.pipelineMs > 0) timingParts.push("setup " + (timings.pipelineMs / 1000).toFixed(1) + "s");
    if (timings.inferenceMs > 0) timingParts.push("inference " + (timings.inferenceMs / 1000).toFixed(1) + "s");
    elements.previewStatus.title = "Generation took " + elapsedSeconds + "s" + (timingParts.length ? " (" + timingParts.join(", ") + ")" : "");
    const requestedSize = Number(elements.editorResolution.value) || 32;
    const pixels = window.PixelArt.resizePixels(generated.pixels, requestedSize);
    const typedName = elements.studioName.value.trim();
    const color = inferColor(prompt);
    const profile = {
      id: "companion-" + Date.now(),
      name: (typedName || inferName(prompt) || "New Buddy").slice(0, 24),
      emoji: inferEmoji(prompt),
      color,
      kind: "custom",
      motion: "float",
      pixels,
      generatedPixels: pixels.slice(),
      vibe: inferVibe(prompt),
      prompt: prompt,
      petHudStyle: elements.petHudStyle.value || "pixel",
      petHudColor: elements.petHudColor.value || "#ffdc78",
      petHudScale: Number(elements.petHudScale.value) || 100,
      snack: (draftProfile || activeProfile).snack,
      view
    };
    renderPreview(profile);
    elements.previewStatus.textContent = !runningInElectron ? "BROWSER PIXELS · LOCAL PREVIEW" : generated.resolution === 32
      ? (requestedSize === 32 ? "AI PIXELS · 32 × 32" : "AI PIXELS · DETAIL EDIT")
      : "AI-GENERATED PIXELS";
    const skipped = Array.isArray(generated.ignoredWords) ? generated.ignoredWords : [];
    const promptNotes = [];
    if (generated.truncated) promptNotes.push("prompt shortened to fit the model");
    if (skipped.length) promptNotes.push("skipped " + skipped.join(", "));
    const resultMessage = promptNotes.length ? "Sprite ready; " + promptNotes.join("; ") : "Local 8-bit art is ready";
    showToast(resultMessage + " · " + elapsedSeconds + "s" + (timingParts.length ? " (" + timingParts.join(", ") + ")" : ""));
  } catch (error) {
    elements.previewStatus.textContent = "GENERATION FAILED";
    const message = String(error?.message || "Image generation failed.").slice(0, 180);
    showToast(message + " · " + ((performance.now() - generationStartedAt) / 1000).toFixed(1) + "s");
  } finally {
    if (elapsedTimer !== null) window.clearInterval(elapsedTimer);
    imageGenerationInProgress = false;
    elements.previewLoading.hidden = true;
    elements.previewElapsed.hidden = true;
    elements.previewAvatar.hidden = false;
    elements.previewCard?.removeAttribute("aria-busy");
    elements.expandPreview.disabled = false;
    elements.saveCompanion.disabled = !draftProfile;
    elements.createPreview.disabled = false;
    elements.createPreview.innerHTML = "<span>✧</span> Generate from description";
  }
}

function renderSavedProfiles() {
  const allProfiles = allSavedProfiles();
  elements.savedCount.textContent = allProfiles.length + " saved · " + desktopCompanionIds.size + " on desktop";
  elements.savedList.replaceChildren();
  if (!allProfiles.length) {
    const empty = document.createElement("p");
    empty.className = "saved-list-empty";
    empty.textContent = "Create or import a companion to start your collection.";
    elements.savedList.appendChild(empty);
    return;
  }
  allProfiles.forEach((profile) => {
    const card = document.createElement("article");
    card.className = "saved-card" + (activeProfile.id === profile.id ? " selected" : "");
    const choose = document.createElement("button");
    choose.type = "button";
    choose.className = "saved-card-select";
    choose.setAttribute("aria-label", "Select " + profile.name);
    choose.setAttribute("aria-pressed", String(activeProfile.id === profile.id));
    const icon = document.createElement("canvas");
    icon.className = "saved-sprite";
    icon.width = window.PixelArt.SIZE;
    icon.height = window.PixelArt.SIZE;
    icon.setAttribute("aria-hidden", "true");
    drawProfileCanvas(icon, profile);
    const name = document.createElement("span");
    name.className = "saved-name";
    name.textContent = profile.name;
    const vibe = document.createElement("span");
    vibe.className = "saved-vibe";
    vibe.textContent = profile.vibe;
    choose.append(icon, name, vibe);
    choose.addEventListener("click", () => {
      setActiveProfile(profile);
      const editingNewCompanion = draftProfile && !allProfiles.some((saved) => saved.id === draftProfile.id);
      if (editingNewCompanion || draftProfile?.id === profile.id) return;
      elements.studioPrompt.value = profile.prompt || "";
      renderPreview(profile);
    });
    const activeToggle = document.createElement("button");
    activeToggle.type = "button";
    const onDesktop = desktopCompanionIds.has(profile.id);
    activeToggle.className = "saved-desktop-toggle" + (onDesktop ? " is-active" : "");
    activeToggle.textContent = onDesktop ? "✓ On desktop" : "+ Add to desktop";
    activeToggle.setAttribute("aria-pressed", String(onDesktop));
    activeToggle.addEventListener("click", () => toggleDesktopCompanion(profile));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "saved-delete-button";
    remove.textContent = "×";
    remove.title = "Delete " + profile.name;
    remove.setAttribute("aria-label", remove.title);
    remove.addEventListener("click", () => {
      deletingCompanion = profile;
      elements.deleteCompanionNote.textContent = profile.name + " will be removed from Your Companions and the desktop.";
      elements.deleteCompanionDialog.showModal();
    });
    card.append(choose, activeToggle, remove);
    elements.savedList.appendChild(card);
  });
}

async function hydrateProfilesFromIndexedDB() {
  if (!window.PXBuddyLocalData?.get) return;
  try {
    const saved = await window.PXBuddyLocalData.get("companions.profiles");
    if (!Array.isArray(saved)) {
      if (profiles.length) persistProfilesLocally(profiles, true);
      return;
    }
    if (profilesChangedBeforeHydration) return;
    profiles = saved.map(normalizeProfile);
    desktopCompanionIds = new Set(Array.from(desktopCompanionIds).filter((id) => profiles.some((profile) => profile.id === id)));
    const activeId = readActiveProfileId();
    activeProfile = normalizeProfile(profiles.find((profile) => profile.id === activeId)
      || (activeId === DEFAULT_PROFILE.id && !starterDeleted ? DEFAULT_PROFILE : null)
      || profiles[0]
      || (starterDeleted ? CHAT_PROFILE : DEFAULT_PROFILE));
    setActiveProfile(activeProfile);
    if (!draftProfile) renderPreview(activeProfile);
    renderBattleProfiles();
    renderSavedProfiles();
  } catch (_error) { /* Keep the existing localStorage profiles available as a fallback. */ }
}

hydrateProfilesFromIndexedDB();

let deletingCompanion = null;
function deleteSavedCompanion(event) {
  event.preventDefault();
  const profile = deletingCompanion;
  if (!profile || !hasSavedCompanion(profile.id)) return;
  const next = profiles.filter((saved) => saved.id !== profile.id);
  const isStarter = profile.id === DEFAULT_PROFILE.id;
  if (isStarter) localStorage.setItem(STARTER_DELETED_STORAGE_KEY, "true");
  persistProfilesLocally(next);
  if (isStarter) starterDeleted = true;
  profiles = next;
  desktopCompanionIds.delete(profile.id);
  elements.deleteCompanionDialog.close();

  const remaining = allSavedProfiles();
  const replacement = remaining.find((saved) => desktopCompanionIds.has(saved.id)) || remaining[0] || CHAT_PROFILE;
  setActiveProfile(activeProfile.id === profile.id ? replacement : activeProfile);
  if (draftProfile?.id === profile.id) {
    elements.studioPrompt.value = activeProfile.prompt || "";
    renderPreview(activeProfile);
  }
  (elements.savedList.querySelector(".saved-card.selected .saved-card-select") || elements.createPreview).focus({ preventScroll: true });
  showToast("Deleted " + profile.name);
}

function saveDraft() {
  if (!draftProfile || imageGenerationInProgress) return;
  let placedOnDesktop = runningInElectron;
  profiles = profiles.filter((profile) => profile.id !== draftProfile.id);
  profiles.unshift(draftProfile);
  persistProfilesLocally(profiles);
  if (desktopCompanionIds.size < 6 || desktopCompanionIds.has(draftProfile.id)) desktopCompanionIds.add(draftProfile.id);
  else placedOnDesktop = false;
  setActiveProfile(draftProfile);
  elements.saveCompanion.textContent = "Saved ✓";
  if (runningInElectron) {
    elements.previewStatus.textContent = placedOnDesktop ? "ON YOUR DESKTOP" : "SAVED · PARTY FULL";
    showToast(placedOnDesktop ? draftProfile.name + " is now on your desktop" : "Saved this buddy; the six-companion desktop party is full");
  } else {
    elements.previewStatus.textContent = "SAVED · READY IN BROWSER";
    showToast(draftProfile.name + " is saved and ready in this browser");
  }
  setTimeout(() => { elements.saveCompanion.textContent = saveCompanionButtonLabel(); }, 1400);
}

function openStudioMenu() {
  if (!draftProfile || draftProfile.id === activeProfile.id) {
    elements.studioPrompt.value = activeProfile.prompt || "";
    elements.studioName.value = activeProfile.name;
    renderPreview(activeProfile);
  }
  switchView("studioView");
  elements.studioPrompt.focus();
}

let renamingProfileId = "";
function openRenameDialog(profile) {
  if (!profile) return;
  renamingProfileId = profile.id;
  elements.renameInput.value = profile.name;
  elements.renameDialog.showModal();
  elements.renameInput.focus();
  elements.renameInput.select();
}

function saveRenamedCompanion(event) {
  event.preventDefault();
  const name = elements.renameInput.value.trim().slice(0, 24);
  if (!name || !renamingProfileId) return;
  const source = profiles.find((profile) => profile.id === renamingProfileId)
    || (renamingProfileId === DEFAULT_PROFILE.id ? DEFAULT_PROFILE : null);
  if (!source) return;
  const renamed = Object.assign({}, source, { name });
  profiles = profiles.filter((profile) => profile.id !== renamingProfileId);
  profiles.unshift(renamed);
  persistProfilesLocally(profiles);
  if (renamingProfileId === DEFAULT_PROFILE.id) localStorage.setItem("pxbuddy.defaultName", name);
  if (draftProfile?.id === renamingProfileId) {
    draftProfile = normalizeProfile(renamed);
    elements.studioName.value = name;
    elements.previewName.textContent = name;
  }
  if (activeProfile.id === renamingProfileId) setActiveProfile(renamed);
  else { syncDesktopProfiles(); renderSavedProfiles(); }
  elements.renameDialog.close();
  showToast("Renamed to " + name);
  renamingProfileId = "";
}

function updatePetDraftSettings() {
  if (!draftProfile) renderPreview(activeProfile);
  draftProfile.petHudStyle = elements.petHudStyle.value;
  draftProfile.petHudColor = elements.petHudColor.value;
  draftProfile.petHudScale = Number(elements.petHudScale.value) || 100;
  elements.saveCompanion.disabled = false;
}

async function generatePetSnack() {
  const prompt = elements.petSnackPrompt.value.trim();
  if (!prompt) {
    showToast("Describe a snack first");
    elements.petSnackPrompt.focus();
    return;
  }
  if (!runningInElectron) {
    showToast("Snack generation is available in the desktop app");
    return;
  }
  if (imageGenerationInProgress) {
    showToast("Wait for the current art generation to finish first");
    return;
  }
  imageGenerationInProgress = true;
  elements.createPreview.disabled = true;
  elements.generateSnack.disabled = true;
  elements.generateSnack.textContent = "Making…";
  try {
    if ((!localModelReady || localModelReadyFor !== NATIVE_SPRITE_MODEL) && !await refreshLocalImageStatus()) throw new Error(localModelError);
    const description = "single centered 8-bit pixel-art food snack icon, " + prompt + ", clean bold outline, transparent background, no plate, no text";
    const generated = window.companionHost?.generateCompanionImage
      ? await window.companionHost.generateCompanionImage(description, NATIVE_SPRITE_MODEL)
      : createBrowserGeneratedSprite(description, "front");
    if (!draftProfile) renderPreview(activeProfile);
    const snack = { name: prompt.slice(0, 32), pixels: shrinkSnackPixels(generated.pixels) };
    draftProfile.snack = snack;
    drawSnack(elements.petSnackPreview, snack.pixels);
    elements.petSnackName.textContent = snack.name;
    elements.saveCompanion.disabled = false;
    showToast("Your snack sprite is ready");
  } catch (error) {
    showToast(String(error?.message || "Snack generation failed.").slice(0, 140));
  } finally {
    imageGenerationInProgress = false;
    elements.createPreview.disabled = false;
    elements.generateSnack.disabled = false;
    elements.generateSnack.textContent = "Generate snack";
  }
}

const chatPromptGroups = [
  [
    ["Count words", "Count words: The little robot drew a map."],
    ["Tidy a list", "Remove duplicate lines: Apples\nBananas\nApples"],
    ["Format JSON", 'Format JSON: {"name":"PX Buddy","ready":true}'],
    ["Turn lines into a checklist", "Turn lines into a checklist: Pack lunch\nFill water bottle\nGrab notebook"]
  ],
  [
    ["Convert inches to cm", "Convert units: 12 inches to cm"],
    ["Make a QR code", "Make a QR code: https://example.com"],
    ["Check color contrast", "Contrast ratio: #222222 #ffffff"],
    ["Build a color breakdown", "Color inspector: #6a54a8"]
  ],
  [
    ["Tell me a joke", "Tell me a joke"],
    ["Give me a riddle", "Give me a riddle"],
    ["Share a fun fact", "Share a fun fact"],
    ["Tell a short story", "Tell me a short story"]
  ]
];
let previousChatPrompts = new Set();

function renderChatSuggestions() {
  const prompts = chatPromptGroups.map((group) => {
    const choices = group.filter(([, prompt]) => !previousChatPrompts.has(prompt));
    return choices[Math.floor(Math.random() * choices.length)];
  });
  previousChatPrompts = new Set(prompts.map(([, prompt]) => prompt));
  elements.chatSuggestions.replaceChildren(...prompts.map(([label, prompt]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", () => {
      elements.chatInput.value = prompt;
      elements.chatInput.focus();
    });
    return button;
  }));
  elements.chatSuggestions.hidden = false;
}

function clearChat() {
  toolMatches.hidden = true;
  if (chatImageDialog.open) chatImageDialog.close();
  elements.messages.replaceChildren();
  releaseImagePreviews(chatPreviewUrls);
  appendMessage("assistant", "Fresh start. What shall we work on?");
  renderChatSuggestions();
}

function updateOverlayVisibilityButton(visible) {
  overlayVisible = Boolean(visible);
  elements.toggleDesktopCompanion.textContent = overlayVisible ? "Hide pet" : "Show pet";
  elements.toggleDesktopCompanion.title = overlayVisible ? "Hide desktop companion" : "Show desktop companion";
  elements.toggleDesktopCompanion.setAttribute("aria-label", elements.toggleDesktopCompanion.title);
}

elements.tabs.forEach((tab) => tab.addEventListener("click", () => tab.dataset.view === "studioView" ? openStudioMenu() : switchView(tab.dataset.view)));
document.getElementById("openToolLibrary").addEventListener("click", () => openToolCategoryFromChat("overview"));
elements.toolSearch.addEventListener("input", renderNativeToolLibrary);
elements.refreshInterface.addEventListener("click", async () => {
  elements.refreshInterface.classList.add("is-refreshing");
  try {
    if (!elements.chatSuggestions.hidden) renderChatSuggestions();
    updateSkyClock();
    setAvatar(elements.activeAvatar, elements.activeAvatarWrap, activeProfile);
    updateMessageAvatars();
    renderSavedProfiles();
    renderNativeToolLibrary();
    renderChatToolCategories();
    drawSidekickGame();
    if (!imageGenerationInProgress) await refreshLocalImageStatus();
    window.companionHost?.getOverlayVisibility().then(updateOverlayVisibilityButton).catch(() => {});
    showToast("PX Buddy is up to date");
  } catch (_error) { showToast("PX Buddy refreshed what is available"); }
  finally { elements.refreshInterface.classList.remove("is-refreshing"); }
});
elements.supportCreator.addEventListener("click", () => openCreatorLink(supportLinks.tipPage || DEFAULT_SUPPORT_URL));
elements.supportBack.addEventListener("click", () => switchView("companionView"));
elements.saveSupportLinks.addEventListener("click", saveSupportLinks);
elements.openSupportPage.addEventListener("click", () => openCreatorLink(supportLinks.tipPage));
elements.openSupportSettings.addEventListener("click", () => {
  switchView("settingsView");
  requestAnimationFrame(() => { elements.supportLinksSettings.scrollIntoView({ behavior: "smooth", block: "start" }); elements.supportPageUrl.focus({ preventScroll: true }); });
});
updateSupportPage();
elements.toolAttachFiles.addEventListener("click", () => elements.fileInput.click());
elements.runNativeTool.addEventListener("click", runSelectedNativeTool);
elements.attachButton.addEventListener("click", () => elements.fileInput.click());
elements.fileInput.addEventListener("change", () => addFiles(elements.fileInput.files));
elements.chatForm.addEventListener("submit", submitChat);
document.getElementById("clearChat").addEventListener("click", clearChat);
document.getElementById("createPreview").addEventListener("click", createPreview);
elements.importSpriteImage.addEventListener("click", () => elements.spriteImportInput.click());
elements.spriteImportInput.addEventListener("change", () => importSpriteImage(elements.spriteImportInput.files[0]));
elements.importDetail?.addEventListener("input", () => {
  const detail = Number(elements.importDetail.value) || 0;
  if (elements.importDetailValue) elements.importDetailValue.textContent = detail + "%";
  if (importedImageSource && draftProfile?.sourceImage) scheduleImportedImageDetail(detail);
});
elements.replaceModelColor.addEventListener("click", replaceSelectedModelColor);
elements.saveCompanion.addEventListener("click", saveDraft);
elements.expandPreview.addEventListener("click", openExpandedPreview);
elements.closeExpandedPreview.addEventListener("click", () => elements.companionPreviewDialog.close());
elements.companionPreviewDialog.addEventListener("click", (event) => {
  if (event.target === elements.companionPreviewDialog) elements.companionPreviewDialog.close();
});
document.getElementById("editCompanion").addEventListener("click", openStudioMenu);
elements.renameCompanion.addEventListener("click", () => openRenameDialog(activeProfile));
elements.cancelRename.addEventListener("click", () => elements.renameDialog.close());
elements.renameForm.addEventListener("submit", saveRenamedCompanion);
elements.deleteCompanionForm.addEventListener("submit", deleteSavedCompanion);
elements.cancelDeleteCompanion.addEventListener("click", () => elements.deleteCompanionDialog.close());
elements.deleteCompanionDialog.addEventListener("close", () => { deletingCompanion = null; });
document.getElementById("aboutButton").addEventListener("click", () => showToast("The built-in image model runs on this PC. Prompts and art are not uploaded."));

refreshLocalImageStatus();

document.getElementById("characterOptions").addEventListener("click", (event) => {
  const motionButton = event.target.closest("[data-motion]");
  if (motionButton && !motionButton.disabled) {
    updateDraftCustomization("motion", motionButton.dataset.motion);
  }
});

elements.composePrompt.addEventListener("click", composeStudioPrompt);
elements.surprisePrompt.addEventListener("click", surpriseStudioPrompt);
elements.petHudStyle.addEventListener("change", updatePetDraftSettings);
elements.petHudColor.addEventListener("input", updatePetDraftSettings);
elements.petHudScale.addEventListener("input", updatePetDraftSettings);
elements.companionVoicePitch.addEventListener("input", updateVoicePitch);
elements.previewCompanionVoice.addEventListener("click", previewVoice);
elements.generateSnack.addEventListener("click", generatePetSnack);
elements.editorResolution.addEventListener("change", updateEditorResolution);
elements.flipHorizontal.addEventListener("click", () => transformSprite("flip-h"));
elements.flipVertical.addEventListener("click", () => transformSprite("flip-v"));
elements.rotateSprite.addEventListener("click", () => transformSprite("rotate"));
elements.centerSprite.addEventListener("click", () => transformSprite("center"));
elements.exportSprite.addEventListener("click", exportSpritePng);
elements.extractPalette.addEventListener("click", extractSpritePalette);
elements.applyPalette.addEventListener("click", applySpritePalette);
elements.copyPrompt.addEventListener("click", copyStudioPrompt);
elements.restoreGenerated.addEventListener("click", () => {
  if (!draftProfile?.generatedPixels) return;
  rememberPixels();
  draftProfile.kind = "custom";
  currentPixels = window.PixelArt.resizePixels(draftProfile.generatedPixels, window.PixelArt.pixelSize(currentPixels));
  draftProfile.pixels = currentPixels.slice();
  setAvatar(elements.previewAvatar, elements.previewAvatarWrap, draftProfile);
  drawPixelCanvas();
  updateAppearanceButtons();
  showToast("Original artwork restored");
});

document.querySelectorAll("[data-draw-tool]").forEach((button) => {
  button.addEventListener("click", () => setDrawingTool(button.dataset.drawTool));
});

elements.pixelCanvas.addEventListener("pointerdown", (event) => {
  if (!draftProfile || event.button !== 0) return;
  event.preventDefault();
  const { x, y, index } = pixelIndexAt(event);
  if (drawingTool === "eyedropper") {
    if (currentPixels[index]) selectPixelColor(currentPixels[index]);
    setDrawingTool("pencil");
    return;
  }
  rememberPixels();
  if (drawingTool === "fill") {
    if (fillPixels(x, y, selectedPixelColor)) drawPixelCanvas();
    return;
  }
  isPainting = true;
  elements.pixelCanvas.setPointerCapture(event.pointerId);
  paintPixel(x, y, drawingTool === "eraser" ? null : selectedPixelColor);
});

elements.pixelCanvas.addEventListener("pointermove", (event) => {
  if (!isPainting || !draftProfile) return;
  const { x, y } = pixelIndexAt(event);
  paintPixel(x, y, drawingTool === "eraser" ? null : selectedPixelColor);
});

elements.pixelCanvas.addEventListener("pointerup", () => { isPainting = false; });
elements.pixelCanvas.addEventListener("pointercancel", () => { isPainting = false; });
elements.undoPixel.addEventListener("click", undoPixels);
elements.redoPixel.addEventListener("click", redoPixels);
elements.customColor.addEventListener("input", () => selectPixelColor(elements.customColor.value));
elements.mirrorPixels.addEventListener("click", () => {
  mirrorPainting = !mirrorPainting;
  elements.mirrorPixels.classList.toggle("selected", mirrorPainting);
  elements.mirrorPixels.setAttribute("aria-pressed", String(mirrorPainting));
  elements.mirrorPixels.textContent = mirrorPainting ? "Mirror on" : "Mirror off";
});
elements.clearPixels.addEventListener("click", () => {
  if (!draftProfile || currentPixels.every((pixel) => pixel === null)) return;
  rememberPixels();
  currentPixels = Array(currentPixels.length).fill(null);
  drawPixelCanvas();
});

document.getElementById("loadReference").addEventListener("click", () => elements.referenceInput.click());
elements.referenceInput.addEventListener("change", () => setReferenceImage(elements.referenceInput.files[0]));
elements.referenceOpacity.addEventListener("input", () => {
  elements.referenceOverlay.style.opacity = String(Number(elements.referenceOpacity.value) / 100);
});
elements.toggleReference.addEventListener("click", () => {
  elements.referenceOverlay.hidden = !elements.referenceOverlay.hidden;
  elements.toggleReference.textContent = elements.referenceOverlay.hidden ? "Show" : "Hide";
});
elements.removeReference.addEventListener("click", removeReferenceImage);

elements.toggleDesktopCompanion.addEventListener("click", async () => {
  if (!window.companionHost) {
    showToast("The desktop pet is available in the Electron app");
    return;
  }
  const nextVisible = !overlayVisible;
  const result = await window.companionHost.setOverlayVisible(nextVisible);
  updateOverlayVisibilityButton(result);
});

window.companionHost?.onNavigate((view) => {
  if (view === "studioView") openStudioMenu();
  else if (view === "toolsView") switchView("toolsView");
  else if (view === "gamesView") switchView("gamesView");
  else { switchView("companionView"); elements.chatInput.focus(); }
});
window.companionHost?.onCompanionPromptRequest((request) => {
  processOverlayPrompt(request).catch((error) => {
    const requestId = typeof request?.requestId === "string" ? request.requestId : "";
    const message = error instanceof Error ? error.message : "I couldn't finish that request.";
    appendMessage("assistant", message);
    if (requestId) window.companionHost?.replyToCompanionPrompt(requestId, message);
  });
});
// Bridge the optional browser extension to the same local chat/tool pipeline
// used by the desktop overlay. The extension only sends text requests here;
// files and advanced tools remain available in the full PX Buddy page.
window.addEventListener("message", (event) => {
  if (runningInElectron || event.source !== window || event.origin !== location.origin) return;
  const message = event.data;
  if (!message || message.source !== "px-buddy-extension") return;
  if (message.type === "extension-present") {
    // The extension owns the in-page sprite when installed, avoiding a
    // duplicate companion on the PX Buddy tab itself.
    browserExtensionPresent = true;
    if (elements.browserCompanionLayer) elements.browserCompanionLayer.hidden = true;
    return;
  }
  if (message.type === "request-profile") {
    publishExtensionProfile();
    return;
  }
  if (message.type === "chat-request" && typeof message.requestId === "string") {
    processOverlayPrompt({ requestId: message.requestId, prompt: String(message.prompt || "").slice(0, 600), files: [] })
      .then((response) => window.postMessage({ source: "px-buddy", type: "extension-chat-response", requestId: message.requestId, response: response || "Done." }, "*"))
      .catch((error) => window.postMessage({ source: "px-buddy", type: "extension-chat-response", requestId: message.requestId, response: error instanceof Error ? error.message : "I couldn't finish that request." }, "*"));
  }
});
window.companionHost?.onOverlayVisibilityChange(updateOverlayVisibilityButton);
window.companionHost?.getOverlayVisibility().then(updateOverlayVisibilityButton).catch(() => {});
renderNativeToolLibrary();
renderChatToolCategories();

document.querySelectorAll("[data-window]").forEach((button) => {
  button.addEventListener("click", () => window.companionHost?.controlWindow(button.dataset.window));
});

elements.chatCard.addEventListener("dragover", (event) => {
  event.preventDefault();
  elements.chatCard.classList.add("dragover");
});
elements.chatCard.addEventListener("dragleave", (event) => {
  if (!elements.chatCard.contains(event.relatedTarget)) elements.chatCard.classList.remove("dragover");
});
elements.chatCard.addEventListener("drop", (event) => {
  event.preventDefault();
  elements.chatCard.classList.remove("dragover");
  addFiles(event.dataTransfer.files);
});

renderPixelPalette();
setActiveProfile(activeProfile);
setupBrowserCompanion();
renderChatSuggestions();
drawPixelCanvas();
resetSidekickGame(false);
setAvatar(elements.previewAvatar, elements.previewAvatarWrap, DEFAULT_PROFILE);
updateAppearanceButtons();
updateHistoryButtons();
updateOverlayVisibilityButton(true);
initializeDocumentStudio();
