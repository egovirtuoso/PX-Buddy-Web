(() => {
  "use strict";

  const brushTools = new Set(["brush", "eraser"]);
  const brushTypes = new Set(["ink", "pencil", "marker", "pixel", "airbrush", "chalk", "spray", "stamp"]);
  const tau = Math.PI * 2;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const capped = (value, fallback, min, max) => Number.isFinite(Number(value)) ? clamp(Number(value), min, max) : fallback;
  const hexColor = (value, fallback) => /^#[a-f0-9]{6}$/i.test(value || "") ? value : fallback;
  const rgbParts = (hex) => [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
  const hexParts = (channels) => "#" + channels.map((channel) => channel.toString(16).padStart(2, "0")).join("");
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function surface(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function optionsFor(read) {
    const settings = read() || {};
    return {
      ...settings,
      tool: settings.tool || "brush",
      brush: brushTypes.has(settings.brush) ? settings.brush : "ink",
      foreground: hexColor(settings.foreground, "#343941"),
      secondary: hexColor(settings.secondary, "#ffffff"),
      size: capped(settings.size, 8, 1, 256),
      opacity: capped(settings.opacity, 1, 0, 1),
      smoothing: capped(settings.smoothing, 0, 0, .95),
      tolerance: capped(settings.tolerance, 16, 0, 100),
      gridSize: capped(settings.gridSize, 16, 1, 256)
    };
  }

  function boundsFor(points) {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const { x, y } of points) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  function pathFor(selection, dx = 0, dy = 0) {
    const path = new Path2D();
    const { x, y, width, height } = selection.bounds;
    if (selection.mode === "lasso") {
      const [first, ...rest] = selection.points;
      path.moveTo(first.x + dx, first.y + dy);
      rest.forEach((point) => path.lineTo(point.x + dx, point.y + dy));
      path.closePath();
    } else if (selection.mode === "ellipse") {
      path.ellipse(x + width / 2 + dx, y + height / 2 + dy, width / 2, height / 2, 0, 0, tau);
    } else {
      path.rect(x + dx, y + dy, width, height);
    }
    return path;
  }

  function clippedArea(bounds, canvas) {
    const x = clamp(Math.floor(bounds.x), 0, canvas.width);
    const y = clamp(Math.floor(bounds.y), 0, canvas.height);
    return {
      x, y,
      width: clamp(Math.ceil(bounds.x + bounds.width), x, canvas.width) - x,
      height: clamp(Math.ceil(bounds.y + bounds.height), y, canvas.height) - y
    };
  }

  function clip(ctx, selection) {
    if (selection) ctx.clip(pathFor(selection));
  }

  function slicePixels(canvas, selection) {
    const area = selection ? clippedArea(selection.bounds, canvas) : {
      x: 0, y: 0, width: canvas.width, height: canvas.height
    };
    if (!area.width || !area.height) return null;
    const copy = surface(area.width, area.height);
    const ctx = copy.getContext("2d");
    if (selection) ctx.clip(pathFor(selection, -area.x, -area.y));
    ctx.drawImage(canvas, -area.x, -area.y);
    return { ...area, canvas: copy };
  }

  function clearPixels(ctx, selection) {
    ctx.save();
    clip(ctx, selection);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }

  function strokeShape(ctx, start, end, opts, selected) {
    const bounds = boundsFor([start, end]);
    ctx.save();
    clip(ctx, selected);
    ctx.globalAlpha = opts.opacity;
    ctx.strokeStyle = opts.foreground;
    ctx.fillStyle = opts.foreground;
    ctx.lineWidth = opts.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    if (opts.shape === "ellipse" && bounds.width > 0 && bounds.height > 0) {
      ctx.ellipse(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, bounds.width / 2, bounds.height / 2, 0, 0, tau);
    } else if (opts.shape === "rectangle") {
      ctx.rect(bounds.x, bounds.y, bounds.width, bounds.height);
    } else {
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      if (opts.shape === "arrow") {
        const angle = Math.atan2(end.y - start.y, end.x - start.x);
        const reach = Math.min(distance(start, end) * .48, Math.max(10, opts.size * 3));
        ctx.moveTo(end.x - reach * Math.cos(angle - Math.PI / 6), end.y - reach * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(end.x, end.y);
        ctx.lineTo(end.x - reach * Math.cos(angle + Math.PI / 6), end.y - reach * Math.sin(angle + Math.PI / 6));
      }
    }
    if (opts.filled && (opts.shape === "ellipse" || opts.shape === "rectangle")) ctx.fill();
    else ctx.stroke();
    ctx.restore();
  }

  function paintGradient(ctx, start, end, opts, selected) {
    const length = distance(start, end);
    if (length < 1) return;
    const gradient = opts.gradient === "radial"
      ? ctx.createRadialGradient(start.x, start.y, 0, start.x, start.y, length)
      : ctx.createLinearGradient(start.x, start.y, end.x, end.y);
    gradient.addColorStop(0, opts.foreground);
    gradient.addColorStop(1, opts.secondary);
    ctx.save();
    clip(ctx, selected);
    ctx.fillStyle = gradient;
    ctx.globalAlpha = opts.opacity;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }

  function paintText(ctx, point, opts, selected) {
    const size = capped(opts.textSize, 32, 6, 320);
    const family = String(opts.font || "Arial").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 70) || "Arial";
    const generic = ["serif", "sans-serif", "monospace", "cursive", "fantasy"].includes(family);
    const align = ["left", "center", "right"].includes(opts.textAlign) ? opts.textAlign : "left";
    const fontWeight = String(opts.textWeight || "400");
    const safeWeight = /^(?:[1-9]00(?: italic)?|italic)$/.test(fontWeight) ? fontWeight.split(" ").reverse().join(" ") : "400";
    ctx.save();
    clip(ctx, selected);
    ctx.globalAlpha = opts.opacity;
    ctx.fillStyle = opts.foreground;
    ctx.font = safeWeight + " " + size + "px " + (generic ? family : '"' + family + '"') + ", sans-serif";
    ctx.textAlign = align;
    ctx.textBaseline = "top";
    String(opts.text).slice(0, 4000).split(/\r?\n/).forEach((line, row) => {
      ctx.fillText(line, point.x, point.y + row * size * 1.24);
    });
    ctx.restore();
  }

  function floodPatch(ctx, point, opts, selection) {
    const area = selection ? clippedArea(selection.bounds, ctx.canvas) : {
      x: 0, y: 0, width: ctx.canvas.width, height: ctx.canvas.height
    };
    const { width, height } = area;
    const sx = Math.floor(point.x) - area.x, sy = Math.floor(point.y) - area.y;
    if (sx < 0 || sx >= width || sy < 0 || sy >= height) return null;
    let mask = null;
    if (selection && selection.mode !== "rectangle") {
      const maskCtx = surface(width, height).getContext("2d");
      maskCtx.fill(pathFor(selection, -area.x, -area.y));
      mask = maskCtx.getImageData(0, 0, width, height).data;
    }
    const start = sy * width + sx;
    if (mask && mask[start * 4 + 3] < 128) return null;
    const pixels = ctx.getImageData(area.x, area.y, width, height);
    const data = pixels.data;
    const base = data.slice(start * 4, start * 4 + 4);
    const dye = rgbParts(opts.foreground);
    if (base[3] === 255 && dye.every((channel, i) => channel === base[i]) && opts.tolerance === 0) return null;
    const visited = new Uint8Array(width * height);
    const tolerance = Math.round(opts.tolerance * 255 / 100);
    const matches = (index) => {
      if (visited[index]) return false;
      const position = index * 4;
      if (mask && mask[position + 3] < 128) return false;
      return Math.abs(data[position] - base[0]) <= tolerance
        && Math.abs(data[position + 1] - base[1]) <= tolerance
        && Math.abs(data[position + 2] - base[2]) <= tolerance
        && Math.abs(data[position + 3] - base[3]) <= tolerance;
    };
    // Fill neighboring spans a row at a time instead of placing every pixel on the stack.
    const stack = [start];
    let changed = false;
    while (stack.length) {
      const seed = stack.pop(), row = Math.floor(seed / width), rowStart = row * width;
      if (!matches(seed)) continue;
      let first = seed;
      while (first > rowStart && matches(first - 1)) first -= 1;
      let spanAbove = false, spanBelow = false;
      for (let index = first; index < rowStart + width && matches(index); index += 1) {
        visited[index] = 1;
        const position = index * 4;
        const behind = data[position + 3] / 255 * (1 - opts.opacity);
        const alpha = opts.opacity + behind;
        for (let channel = 0; channel < 3; channel += 1) {
          const value = Math.round((dye[channel] * opts.opacity + data[position + channel] * behind) / alpha);
          changed ||= data[position + channel] !== value;
          data[position + channel] = value;
        }
        const newAlpha = Math.round(alpha * 255);
        changed ||= data[position + 3] !== newAlpha;
        data[position + 3] = newAlpha;
        const above = row > 0 && matches(index - width);
        const below = row + 1 < height && matches(index + width);
        if (above && !spanAbove) stack.push(index - width);
        if (below && !spanBelow) stack.push(index + width);
        spanAbove = above;
        spanBelow = below;
      }
    }
    return changed ? { x: area.x, y: area.y, pixels } : null;
  }

  function roundStroke(ctx, from, to, opts, erasing) {
    const pressure = ((from.pressure || 1) + (to.pressure || 1)) / 2;
    const marker = !erasing && opts.brush === "marker";
    ctx.globalAlpha = opts.opacity * (marker ? .38 : 1);
    ctx.globalCompositeOperation = erasing ? "destination-out" : "source-over";
    ctx.lineCap = marker ? "square" : "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(1, opts.size * pressure * (marker ? 1.5 : 1));
    ctx.beginPath();
    if (distance(from, to) < .05) {
      if (marker) ctx.fillRect(to.x - ctx.lineWidth / 2, to.y - ctx.lineWidth / 2, ctx.lineWidth, ctx.lineWidth);
      else {
        ctx.arc(to.x, to.y, ctx.lineWidth / 2, 0, tau);
        ctx.fill();
      }
    } else {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
  }

  function stampStroke(ctx, gesture, from, to) {
    const opts = gesture.opts;
    const diameter = Math.max(1, opts.size * (opts.brush === "pencil" ? .72 : 1));
    const spacing = Math.max(.75, diameter * (opts.brush === "pixel" ? .45 : .21));
    const length = distance(from, to);
    const count = Math.max(1, Math.min(opts.brush === "pixel" ? 10000 : 1800, Math.ceil(length / spacing)));
    const first = length < .02 ? count : 1;
    const rgb = rgbParts(opts.foreground).join(", ");
    for (let step = first; step <= count; step += 1) {
      const t = step / count;
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + (to.y - from.y) * t;
      const pressure = to.pressure || 1;
      if (opts.brush === "pixel") {
        const size = Math.max(1, Math.round(diameter));
        const left = Math.floor(x / size) * size;
        const top = Math.floor(y / size) * size;
        const key = left + ":" + top;
        if (gesture.lastPixel === key) continue;
        gesture.lastPixel = key;
        ctx.globalAlpha = opts.opacity * pressure;
        ctx.fillRect(left, top, size, size);
      } else if (opts.brush === "stamp" && opts.stamp?.width && opts.stamp?.height) {
        const scale = diameter * pressure / Math.max(opts.stamp.width, opts.stamp.height);
        const width = opts.stamp.width * scale, height = opts.stamp.height * scale;
        ctx.globalAlpha = opts.opacity;
        ctx.drawImage(opts.stamp, x - width / 2, y - height / 2, width, height);
      } else if (opts.brush === "airbrush") {
        const radius = Math.max(1, diameter * pressure * .7);
        const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
        grad.addColorStop(0, "rgba(" + rgb + ", .38)");
        grad.addColorStop(.55, "rgba(" + rgb + ", .15)");
        grad.addColorStop(1, "rgba(" + rgb + ", 0)");
        ctx.globalAlpha = opts.opacity * .55;
        ctx.fillStyle = grad;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      } else {
        const radius = Math.max(.6, diameter * pressure * (opts.brush === "spray" ? .8 : .5));
        const dots = opts.brush === "pencil" ? 6 : Math.max(6, Math.min(25, Math.ceil(diameter)));
        for (let dot = 0; dot < dots; dot += 1) {
          const angle = Math.random() * tau;
          const reach = Math.sqrt(Math.random()) * radius;
          const size = Math.max(.55, Math.min(3, radius * .16) * Math.random());
          ctx.globalAlpha = opts.opacity * (.22 + Math.random() * .47);
          ctx.fillRect(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, size, size);
        }
      }
    }
  }

  function paintStroke(canvas, gesture, from, to, selected) {
    const ctx = canvas.getContext("2d");
    ctx.save();
    clip(ctx, selected);
    ctx.fillStyle = ctx.strokeStyle = gesture.opts.foreground;
    const erasing = gesture.opts.tool === "eraser";
    if (erasing || ["ink", "marker"].includes(gesture.opts.brush)) roundStroke(ctx, from, to, gesture.opts, erasing);
    else stampStroke(ctx, gesture, from, to);
    ctx.restore();
  }

  function create({ canvas, overlay, activeLayer, settings, checkpoint, render, commit, pick, status, pan, toPoint }) {
    const ctx = overlay.getContext("2d");
    const merged = canvas.getContext("2d");
    let selection = null;
    let gesture = null;
    overlay.style.touchAction = "none";

    function edit(message, work) {
      checkpoint();
      work();
      render();
      commit(message);
    }

    function artPoint(event, opts, clipped = false) {
      const mapped = toPoint(event);
      if (!mapped || !Number.isFinite(mapped.x) || !Number.isFinite(mapped.y)) return null;
      const { gridSize } = opts;
      const snap = opts.snap && !brushTools.has(opts.tool) && !["hand", "pick", "fill"].includes(opts.tool);
      const padding = clipped ? 0 : 256;
      const safe = (value, limit) => clamp(snap ? Math.round(value / gridSize) * gridSize : value, -padding, limit + padding);
      return {
        x: safe(mapped.x, canvas.width),
        y: safe(mapped.y, canvas.height),
        pressure: event.pointerType === "pen" && event.pressure > 0 ? clamp(event.pressure, .15, 1) : 1
      };
    }

    function selectionFor(active) {
      const mode = active.opts.selectionMode;
      const points = mode === "lasso" ? active.points : [active.start, active.end];
      if (mode === "lasso" && points.length < 3) return null;
      const bounds = boundsFor(points);
      return bounds.width >= 1 && bounds.height >= 1 ? { mode, bounds, points } : null;
    }

    function showOutline(outline, offset = { x: 0, y: 0 }) {
      const path = pathFor(outline, offset.x, offset.y);
      ctx.save();
      const displayWidth = overlay.getBoundingClientRect().width || overlay.width;
      const scale = clamp(overlay.width / displayWidth, .45, 12);
      ctx.lineWidth = scale;
      ctx.setLineDash([4 * scale, 3 * scale]);
      ctx.strokeStyle = "#fff";
      ctx.stroke(path);
      ctx.lineDashOffset = 3 * scale;
      ctx.strokeStyle = "#252137";
      ctx.stroke(path);
      ctx.restore();
    }

    function redraw() {
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      let outline = selection;
      let offset;
      if (gesture?.opts.tool === "select") outline = selectionFor(gesture);
      if (gesture?.opts.tool === "shape" && distance(gesture.start, gesture.end) >= 1) {
        strokeShape(ctx, gesture.start, gesture.end, gesture.opts, selection);
      }
      if (gesture?.opts.tool === "gradient") {
        paintGradient(ctx, gesture.start, gesture.end, gesture.opts, selection);
      }
      if (gesture?.opts.tool === "move") {
        const { extracted, shift } = gesture;
        if (shift.x || shift.y) {
          ctx.save();
          ctx.globalAlpha = .72;
          ctx.drawImage(extracted.canvas, extracted.x + shift.x, extracted.y + shift.y);
          ctx.restore();
        }
        offset = shift;
      }
      if (outline) showOutline(outline, offset);
    }

    function clearSelection() {
      selection = null;
      redraw();
    }

    function selectAll() {
      selection = {
        mode: "rectangle",
        bounds: { x: 0, y: 0, width: canvas.width, height: canvas.height }
      };
      redraw();
    }

    function deleteSelection() {
      const target = activeLayer();
      if (!selection || !target || !clippedArea(selection.bounds, target).width || !clippedArea(selection.bounds, target).height) return false;
      edit("Cleared selected pixels", () => clearPixels(target.getContext("2d"), selection));
      redraw();
      return true;
    }

    function copySelection() {
      const target = activeLayer();
      return target && selection ? slicePixels(target, selection)?.canvas || null : null;
    }

    function pointerDown(event) {
      if (gesture || event.button !== 0) return;
      const opts = optionsFor(settings);
      const point = artPoint(event, opts, true);
      if (!point) return;
      event.preventDefault();
      if (opts.tool === "pick") {
        const x = clamp(Math.floor(point.x), 0, canvas.width - 1), y = clamp(Math.floor(point.y), 0, canvas.height - 1);
        const pixel = merged.getImageData(x, y, 1, 1).data;
        if (!pixel[3]) status("This pixel is transparent.");
        else pick(hexParts(Array.from(pixel.slice(0, 3))));
        return;
      }
      const target = activeLayer();
      if (!target && !["hand", "select"].includes(opts.tool)) {
        status("Select a visible, unlocked layer to make changes.");
        return;
      }
      if (!opts.opacity && !["move", "select", "hand"].includes(opts.tool)) return;
      if (opts.tool === "fill") {
        const targetCtx = target.getContext("2d");
        const patch = floodPatch(targetCtx, point, opts, selection);
        if (patch) edit("Filled connected pixels", () => targetCtx.putImageData(patch.pixels, patch.x, patch.y));
        return;
      }
      if (opts.tool === "text") {
        if (!String(opts.text || "").trim()) { status("Enter text in the tool options, then click the canvas to place it."); return; }
        edit("Placed text", () => paintText(target.getContext("2d"), point, opts, selection));
        return;
      }
      const next = { opts, target, pointer: event.pointerId, start: point, end: point };
      if (opts.tool === "move") {
        if (selection && !ctx.isPointInPath(pathFor(selection), point.x, point.y)) {
          status("Drag inside the selection to move it, or clear the selection to move the layer.");
          return;
        }
        next.extracted = slicePixels(target, selection);
        if (!next.extracted) return;
        next.shift = { x: 0, y: 0 };
      } else if (opts.tool === "select") {
        next.points = [point];
      } else if (opts.tool === "hand") {
        next.client = { x: event.clientX, y: event.clientY };
      } else if (brushTools.has(opts.tool)) {
        checkpoint();
        paintStroke(target, next, point, point, selection);
        render();
      }
      gesture = next;
      try { overlay.setPointerCapture(event.pointerId); } catch (_error) { /* Synthetic and interrupted pointer events can end before capture. */ }
      redraw();
    }

    function pointerMove(event) {
      const active = gesture;
      if (!active || event.pointerId !== active.pointer) return;
      const { opts } = active;
      if (opts.tool === "hand") {
        const client = { x: event.clientX, y: event.clientY };
        pan(client.x - active.client.x, client.y - active.client.y);
        active.client = client;
        return;
      }
      const point = artPoint(event, opts, opts.tool === "select");
      if (!point) return;
      if (brushTools.has(opts.tool)) {
        const mix = 1 - opts.smoothing * .78;
        const filtered = {
          ...point,
          x: active.end.x + (point.x - active.end.x) * mix,
          y: active.end.y + (point.y - active.end.y) * mix
        };
        if (distance(active.end, filtered) >= .12) {
          paintStroke(active.target, active, active.end, filtered, selection);
          active.end = filtered;
          render();
        }
        return;
      }
      if (opts.tool === "select" && opts.selectionMode === "lasso") {
        if (active.points.length < 8192 && distance(active.points.at(-1), point) >= 1) active.points.push(point);
      }
      if (opts.tool === "move") {
        active.shift = { x: Math.round(point.x - active.start.x), y: Math.round(point.y - active.start.y) };
      }
      active.end = point;
      redraw();
    }

    function finishMove(active) {
      const { x, y } = active.shift;
      if (!x && !y) return;
      const { extracted, target } = active;
      const layerCtx = target.getContext("2d");
      edit(selection ? "Moved selected pixels" : "Moved layer", () => {
        clearPixels(layerCtx, selection);
        layerCtx.drawImage(extracted.canvas, extracted.x + x, extracted.y + y);
      });
      if (selection) {
        selection = {
          ...selection,
          bounds: { ...selection.bounds, x: selection.bounds.x + x, y: selection.bounds.y + y },
          points: selection.points?.map((point) => ({ x: point.x + x, y: point.y + y }))
        };
      }
    }

    function finish(event, aborted = false) {
      const active = gesture;
      if (!active || (event && event.pointerId !== active.pointer)) return;
      if (!aborted && event && !brushTools.has(active.opts.tool)) pointerMove(event);
      gesture = null;
      if (brushTools.has(active.opts.tool)) {
        // Direct brush strokes are kept on capture loss, so the partial stroke can still be undone.
        if (!aborted && event) {
          const final = artPoint(event, active.opts);
          if (final && distance(active.end, final) > .35) paintStroke(active.target, active, active.end, final, selection);
        }
        render();
        commit(active.opts.tool === "eraser" ? "Erased pixels" : "Painted a stroke");
      } else if (!aborted && active.opts.tool === "select") {
        selection = selectionFor(active);
      } else if (!aborted && active.opts.tool === "move") {
        finishMove(active);
      } else if (!aborted && distance(active.start, active.end) >= 1) {
        const layerCtx = active.target?.getContext("2d");
        if (active.opts.tool === "shape") edit("Added a shape", () => strokeShape(layerCtx, active.start, active.end, active.opts, selection));
        if (active.opts.tool === "gradient") edit("Applied a gradient", () => paintGradient(layerCtx, active.start, active.end, active.opts, selection));
      }
      redraw();
    }

    overlay.addEventListener("pointerdown", pointerDown);
    overlay.addEventListener("pointermove", pointerMove);
    overlay.addEventListener("pointerup", (event) => finish(event));
    overlay.addEventListener("pointercancel", (event) => finish(event, true));
    overlay.addEventListener("lostpointercapture", (event) => finish(event, true));

    return { clearSelection, selectAll, deleteSelection, copySelection, redraw, hasSelection: () => Boolean(selection), cancel: () => finish(null, true) };
  }

  window.PXImageStudioTools = { create };
})();
