/* Offline art, audio, print, and data tools. */
(() => {
  const registry = window.PXBUDDY_EXTRA_TOOLS ||= {};
  const fileOptions = { acceptsFiles: true, requiresFile: true, inputRequired: false };
  const maxPixels = 16_000_000;

  function numberOption(text, key, fallback, min, max) {
    const value = new RegExp("\\b" + key + "\\s*=\\s*([^\\s,;]+)", "i").exec(text)?.[1];
    if (value === undefined) return fallback;
    const number = Number(value);
    if (!Number.isInteger(number) || number < min || number > max) {
      throw new Error(key + " must be a whole number from " + min + " to " + max + ".");
    }
    return number;
  }

  function matchWordOption(text, key, choices, fallback) {
    const value = new RegExp("\\b" + key + "\\s*=\\s*([^\\s,;]+)", "i").exec(text)?.[1]?.toLowerCase() || fallback;
    if (!choices.includes(value)) throw new Error(key + " must be " + choices.join(" or ") + ".");
    return value;
  }

  function allFiles(context, min, max, kind) {
    const files = requireLocalFiles(context, min, kind);
    if (files.length > max) throw new Error("Attach at most " + max + " " + kind + (max === 1 ? "." : "s."));
    return files;
  }

  function sizedCanvas(width, height) {
    if (!width || !height || width > 8192 || height > 8192 || width * height > maxPixels) {
      throw new Error("Keep the image within 8192 pixels per side and 16 megapixels total.");
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  async function imageBitmap(file) {
    let bitmap;
    try { bitmap = await createImageBitmap(file); }
    catch (_error) { throw new Error("PX Buddy could not decode " + file.name + " as an image."); }
    if (bitmap.width > 8192 || bitmap.height > 8192 || bitmap.width * bitmap.height > maxPixels) {
      bitmap.close();
      throw new Error(file.name + " must be within 8192 pixels per side and 16 megapixels total.");
    }
    return bitmap;
  }

  async function withImage(context, use) {
    const [file] = allFiles(context, 1, 1, "image");
    const bitmap = await imageBitmap(file);
    try { return await use(bitmap, file); }
    finally { bitmap.close(); }
  }

  function blobResult(message, output, fileName, fileBlob) {
    return { message, output, fileName, fileBlob };
  }

  function textResult(message, output, fileName) {
    return x2Result(message, output, fileName, fileName ? output : undefined);
  }

  function zipArchive() {
    if (!window.JSZip) throw new Error("The local ZIP module is unavailable.");
    return new window.JSZip();
  }

  async function packSprites(text, context) {
    const files = allFiles(context, 2, 48, "image");
    const columns = Math.min(files.length, numberOption(text, "columns", Math.ceil(Math.sqrt(files.length)), 1, 48));
    const gap = numberOption(text, "gap", 0, 0, 64);
    const dimensions = [];
    for (const file of files) {
      const bitmap = await imageBitmap(file);
      dimensions.push({ width: bitmap.width, height: bitmap.height });
      bitmap.close();
    }
    const cellWidth = Math.max(...dimensions.map(({ width }) => width));
    const cellHeight = Math.max(...dimensions.map(({ height }) => height));
    const rows = Math.ceil(files.length / columns);
    const canvas = sizedCanvas(columns * cellWidth + (columns - 1) * gap, rows * cellHeight + (rows - 1) * gap);
    const draw = canvas.getContext("2d");
    const frames = [];
    for (const [index, file] of files.entries()) {
      const bitmap = await imageBitmap(file);
      const x = (index % columns) * (cellWidth + gap);
      const y = Math.floor(index / columns) * (cellHeight + gap);
      try { draw.drawImage(bitmap, x, y); }
      finally { bitmap.close(); }
      frames.push({ name: file.name, x, y, ...dimensions[index] });
    }
    const layout = { image: "sprite-sheet.png", width: canvas.width, height: canvas.height, cellWidth, cellHeight, columns, rows, gap, frames };
    const zip = zipArchive();
    const image = await canvasToBlob(canvas);
    zip.file(layout.image, await image.arrayBuffer());
    zip.file("sprite-sheet.json", JSON.stringify(layout, null, 2));
    return blobResult("Packed " + frames.length + " sprites in attachment order.", canvas.width + " × " + canvas.height + " PNG with a JSON map", "sprite-sheet.zip", await zip.generateAsync({ type: "blob" }));
  }

  async function cutSprites(text, context) {
    return withImage(context, async (bitmap) => {
      const width = numberOption(text, "width", 32, 1, bitmap.width);
      const height = numberOption(text, "height", 32, 1, bitmap.height);
      const gap = numberOption(text, "gap", 0, 0, 64);
      const margin = numberOption(text, "margin", 0, 0, 128);
      const columns = Math.floor((bitmap.width - margin * 2 + gap) / (width + gap));
      const rows = Math.floor((bitmap.height - margin * 2 + gap) / (height + gap));
      const count = numberOption(text, "frames", columns * rows, 1, 120);
      if (columns < 1 || rows < 1 || count < 1 || count > 120 || count > columns * rows) {
        throw new Error("Choose frame settings that fit this image and export at most 120 frames.");
      }
      const canvas = sizedCanvas(width, height);
      const draw = canvas.getContext("2d");
      const zip = zipArchive();
      for (let index = 0; index < count; index += 1) {
        const x = margin + (index % columns) * (width + gap);
        const y = margin + Math.floor(index / columns) * (height + gap);
        draw.clearRect(0, 0, width, height);
        draw.drawImage(bitmap, x, y, width, height, 0, 0, width, height);
        const blob = await canvasToBlob(canvas);
        zip.file("frame-" + String(index + 1).padStart(3, "0") + ".png", await blob.arrayBuffer());
      }
      return blobResult("Cut " + count + " frames from the sheet.", width + " × " + height + " pixels per frame", "sprite-frames.zip", await zip.generateAsync({ type: "blob" }));
    });
  }

  async function outlineSprite(text, context) {
    return withImage(context, async (bitmap, file) => {
      const size = numberOption(text, "size", 1, 1, 12);
      const color = /\bcolor\s*=\s*([^\s,;]+)/i.exec(text)?.[1] || "#231d2d";
      if (!/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(color)) throw new Error("Use a HEX color such as color=#231d2d.");
      const canvas = sizedCanvas(bitmap.width + size * 2, bitmap.height + size * 2);
      const offsets = [];
      for (let y = -size; y <= size; y += 1) {
        for (let x = -size; x <= size; x += 1) {
          if (Math.abs(x) + Math.abs(y) <= size) offsets.push([x, y]);
        }
      }
      if (canvas.width * canvas.height * offsets.length > 72_000_000) {
        throw new Error("Use a smaller image or a thinner outline for this effect.");
      }
      const draw = canvas.getContext("2d");
      for (const [x, y] of offsets) draw.drawImage(bitmap, x + size, y + size);
      draw.globalCompositeOperation = "source-in";
      draw.fillStyle = color;
      draw.fillRect(0, 0, canvas.width, canvas.height);
      draw.globalCompositeOperation = "source-over";
      draw.drawImage(bitmap, size, size);
      return imageFileResult(file, canvas, "Added a " + size + " px outline while keeping the background transparent.");
    });
  }

  async function repeatImageTile(text, context) {
    return withImage(context, async (bitmap, file) => {
      const columns = numberOption(text, "columns", 3, 1, 16);
      const rows = numberOption(text, "rows", 3, 1, 16);
      const canvas = sizedCanvas(bitmap.width * columns, bitmap.height * rows);
      const draw = canvas.getContext("2d");
      draw.fillStyle = draw.createPattern(bitmap, "repeat");
      draw.fillRect(0, 0, canvas.width, canvas.height);
      return imageFileResult(file, canvas, "Repeated the tile in a " + columns + " × " + rows + " grid to reveal visible seams.");
    });
  }

  async function compareImages(text, context) {
    const [first, second] = allFiles(context, 2, 2, "image");
    const tolerance = numberOption(text, "tolerance", 0, 0, 255);
    const a = await imageBitmap(first);
    try {
      const b = await imageBitmap(second);
      try {
        if (a.width !== b.width || a.height !== b.height) throw new Error("Both images need the same pixel dimensions.");
        const canvas = sizedCanvas(a.width, a.height);
        const draw = canvas.getContext("2d", { willReadFrequently: true });
        draw.drawImage(a, 0, 0);
        const left = draw.getImageData(0, 0, a.width, a.height).data;
        draw.clearRect(0, 0, a.width, a.height);
        draw.drawImage(b, 0, 0);
        const right = draw.getImageData(0, 0, a.width, a.height).data;
        const difference = draw.createImageData(a.width, a.height);
        let changed = 0;
        for (let index = 0; index < left.length; index += 4) {
          const delta = Math.max(
            Math.abs(left[index] - right[index]),
            Math.abs(left[index + 1] - right[index + 1]),
            Math.abs(left[index + 2] - right[index + 2]),
            Math.abs(left[index + 3] - right[index + 3])
          );
          if (delta <= tolerance) continue;
          changed += 1;
          difference.data[index] = 238;
          difference.data[index + 1] = 45;
          difference.data[index + 2] = 105;
          difference.data[index + 3] = 255;
        }
        draw.putImageData(difference, 0, 0);
        const count = a.width * a.height;
        const output = changed + " of " + count + " pixels changed (" + (100 * changed / count).toFixed(2) + "%).";
        return blobResult("Compared the images. Pink marks changed pixels.", output, "image-difference.png", await canvasToBlob(canvas));
      } finally { b.close(); }
    } finally { a.close(); }
  }

  function makeSpriteCss(text) {
    const width = numberOption(text, "width", 32, 1, 8192);
    const height = numberOption(text, "height", 32, 1, 8192);
    const frames = numberOption(text, "frames", 8, 2, 120);
    const fps = numberOption(text, "fps", 8, 1, 60);
    const duration = (frames / fps).toFixed(4);
    const output = [
      ".pixel-sprite {",
      "  width: " + width + "px;",
      "  height: " + height + "px;",
      '  background: url("sprite-strip.png") 0 0 / ' + (width * frames) + "px " + height + "px no-repeat;",
      "  image-rendering: pixelated;",
      "  animation: play-sprite " + duration + "s steps(" + frames + ") infinite;",
      "}",
      "@keyframes play-sprite { to { background-position-x: -" + (width * frames) + "px; } }",
      "@media (prefers-reduced-motion: reduce) { .pixel-sprite { animation: none; } }"
    ].join("\n");
    return textResult("Created CSS for a single horizontal sprite strip.", output, "sprite-animation.css");
  }

  function audioBuffer(channels, length, rate) {
    if (length < 1 || length > rate * 300) throw new Error("Keep audio output under five minutes.");
    return new AudioBuffer({ numberOfChannels: channels, length, sampleRate: rate });
  }

  function wavResult(message, details, name, buffer) {
    return blobResult(message, details, name, x2AudioWav(buffer));
  }

  async function exportAudioClip(context, mode) {
    const [file] = allFiles(context, 1, 1, "audio file");
    const source = await x2DecodeAudio(file);
    const mono = mode === "mono";
    const result = audioBuffer(mono ? 1 : Math.min(2, source.numberOfChannels), source.length, source.sampleRate);
    if (mono) {
      const output = result.getChannelData(0);
      for (let index = 0; index < source.numberOfChannels; index += 1) {
        const input = source.getChannelData(index);
        for (let sample = 0; sample < input.length; sample += 1) output[sample] += input[sample] / source.numberOfChannels;
      }
    } else {
      if (source.numberOfChannels > 2) throw new Error("Use a mono or stereo file, or convert this file to mono first.");
      for (let index = 0; index < result.numberOfChannels; index += 1) {
        result.copyToChannel(source.getChannelData(index), index);
        result.getChannelData(index).reverse();
      }
    }
    return wavResult(mono ? "Mixed the channels to mono." : "Reversed the audio.", result.duration.toFixed(2) + " seconds", mono ? "mono.wav" : "reversed.wav", result);
  }

  async function joinAudio(context) {
    const files = allFiles(context, 2, 8, "audio file");
    const rate = 44100;
    const decoder = new OfflineAudioContext(2, 1, rate);
    const sources = [];
    let length = 0;
    for (const file of files) {
      let audio;
      try { audio = await decoder.decodeAudioData(await file.arrayBuffer()); }
      catch (_error) { throw new Error("PX Buddy could not decode " + file.name + " as audio."); }
      if (audio.numberOfChannels > 2) throw new Error("Use mono or stereo audio files.");
      length += audio.length;
      if (length > rate * 300) throw new Error("Keep the combined audio under five minutes.");
      sources.push(audio);
    }
    const channels = Math.max(...sources.map((source) => source.numberOfChannels));
    const target = audioBuffer(channels, length, rate);
    let offset = 0;
    for (const source of sources) {
      for (let channel = 0; channel < channels; channel += 1) {
        target.copyToChannel(source.getChannelData(Math.min(channel, source.numberOfChannels - 1)), channel, offset);
      }
      offset += source.length;
    }
    return wavResult("Joined " + sources.length + " clips in attachment order.", target.duration.toFixed(2) + " seconds", "joined-audio.wav", target);
  }

  function makeClickTrack(text) {
    const bpm = numberOption(text, "bpm", 120, 30, 300);
    const bars = numberOption(text, "bars", 4, 1, 64);
    const meter = numberOption(text, "beats", 4, 1, 12);
    const rate = 44100;
    const step = rate * 60 / bpm;
    const output = audioBuffer(1, Math.round(step * bars * meter), rate);
    const samples = output.getChannelData(0);
    const clickLength = Math.floor(rate * .055);
    for (let beat = 0; beat < bars * meter; beat += 1) {
      const offset = Math.round(beat * step);
      const accented = beat % meter === 0;
      const frequency = accented ? 1320 : 880;
      for (let index = 0; index < clickLength; index += 1) {
        const time = index / rate;
        const envelope = Math.min(1, index / 80) * Math.exp(-time * 78);
        samples[offset + index] = Math.sin(2 * Math.PI * frequency * time) * envelope * (accented ? .55 : .35);
      }
    }
    return wavResult("Generated a click track with the first beat of each bar accented.", bpm + " BPM · " + bars + " bars · " + meter + " beats per bar", "metronome.wav", output);
  }

  function noteFrequencies(text) {
    const entries = text.trim().split(/[\s,]+/).filter(Boolean);
    if (!entries.length || entries.length > 128) throw new Error("Enter up to 128 notes, such as C4 F#4 Bb5 A4.");
    const offsets = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    const output = entries.map((entry) => {
      const match = /^([A-Ga-g])([#b♯♭]?)(-1|[0-9])$/.exec(entry);
      if (!match) throw new Error("Use a note and octave, such as C4, F#4, or Bb5.");
      const [, note, accidental, octave] = match;
      const shift = /[#♯]/.test(accidental) ? 1 : /[b♭]/.test(accidental) ? -1 : 0;
      const midi = 12 * (Number(octave) + 1) + offsets[note.toUpperCase()] + shift;
      return entry + " · " + (440 * 2 ** ((midi - 69) / 12)).toFixed(3) + " Hz";
    });
    return textResult("Calculated equal-tempered pitch with A4 tuned to 440 Hz.", output.join("\n"), "note-frequencies.txt");
  }

  async function readCsv(text, context) {
    const files = context?.files || [];
    if (files.length > 1) throw new Error("Attach one CSV file.");
    if (files[0]?.size > 2_000_000) throw new Error("Keep the CSV under 2 MB.");
    const [options, csv] = files.length ? [text, await files[0].text()] : x2Documents(text, "Enter the options, then a line with ---, then paste the CSV.");
    if (csv.length > 2_000_000) throw new Error("Keep the CSV under 2 million characters.");
    const [headers, ...rows] = x2CsvParse(csv);
    if (!headers?.length || !rows.length) throw new Error("Provide a CSV with headers and at least one row.");
    const normalized = headers.map((header) => header.trim().toLowerCase());
    if (normalized.some((name) => !name) || new Set(normalized).size !== headers.length) throw new Error("Use distinct, nonempty column headers.");
    if (rows.some((row) => row.length !== headers.length)) throw new Error("Every CSV row must have the same number of columns as the header.");
    const getColumn = (key) => {
      const name = new RegExp("^\\s*" + key + "\\s*=\\s*([^\\r\\n]+)", "im").exec(options)?.[1]?.trim();
      const index = normalized.indexOf(name?.toLowerCase());
      if (index < 0) throw new Error("Put " + key + "=Column name on its own line and match an existing column.");
      return index;
    };
    return { headers, rows, getColumn };
  }

  async function pivotCount(text, context) {
    const { headers, rows, getColumn } = await readCsv(text, context);
    const down = getColumn("row");
    const across = getColumn("column");
    if (down === across) throw new Error("Choose two different CSV columns.");
    const names = [...new Set(rows.map((row) => row[across]))];
    const groups = new Map();
    for (const row of rows) {
      const label = row[down];
      if (!groups.has(label)) groups.set(label, new Map());
      const group = groups.get(label);
      group.set(row[across], (group.get(row[across]) || 0) + 1);
    }
    if (names.length > 100 || groups.size * names.length > 120_000) throw new Error("Choose columns with fewer unique values for a smaller pivot table.");
    const output = [[headers[down], ...names.map((value) => value || "(blank)")]];
    for (const [label, group] of groups) output.push([label, ...names.map((value) => group.get(value) || 0)]);
    return textResult("Counted how often each pair of values occurs.", x2CsvWrite(output), "pivot-counts.csv");
  }

  async function unpivot(text, context) {
    const { headers, rows, getColumn } = await readCsv(text, context);
    const id = getColumn("id");
    const columns = headers.map((_, index) => index).filter((index) => index !== id);
    if (!columns.length || rows.length * columns.length > 120_000) throw new Error("Provide one ID and at least one value column, with at most 120,000 output rows.");
    const output = [[headers[id], "Field", "Value"]];
    for (const row of rows) {
      for (const column of columns) output.push([row[id], headers[column], row[column]]);
    }
    return textResult("Unpivoted the table into " + (output.length - 1) + " detail rows.", x2CsvWrite(output), "unpivoted.csv");
  }

  async function runningTotal(text, context) {
    const { headers, rows, getColumn } = await readCsv(text, context);
    const column = getColumn("column");
    let sum = 0;
    const output = [[...headers, headers[column] + " total"]];
    for (const [index, row] of rows.entries()) {
      const cell = row[column].trim();
      const value = Number(cell);
      if (cell && (!Number.isFinite(value) || !Number.isFinite(sum + value))) {
        throw new Error("Row " + (index + 2) + " contains an invalid or oversized number.");
      }
      sum += value;
      output.push([...row, Number(sum.toPrecision(15))]);
    }
    return textResult("Added a cumulative total column.", x2CsvWrite(output), "running-total.csv");
  }

  async function interleavePdfs(text, context) {
    const files = allFiles(context, 2, 2, "PDF");
    const order = matchWordOption(text, "second", ["forward", "reverse"], "forward");
    const docs = await Promise.all(files.map(loadPdf));
    const { PDFDocument } = pdfLibrary();
    const output = await PDFDocument.create();
    const pages = await Promise.all(docs.map((doc) => output.copyPages(doc, doc.getPageIndices())));
    if (order === "reverse") pages[1].reverse();
    for (let index = 0; index < Math.max(pages[0].length, pages[1].length); index += 1) {
      for (const part of pages) if (part[index]) output.addPage(part[index]);
    }
    const blob = new Blob([await output.save()], { type: "application/pdf" });
    return blobResult("Alternated pages from the two PDFs.", output.getPageCount() + " pages", "interleaved.pdf", blob);
  }

  async function makePrintLayout(text, context, booklet = false) {
    const [file] = allFiles(context, 1, 1, "PDF");
    const paper = matchWordOption(text, "paper", ["letter", "a4"], "letter");
    const perSheet = booklet ? 2 : numberOption(text, "pages", 2, 2, 4);
    if (perSheet === 3) throw new Error("Choose pages=2 or pages=4.");
    const margin = numberOption(text, "margin", 18, 0, 72);
    const [width, height] = paper === "letter" ? [792, 612] : [841.89, 595.28];
    const source = await loadPdf(file);
    const pages = source.getPages();
    if (!pages.length || pages.length > 120) throw new Error("Use a PDF with between 1 and 120 pages.");
    const { PDFDocument, degrees } = pdfLibrary();
    const output = await PDFDocument.create();
    const order = [];
    if (booklet) {
      const padded = Math.ceil(pages.length / 4) * 4;
      for (let outside = 0; outside < padded / 2; outside += 2) {
        order.push(padded - 1 - outside, outside, outside + 1, padded - 2 - outside);
      }
    } else {
      order.push(...source.getPageIndices());
    }
    const rows = perSheet / 2;
    const cellWidth = (width - margin * 3) / 2;
    const cellHeight = (height - margin * (rows + 1)) / rows;
    for (let start = 0; start < order.length; start += perSheet) {
      const sheet = output.addPage([width, height]);
      for (let position = 0; position < perSheet; position += 1) {
        const original = pages[order[start + position]];
        if (!original?.node.Contents()) continue;
        const box = original.getCropBox();
        const embedded = await output.embedPage(original, { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height });
        const angle = ((original.getRotation().angle % 360) + 360) % 360;
        const vertical = angle === 90 || angle === 270;
        const viewWidth = vertical ? embedded.height : embedded.width;
        const viewHeight = vertical ? embedded.width : embedded.height;
        const scale = Math.min(cellWidth / viewWidth, cellHeight / viewHeight);
        const x = margin + (position % 2) * (cellWidth + margin) + (cellWidth - viewWidth * scale) / 2;
        const y = height - margin - cellHeight - Math.floor(position / 2) * (cellHeight + margin) + (cellHeight - viewHeight * scale) / 2;
        const drawX = angle === 180 ? x + embedded.width * scale : angle === 270 ? x + embedded.height * scale : x;
        const drawY = angle === 180 ? y + embedded.height * scale : angle === 90 ? y + embedded.width * scale : y;
        sheet.drawPage(embedded, { x: drawX, y: drawY, xScale: scale, yScale: scale, rotate: degrees(-angle) });
      }
    }
    let details = output.getPageCount() + " sides · " + paper.toUpperCase() + " landscape";
    if (booklet) details += " · Print double-sided, flip on short edge, then fold in half.";
    const blob = new Blob([await output.save()], { type: "application/pdf" });
    return blobResult(booklet ? "Arranged the pages for a folded booklet." : "Arranged multiple pages per printed side.", details, booklet ? "print-booklet.pdf" : "print-layout.pdf", blob);
  }

  function sumDurations(text) {
    const values = text.trim().split(/[\s,;]+/).filter(Boolean);
    if (!values.length) throw new Error("Enter durations such as 2:30, 1:15, and 1:02:45.");
    let seconds = 0;
    for (const value of values) {
      if (!/^\d{1,7}:[0-5]\d(?::[0-5]\d)?$/.test(value)) {
        throw new Error("Use MM:SS or HH:MM:SS with two digits for seconds.");
      }
      seconds += value.split(":").reduce((total, part) => total * 60 + Number(part), 0);
    }
    const clock = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
    const label = clock.map((number) => String(number).padStart(2, "0")).join(":");
    return textResult("Added " + values.length + " durations.", label + " · " + seconds + " seconds");
  }

  function approximateFraction(text) {
    const source = /^\s*([+-]?(?:\d+\.?\d*|\.\d+))(?:\s+max\s*=\s*\d+)?\s*$/i.exec(text);
    const cap = numberOption(text, "max", 64, 1, 10000);
    if (!source || Math.abs(Number(source[1])) > 1_000_000) throw new Error("Enter a decimal like 0.3333 with optional max=64 for the denominator.");
    const number = Number(source[1]);
    let best = { numerator: Math.round(number), denominator: 1, error: Math.abs(Math.round(number) - number) };
    for (let denominator = 2; denominator <= cap && best.error > Number.EPSILON; denominator += 1) {
      const numerator = Math.round(number * denominator);
      const error = Math.abs(numerator / denominator - number);
      if (error < best.error) best = { numerator, denominator, error };
    }
    return textResult("Found a fractional approximation.", best.numerator + "/" + best.denominator + " ≈ " + (best.numerator / best.denominator).toPrecision(10));
  }

  async function readShortAudio(context) {
    const [file] = allFiles(context, 1, 1, "audio file");
    const decoder = new OfflineAudioContext(1, 1, 44100);
    let source;
    try { source = await decoder.decodeAudioData(await file.arrayBuffer()); }
    catch (_error) { throw new Error("PX Buddy could not decode " + file.name + " as audio."); }
    if (source.duration > 300 || source.numberOfChannels > 2) throw new Error("Use mono or stereo audio up to five minutes.");
    return source;
  }

  function measureSamples(samples) {
    let sum = 0, squares = 0, peak = 0, clipped = 0;
    for (const value of samples) {
      const magnitude = Math.abs(value);
      sum += value;
      squares += value * value;
      if (magnitude > peak) peak = magnitude;
      if (magnitude >= 1) clipped += 1;
    }
    return { mean: sum / samples.length, rms: Math.sqrt(squares / samples.length), peak, clipped };
  }

  function toDb(value) {
    return value > 0 ? (20 * Math.log10(value)).toFixed(1) + " dBFS" : "−∞ dBFS";
  }

  async function analyzeSignal(_text, context) {
    const source = await readShortAudio(context);
    const rows = Array.from({ length: source.numberOfChannels }, (_, channel) => {
      const levels = measureSamples(source.getChannelData(channel));
      const title = source.numberOfChannels === 1 ? "Mono" : channel === 0 ? "Left" : "Right";
      return title + "\nPeak: " + toDb(levels.peak) + "\nRMS: " + toDb(levels.rms)
        + "\nDC offset: " + (levels.mean * 100).toFixed(3) + "%\nFull-scale samples: " + levels.clipped;
    });
    return textResult("Measured peak, RMS, DC offset, and full-scale samples.", rows.join("\n\n"), "audio-levels.txt");
  }

  async function findQuietRegions(text, context) {
    const source = await readShortAudio(context);
    const threshold = 10 ** (numberOption(text, "threshold", -45, -100, -3) / 20);
    const minimum = numberOption(text, "ms", 350, 25, 30000) / 1000;
    const channels = Array.from({ length: source.numberOfChannels }, (_, index) => source.getChannelData(index));
    const step = Math.round(source.sampleRate * .02);
    const regions = [];
    let start = null;
    for (let index = 0; index <= source.length; index += step) {
      const end = Math.min(source.length, index + step);
      let quiet = end > index;
      for (const samples of channels) {
        let squares = 0;
        for (let sample = index; sample < end; sample += 1) squares += samples[sample] ** 2;
        if (squares > threshold ** 2 * (end - index)) quiet = false;
      }
      if (quiet && start === null) start = index;
      if ((!quiet || end === source.length) && start !== null) {
        const until = quiet ? end : index;
        if ((until - start) / source.sampleRate >= minimum) regions.push([start / source.sampleRate, until / source.sampleRate]);
        start = null;
      }
    }
    const asCsv = "Start seconds,End seconds,Duration seconds\n" + regions.map(([a, b]) =>
      [a, b, b - a].map((value) => value.toFixed(3)).join(",")).join("\n");
    return textResult(regions.length + " quiet region" + (regions.length === 1 ? "" : "s") + " found.", asCsv, "quiet-regions.csv");
  }

  async function centerSignal(_text, context) {
    const source = await readShortAudio(context);
    const result = audioBuffer(source.numberOfChannels, source.length, source.sampleRate);
    const offsets = [];
    for (let channel = 0; channel < source.numberOfChannels; channel += 1) {
      const samples = source.getChannelData(channel);
      const { mean } = measureSamples(samples);
      const output = result.getChannelData(channel);
      offsets.push((mean * 100).toFixed(3) + "%");
      for (let index = 0; index < samples.length; index += 1) output[index] = samples[index] - mean;
    }
    return wavResult("Centered each channel’s waveform around zero.", "Original offsets: " + offsets.join(", "), "audio-dc-corrected.wav", result);
  }

  async function frequencyFilter(text, context) {
    const source = await readShortAudio(context);
    const type = matchWordOption(text, "type", ["lowpass", "highpass", "bandpass", "notch"], "highpass");
    const frequency = numberOption(text, "hz", 100, 20, 20000);
    const offline = new OfflineAudioContext(source.numberOfChannels, source.length, source.sampleRate);
    const clip = offline.createBufferSource();
    const filter = offline.createBiquadFilter();
    clip.buffer = source;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = /^(notch|bandpass)$/.test(type) ? 3 : 0;
    clip.connect(filter).connect(offline.destination);
    clip.start();
    return wavResult("Filtered the audio.", type + " at " + frequency + " Hz", "audio-" + type + ".wav", await offline.startRendering());
  }

  async function splitStereo(_text, context) {
    const source = await readShortAudio(context);
    if (source.numberOfChannels !== 2) throw new Error("Attach a stereo file with left and right channels.");
    const zip = zipArchive();
    for (const [channel, label] of ["left", "right"].entries()) {
      const output = audioBuffer(1, source.length, source.sampleRate);
      output.copyToChannel(source.getChannelData(channel), 0);
      zip.file(label + ".wav", await x2AudioWav(output).arrayBuffer());
    }
    return blobResult("Split the stereo file into two mono WAVs.", "Left and right channels", "audio-channels.zip", await zip.generateAsync({ type: "blob" }));
  }

  async function swapStereo(_text, context) {
    const source = await readShortAudio(context);
    if (source.numberOfChannels !== 2) throw new Error("Attach a stereo file with left and right channels.");
    const result = audioBuffer(2, source.length, source.sampleRate);
    result.copyToChannel(source.getChannelData(1), 0);
    result.copyToChannel(source.getChannelData(0), 1);
    return wavResult("Swapped the left and right channels.", result.duration.toFixed(2) + " seconds", "audio-stereo-swapped.wav", result);
  }

  function makeArcadeSound(text) {
    const effects = { jump: [220, 650, .24], coin: [700, 1250, .28], power: [190, 890, .55], zap: [1040, 90, .36] };
    const type = matchWordOption(text, "type", Object.keys(effects), "coin");
    const semitones = numberOption(text, "pitch", 0, -12, 12);
    const [low, high, duration] = effects[type];
    const rate = 44100;
    const output = audioBuffer(1, Math.round((duration + .025) * rate), rate);
    const samples = output.getChannelData(0);
    const transpose = 2 ** (semitones / 12);
    let phase = 0;
    for (let index = 0; index < samples.length; index += 1) {
      const fraction = Math.min(1, index / (duration * rate));
      const curve = type === "coin" || type === "power" ? Math.floor(fraction * 4) / 4 : fraction;
      const frequency = low * (high / low) ** curve * transpose;
      phase = (phase + frequency / rate) % 1;
      const envelope = Math.min(1, index / (rate * .008)) * (1 - fraction) ** 1.5;
      samples[index] = (phase < .32 ? 1 : -1) * envelope * .48;
    }
    return wavResult("Synthesized a square wave arcade effect.", type + " · " + duration + " seconds", "px-arcade-" + type + ".wav", output);
  }

  function beatGrid(text) {
    const bpm = numberOption(text, "bpm", 120, 20, 400);
    const bars = numberOption(text, "bars", 8, 1, 128);
    const meter = numberOption(text, "beats", 4, 1, 16);
    const subdivisions = numberOption(text, "sub", 1, 1, 8);
    const lines = ["Bar,Beat,Subdivision,Seconds"];
    for (let point = 0; point < bars * meter * subdivisions; point += 1) {
      const beat = Math.floor(point / subdivisions);
      lines.push([1 + Math.floor(beat / meter), 1 + beat % meter, 1 + point % subdivisions, (point * 60 / (bpm * subdivisions)).toFixed(6)].join(","));
    }
    return textResult("Created a beat grid at " + bpm + " BPM.", lines.join("\n"), "beat-grid.csv");
  }

  function audioLabelTrack(text) {
    function parseTime(value) {
      if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value);
      const musicalTime = /^(\d+):([0-5]?\d(?:\.\d+)?)$/.exec(value);
      return musicalTime ? Number(musicalTime[1]) * 60 + Number(musicalTime[2]) : NaN;
    }
    const lines = text.trim().split(/\r?\n/).filter((line) => line.trim()).slice(0, 5000);
    if (!lines.length) throw new Error("Enter one label per line, such as 00:12.5 | Chorus or 20 | 24 | Outro.");
    const cues = lines.map((line, index) => {
      const parts = line.split("|").map((part) => part.trim());
      const start = parseTime(parts.shift() || "");
      const end = parts.length > 1 ? parseTime(parts.shift()) : start;
      const label = parts.join(" | ").replace(/\t/g, " ");
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || !label) throw new Error("Check the start, end, and label on line " + (index + 1) + ".");
      return { start, end, label };
    }).sort((a, b) => a.start - b.start);
    return textResult("Prepared " + cues.length + " point or region labels for import.", cues.map(({ start, end, label }) =>
      [start.toFixed(6), end.toFixed(6), label].join("\t")).join("\n"), "audio-labels.txt");
  }

  function audioSampleTime(text) {
    const rate = numberOption(text, "rate", 44100, 8000, 192000);
    const samples = /\bsamples\s*=\s*(\d+)(?=\s|$)/i.exec(text);
    const seconds = /\bseconds\s*=\s*(\d+(?:\.\d+)?)(?=\s|$)/i.exec(text);
    if (Boolean(samples) === Boolean(seconds)) throw new Error("Enter one quantity, such as samples=22050 rate=44100 or seconds=2.5 rate=48000.");
    const amount = Number((samples || seconds)[1]);
    if (!Number.isFinite(amount) || amount > 1e12) throw new Error("Enter a smaller sample count or duration.");
    const sampleCount = samples ? amount : Math.round(amount * rate);
    return textResult("Converted between samples and time.", sampleCount.toLocaleString() + " samples · " + (sampleCount / rate).toFixed(7) + " seconds at " + rate + " Hz");
  }

  const audioFileWithOptions = { requiresFile: true, acceptsFiles: true };
  Object.assign(registry, {
    "pxb-pack-sprite-sheet": { ...fileOptions, label: "Pack a sprite sheet", category: "Images", description: "Attach up to 48 sprites. Optional columns=4 and gap=0. Exports a PNG sheet and JSON frame coordinates in a ZIP.", run: packSprites },
    "pxb-cut-sprite-sheet": { ...fileOptions, label: "Cut frames from a sprite sheet", category: "Images", description: "Attach a sheet. Use width=32 height=32 and optional gap=0 margin=0 frames=12. Exports up to 120 PNGs in a ZIP.", run: cutSprites },
    "pxb-outline-sprite": { ...fileOptions, label: "Outline a pixel sprite", category: "Images", description: "Attach a transparent sprite. Optional size=1 color=#231d2d.", run: outlineSprite },
    "pxb-preview-tile-repeat": { ...fileOptions, label: "Preview a repeating image tile", category: "Images", description: "Attach an image and repeat it to check seams. Optional columns=3 rows=3.", run: repeatImageTile },
    "pxb-image-difference": { ...fileOptions, label: "Highlight pixel differences", category: "Images", description: "Attach two images with identical dimensions. Create a PNG highlighting changed pixels. Optional tolerance=0.", run: compareImages },
    "pxb-css-sprite-animation": { label: "Generate CSS sprite animation", category: "Design", description: "For one horizontal sprite strip, use width=32 height=32 frames=8 fps=8. The CSS respects reduced motion preferences.", inputRequired: false, run: makeSpriteCss },
    "pxb-audio-metronome": { label: "Make a metronome click track", category: "Media", description: "Generate an accented WAV click track. Set bpm=120 bars=4 beats=4.", inputRequired: false, run: makeClickTrack },
    "pxb-audio-reverse": { ...fileOptions, label: "Reverse audio", category: "Media", description: "Attach a stereo or mono clip up to five minutes and export it backwards as WAV.", run: (_text, context) => exportAudioClip(context, "reverse") },
    "pxb-audio-mono": { ...fileOptions, label: "Mix audio to mono", category: "Media", description: "Attach an audio clip up to five minutes. Mix all channels into one and export a WAV.", run: (_text, context) => exportAudioClip(context, "mono") },
    "pxb-audio-concatenate": { ...fileOptions, label: "Join audio clips", category: "Media", description: "Attach two to eight mono or stereo clips. Append them in attachment order and export a WAV up to five minutes.", run: (_text, context) => joinAudio(context) },
    "pxb-audio-signal-report": { ...fileOptions, label: "Measure an audio signal", category: "Media", description: "Report peak, RMS, DC offset, and full-scale samples for each channel.", run: analyzeSignal },
    "pxb-audio-quiet-regions": { ...audioFileWithOptions, label: "Find quiet regions in audio", category: "Media", description: "Export quiet ranges as CSV. Optional threshold=-45 in dBFS and ms=350 for the shortest region.", run: findQuietRegions },
    "pxb-audio-center-waveform": { ...fileOptions, label: "Remove audio DC offset", category: "Media", description: "Center each waveform channel around zero and export a corrected WAV.", run: centerSignal },
    "pxb-audio-frequency-filter": { ...audioFileWithOptions, label: "Filter audio frequencies", category: "Media", description: "Attach audio and set type=highpass hz=100. Also supports lowpass, bandpass, or notch.", run: frequencyFilter },
    "pxb-audio-split-stereo": { ...fileOptions, label: "Split stereo channels", category: "Media", description: "Export the left and right channels of stereo audio as separate WAV files in a ZIP.", run: splitStereo },
    "pxb-audio-swap-stereo": { ...fileOptions, label: "Swap stereo channels", category: "Media", description: "Exchange the left and right channels of a stereo file.", run: swapStereo },
    "pxb-arcade-sfx-generator": { label: "Generate an arcade sound effect", category: "Media", description: "Make an original WAV. Enter type=coin, jump, power, or zap and optional pitch=0 semitones.", run: makeArcadeSound },
    "pxb-audio-beat-grid": { label: "Export a beat grid", category: "Media", description: "Create a CSV of beat positions. Enter bpm=120 bars=8 beats=4 sub=1.", run: beatGrid },
    "pxb-audio-label-track": { label: "Make an audio label track", category: "Media", description: "Enter one label per line such as 00:12.5 | Chorus or 20 | 24 | Outro. Exports a tab-separated label file.", run: audioLabelTrack },
    "pxb-audio-sample-time": { label: "Convert audio samples and time", category: "Media", description: "Enter samples=22050 rate=44100 or seconds=2.5 rate=48000.", run: audioSampleTime },
    "pxb-note-frequency": { label: "Convert musical notes to frequencies", category: "Media", description: "Enter notes such as C4 F#4 Bb5 A4. Frequencies use A4 = 440 Hz.", run: noteFrequencies },
    "pxb-csv-pivot-count": { acceptsFiles: true, label: "Make a CSV count pivot table", category: "Data", description: "Enter row=Header and column=Header on separate lines. Attach CSV or add a line with --- followed by the CSV.", run: pivotCount },
    "pxb-csv-unpivot": { acceptsFiles: true, label: "Unpivot a CSV table", category: "Data", description: "Keep id=Header and turn the other columns into Field/Value rows. Attach CSV or add a line with --- followed by the CSV.", run: unpivot },
    "pxb-csv-running-total": { acceptsFiles: true, label: "Calculate a CSV running total", category: "Data", description: "Enter column=Header. Attach CSV or add a line with --- followed by the CSV.", run: runningTotal },
    "pxb-pdf-interleave": { ...fileOptions, label: "Interleave two PDFs", category: "PDF", description: "Attach two PDFs of alternating pages, such as scans of fronts and backs. Use second=reverse if backs were scanned in reverse order.", run: interleavePdfs },
    "pxb-pdf-print-layout": { ...fileOptions, label: "Put multiple PDF pages on a sheet", category: "PDF", description: "Attach a PDF and use pages=2 or pages=4, paper=letter or paper=a4, and optional margin=18 in points. Links and form controls are not carried into the print version.", run: makePrintLayout },
    "pxb-pdf-booklet-layout": { ...fileOptions, label: "Arrange a PDF for booklet printing", category: "PDF", description: "Attach a PDF up to 120 pages. Optional paper=a4 and margin=18 in points. This print layout adds blank pages as needed.", run: (text, context) => makePrintLayout(text, context, true) },
    "pxb-duration-sum": { label: "Add several durations", category: "Utilities", description: "Enter space- or comma-separated durations, such as 02:30, 4:15, 01:02:45.", run: sumDurations },
    "pxb-decimal-fraction": { label: "Approximate a decimal as a fraction", category: "Utilities", description: "Enter a decimal, such as 0.3333, and optional max=64 for the largest denominator.", run: approximateFraction }
  });
})();
