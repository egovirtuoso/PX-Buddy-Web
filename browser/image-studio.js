(() => {
  "use strict";

  const blends = new Set(["source-over", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "difference", "exclusion"]);
  const paperModes = new Set(["white", "black", "color", "lined", "graph", "dotted", "transparent"]);
  const backdrops = new Set(["studio", "composition", "composition-light", "light", "grid"]);
  const maximumLayerPixels = 50_000_000;
  const maximumUndoPixels = 24_000_000;
  const projectLimit = 128 * 1024 * 1024;
  const layerLimit = 18;
  const defaultSwatches = ["#283039", "#f2e4ca", "#e9a789", "#cc6177", "#6e79ab", "#61a193"];
  const limit = (value, min, max) => Math.max(min, Math.min(max, value));
  const hex = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
  const shortName = (value, fallback, length) => (String(value ?? "").trim() || fallback).slice(0, length);
  const fileStem = (value) => shortName(value, "Untitled image", 80).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[.\s]+$/, "") || "Untitled image";

  function makeCanvas(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function copyCanvas(source) {
    const copy = makeCanvas(source.width, source.height);
    copy.getContext("2d").drawImage(source, 0, 0);
    return copy;
  }

  function asBlob(canvas, type = "image/png", quality) {
    return new Promise((resolve, reject) => canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("The canvas could not be encoded."));
    }, type, quality));
  }

  function makeLayer(name, surface, options = {}) {
    return {
      id: crypto.randomUUID(), name,
      surface, visible: options.visible !== false, locked: options.locked === true,
      opacity: Number.isFinite(options.opacity) ? limit(options.opacity, 0, 1) : 1,
      blend: blends.has(options.blend) ? options.blend : "source-over"
    };
  }

  function paintPaper(context, width, height, paper) {
    if (paper.mode === "transparent") return;
    context.fillStyle = paper.mode === "black" ? "#111111" : paper.mode === "color" ? paper.color : "#ffffff";
    context.fillRect(0, 0, width, height);
    if (paper.mode === "lined" || paper.mode === "graph") {
      const spacing = paper.mode === "lined" ? 32 : 24;
      context.strokeStyle = "#d6e4eb";
      context.lineWidth = paper.mode === "lined" ? 2 : 1;
      context.beginPath();
      for (let y = spacing; y < height; y += spacing) {
        context.moveTo(0, y + .5);
        context.lineTo(width, y + .5);
      }
      if (paper.mode === "graph") {
        for (let x = spacing; x < width; x += spacing) {
          context.moveTo(x + .5, 0);
          context.lineTo(x + .5, height);
        }
      }
      context.stroke();
      if (paper.mode === "lined") {
        const margin = Math.min(60, Math.round(width * .09));
        context.strokeStyle = "#ee4c3e94";
        context.beginPath();
        context.moveTo(margin, 0);
        context.lineTo(margin, height);
        context.stroke();
      }
    } else if (paper.mode === "dotted") {
      context.fillStyle = "#b9cbd4";
      for (let y = 16; y < height; y += 24) {
        for (let x = 16; x < width; x += 24) context.fillRect(x, y, 2, 2);
      }
    }
  }

  function prepareEffects(surface, type, amount) {
    const output = makeCanvas(surface.width, surface.height);
    const context = output.getContext("2d");
    if (type === "pixelate") {
      const block = 1 + Math.round(amount / 3);
      const small = makeCanvas(Math.max(1, Math.ceil(surface.width / block)), Math.max(1, Math.ceil(surface.height / block)));
      small.getContext("2d").drawImage(surface, 0, 0, small.width, small.height);
      context.imageSmoothingEnabled = false;
      context.drawImage(small, 0, 0, output.width, output.height);
    } else if (type === "posterize" || type === "threshold") {
      context.drawImage(surface, 0, 0);
      const pixels = context.getImageData(0, 0, surface.width, surface.height);
      const steps = Math.max(2, 16 - Math.round(amount * .14));
      for (let index = 0; index < pixels.data.length; index += 4) {
        if (type === "posterize") {
          for (let channel = 0; channel < 3; channel += 1) {
            pixels.data[index + channel] = Math.round(pixels.data[index + channel] * (steps - 1) / 255) * 255 / (steps - 1);
          }
        } else {
          const lightness = .2126 * pixels.data[index] + .7152 * pixels.data[index + 1] + .0722 * pixels.data[index + 2];
          pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = lightness >= amount * 2.55 ? 255 : 0;
        }
      }
      context.putImageData(pixels, 0, 0);
    } else {
      const effects = {
        blur: "blur(" + amount / 4 + "px)",
        grayscale: "grayscale(" + amount + "%)",
        invert: "invert(" + amount + "%)",
        sepia: "sepia(" + amount + "%)",
        brightness: "brightness(" + amount * 2 + "%)",
        contrast: "contrast(" + amount * 2 + "%)",
        saturate: "saturate(" + amount * 2 + "%)",
        "hue-rotate": "hue-rotate(" + amount * 3.6 + "deg)"
      };
      context.filter = effects[type] || "none";
      context.drawImage(surface, 0, 0);
    }
    return output;
  }

  function init(root, saveFile) {
    const get = (id) => root.querySelector("#" + id);
    const listen = (id, event, handler) => get(id).addEventListener(event, handler);
    const canvas = get("studioImageCanvas");
    const overlay = get("imageOverlay");
    const viewport = get("imageViewport");
    const camera = get("imageViewportTransform");
    const context = canvas.getContext("2d");
    const view = { x: 0, y: 0, zoom: 1, angle: 0, fit: 1 };
    let state = newDocument();
    let tool = "brush";
    let stamp = null;
    let active = false;
    let busy = false;
    let focused = false;
    let serial = 0;
    let savedRevision = 0;
    let opacityEditing = false;
    let clipboard = null;
    let draggingLayer = null;
    let undo = [];
    let redo = [];
    let swatches = defaultSwatches.slice();
    try {
      const stored = JSON.parse(localStorage.getItem("pxbuddy.image.swatches") || "null");
      if (Array.isArray(stored)) swatches = stored.map((value) => hex(value, null)).filter(Boolean).slice(0, 18);
    } catch (_error) { /* use the built-in swatches */ }

    function newDocument() {
      const layer = makeLayer("Layer 1", makeCanvas(640, 480));
      return { name: "Untitled image", width: 640, height: 480, layers: [layer], selected: layer.id, paper: { mode: "white", color: "#f5eddc" }, surface: "studio", revision: 0 };
    }

    function selected() {
      return state.layers.find((layer) => layer.id === state.selected);
    }

    function editable() {
      const layer = selected();
      return !busy && layer?.visible && !layer.locked ? layer : null;
    }

    function announce(message) {
      get("imageStatus").textContent = message || state.width + " × " + state.height + " px · " + state.layers.length + (state.layers.length === 1 ? " layer" : " layers");
    }

    function snapshot() {
      return { ...state, paper: { ...state.paper }, layers: state.layers.map((layer) => ({ ...layer })) };
    }

    function trimHistory() {
      function memoryUsed() {
        const current = new Set(state.layers.map((layer) => layer.surface));
        const canvases = new Set(undo.flatMap((entry) => entry.layers.map((layer) => layer.surface)));
        let pixels = 0;
        for (const surface of canvases) if (!current.has(surface)) pixels += surface.width * surface.height;
        return pixels;
      }
      while (undo.length > 1 && (undo.length > 24 || memoryUsed() > maximumUndoPixels)) undo.shift();
    }

    function checkpoint(protectPixels = true) {
      const editing = protectPixels ? selected()?.surface : null;
      undo.push(snapshot());
      redo = [];
      if (editing) {
        // Metadata-only history can share surfaces. Freeze a shared surface before the next stroke mutates it.
        const preserved = copyCanvas(editing);
        for (const entry of undo) {
          for (const layer of entry.layers) if (layer.surface === editing) layer.surface = preserved;
        }
      }
      state.revision = ++serial;
      trimHistory();
      refreshHistory();
    }

    function traverseHistory(source, target, message) {
      if (busy || !source.length) return;
      drawing.cancel();
      drawing.clearSelection();
      target.push(snapshot());
      state = source.pop();
      refreshDocument();
      announce(message);
    }

    function refreshHistory() {
      get("imageUndo").disabled = busy || !undo.length;
      get("imageRedo").disabled = busy || !redo.length;
    }

    function composite(target, includePaper, matte = false) {
      target.clearRect(0, 0, state.width, state.height);
      if (matte) {
        target.fillStyle = "#ffffff";
        target.fillRect(0, 0, state.width, state.height);
      }
      if (includePaper) paintPaper(target, state.width, state.height, state.paper);
      target.save();
      for (const layer of state.layers) {
        if (!layer.visible) continue;
        target.globalAlpha = layer.opacity;
        target.globalCompositeOperation = layer.blend;
        target.drawImage(layer.surface, 0, 0);
      }
      target.restore();
    }

    function render() {
      composite(context, true);
    }

    function fitCamera() {
      if (!viewport.clientWidth || !viewport.clientHeight) return;
      view.fit = Math.min(Math.max(1, viewport.clientWidth - 38) / state.width, Math.max(1, viewport.clientHeight - 36) / state.height);
      camera.style.setProperty("--image-sheet-width", state.width * view.fit + "px");
      camera.style.setProperty("--image-sheet-height", state.height * view.fit + "px");
      camera.style.setProperty("--image-pan-x", view.x + "px");
      camera.style.setProperty("--image-pan-y", view.y + "px");
      camera.style.setProperty("--image-angle", view.angle + "deg");
      camera.style.setProperty("--image-zoom", view.zoom);
      get("imageZoom").value = Math.round(view.zoom * 100);
      get("imageZoomValue").textContent = Math.round(view.zoom * 100) + "%";
      get("imageViewAngle").value = view.angle;
    }

    function findPoint(event) {
      const bounds = viewport.getBoundingClientRect();
      const dx = event.clientX - bounds.left - viewport.clientLeft - viewport.clientWidth / 2 - view.x;
      const dy = event.clientY - bounds.top - viewport.clientTop - viewport.clientHeight / 2 - view.y;
      const radians = view.angle * Math.PI / 180;
      const scale = view.fit * view.zoom;
      return {
        x: (dx * Math.cos(radians) + dy * Math.sin(radians)) / scale + state.width / 2,
        y: (-dx * Math.sin(radians) + dy * Math.cos(radians)) / scale + state.height / 2
      };
    }

    function makeToolSettings() {
      return {
        tool, stamp, foreground: get("imageForeground").value, secondary: get("imageSecondary").value,
        size: Number(get("imageBrushSize").value), opacity: Number(get("imageBrushOpacity").value) / 100,
        smoothing: Number(get("imageSmoothing").value) / 100, brush: get("imageBrushType").value,
        tolerance: Number(get("imageFillTolerance").value), shape: get("imageShape").value, filled: get("imageFilled").checked,
        gradient: get("imageGradient").value, selectionMode: get("imageSelectionMode").value,
        text: get("imageText").value, font: get("imageFont").value, textSize: Number(get("imageTextSize").value),
        textAlign: get("imageTextAlign").value, snap: get("imageSnap").checked, gridSize: Number(get("imageGridSize").value)
      };
    }

    const drawing = window.PXImageStudioTools.create({
      canvas, overlay, activeLayer: () => editable()?.surface || null,
      settings: makeToolSettings, checkpoint, render, commit, status: announce, toPoint: findPoint,
      pick: (color) => { get("imageForeground").value = color; announce("Picked " + color); },
      pan: (dx, dy) => { view.x += dx; view.y += dy; fitCamera(); }
    });

    function setTool(next) {
      if (busy) return;
      drawing.cancel();
      tool = next;
      root.dataset.tool = next;
      for (const button of root.querySelectorAll("[data-image-tool]")) {
        button.setAttribute("aria-pressed", String(button.dataset.imageTool === next));
      }
      for (const options of root.querySelectorAll("[data-image-options]")) {
        options.hidden = !options.dataset.imageOptions.split(" ").includes(next);
      }
      drawing.redraw?.();
    }

    function layerButton(label, className, title, activate) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = className;
      button.textContent = label;
      button.title = title;
      button.setAttribute("aria-label", title);
      button.addEventListener("click", activate);
      return button;
    }

    function updateLayer(id, patch, message) {
      if (busy) return;
      const layer = state.layers.find((entry) => entry.id === id);
      if (!layer) return;
      drawing.cancel();
      checkpoint(false);
      Object.assign(layer, patch);
      commit(message);
    }

    function moveLayer(id, newIndex) {
      if (busy) return;
      const index = state.layers.findIndex((layer) => layer.id === id);
      if (index < 0 || newIndex < 0 || newIndex >= state.layers.length || newIndex === index) return;
      drawing.cancel();
      checkpoint(false);
      const [layer] = state.layers.splice(index, 1);
      state.layers.splice(newIndex, 0, layer);
      commit("Moved " + layer.name);
    }

    function renderLayerList() {
      const list = get("imageLayerList");
      const focus = list.contains(document.activeElement) ? document.activeElement : null;
      const focusId = focus?.closest("[data-layer-id]")?.dataset.layerId;
      const focusClass = focus?.className;
      list.replaceChildren();
      for (const layer of [...state.layers].reverse()) {
        const row = document.createElement("div");
        row.className = "image-layer-row";
        row.dataset.layerId = layer.id;
        row.dataset.active = String(state.selected === layer.id);
        row.dataset.visible = String(layer.visible);
        row.dataset.locked = String(layer.locked);
        row.draggable = true;
        const choose = layerButton("", "image-layer-select", "Select " + layer.name, () => {
          if (busy || state.selected === layer.id) return;
          drawing.cancel();
          opacityEditing = false;
          state.selected = layer.id;
          renderLayerList();
          refreshControls();
        });
        choose.setAttribute("aria-pressed", row.dataset.active);
        const thumb = makeCanvas(38, 29);
        thumb.className = "image-layer-thumb";
        thumb.setAttribute("aria-hidden", "true");
        const scale = Math.min(thumb.width / state.width, thumb.height / state.height);
        const width = state.width * scale;
        const height = state.height * scale;
        thumb.getContext("2d").drawImage(layer.surface, (thumb.width - width) / 2, (thumb.height - height) / 2, width, height);
        const label = document.createElement("span");
        label.className = "image-layer-label";
        label.textContent = layer.name;
        choose.append(thumb, label);
        const visibility = layerButton(layer.visible ? "◉" : "○", "image-layer-visibility", (layer.visible ? "Hide " : "Show ") + layer.name,
          () => updateLayer(layer.id, { visible: !layer.visible }, layer.visible ? "Layer hidden" : "Layer visible"));
        const lock = layerButton(layer.locked ? "🔒" : "♧", "image-layer-lock", (layer.locked ? "Unlock " : "Lock ") + layer.name,
          () => updateLayer(layer.id, { locked: !layer.locked }, layer.locked ? "Layer unlocked" : "Layer locked"));
        visibility.setAttribute("aria-pressed", String(layer.visible));
        lock.setAttribute("aria-pressed", String(layer.locked));
        row.append(choose, visibility, lock);
        row.addEventListener("dragstart", (event) => {
          if (busy) { event.preventDefault(); return; }
          draggingLayer = layer.id;
          event.dataTransfer.setData("application/x-px-layer", layer.id);
          event.dataTransfer.effectAllowed = "move";
        });
        row.addEventListener("dragend", () => { draggingLayer = null; });
        row.addEventListener("dragover", (event) => {
          if (draggingLayer && draggingLayer !== layer.id) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
          }
        });
        row.addEventListener("drop", (event) => {
          if (!draggingLayer) return;
          event.preventDefault();
          event.stopPropagation();
          moveLayer(draggingLayer, state.layers.indexOf(layer));
          draggingLayer = null;
        });
        list.append(row);
        if (focusId === layer.id) Array.from(row.children).find((button) => button.className === focusClass)?.focus({ preventScroll: true });
      }
    }

    function refreshControls() {
      const layer = selected();
      const index = state.layers.indexOf(layer);
      get("imageLayerName").value = layer.name;
      get("imageLayerOpacity").value = Math.round(layer.opacity * 100);
      get("imageLayerOpacityValue").textContent = Math.round(layer.opacity * 100) + "%";
      get("imageLayerBlend").value = layer.blend;
      get("imageLayerUp").disabled = busy || index === state.layers.length - 1;
      get("imageLayerDown").disabled = busy || index === 0;
      get("imageDeleteLayer").disabled = busy || layer.locked || state.layers.length < 2;
      get("imageClearLayer").disabled = !editable();
      get("imageApplyEffect").disabled = !editable();
      get("imageCutout").disabled = !editable();
      get("imagePasteLayer").disabled = busy || !clipboard || !canAdd();
      get("imageAddLayer").disabled = busy || !canAdd();
      get("imageDuplicateLayer").disabled = busy || !canAdd();
      get("imageImportLayer").disabled = busy || !canAdd();
      for (const button of root.querySelectorAll("[data-image-transform]")) button.disabled = !editable();
      refreshHistory();
    }

    function refreshPaper() {
      root.dataset.surface = state.surface;
      get("imagePaper").dataset.paper = state.paper.mode;
      get("imagePaperMode").value = state.paper.mode;
      get("imagePaperColor").value = state.paper.color;
      get("imagePaperColor").disabled = state.paper.mode !== "color";
      get("imageBackdrop").value = state.surface;
      const paper = get("imagePaper");
      paper.dataset.grid = get("imageGrid").checked ? "on" : "off";
      paper.style.setProperty("--image-grid-percent-x", Number(get("imageGridSize").value) / state.width * 100 + "%");
      paper.style.setProperty("--image-grid-percent-y", Number(get("imageGridSize").value) / state.height * 100 + "%");
    }

    function commit(message) {
      render();
      refreshPaper();
      renderLayerList();
      refreshControls();
      announce(typeof message === "string" ? message : "");
    }

    function refreshDocument() {
      for (const target of [canvas, overlay]) {
        if (target.width !== state.width) target.width = state.width;
        if (target.height !== state.height) target.height = state.height;
      }
      get("imageProjectName").value = state.name;
      get("imageCanvasWidth").value = state.width;
      get("imageCanvasHeight").value = state.height;
      fitCamera();
      drawing.redraw?.();
      commit();
    }

    function canAdd(count = 1, width = state.width, height = state.height) {
      return state.layers.length + count <= layerLimit && (state.layers.length + count) * width * height <= maximumLayerPixels;
    }

    function insertLayers(layers, message) {
      if (!layers.length) return;
      if (!canAdd(layers.length)) throw new Error("The project has reached its layer or pixel limit.");
      drawing.cancel();
      checkpoint(false);
      state.layers.splice(state.layers.indexOf(selected()) + 1, 0, ...layers);
      state.selected = layers.at(-1).id;
      commit(message);
    }

    function clearOrDeleteLayer(remove) {
      const layer = selected();
      if (busy || layer.locked || (remove ? state.layers.length === 1 : !layer.visible)) return;
      drawing.cancel();
      checkpoint(false);
      if (remove) {
        const index = state.layers.indexOf(layer);
        state.layers.splice(index, 1);
        state.selected = state.layers[Math.max(0, index - 1)].id;
      } else {
        layer.surface = makeCanvas(state.width, state.height);
      }
      commit(remove ? "Deleted " + layer.name : "Cleared " + layer.name);
    }

    function resizeDocument() {
      if (busy) return;
      const width = limit(Math.round(Number(get("imageCanvasWidth").value) || state.width), 16, 4096);
      const height = limit(Math.round(Number(get("imageCanvasHeight").value) || state.height), 16, 4096);
      if (!canAdd(0, width, height)) { announce("This canvas size is too large for the current layer count."); return; }
      if (state.width === width && state.height === height) return;
      drawing.cancel();
      drawing.clearSelection();
      checkpoint(false);
      const scale = get("imageScaleArtwork").checked;
      for (const layer of state.layers) {
        const resized = makeCanvas(width, height);
        const next = resized.getContext("2d");
        if (scale) next.drawImage(layer.surface, 0, 0, width, height);
        else next.drawImage(layer.surface, 0, 0);
        layer.surface = resized;
      }
      state.width = width;
      state.height = height;
      trimHistory();
      refreshDocument();
    }

    function centerLayer(source, destination) {
      const { width, height } = source;
      const pixels = source.getContext("2d").getImageData(0, 0, width, height).data;
      let left = width, right = -1, top = height, bottom = -1;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          if (!pixels[(y * width + x) * 4 + 3]) continue;
          left = Math.min(left, x); right = Math.max(right, x);
          top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
      }
      if (right < 0) return false;
      destination.drawImage(source, Math.round((width - left - right - 1) / 2), Math.round((height - top - bottom - 1) / 2));
      return true;
    }

    function transformLayer(kind) {
      const layer = editable();
      if (!layer) return;
      drawing.cancel();
      const result = makeCanvas(state.width, state.height);
      const target = result.getContext("2d");
      if (kind === "center") {
        if (!centerLayer(layer.surface, target)) { announce("The selected layer is empty."); return; }
      } else {
        target.translate(state.width / 2, state.height / 2);
        if (kind.startsWith("flip")) target.scale(kind === "flip-x" ? -1 : 1, kind === "flip-y" ? -1 : 1);
        else target.rotate((kind === "left" ? -1 : 1) * Math.PI / 2);
        target.drawImage(layer.surface, -state.width / 2, -state.height / 2);
      }
      drawing.clearSelection();
      checkpoint(false);
      layer.surface = result;
      commit("Layer transformed");
    }

    function copyLayer() {
      const layer = selected();
      clipboard = drawing.copySelection() || copyCanvas(layer.surface);
      announce("Copied artwork to the Image Studio clipboard.");
      refreshControls();
    }

    function pasteLayer() {
      if (!clipboard || busy || !canAdd()) return;
      const surface = makeCanvas(state.width, state.height);
      surface.getContext("2d").drawImage(clipboard, 0, 0);
      insertLayers([makeLayer("Pasted layer", surface)], "Pasted as a new layer");
    }

    async function withBusy(operation) {
      if (busy) return;
      drawing.cancel();
      busy = true;
      root.setAttribute("aria-busy", "true");
      refreshControls();
      try { await operation(); }
      catch (error) { announce(error?.message || "Image Studio could not complete that action."); }
      finally { busy = false; root.removeAttribute("aria-busy"); refreshControls(); }
    }

    function importImages(files) {
      return withBusy(async () => {
        if (!files.length) return;
        if (!canAdd(files.length)) throw new Error("There is not enough room for that many new layers.");
        const layers = [];
        for (const file of files) {
          if (file.size > 30 * 1024 * 1024) throw new Error("Keep each image under 30 MB.");
          let bitmap;
          try { bitmap = await createImageBitmap(file); }
          catch (_error) { throw new Error("Could not open " + file.name + " as an image."); }
          const surface = makeCanvas(state.width, state.height);
          try {
            const scale = Math.min(1, state.width / bitmap.width, state.height / bitmap.height);
            const width = Math.max(1, Math.round(bitmap.width * scale));
            const height = Math.max(1, Math.round(bitmap.height * scale));
            surface.getContext("2d").drawImage(bitmap, Math.round((state.width - width) / 2), Math.round((state.height - height) / 2), width, height);
          } finally { bitmap.close(); }
          layers.push(makeLayer(shortName(file.name.replace(/\.[^.]+$/, ""), "Imported image", 48), surface));
        }
        insertLayers(layers, "Imported " + layers.length + (layers.length === 1 ? " image layer" : " image layers"));
      });
    }

    function updateProjectName() {
      const name = shortName(get("imageProjectName").value, "Untitled image", 80);
      if (state.name !== name) {
        checkpoint(false);
        state.name = name;
      }
      get("imageProjectName").value = state.name;
    }

    async function saveProject() {
      await withBusy(async () => {
        updateProjectName();
        const zip = new window.JSZip();
        const layers = [];
        for (const [index, layer] of state.layers.entries()) {
          zip.file("layers/" + index + ".png", await (await asBlob(layer.surface)).arrayBuffer());
          const { name, visible, locked, opacity, blend } = layer;
          layers.push({ name, visible, locked, opacity, blend });
        }
        zip.file("project.json", JSON.stringify({
          version: 1, name: state.name, width: state.width, height: state.height, paper: state.paper,
          surface: state.surface, selected: state.layers.indexOf(selected()), layers,
          guides: { visible: get("imageGrid").checked, snap: get("imageSnap").checked, size: Number(get("imageGridSize").value) }
        }));
        const file = await zip.generateAsync({ type: "blob", mimeType: "application/x-pxbuddy-image" });
        if (file.size > projectLimit) throw new Error("This project is over 128 MB. Reduce the canvas size or number of layers before saving.");
        if (await saveFile(fileStem(state.name) + ".pximage", file) === false) throw new Error("Could not save the layered project.");
        savedRevision = state.revision;
        announce("Layered project saved.");
      });
    }

    async function openProject(file) {
      await withBusy(async () => {
        if (file.size > projectLimit) throw new Error("Keep layered projects under 128 MB.");
        const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
        const manifest = zip.file("project.json");
        if (!manifest) throw new Error("This is not a PX Buddy image project.");
        const data = JSON.parse(await manifest.async("string"));
        const { width, height } = data || {};
        if (data?.version !== 1 || !Number.isInteger(width) || !Number.isInteger(height)
          || width < 16 || height < 16 || width > 4096 || height > 4096 || !Array.isArray(data.layers)
          || !data.layers.length || data.layers.length > layerLimit || data.layers.length * width * height > maximumLayerPixels) {
          throw new Error("This project has an unsupported canvas or layer layout.");
        }
        const layers = [];
        for (const [index, item] of data.layers.entries()) {
          const entry = zip.file("layers/" + index + ".png");
          if (!entry || !item || typeof item !== "object") throw new Error("The project is missing a layer.");
          const bytes = await entry.async("uint8array");
          if (bytes.length < 24 || bytes.length > width * height * 5 + 65536
            || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) {
            throw new Error("The project contains an invalid layer image.");
          }
          const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          if (header.getUint32(16) !== width || header.getUint32(20) !== height) throw new Error("A layer does not match the canvas dimensions.");
          const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
          try {
            const surface = makeCanvas(width, height);
            surface.getContext("2d").drawImage(bitmap, 0, 0);
            layers.push(makeLayer(shortName(item.name, "Layer " + (index + 1), 48), surface, item));
          } finally { bitmap.close(); }
        }
        drawing.clearSelection();
        undo = []; redo = [];
        savedRevision = ++serial;
        state = {
          width, height, layers, revision: savedRevision, name: shortName(data.name, "Untitled image", 80),
          selected: layers[Number.isInteger(data.selected) ? limit(data.selected, 0, layers.length - 1) : layers.length - 1].id,
          paper: { mode: paperModes.has(data.paper?.mode) ? data.paper.mode : "white", color: hex(data.paper?.color, "#f5eddc") },
          surface: backdrops.has(data.surface) ? data.surface : "studio"
        };
        get("imageGrid").checked = data.guides?.visible === true;
        get("imageSnap").checked = data.guides?.snap === true;
        const spacing = String(data.guides?.size);
        get("imageGridSize").value = Array.from(get("imageGridSize").options).some((option) => option.value === spacing) ? spacing : "24";
        resetView();
        refreshDocument();
        announce("Layered project opened.");
      });
    }

    async function exportImage() {
      await withBusy(async () => {
        updateProjectName();
        const format = get("imageExportFormat").value;
        const output = makeCanvas(state.width, state.height);
        composite(output.getContext("2d"), get("imageExportPaper").checked, format === "jpeg");
        const type = "image/" + format;
        const blob = await asBlob(output, type, .94);
        if (blob.type !== type) throw new Error("This image format could not be encoded.");
        if (await saveFile(fileStem(state.name) + "." + (format === "jpeg" ? "jpg" : format), blob) === false) throw new Error("Could not export the image.");
        announce(format.toUpperCase() + " exported.");
      });
    }

    function resetView() {
      Object.assign(view, { x: 0, y: 0, zoom: 1, angle: 0 });
      fitCamera();
    }

    function toggleFocus(next) {
      focused = next;
      document.body.classList.toggle("image-focus", focused);
      get("imageFocus").setAttribute("aria-pressed", String(focused));
      get("imageFocus").textContent = focused ? "Exit focus" : "⛶ Focus canvas";
      requestAnimationFrame(fitCamera);
    }

    function renderSwatches() {
      get("imageSwatches").replaceChildren(...swatches.map((color) => {
        const button = layerButton("", "image-swatch", "Use " + color, () => { get("imageForeground").value = color; });
        button.style.backgroundColor = color;
        return button;
      }));
    }

    for (const button of root.querySelectorAll("[data-image-tool]")) button.addEventListener("click", () => setTool(button.dataset.imageTool));
    for (const button of root.querySelectorAll("[data-image-transform]")) button.addEventListener("click", () => transformLayer(button.dataset.imageTransform));
    for (const [control, output, suffix] of [["imageBrushSize", "imageBrushSizeValue", " px"], ["imageBrushOpacity", "imageBrushOpacityValue", "%"], ["imageFillTolerance", "imageFillToleranceValue", "%"]]) {
      listen(control, "input", () => { get(output).textContent = get(control).value + suffix; });
    }
    listen("imageAddLayer", "click", () => {
      if (!busy && canAdd()) insertLayers([makeLayer("Layer " + (state.layers.length + 1), makeCanvas(state.width, state.height))], "Layer added");
    });
    listen("imageDuplicateLayer", "click", () => {
      if (busy || !canAdd()) return;
      const layer = selected();
      insertLayers([makeLayer(shortName(layer.name + " copy", "Layer copy", 48), copyCanvas(layer.surface), { ...layer, locked: false })], "Layer duplicated");
    });
    listen("imageImportLayer", "click", () => get("imageLayerFiles").click());
    listen("imageLayerFiles", "change", (event) => {
      const files = Array.from(event.target.files || []);
      event.target.value = "";
      void importImages(files);
    });
    listen("imageLayerUp", "click", () => moveLayer(state.selected, state.layers.indexOf(selected()) + 1));
    listen("imageLayerDown", "click", () => moveLayer(state.selected, state.layers.indexOf(selected()) - 1));
    listen("imageLayerName", "change", (event) => {
      const name = shortName(event.target.value, selected().name, 48);
      if (name !== selected().name) updateLayer(state.selected, { name }, "Layer renamed");
      else event.target.value = name;
    });
    listen("imageLayerBlend", "change", (event) => updateLayer(state.selected, { blend: event.target.value }, "Blend mode changed"));
    listen("imageLayerOpacity", "input", (event) => {
      if (busy) return;
      if (!opacityEditing) {
        drawing.cancel();
        checkpoint(false);
        opacityEditing = true;
      }
      selected().opacity = Number(event.target.value) / 100;
      get("imageLayerOpacityValue").textContent = event.target.value + "%";
      render();
    });
    for (const event of ["change", "blur"]) listen("imageLayerOpacity", event, () => { opacityEditing = false; });
    listen("imageClearLayer", "click", () => clearOrDeleteLayer(false));
    listen("imageDeleteLayer", "click", () => clearOrDeleteLayer(true));
    listen("imageCopyLayer", "click", copyLayer);
    listen("imagePasteLayer", "click", pasteLayer);
    listen("imageSelectAll", "click", () => drawing.selectAll());
    listen("imageDeselect", "click", () => drawing.clearSelection());
    listen("imageUndo", "click", () => traverseHistory(undo, redo, "Undid the last change"));
    listen("imageRedo", "click", () => traverseHistory(redo, undo, "Redid the last change"));
    listen("imageResizeCanvas", "click", resizeDocument);
    listen("imageCenterView", "click", resetView);
    listen("imageZoom", "input", (event) => { view.zoom = Number(event.target.value) / 100; fitCamera(); });
    listen("imageViewAngle", "change", (event) => { view.angle = limit(Number(event.target.value) || 0, -180, 180); fitCamera(); });
    listen("imagePaperMode", "change", (event) => {
      if (busy) return;
      drawing.cancel();
      checkpoint(false);
      state.paper.mode = event.target.value;
      commit("Paper changed");
    });
    listen("imagePaperColor", "change", (event) => {
      if (busy) return;
      checkpoint(false);
      state.paper.color = event.target.value;
      commit("Paper color changed");
    });
    listen("imageBackdrop", "change", (event) => {
      if (busy) return;
      checkpoint(false);
      state.surface = event.target.value;
      commit("Workspace backdrop changed");
    });
    for (const id of ["imageGrid", "imageGridSize"]) listen(id, "change", refreshPaper);
    listen("imageCutout", "click", () => {
      const layer = editable();
      if (!layer) return;
      void withBusy(async () => {
        const result = await window.PXCutout.edit(layer.surface, {paper:state.paper.mode !== "transparent"});
        if (!result) { announce("Canceled. Layer unchanged."); return; }
        checkpoint(false);
        drawing.clearSelection();
        layer.surface = result.canvas;
        if (result.transparent) state.paper.mode = "transparent";
        commit("Cutout applied to " + layer.name + ". Export PNG without paper to keep transparency.");
      });
    });
    listen("imageApplyEffect", "click", () => {
      const layer = editable();
      if (!layer) return;
      drawing.cancel();
      const result = prepareEffects(layer.surface, get("imageEffect").value, Number(get("imageEffectAmount").value));
      checkpoint(false);
      layer.surface = result;
      commit("Effect applied to " + layer.name);
    });
    listen("imageSwapColors", "click", () => {
      const foreground = get("imageForeground");
      const secondary = get("imageSecondary");
      [foreground.value, secondary.value] = [secondary.value, foreground.value];
    });
    listen("imageSaveColor", "click", () => {
      const color = get("imageForeground").value;
      swatches = [color, ...swatches.filter((item) => item !== color)].slice(0, 18);
      try { localStorage.setItem("pxbuddy.image.swatches", JSON.stringify(swatches)); } catch (_error) {}
      renderSwatches();
    });
    listen("imageBrushImport", "click", () => get("imageBrushFile").click());
    listen("imageBrushFile", "change", (event) => {
      const file = event.target.files[0];
      event.target.value = "";
      if (!file) return;
      void withBusy(async () => {
        if (file.size > 8 * 1024 * 1024) throw new Error("Keep PNG tips under 8 MB.");
        const bitmap = await createImageBitmap(file);
        try {
          const scale = Math.min(1, 400 / Math.max(bitmap.width, bitmap.height));
          stamp = makeCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
          stamp.getContext("2d").drawImage(bitmap, 0, 0, stamp.width, stamp.height);
          get("imageStampOption").disabled = false;
          get("imageBrushType").value = "stamp";
          announce("Custom brush tip loaded.");
        } finally { bitmap.close(); }
      });
    });
    listen("imageProjectName", "change", updateProjectName);
    listen("imageFocus", "click", () => toggleFocus(!focused));
    const mayReplace = () => state.revision === savedRevision || window.confirm("Replace this image project? Save it first to keep your changes.");
    listen("imageNewProject", "click", () => {
      if (busy || !mayReplace()) return;
      drawing.cancel();
      drawing.clearSelection();
      undo = []; redo = [];
      state = newDocument();
      state.revision = savedRevision = ++serial;
      get("imageGrid").checked = false;
      get("imageSnap").checked = false;
      get("imageGridSize").value = "24";
      resetView();
      refreshDocument();
    });
    listen("imageOpenProject", "click", () => { if (!busy && mayReplace()) get("imageProjectFile").click(); });
    listen("imageProjectFile", "change", (event) => {
      const file = event.target.files[0];
      event.target.value = "";
      if (file) void openProject(file);
    });
    listen("imageSaveProject", "click", saveProject);
    listen("imageExport", "click", exportImage);
    viewport.addEventListener("dragover", (event) => {
      if (event.dataTransfer.types.includes("Files")) event.preventDefault();
    });
    viewport.addEventListener("drop", (event) => {
      if (!event.dataTransfer.files.length) return;
      event.preventDefault();
      void importImages(Array.from(event.dataTransfer.files));
    });
    document.addEventListener("paste", (event) => {
      if (!active || busy || event.target.closest?.("input, textarea, [contenteditable]")) return;
      const files = Array.from(event.clipboardData?.files || []).filter((file) => file.type.startsWith("image/"));
      if (files.length) { event.preventDefault(); void importImages(files); }
      else if (clipboard) { event.preventDefault(); pasteLayer(); }
    });
    document.addEventListener("keydown", (event) => {
      if (!active || busy || event.defaultPrevented) return;
      const key = event.key.toLowerCase();
      const control = event.ctrlKey || event.metaKey;
      if (control && key === "s") {
        event.preventDefault();
        void saveProject();
        return;
      }
      if (event.target.closest?.("input, textarea, select, [contenteditable]")) return;
      if (key === "escape") {
        event.preventDefault();
        drawing.cancel();
        if (drawing.hasSelection?.()) drawing.clearSelection();
        else if (focused) toggleFocus(false);
      } else if (control && (key === "z" || key === "y")) {
        event.preventDefault();
        if (key === "y" || event.shiftKey) traverseHistory(redo, undo, "Redid the last change");
        else traverseHistory(undo, redo, "Undid the last change");
      } else if (control && key === "a") {
        event.preventDefault();
        drawing.selectAll();
      } else if (control && key === "c" && (event.target === overlay || drawing.hasSelection?.())) {
        event.preventDefault();
        copyLayer();
      } else if (!control && !event.altKey) {
        const toolKeys = { b: "brush", e: "eraser", i: "pick", f: "fill", g: "gradient", u: "shape", m: "select", v: "move", t: "text", h: "hand" };
        if (toolKeys[key]) setTool(toolKeys[key]);
        else if (key === "x") get("imageSwapColors").click();
        else if (key === "delete") drawing.deleteSelection();
      }
    });
    new ResizeObserver(fitCamera).observe(viewport);

    renderSwatches();
    setTool("brush");
    refreshDocument();
    return {
      setActive(enabled) {
        active = Boolean(enabled);
        if (!active) {
          drawing.cancel();
          if (focused) toggleFocus(false);
        } else {
          requestAnimationFrame(fitCamera);
        }
      }
    };
  }

  window.PXImageStudio = { init };
})();
