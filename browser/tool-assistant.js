"use strict";

// Register distinct commands without changing IDs used in favorites or saved workflows.
function registerBuddyTools(tools) {
  const variants = {
    "text-title-case": "Editorial title case", "text-word-frequency": "Keyword frequency without stop words",
    "text-wrap": "Wrap text to a target width", "text-numbers-extract": "Extract numeric values",
    "csv-filter-rows": "Filter CSV rows by operator", "business-profit-margin": "Profit margin from cost and price",
    "utility-date-difference": "Elapsed days from start and end", "text-sentence-case-balanced": "Sentence case with punctuation",
    "dev-escape-regex": "Escape literal regex characters", "text-paragraph-count": "Paragraph and sentence statistics"
  };
  for (const [id, label] of Object.entries(variants)) {
    if (tools[id]) tools[id].label = label;
  }

  tools["csv-validate"] = {
    label: "Validate CSV", category: "Data",
    description: "Check quotes, missing and repeated headers, and uneven records before conversion.",
    run(text) {
      const [header, ...rows] = parseCsvText(text);
      if (!header) throw Error("Provide a CSV with a header row.");
      const issues = [], seen = new Set();
      header.forEach((value, i) => {
        const key = value.trim().toLowerCase();
        if (!key) issues.push("Empty column name at " + (i + 1));
        else if (seen.has(key)) issues.push("Repeated column name at " + (i + 1) + " — " + value);
        seen.add(key);
      });
      rows.forEach((row, i) => {
        if (row.length !== header.length) issues.push("Record " + (i + 2) + " has " + row.length + " fields, expected " + header.length);
      });
      const output = [rows.length + " data records · " + header.length + " columns", ...issues].join("\n");
      return { message: issues.length ? "Found " + issues.length + " CSV issues." : "CSV structure looks consistent.", output, fileName: "csv-report.txt", fileText: output };
    }
  };
  tools["csv-delimiter"] = {
    label: "Change CSV delimiter", category: "Data", acceptsFiles: true,
    description: "Enter from=comma to=semicolon, then a newline and your table, or attach one file. Supports tab, pipe, comma and semicolon.",
    async run(text, {files = []} = {}) {
      const options = text.match(/^(?:from=(\w+)\s+)?to=(\w+)[ \t]*(?:\r?\n|$)/i);
      const delims = new Map([["tab","\t"],["pipe","|"],["comma",","],["semicolon",";"]]);
      const from = delims.get((options?.[1] || "comma").toLowerCase());
      const to = delims.get(options?.[2]?.toLowerCase());
      if (!from || !to) throw Error("Use from=comma to=semicolon on the first line.");
      if (files.length > 1 || files[0]?.size > 2 * 1024 * 1024) throw Error("Attach one table under 2 MB.");
      const body = files.length ? await files[0].text() : text.slice(options[0].length);
      const rows = parseCsvText(body, from, true);
      if (!rows.length) throw Error("Add a table below the delimiter options.");
      const encode = s => s.includes(to) || /["\r\n]/.test(s) ? '"' + s.replaceAll('"','""') + '"' : s || '""';
      const output = rows.map(row => row.map(encode).join(to)).join("\r\n");
      return {message:"Converted " + rows.length + " records.", output, fileName: to === "\t" ? "table.tsv" : "table.csv", fileText:output};
    }
  };
  tools["pdf-reverse"] = {
    label: "Reverse PDF pages", category: "PDF", acceptsFiles:true, requiresFile:true, inputRequired:false,
    description: "Reverse the order of all pages in one PDF. Leave the original file untouched.",
    async run(_, context) {
      const [file,...extra] = requireLocalFiles(context, 1, "PDF");
      if (extra.length || !/\.pdf$/i.test(file.name)) throw Error("Attach exactly one PDF.");
      const { PDFDocument } = window.PDFLib;
      const doc = await PDFDocument.load(await file.arrayBuffer());
      const pages = doc.getPages();
      for (let i = 0; i < pages.length; i++) doc.removePage(0);
      for (const page of pages.reverse()) doc.addPage(page);
      return { message:"Reversed " + pages.length + " pages.", fileName:"reversed.pdf", fileBlob:new Blob([await doc.save()], {type:"application/pdf"}) };
    }
  };
}

// The catalog owns names and descriptions. Never treat a fuzzy hit as permission to run.
function createBuddyAssistant(tools, legacy, infer) {
  const normalize = s => s.toLowerCase().trim().replace(/\s+/g," ");
  const polite = s => s.trim().replace(/^\/\s*/, "").replace(/^(?:(?:(?:can|would|could|will) you|please|kindly|run|use)\s+)+/i, "").replace(/\s+(?:for me|please)[?.!]*$/i,"").replace(/[?!]+$/,"").trim();
  const words = s => normalize(s).replace(/[^\p{L}\p{N}]+/gu," ").trim().split(/\s+/).filter(Boolean);
  const aliases = {
    "image-remove-background":["remove solid background","background remover","smart cutout","remove bg","cut out subject","remove image background","make background transparent"],
    "word-count":["word count","count the words","how many words","count words in this"],
    "clean-text":["remove duplicates","remove duplicate lines","dedupe lines","deduplicate lines","dedupe","remove repeated lines"],
    "trim-whitespace":["remove extra spaces","trim spaces"], "sort-lines":["alphabetize","alphabetize lines","sort alphabetically","sort the list","sort list alphabetically","sort list","sort lines alphabetically"],
    "title-case":["capitalize every word","capitalize each word"], "pdf-create":["turn into pdf","convert to pdf","make pdf","text to pdf"],
    "uppercase":["upper case","uppercase","make uppercase","all caps"], "lowercase":["lower case","lowercase","make lowercase"],
    "format-json":["pretty print json","pretty-print json","beautify json","indent json"], "minify-json":["compact json"],
    "csv-to-json":["convert csv to json","turn csv into json"], "json-to-csv":["convert json to csv","turn json into csv"],
    "csv-validate":["csv validator","check csv"], "csv-delimiter":["csv delimiter converter"],
    "pdf-reverse":["reverse pdf","reverse page order"], "pdf-merge":["combine pdfs","merge pdf files"],
    "qr-code-generator":["make a qr code","generate a qr code","create qr code"], "contrast-ratio":["contrast ratio","check color contrast"],
    "extract-emails":["extract emails","find emails"], "extract-urls":["extract links","find links"],
    "base64-encode":["encode base64","encode to base64"], "base64-decode":["decode base64","decode from base64"],
    "pxb-text-checklist":["make a checklist","turn lines into a checklist"], "slugify":["slugify","make a slug"]
  };
  const catalog = Object.entries(tools).filter(([,t]) => typeof t.run === "function").map(([id,t]) => ({
    id, title:t.label, terms:words([id,t.label,...aliases[id] || []].join(" ")), details:words(t.description || "")
  }));
  const names = new Map();
  for (const {id,title} of catalog) {
    for (const name of [id,title,...aliases[id] || []]) names.set(normalize(name),id);
  }
  const exact = s => names.get(normalize(s)) || names.get(normalize(polite(s)));
  const search = query => {
    const q = words(polite(query)).filter(w=>!["a","my","the","this","tool","i","want","to","it","an","and","file","for","of"].includes(w)).slice(0,10);
    if (!q.length) return [];
    return catalog.map(row => {
      const scores = q.map(w => row.terms.includes(w) ? 5 : row.terms.some(t=>t.startsWith(w)) ? 3 : row.details.includes(w) ? 1 : 0);
      const score = scores.every(Boolean) ? scores.reduce((a,b)=>a+b,0) : 0;
      return { ...row, score };
    }).filter(r=>r.score>0).sort((a,b)=> b.score-a.score || a.title.length-b.title.length).slice(0,5);
  };

  function resolve(command, files, chain = false) {
    if (/^(?:remove duplicates|dedupe|deduplicate)$/i.test(polite(command)) && files.some(f=>/\.csv$/i.test(f.name))) return "dedupe-csv";
    const direct = exact(command);
    if (direct) return direct;
    if (command.startsWith("/")) return null;
    const simplified = polite(command).replace(/\b(?:my|the|this|these|attached|an?|some|following)\s+/gi,"").replace(/\s+files?$/i,"")
      .replace(/\b(?:photos?|pictures?)\b/ig, word=>word.endsWith("s") ? "images" : "image");
    const has = re => files.some(f=>re.test(f.name));
    if (has(/\.csv$/i)) {
      if (/\b(?:dedup\w*|remove duplicates)\b/i.test(command)) return "dedupe-csv";
      if (/^(?:convert|turn|export|save).*?(?:to|as|into) json$/i.test(simplified)) return "csv-to-json";
      if (/^(check|validate)$/i.test(simplified)) return "csv-validate";
    }
    if (has(/\.json$/i) && /^(?:convert|turn|export|save).*?(?:to|as|into) csv$/i.test(simplified)) return "json-to-csv";
    if ((has(/\.pdf$/i) || /\bpdf\b/i.test(command)) && /(?:to|as|into)\s+(?:word|docx?|png|jpe?g|webp|text|txt|images?)\b/i.test(command)) return null;
    if (has(/\.pdf$/i) && /^compress$/i.test(simplified)) return "pdf-compress";
    if (has(/\.pdf$/i) && /^reverse$/i.test(simplified)) return "pdf-reverse";
    if (has(/\.(?:png|jpe?g|gif|webp|bmp)$/i) && /(?:into|to|as) pdf$/i.test(simplified)) return "image-to-pdf";
    if (files.length > 1 && files.every(f=>/^image\//.test(f.type))) {
      const action = simplified.match(/^(resize|compress|convert)\b/i)?.[1].toLowerCase();
      if (action && !/pdf|base64|svg|percent|%/i.test(command)) return "image-batch-" + action;
    }
    const simple = exact(simplified) || exact(simplified.replace(/^(?:make|convert|change|turn|generate|create)\s+/i,"").replace(/\s+(?:into|as)\s+/i," to "));
    if (simple) return simple;
    if (chain) return null;
    if (/^(?:convert\s+)?[-+.\d]+\s*[a-z°]+\s+(?:in|to)\s+[a-z°]+[.?!]*$/i.test(simplified)) return "convert-units";
    if (/^(?:what is|how (?:do|can)|why|explain)\b/i.test(command) && !/\d/.test(command)) return null;
    return legacy(command, files);
  }
  function plan(prompt, files = []) {
    const raw = prompt.trim();
    if (!raw) return files.length ? {ids:[infer(files[0])], text:""} : null;
    if (/^[\[{]/.test(raw)) return {ids:["format-json"],text:raw};
    if (/^(?:https?:\/\/|<[\w!]|data:)/i.test(raw)) return null;
    const explicit = exact(raw);
    if (explicit) return {ids:[resolve(raw,files)],text:""};
    // Split once, before matching. JSON keys, URLs and instructions inside data stay literal.
    const cut = raw.search(/:(?!\/\/)|\r?\n|\s+(?=https?:\/\/|[\[{]|["“])/i);
    let head = cut < 0 ? raw : raw.slice(0,cut).trim();
    let text = cut < 0 ? "" : raw.slice(cut+1).trim();
    if (/^convert$/i.test(head) && /^\s*[-+.\d]+\s*[a-z°]+\s+(?:in|to)\s+[a-z°]+/i.test(text)) head = "convert units";
    const inline = cut < 0 && head.replace(/^(?:(?:can|would|could|will) you |please )+/i,"").match(/^(count (?:the )?words(?: in)?|how many words(?: are there| are)? in|word count(?: of)?|uppercase(?: text)?|lowercase(?: text)?|reverse text|slugify|base64 (?:en|de)code|(?:en|de)code base64|make a qr code for|calculate)\s+(.+)$/i);
    if (inline && !exact(head)) {
      head = inline[1].replace(/\s+(?:of|for|(?:are(?: there)? )?in)$/i,"");
      text = inline[2];
    }
    if (cut >= 0 && /[ \t]/.test(raw[cut]) && !inline && /^"[^"]*"$|^“[^”]*”$/.test(text)) text = text.slice(1,-1);
    const parts = head.split(/\s+(?:\||(?:and )?then)\s+/i);
    if (parts.length === 1 && !text && !exact(head)) {
      const param = head.match(/^(.+?)\s+((?:[\w-]+=|#|[+-]?\d)[\s\S]*)$/);
      if (param && exact(param[1])) { parts[0] = param[1]; text = param[2]; }
    }
    if (parts.length > 5) return {error:"Use up to five steps per request."};
    const ids = parts.map(s=>resolve(s.trim(),files,parts.length>1));
    const missing = ids.findIndex(id => !id || !Object.hasOwn(tools,id));
    if (missing !== -1) {
      const term = parts[missing];
      const choices = search(term);
      if (parts.length === 1 && !head.startsWith("/") && !files.length && cut < 0 && !choices.length) return null;
      if (parts.length === 1 && !head.startsWith("/") && !files.length && /^(hi|hey|hello|tell|play|give me|what can|help|open|make a companion|create a companion|studio|creator|new companion)\b/i.test(head)) return null;
      return {error: (parts.length > 1 ? "I couldn't match step " + (missing+1) + ". " : "") +
        (choices.length ? "Try one of these tools — " + choices.map(c=>c.title).join(", ") + "." : "I couldn't match that tool.") +
        " Type / to search, or send a tool name followed by a colon and your input."};
    }
    const id = ids[0];
    if (!text && cut < 0 && !inline && parts.length === 1 && !exact(head)) {
      if (id === "convert-units" || id === "calculator" || tools[id].acceptsFiles || /\d|=|#/.test(head)) text = head;
    }
    return {ids,text};
  }
  function fileChoices(files) {
    if (!files.length) return [];
    const kind = infer(files[0]);
    const ids = ({
      "image-info": files.length > 1 ? ["image-batch-resize","image-batch-convert","image-batch-compress"] : ["image-remove-background","image-resize","image-convert","image-compress","image-palette"],
      "pdf-info": files.length > 1 ? ["pdf-merge","pxb-pdf-interleave"] : ["pdf-info","pdf-split","pdf-reverse","pdf-compress"],
      "csv-summary": files.length > 1 ? ["pxb-csv-row-compare","csv-join-key"] : ["csv-validate","csv-summary","csv-clean","csv-to-json"],
      "format-json": files.length > 1 ? ["pxb-json-merge"] : ["format-json","minify-json","json-to-csv"],
      "word-count": ["word-count","clean-text","pdf-create"],
      "audio-info": ["audio-info","audio-trim","pxb-audio-reverse"]
    })[kind] || [kind];
    return ids.filter(id=>tools[id]).map(id=>({id,title:tools[id].label}));
  }
  return {plan, search, fileChoices};
}
