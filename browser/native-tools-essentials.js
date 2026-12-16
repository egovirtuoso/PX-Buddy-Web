/* Local document, data, translation, and subtitle utilities. */
(() => {
  "use strict";

  const tools = window.PXBUDDY_EXTRA_TOOLS ||= {};
  const newlines = /\r\n?|\n/;
  const separator = /\r?\n---[ \t]*\r?\n/;
  const invisible = /[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/u;
  const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const wordPattern = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

  function result(message, output, fileName) {
    return x2Result(message, output, fileName, output);
  }

  function lines(text) {
    return String(text).split(newlines);
  }

  function settings(text) {
    const options = new Map();
    for (const line of lines(text).filter((item) => item.trim())) {
      const match = line.match(/^\s*([a-z][a-z\d_-]*)\s*=(.*)$/i);
      if (!match) throw new Error("Enter options as name=value, one per line.");
      options.set(match[1].toLowerCase(), match[2].trim());
    }
    return options;
  }

  async function readInput(text, context) {
    const files = context?.files || [];
    if (files.length > 1) throw new Error("Attach one file, or paste the content.");
    if (files.length === 1) {
      const file = files[0];
      if (file.size > 2_000_000) throw new Error("Choose a text file under 2 MB.");
      const body = await file.text();
      const options = text.trim() === body.trim() ? "" : text;
      return [settings(options), body.replace(/^\ufeff/, "")];
    }
    const boundary = separator.exec(text);
    if (!boundary || !/^\s*[a-z][a-z\d_-]*\s*=/i.test(text)) {
      return [new Map(), text.replace(/^\ufeff/, "")];
    }
    return [
      settings(text.slice(0, boundary.index)),
      text.slice(boundary.index + boundary[0].length).replace(/^\ufeff/, "")
    ];
  }

  function boundedInt(options, key, fallback, min, max) {
    const raw = options.get(key);
    const value = raw !== undefined && /^[+-]?\d+$/.test(raw) ? Number(raw) : raw === undefined ? fallback : NaN;
    if (!Number.isSafeInteger(value) || value < min || value > max) {
      throw new Error(key + " must be a whole number from " + min + " to " + max + ".");
    }
    return value;
  }

  function configured(category, label, description, run) {
    return {
      category, label, description, acceptsFiles: true,
      async run(text, context) {
        const [options, body] = await readInput(text, context);
        if (!body.trim()) throw new Error("Paste some input or attach a text file.");
        if (body.length > 2_000_000) throw new Error("Keep input under two million characters.");
        return run(options, body);
      }
    };
  }

  // Keep explicit empty records so filling and interpolating never shift row positions.
  function readCsvRows(body) {
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;
    let closedQuote = false;
    function endField() {
      row.push(field);
      if (row.length > 2000) throw new Error("Keep the CSV under 2,000 columns.");
      field = "";
      closedQuote = false;
    }
    function endRow() {
      if (!row.length && !field && !closedQuote) return;
      endField();
      rows.push(row);
      if (rows.length > 100_000) throw new Error("Keep the CSV under 100,000 rows.");
      row = [];
    }

    for (let i = 0; i < body.length; i++) {
      const character = body[i];
      if (quoted) {
        if (character !== '"') field += character;
        else if (body[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closedQuote = true; }
      } else if (character === ",") endField();
      else if (character === "\n" || character === "\r") {
        endRow();
        if (character === "\r" && body[i + 1] === "\n") i++;
      } else if (closedQuote) {
        if (character !== " " && character !== "\t") throw new Error("Unexpected text after a quoted CSV field.");
      } else if (character === '"' && !field) quoted = true;
      else field += character;
    }
    if (quoted) throw new Error("Close the unfinished quoted CSV field.");
    endRow();
    return rows;
  }

  function csv(label, description, run) {
    return configured("Data", label, description, (options, body) => {
      const rows = readCsvRows(body);
      if (rows.length < 2) throw new Error("Provide a CSV header and at least one data row.");
      return run(options, rows);
    });
  }

  function csvResult(message, rows, name) {
    return result(message, x2CsvWrite(rows), name + ".csv");
  }

  function fieldIndex(header, name) {
    if (!name) throw new Error("Provide column=Header before the CSV.");
    const normalized = name.toLocaleLowerCase();
    const matched = header.reduce((indexes, label, index) => {
      if (label.trim().toLocaleLowerCase() === normalized) indexes.push(index);
      return indexes;
    }, []);
    if (matched.length !== 1) throw new Error(matched.length ? "More than one column is named " + name + "." : "Column not found: " + name);
    return matched[0];
  }

  function requireNewColumn(header, name) {
    if (!name || header.some((label) => label.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) {
      throw new Error("Choose an output header that is not already in the table.");
    }
    return name;
  }

  function requireRectangular(rows) {
    if (rows.some((row) => row.length !== rows[0].length)) {
      throw new Error("Every row must have the same width as the header. Try Repair ragged CSV rows first.");
    }
  }

  function numericValues(rows, index) {
    return rows.slice(1).map((row, i) => {
      const cell = row[index]?.trim() || "";
      if (!cell) return null;
      const value = Number(cell);
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(cell) || !Number.isFinite(value)) {
        throw new Error("Row " + (i + 2) + " has a non-numeric value.");
      }
      return value;
    });
  }

  function withNewColumn(options, rows, suggested, values, description, fileName) {
    const name = requireNewColumn(rows[0], options.get("name") || suggested);
    return csvResult(description, rows.map((row, index) => [...row, index ? values[index - 1] ?? "" : name]), fileName);
  }

  function optionsAndContent(leading) {
    return leading + " Put options above a line containing ---, then paste the content, or attach a file and enter the options.";
  }

  function asNumber(number) {
    return Number.isFinite(number) ? Number(number.toPrecision(11)).toString() : "";
  }

  function fencedLines(text, visitors) {
    let open;
    lines(text).forEach((line, index) => {
      const fence = line.match(/^ {0,3}(\x60{3,}|~{3,})(.*)$/);
      if (!open && fence) {
        open = { delimiter: fence[1], language: fence[2].trim(), index, content: [] };
      } else if (open) {
        if (fence && fence[1][0] === open.delimiter[0] && fence[1].length >= open.delimiter.length && !fence[2].trim()) {
          visitors.block?.(open);
          open = null;
        } else open.content.push(line);
      } else visitors.line?.(line, index);
    });
    return open;
  }

  function pairs(body) {
    const rows = lines(body).filter((line) => line.trim()).map((line) => {
      const split = line.indexOf("|");
      const key = line.slice(0, split).trim();
      const value = line.slice(split + 1).trim();
      if (split < 1 || !key || !value) throw new Error("Use two non-empty parts separated by | on each line.");
      return [key, value];
    });
    if (!rows.length) throw new Error("Enter at least one pair.");
    return rows;
  }

  function jsonObject(text) {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Provide a JSON object.");
    return value;
  }

  function jsonRecords(text) {
    const value = JSON.parse(text);
    if (!Array.isArray(value) || !value.length || value.some((item) => !item || typeof item !== "object" || Array.isArray(item))) {
      throw new Error("Provide a non-empty JSON array of objects.");
    }
    return value;
  }

  function jsonResult(message, value, name) {
    return result(message, JSON.stringify(value, null, 2), name + ".json");
  }

  function subtitleTime(value) {
    const match = /^(\d{2,6}):([0-5]\d):([0-5]\d),(\d{3})$/.exec(value);
    if (!match) throw new Error("Use SRT timestamps such as 00:00:04,500.");
    const [, hours, minutes, seconds, ms] = match.map(Number);
    return ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms;
  }

  function timeString(ms) {
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor(ms / 60_000) % 60;
    const s = Math.floor(ms / 1000) % 60;
    return [h, m, s].map((value) => String(value).padStart(2, "0")).join(":") + "," + String(ms % 1000).padStart(3, "0");
  }

  function parseSrt(body) {
    const blocks = body.trim().replace(/\r\n?/g, "\n").split(/\n[ \t]*\n+/);
    return blocks.map((block, index) => {
      const parts = block.split("\n");
      if (/^\d+$/.test(parts[0])) parts.shift();
      const timing = /^(\d+:[\d:,]+)\s*-->\s*(\d+:[\d:,]+)(.*)$/.exec(parts.shift() || "");
      if (!timing || !parts.length) throw new Error("Cue " + (index + 1) + " needs a timestamp range and caption.");
      const start = subtitleTime(timing[1]);
      const end = subtitleTime(timing[2]);
      if (end <= start) throw new Error("Cue " + (index + 1) + " ends before it starts or has zero duration.");
      return { start, end, placement: timing[3].trimEnd(), text: parts.join("\n") };
    });
  }

  function srtResult(title, cues, name) {
    const output = cues.map((cue, index) =>
      (index + 1) + "\n" + timeString(cue.start) + " --> " + timeString(cue.end) + cue.placement + "\n" + cue.text
    ).join("\n\n") + "\n";
    return result(title, output, name + ".srt");
  }

  Object.assign(tools, {
    "pxb-unicode-normalize": configured("Text", "Normalize Unicode text",
      optionsAndContent("Use NFC by default, or set form=NFD, NFKC, or NFKD to normalize equivalent Unicode character sequences."),
      (options, body) => {
        const form = (options.get("form") || "NFC").toUpperCase();
        if (!["NFC", "NFD", "NFKC", "NFKD"].includes(form)) throw new Error("Choose NFC, NFD, NFKC, or NFKD.");
        return result("Normalized text to " + form + ".", body.normalize(form), "unicode-normalized.txt");
      }),
    "pxb-invisible-text-audit": {
      category: "Text", label: "Find invisible text controls",
      description: "Report zero-width spaces, word joiners, soft hyphens, byte-order marks, and directional controls by line and Unicode code point.",
      run(text) {
        const matches = [];
        let count = 0;
        lines(text).forEach((line, index) => {
          let column = 0;
          for (const character of line) {
            column++;
            if (!invisible.test(character)) continue;
            count++;
            if (matches.length >= 5000) continue;
            const code = character.codePointAt(0).toString(16).toUpperCase().padStart(4, "0");
            matches.push("Line " + (index + 1) + ", column " + column + " · U+" + code);
          }
        });
        if (count > matches.length) matches.push("Report shows the first 5,000 matches.");
        return result("Found " + count + " invisible control character(s).", matches.join("\n") || "No searched controls found.", "invisible-controls.txt");
      }
    },
    "pxb-strip-copy-artifacts": {
      category: "Text", label: "Clean copy-paste artifacts",
      description: "Remove soft hyphens, zero-width spaces, and byte-order marks. Turn nonbreaking spaces into ordinary spaces.",
      run(text) {
        const output = text.replace(/[\u00ad\u200b\ufeff]/gu, "").replace(/[\u00a0\u202f]/gu, " ");
        return result("Removed common copy-paste artifacts.", output, "copy-cleaned.txt");
      }
    },
    "pxb-compress-blank-lines": {
      category: "Text", label: "Collapse repeated blank lines",
      description: "Keep a single blank line between paragraphs wherever there were multiple blank lines.",
      run(text) {
        const output = lines(text).join("\n").replace(/\n(?:[ \t]*\n){2,}/g, "\n\n");
        return result("Collapsed runs of blank lines.", output, "spaced-paragraphs.txt");
      }
    },
    "pxb-common-indent": {
      category: "Text", label: "Remove shared indentation",
      description: "Remove only the leading spaces and tabs common to every non-empty line, preserving relative indentation.",
      run(text) {
        const rows = lines(text);
        const indentations = rows.filter((line) => line.trim()).map((line) => line.match(/^[ \t]*/)[0]);
        let common = indentations[0] || "";
        for (const indentation of indentations) {
          while (common && !indentation.startsWith(common)) common = common.slice(0, -1);
        }
        const output = rows.map((line) => line.startsWith(common) ? line.slice(common.length) : line).join("\n");
        return result("Removed " + common.length + " shared indentation character(s).", output, "dedented.txt");
      }
    },
    "pxb-tabs-to-spaces": configured("Text", "Expand tabs at tab stops",
      optionsAndContent("Convert tabs into spaces at fixed columns. Optional width=4."),
      (options, body) => {
        const width = boundedInt(options, "width", 4, 1, 24);
        const output = lines(body).map((line) => {
          let column = 0;
          let expanded = "";
          for (const char of line) {
            const step = char === "\t" ? width - column % width : 1;
            expanded += char === "\t" ? " ".repeat(step) : char;
            column += step;
          }
          return expanded;
        }).join("\n");
        return result("Expanded tab stops using width " + width + ".", output, "tabs-expanded.txt");
      }),
    "pxb-line-length-audit": configured("Text", "Find lines over a length limit",
      optionsAndContent("List lines longer than the allowed count of Unicode characters. Optional limit=80."),
      (options, body) => {
        const limit = boundedInt(options, "limit", 80, 1, 10_000);
        const long = lines(body).map((line, index) => ({
          index: index + 1, length: Array.from(line).length, preview: line.slice(0, 160)
        })).filter((line) => line.length > limit);
        const output = long.map((line) => line.index + " · " + line.length + " characters · " + line.preview).join("\n");
        return result(long.length + " line(s) over " + limit + " characters.", output || "All lines fit.", "long-lines.txt");
      }),
    "pxb-grapheme-frequency": {
      category: "Text", label: "Count grapheme frequency",
      description: "Count character clusters, keeping accented letters and multi-code-point emoji together.",
      run(text) {
        const counts = new Map();
        for (const { segment } of graphemes.segment(text.normalize("NFC"))) {
          counts.set(segment, (counts.get(segment) || 0) + 1);
        }
        const output = Array.from(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([char, count]) =>
          JSON.stringify(char) + " · " + count
        ).join("\n");
        return result("Counted " + counts.size + " distinct character cluster(s).", output, "character-frequency.txt");
      }
    },
    "pxb-phrase-frequency": configured("Text", "Find repeated word phrases",
      optionsAndContent("Count consecutive word phrases used at least twice. Optional words=2 (up to 6)."),
      (options, body) => {
        const size = boundedInt(options, "words", 2, 2, 6);
        const counts = new Map();
        for (const segment of body.toLocaleLowerCase().split(/[.!?\r\n]+/)) {
          const words = segment.match(wordPattern) || [];
          for (let i = 0; i + size <= words.length; i++) {
            const phrase = words.slice(i, i + size).join(" ");
            counts.set(phrase, (counts.get(phrase) || 0) + 1);
          }
        }
        const rows = Array.from(counts).filter((entry) => entry[1] > 1).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        const output = rows.map(([phrase, count]) => count + " · " + phrase).join("\n");
        return result("Found " + rows.length + " repeated phrase(s).", output || "No repeated phrases found.", "repeated-phrases.txt");
      }),
    "pxb-find-context": configured("Text", "Find phrases in context",
      optionsAndContent("Set find=your phrase. List each matching line with nearby context."),
      (options, body) => {
        const phrase = options.get("find");
        if (!phrase) throw new Error("Set find=the phrase to look for.");
        const rows = [];
        lines(body).forEach((line, index) => {
          const match = line.toLowerCase().indexOf(phrase.toLowerCase());
          if (match < 0) return;
          const start = Math.max(0, match - 45);
          const end = Math.min(line.length, match + phrase.length + 45);
          rows.push((index + 1) + " · " + (start ? "…" : "") + line.slice(start, end) + (end < line.length ? "…" : ""));
        });
        return result("Found matches on " + rows.length + " line(s).", rows.join("\n") || "No matching lines.", "phrase-context.txt");
      }),
    "pxb-literal-redaction": configured("Text", "Redact literal phrases",
      optionsAndContent("Set redact=first phrase | second phrase. Replace literal matches with [redacted]."),
      (options, body) => {
        const phrases = (options.get("redact") || "").split("|").map((entry) => entry.trim()).filter(Boolean);
        if (!phrases.length) throw new Error("Use redact=first phrase | second phrase.");
        if (phrases.length > 100 || phrases.some((phrase) => phrase.length > 200)) throw new Error("Use at most 100 phrases of up to 200 characters each.");
        const alternatives = [...new Set(phrases)].sort((a, b) => b.length - a.length).map((phrase) =>
          phrase.replace(/[.*+?^$\\{}()|[\]]/g, "\\$&")
        );
        let count = 0;
        const output = body.replace(new RegExp(alternatives.join("|"), "gu"), () => {
          count++;
          return "[redacted]";
        });
        return result("Redacted " + count + " literal match(es).", output, "redacted.txt");
      }),
    "pxb-markdown-list-repair": {
      category: "Text", label: "Renumber Markdown ordered lists",
      description: "Rewrite consecutive numbered list items at each indentation level, preserving indentation and fenced code.",
      run(text) {
        const output = lines(text);
        const counts = new Map();
        fencedLines(text, {
          block() { counts.clear(); },
          line(line, index) {
            const item = /^([ \t]*)(\d+)([.)])(\s+.*)$/.exec(line);
            if (!item) {
              if (line.trim() && !/^[ \t]+/.test(line)) counts.clear();
              return;
            }
            const [, indent, , punctuation, remainder] = item;
            const level = indent.replace(/\t/g, "    ").length;
            for (const depth of counts.keys()) if (depth > level) counts.delete(depth);
            const value = (counts.get(level) || 0) + 1;
            counts.set(level, value);
            output[index] = indent + value + punctuation + remainder;
          }
        });
        return result("Renumbered Markdown ordered lists.", output.join("\n"), "renumbered.md");
      }
    },
    "pxb-markdown-code-blocks": {
      category: "Text", label: "Extract fenced Markdown code blocks",
      description: "List and export the contents of triple-backtick or tilde code blocks, with their tagged languages and source lines.",
      run(text) {
        const blocks = [];
        const unfinished = fencedLines(text, { block: (block) => blocks.push(block) });
        if (unfinished) throw new Error("Close the code fence that begins on line " + (unfinished.index + 1) + ".");
        if (!blocks.length) throw new Error("No complete fenced code blocks found.");
        const output = blocks.map((block) =>
          "Block · line " + (block.index + 1) + (block.language ? " · " + block.language : "") + "\n" + block.content.join("\n")
        ).join("\n\n");
        return result("Extracted " + blocks.length + " code block(s).", output, "code-blocks.txt");
      }
    },
    "pxb-markdown-glossary": {
      category: "Text", label: "Build an alphabetized Markdown glossary",
      description: "Enter term | definition on each line to create a glossary arranged by term.",
      run(text) {
        const output = pairs(text).sort(([a], [b]) => a.localeCompare(b)).map(([term, definition]) =>
          "### " + term + "\n\n" + definition
        ).join("\n\n");
        return result("Created an alphabetized glossary.", output, "glossary.md");
      }
    }
  });

  Object.assign(tools, {
    "pxb-csv-row-widths": csv("Audit CSV row widths",
      "Find data records with extra or missing fields relative to the CSV header. Paste or attach the table.",
      (_options, rows) => {
        const count = rows[0].length;
        const mismatches = rows.slice(1).flatMap((row, index) =>
          row.length === count ? [] : ["Record " + (index + 1) + " · " + row.length + " fields (expected " + count + ")"]
        );
        return result("Found " + mismatches.length + " irregular record(s).",
          mismatches.join("\n") || "All records match the header width.", "csv-width-audit.txt");
      }),
    "pxb-csv-repair-widths": csv("Repair ragged CSV rows",
      "Pad shorter records with empty cells and create headers for extra columns. Paste or attach a CSV.",
      (_options, rows) => {
        const width = rows.reduce((largest, row) => Math.max(largest, row.length), 0);
        if (width * rows.length > 1_000_000) throw new Error("Keep the repaired CSV under one million cells.");
        const headers = new Set(rows[0].map((label) => label.toLowerCase()));
        let serial = rows[0].length + 1;
        const padded = rows.map((row, index) => Array.from({ length: width }, (_, column) => {
          if (column < row.length) return row[column];
          if (index) return "";
          while (headers.has("extra_" + serial)) serial++;
          const name = "extra_" + serial++;
          headers.add(name);
          return name;
        }));
        return csvResult("Padded the CSV to " + width + " fields per record.", padded, "repaired-rows");
      }),
    "pxb-csv-row-index": csv("Add a CSV row index",
      optionsAndContent("Insert a numbered column. Optional start=1 and name=Index."),
      (options, rows) => {
        requireRectangular(rows);
        const start = boundedInt(options, "start", 1, -1_000_000, 1_000_000);
        const name = requireNewColumn(rows[0], options.get("name") || "Index");
        return csvResult("Indexed " + (rows.length - 1) + " records.", rows.map((row, index) =>
          [index ? start + index - 1 : name, ...row]), "indexed-rows");
      }),
    "pxb-csv-fill-down": csv("Carry CSV values forward",
      optionsAndContent("Set column=Header to fill blank cells with the most recent value above."),
      (options, rows) => {
        requireRectangular(rows);
        const column = fieldIndex(rows[0], options.get("column"));
        let previous = "";
        let replacements = 0;
        for (const row of rows.slice(1)) {
          if (row[column].trim()) previous = row[column];
          else if (previous) {
            row[column] = previous;
            replacements++;
          }
        }
        return csvResult("Filled " + replacements + " blank cells.", rows, "filled-down");
      }),
    "pxb-csv-empty-columns": csv("Drop empty CSV columns",
      "Remove columns that contain only blank cells beneath the header. Paste or attach a CSV.",
      (_options, rows) => {
        requireRectangular(rows);
        const body = rows.slice(1);
        const keep = rows[0].map((_, index) => index).filter((index) => body.some((row) => row[index].trim()));
        if (!keep.length) throw new Error("No columns contain data.");
        return csvResult("Dropped " + (rows[0].length - keep.length) + " empty column(s).",
          rows.map((row) => keep.map((index) => row[index])), "without-empty-columns");
      }),
    "pxb-csv-choose-header": csv("Promote a CSV row to headers",
      optionsAndContent("Set row=3 to drop any preceding records and use the third record as the CSV header."),
      (options, rows) => {
        const row = boundedInt(options, "row", 1, 1, rows.length - 1);
        const output = rows.slice(row - 1);
        requireRectangular(output);
        if (output[0].some((value) => !value.trim())) throw new Error("Choose a row without any blank headings.");
        return csvResult("Used record " + row + " as the header.", output, "promoted-header");
      }),
    "pxb-csv-combine-fields": csv("Combine CSV cell values",
      optionsAndContent("Set columns=First Name | Last Name and name=Full Name. Use separator=,\\s for a comma followed by a space."),
      (options, rows) => {
        requireRectangular(rows);
        const columns = (options.get("columns") || "").split("|").map((name) => name.trim()).filter(Boolean);
        if (columns.length < 2) throw new Error("Set columns=First Header | Second Header.");
        const indexes = columns.map((name) => fieldIndex(rows[0], name));
        const glue = options.has("separator") ? options.get("separator").replace(/\\s/g, " ") : " ";
        const values = rows.slice(1).map((row) => indexes.map((index) => row[index].trim()).filter(Boolean).join(glue));
        return withNewColumn(options, rows, "Combined", values, "Combined values from " + columns.length + " columns.", "combined-fields");
      }),
    "pxb-csv-moving-average": csv("Calculate a CSV moving average",
      optionsAndContent("Set column=Header and optional window=3. Add an average after each complete window of consecutive numbers."),
      (options, rows) => {
        requireRectangular(rows);
        const column = fieldIndex(rows[0], options.get("column"));
        const values = numericValues(rows, column);
        const size = boundedInt(options, "window", Math.min(3, values.length), 1, values.length);
        let total = 0;
        let blanks = 0;
        const averages = values.map((value, index) => {
          if (value === null) blanks++;
          else total += value;
          if (index >= size) {
            const dropped = values[index - size];
            if (dropped === null) blanks--;
            else total -= dropped;
          }
          return index + 1 >= size && blanks === 0 ? asNumber(total / size) : "";
        });
        return withNewColumn(options, rows, rows[0][column] + "_average", averages, "Calculated a " + size + "-record moving average.", "moving-average");
      }),
    "pxb-csv-rank-values": csv("Rank numeric CSV values",
      optionsAndContent("Set column=Score to rank highest first. Use order=ascending for lowest first. Ties share a rank."),
      (options, rows) => {
        requireRectangular(rows);
        const column = fieldIndex(rows[0], options.get("column"));
        const order = (options.get("order") || "descending").toLowerCase();
        if (!["ascending", "descending"].includes(order)) throw new Error("Use order=ascending or order=descending.");
        const values = numericValues(rows, column);
        const sorted = values.filter((value) => value !== null).sort((a, b) => order === "ascending" ? a - b : b - a);
        const ranks = new Map();
        sorted.forEach((value, index) => { if (!ranks.has(value)) ranks.set(value, index + 1); });
        return withNewColumn(options, rows, rows[0][column] + "_rank", values.map((value) => ranks.get(value)), "Ranked " + sorted.length + " values.", "ranked-values");
      }),
    "pxb-csv-percent-total": csv("Calculate CSV shares of a total",
      optionsAndContent("Set column=Amount to calculate each non-negative value's share of the column total. Outputs percentage points."),
      (options, rows) => {
        requireRectangular(rows);
        const column = fieldIndex(rows[0], options.get("column"));
        const values = numericValues(rows, column);
        const sum = values.reduce((total, value) => total + (value ?? 0), 0);
        if (values.some((value) => value < 0) || !(sum > 0) || !Number.isFinite(sum)) {
          throw new Error("The column needs non-negative values and a positive, finite total.");
        }
        const shares = values.map((value) => value === null ? "" : asNumber(value / sum * 100));
        return withNewColumn(options, rows, rows[0][column] + "_percent", shares, "Calculated each value's share of the total.", "percent-of-total");
      }),
    "pxb-csv-standardize": csv("Standardize a CSV column as z-scores",
      optionsAndContent("Set column=Score to add a z-score using the population mean and standard deviation."),
      (options, rows) => {
        requireRectangular(rows);
        const column = fieldIndex(rows[0], options.get("column"));
        const values = numericValues(rows, column);
        const numbers = values.filter((value) => value !== null);
        if (numbers.length < 2) throw new Error("Provide at least two numeric values.");
        const mean = numbers.reduce((total, value) => total + value / numbers.length, 0);
        const deviation = Math.sqrt(numbers.reduce((sum, value) => sum + (value - mean) ** 2 / numbers.length, 0));
        if (!(deviation > 0) || !Number.isFinite(deviation)) throw new Error("Provide varying numbers within a practical numeric range.");
        const scores = values.map((value) => value === null ? "" : asNumber((value - mean) / deviation));
        return withNewColumn(options, rows, rows[0][column] + "_z", scores, "Standardized " + numbers.length + " values.", "z-scores");
      }),
    "pxb-csv-split-groups": csv("Split a CSV into group files",
      optionsAndContent("Set column=Group. Export a ZIP containing a header and matching rows for each distinct value."),
      async (options, rows) => {
        requireRectangular(rows);
        const column = fieldIndex(rows[0], options.get("column"));
        const groups = new Map();
        for (const row of rows.slice(1)) {
          const key = row[column];
          if (!groups.has(key)) groups.set(key, [rows[0]]);
          groups.get(key).push(row);
        }
        if (groups.size > 500) throw new Error("Limit the table to 500 distinct groups.");
        if (!window.JSZip) throw new Error("The included ZIP module is unavailable.");
        const archive = new window.JSZip();
        const filenames = [];
        let index = 0;
        for (const [value, group] of groups) {
          const safe = value.trim().replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 64) || "blank";
          const fileName = String(++index).padStart(3, "0") + "-" + safe + ".csv";
          archive.file(fileName, x2CsvWrite(group));
          filenames.push(fileName + " · " + (group.length - 1) + " record(s)");
        }
        return {
          message: "Split the CSV into " + groups.size + " group file(s).",
          output: filenames.join("\n"),
          fileName: "csv-groups.zip",
          fileBlob: await archive.generateAsync({ type: "blob", compression: "DEFLATE" })
        };
      }),
    "pxb-csv-row-range": csv("Keep a CSV record range",
      optionsAndContent("Set from=10 and to=30 to keep rows in that inclusive range. Data rows start at 1 after the header."),
      (options, rows) => {
        const from = boundedInt(options, "from", 1, 1, rows.length - 1);
        const to = boundedInt(options, "to", rows.length - 1, from, rows.length - 1);
        return csvResult("Selected records " + from + " through " + to + ".", [rows[0], ...rows.slice(from, to + 1)], "record-range");
      }),
    "pxb-csv-interpolate-gaps": csv("Interpolate numeric CSV gaps",
      optionsAndContent("Set column=Reading. Estimate interior blanks evenly between known numbers. Gaps at the start or end stay blank."),
      (options, rows) => {
        requireRectangular(rows);
        const column = fieldIndex(rows[0], options.get("column"));
        const values = numericValues(rows, column);
        let last = -1;
        let filled = 0;
        values.forEach((value, index) => {
          if (value === null) return;
          if (last >= 0) {
            for (let pos = last + 1; pos < index; pos++) {
              const fraction = (pos - last) / (index - last);
              rows[pos + 1][column] = asNumber(values[last] * (1 - fraction) + value * fraction);
              filled++;
            }
          }
          last = index;
        });
        return csvResult("Interpolated " + filled + " interior gap(s).", rows, "interpolated-values");
      }),
    "pxb-csv-normalize-boolean": csv("Normalize CSV checkbox values",
      optionsAndContent("Set column=Done to convert yes/no, true/false, y/n, on/off, or 1/0 to true and false."),
      (options, rows) => {
        requireRectangular(rows);
        const column = fieldIndex(rows[0], options.get("column"));
        let converted = 0;
        rows.slice(1).forEach((row, index) => {
          const value = row[column]?.trim();
          if (!value) return;
          if (/^(?:yes|true|y|on|1)$/i.test(value)) row[column] = "true";
          else if (/^(?:no|false|n|off|0)$/i.test(value)) row[column] = "false";
          else throw new Error("Row " + (index + 2) + " has an unrecognized checkbox value.");
          converted++;
        });
        return csvResult("Normalized " + converted + " checkbox value(s).", rows, "normalized-checkboxes");
      }),
    "pxb-csv-allowed-values": csv("Audit CSV values against a list",
      optionsAndContent("Set column=Status and allow=Open | On Hold | Closed. Report cells outside the allowed list."),
      (options, rows) => {
        requireRectangular(rows);
        const column = fieldIndex(rows[0], options.get("column"));
        const allowed = new Set((options.get("allow") || "").split("|").map((value) => value.trim()).filter(Boolean));
        if (!allowed.size) throw new Error("Set allow=first value | second value.");
        const issues = rows.slice(1).flatMap((row, index) =>
          allowed.has(row[column].trim()) ? [] : ["Record " + (index + 1) + " · " + JSON.stringify(row[column])]
        );
        return result("Found " + issues.length + " value(s) outside the list.",
          issues.join("\n") || "Every record has an allowed value.", "value-audit.txt");
      }),
    "pxb-csv-to-cards": csv("Make Markdown cards from CSV records",
      optionsAndContent("Set column=Title to name each card. Remaining nonblank fields become labeled bullet points."),
      (options, rows) => {
        requireRectangular(rows);
        const column = fieldIndex(rows[0], options.get("column") || rows[0][0].trim());
        const singleLine = (value) => value.replace(/\s+/g, " ").trim();
        const output = rows.slice(1).map((row, index) => {
          const title = singleLine(row[column]) || "Record " + (index + 1);
          const items = row.flatMap((value, i) =>
            i === column || !value.trim() ? [] : ["- **" + singleLine(rows[0][i]) + "**: " + singleLine(value)]
          );
          return ["## " + title, ...items].join("\n");
        }).join("\n\n");
        return result("Created " + (rows.length - 1) + " Markdown cards.", output, "record-cards.md");
      })
  });

  function mapJson(value, transform, depth = 0) {
    if (depth > 128) throw new Error("Keep JSON nesting to 128 levels or fewer.");
    let mapped = value;
    if (Array.isArray(value)) mapped = value.map((child) => mapJson(child, transform, depth + 1));
    else if (value !== null && typeof value === "object") {
      mapped = Object.fromEntries(Object.entries(value).map(([key, child]) => [key, mapJson(child, transform, depth + 1)]));
    }
    return transform(mapped);
  }

  function emptyJsonValue(value) {
    if (value === null || value === "") return true;
    return typeof value === "object" && Object.keys(value).length === 0;
  }

  function captionText(text) {
    return text.replace(/<\/?(?:i|b|u|s|font)(?:\s[^>]*)?>/gi, "").replace(/\s+/g, " ").trim();
  }

  Object.assign(tools, {
    "pxb-json-relabel-fields": configured("Data", "Rename fields across JSON records",
      optionsAndContent('Set labels={"oldField":"newField"} above a JSON array of objects. Renames preserve all values and fail on collisions.'),
      (options, body) => {
        const labels = jsonObject(options.get("labels") || "{}");
        if (!Object.keys(labels).length || Object.values(labels).some((value) => typeof value !== "string" || !value.trim())) {
          throw new Error('Set labels={"oldField":"newField"}.');
        }
        const records = jsonRecords(body);
        let renamed = 0;
        const output = records.map((record, index) => {
          const unique = new Set();
          const mapped = Object.entries(record).map(([key, value]) => {
            const name = Object.hasOwn(labels, key) ? labels[key] : key;
            if (unique.has(name)) throw new Error("Record " + (index + 1) + " would have two fields named " + name + ".");
            unique.add(name);
            if (name !== key) renamed++;
            return [name, value];
          });
          return Object.fromEntries(mapped);
        });
        return jsonResult("Renamed " + renamed + " field(s).", output, "renamed-records");
      }),
    "pxb-json-prune-empty": configured("Data", "Prune empty JSON values",
      "Remove nulls, empty strings, empty objects, and empty arrays recursively. Paste or attach JSON.",
      (_options, body) => {
        const output = mapJson(JSON.parse(body), (value) => {
          if (Array.isArray(value)) return value.filter((child) => !emptyJsonValue(child));
          if (value !== null && typeof value === "object") {
            return Object.fromEntries(Object.entries(value).filter(([, child]) => !emptyJsonValue(child)));
          }
          return value;
        });
        return jsonResult("Removed empty values from JSON.", output, "pruned");
      }),
    "pxb-json-locale-audit": {
      category: "Data", label: "Audit translation JSON dictionaries",
      description: "Paste two flat JSON dictionaries separated by ---, or attach both. Report missing, extra, blank, and changed {variable} placeholders.",
      acceptsFiles: true,
      async run(text, context) {
        const files = context?.files || [];
        if (files.length && files.length !== 2) throw new Error("Attach two JSON dictionaries or paste both.");
        if (files.some((file) => file.size > 1_000_000)) throw new Error("Keep translation files under 1 MB.");
        const bodies = files.length === 2
          ? await Promise.all(files.map((file) => file.text()))
          : x2Documents(text, "Separate the source and translated JSON dictionaries with --- on its own line.");
        const [source, translation] = bodies.map((part) => jsonObject(part.replace(/^\ufeff/, "")));
        if ([...Object.values(source), ...Object.values(translation)].some((value) => typeof value !== "string")) {
          throw new Error("Use flat JSON objects containing string values.");
        }
        const placeholders = (string) => Array.from(string.matchAll(/\{([a-z_][\w.-]*)\}/gi), (match) => match[1]).sort().join("\n");
        const issues = [];
        for (const [key, value] of Object.entries(source)) {
          if (!Object.hasOwn(translation, key)) issues.push("Missing · " + key);
          else if (value.trim() && !translation[key].trim()) issues.push("Blank · " + key);
          else if (placeholders(value) !== placeholders(translation[key])) issues.push("Placeholder mismatch · " + key);
        }
        for (const key of Object.keys(translation)) {
          if (!Object.hasOwn(source, key)) issues.push("Extra · " + key);
        }
        return result("Found " + issues.length + " translation difference(s).", issues.join("\n") || "All keys and placeholders match.", "translation-audit.txt");
      }
    },
    "pxb-json-translation-template": configured("Data", "Create a translation JSON template",
      "Replace source JSON strings with empty strings while preserving field names, nesting, numbers, and other value types.",
      (_options, body) => {
        const output = mapJson(JSON.parse(body), (value) => typeof value === "string" ? "" : value);
        return jsonResult("Created a blank translation template.", output, "translation-template");
      }),
    "pxb-json-record-field-audit": configured("Data", "Check required JSON record fields",
      optionsAndContent("Set fields=id | title | status to find records with missing or blank entries in a JSON array."),
      (options, body) => {
        const names = Array.from(new Set((options.get("fields") || "").split("|").map((name) => name.trim()).filter(Boolean)));
        if (!names.length) throw new Error("Set fields=first field | second field.");
        const records = jsonRecords(body);
        const issues = records.flatMap((record, index) => {
          const missing = names.filter((name) => !Object.hasOwn(record, name) || record[name] === null
            || (typeof record[name] === "string" && !record[name].trim()));
          return missing.length ? ["Record " + (index + 1) + " · " + missing.join(", ")] : [];
        });
        return result("Checked " + records.length + " records.", issues.join("\n") || "All required fields present.", "required-fields-audit.txt");
      }),
    "pxb-json-group-records": configured("Data", "Group JSON records by a field",
      optionsAndContent("Set field=category. Create an object whose keys are the field's values and whose values are groups of matching records."),
      (options, body) => {
        const field = options.get("field");
        if (!field) throw new Error("Set field=the field to group by.");
        const groups = new Map();
        for (const [index, record] of jsonRecords(body).entries()) {
          if (!Object.hasOwn(record, field) || !["number", "string", "boolean"].includes(typeof record[field])) {
            throw new Error("Record " + (index + 1) + " needs a string, number, or boolean in the grouping field.");
          }
          const key = String(record[field]);
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(record);
        }
        return jsonResult("Grouped records into " + groups.size + " categories.", Object.fromEntries(groups), "grouped-records");
      }),

    "pxb-srt-timed-transcript": configured("Media", "Extract a timed SRT transcript",
      "Paste or attach SubRip subtitles to make a plain transcript with the original cue start times.",
      (_options, body) => {
        const cues = parseSrt(body);
        const output = cues.map((cue) => "[" + timeString(cue.start).replace(",", ".") + "] " + captionText(cue.text)).join("\n");
        return result("Extracted " + cues.length + " transcript line(s).", output, "timed-transcript.txt");
      }),
    "pxb-srt-cue-speed": configured("Media", "Find hard-to-read SRT captions",
      optionsAndContent("Report cues that exceed a characters-per-second or line-length limit. Optional speed=20 and width=42."),
      (options, body) => {
        const speed = boundedInt(options, "speed", 20, 1, 100);
        const width = boundedInt(options, "width", 42, 1, 150);
        const cues = parseSrt(body);
        const issues = [];
        cues.forEach((cue, i) => {
          const length = graphemes.segment(captionText(cue.text));
          const cps = Array.from(length).length / ((cue.end - cue.start) / 1000);
          const widest = lines(cue.text).reduce((maximum, line) =>
            Math.max(maximum, Array.from(graphemes.segment(captionText(line))).length), 0);
          if (cps > speed || widest > width) {
            issues.push("Cue " + (i + 1) + " · " + timeString(cue.start) + " · " + cps.toFixed(1) + " chars/sec · widest line " + widest);
          }
        });
        return result("Found " + issues.length + " caption(s) over a limit.",
          issues.join("\n") || "Every caption is within the requested limits.", "caption-readability.txt");
      }),
    "pxb-srt-stretch-timing": configured("Media", "Stretch SRT subtitle timing",
      optionsAndContent("Set old=00:10:00,000 and new=00:10:05,000 to scale all timestamps to match a changed video duration."),
      (options, body) => {
        const before = subtitleTime(options.get("old") || "");
        const after = subtitleTime(options.get("new") || "");
        if (!before || !after) throw new Error("Both example timestamps must be greater than zero.");
        const cues = parseSrt(body).map((cue) => {
          const start = Math.round(cue.start * (after / before));
          const end = Math.round(cue.end * (after / before));
          if (start >= end || end >= 3_600_000_000_000) throw new Error("That scale gives a cue zero duration or an invalid timestamp.");
          return { ...cue, start, end };
        });
        return srtResult("Scaled the timing of " + cues.length + " cue(s).", cues, "stretched-subtitles");
      }),
    "pxb-srt-table": configured("Media", "Export SRT cue timing to CSV",
      "Paste or attach SubRip subtitles to export start, end, duration in seconds, and caption text as a CSV.",
      (_options, body) => {
        const cues = parseSrt(body);
        const rows = cues.map((cue) => [timeString(cue.start), timeString(cue.end), (cue.end - cue.start) / 1000, cue.text]);
        return csvResult("Exported " + cues.length + " subtitle cue(s).", [["Start", "End", "Duration seconds", "Caption"], ...rows], "subtitle-timing");
      }),
    "pxb-srt-merge-repetitions": configured("Media", "Merge consecutive identical SRT captions",
      optionsAndContent("Merge adjacent cues with identical text and placement. Optional gap=100 allows up to that many milliseconds between them."),
      (options, body) => {
        const gap = boundedInt(options, "gap", 100, 0, 5000);
        const cues = parseSrt(body);
        const kept = [];
        for (const cue of cues) {
          const last = kept.at(-1);
          if (last && last.text === cue.text && last.placement === cue.placement && cue.start >= last.start && cue.start - last.end <= gap) {
            last.end = Math.max(last.end, cue.end);
          } else kept.push(cue);
        }
        return srtResult("Merged " + (cues.length - kept.length) + " repeated cue(s).", kept, "merged-subtitles");
      })
  });
})();
