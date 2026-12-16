(() => {
  "use strict";

  const sampleRate = 48000;
  const maximumTime = 20 * 60;
  const maximumTracks = 24;
  const maximumClips = 256;
  const maximumFileSize = 128 * 1024 ** 2;
  const maximumDecodedSize = 224 * 1024 ** 2;
  const minimumClip = .01;
  const colors = ["#6e53bf", "#117e78", "#bb4c71", "#3c6eb8", "#8d630e", "#647ab0"];
  const projectMagic = "PXAUDIO1";
  const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));
  const id = () => crypto.randomUUID();
  const endOf = (clip) => clip.start + clip.duration;
  const sizeOf = (source) => source.buffer.numberOfChannels * source.buffer.length * 4;
  const timeLabel = (seconds) => {
    const centis = Math.round(seconds * 100);
    return String(Math.floor(centis / 6000)).padStart(2, "0") + ":" +
      String(Math.floor(centis / 100) % 60).padStart(2, "0") + "." + String(centis % 100).padStart(2, "0");
  };
  const fileStem = (name) => name.trim().slice(0, 80).replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/[. ]+$/g, "") || "Untitled audio";
  const formatSeconds = (time) => String(Number(time.toFixed(3)));

  function envelopeGain(clip, sourceTime) {
    const fades = clip.fades;
    let gain = 1;
    if (fades.in) gain = Math.min(gain, clamp((sourceTime - fades.in[0]) / (fades.in[1] - fades.in[0]), 0, 1));
    if (fades.out) gain = Math.min(gain, clamp((fades.out[1] - sourceTime) / (fades.out[1] - fades.out[0]), 0, 1));
    return gain;
  }

  function placeClip(context, destination, clip, start, end, when) {
    const audibleStart = Math.max(start, clip.start);
    const audibleEnd = Math.min(end, endOf(clip));
    if (audibleEnd - audibleStart < 1 / sampleRate) return null;
    const offset = clip.offset + audibleStart - clip.start;
    const stop = clip.offset + audibleEnd - clip.start;
    const scheduled = when + audibleStart - start;
    const bufferSource = context.createBufferSource();
    const envelope = context.createGain();
    bufferSource.buffer = clip.source.buffer;
    bufferSource.connect(envelope).connect(destination);
    const boundaries = [stop, ...Object.values(clip.fades).flat().filter((point) => point > offset && point < stop)];
    if (clip.fades.in && clip.fades.out) {
      const [a, b] = clip.fades.in;
      const [c, d] = clip.fades.out;
      const cross = (a * (d - c) + d * (b - a)) / (d - c + b - a);
      if (cross > Math.max(offset, a, c) && cross < Math.min(stop, b, d)) boundaries.push(cross);
    }
    envelope.gain.setValueAtTime(envelopeGain(clip, offset), scheduled);
    [...new Set(boundaries)].sort((a, b) => a - b).forEach((position) =>
      envelope.gain.linearRampToValueAtTime(envelopeGain(clip, position), scheduled + position - offset));
    bufferSource.start(scheduled, offset, audibleEnd - audibleStart);
    return bufferSource;
  }

  function connectMix(context, destination, tracks, start, end, when) {
    const voices = [];
    const master = context.createGain();
    master.connect(destination);
    const anySolo = tracks.some((track) => track.solo);
    for (const track of tracks) {
      if (track.mute || (anySolo && !track.solo)) continue;
      const gain = context.createGain();
      const pan = context.createStereoPanner();
      gain.gain.value = 10 ** (track.gain / 20);
      pan.pan.value = track.pan;
      gain.connect(pan).connect(master);
      for (const clip of track.clips) {
        const voice = placeClip(context, gain, clip, start, end, when);
        if (voice) voices.push(voice);
      }
    }
    return { master, voices };
  }

  function wavHeader(frames) {
    const header = new ArrayBuffer(44);
    const view = new DataView(header);
    const write = (text, offset) => [...text].forEach((character, index) => view.setUint8(offset + index, character.charCodeAt(0)));
    const bytes = frames * 4;
    write("RIFF", 0);
    view.setUint32(4, 36 + bytes, true);
    write("WAVEfmt ", 8);
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 2, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 4, true);
    view.setUint16(32, 4, true);
    view.setUint16(34, 16, true);
    write("data", 36);
    view.setUint32(40, bytes, true);
    return header;
  }

  async function renderWav(tracks, duration, announce) {
    const frames = Math.ceil(duration * sampleRate);
    const blocks = [wavHeader(frames)];
    const chunk = sampleRate * 20;
    for (let start = 0; start < frames; start += chunk) {
      const length = Math.min(chunk, frames - start);
      const context = new OfflineAudioContext(2, length, sampleRate);
      connectMix(context, context.destination, tracks, start / sampleRate, (start + length) / sampleRate, 0);
      const mixed = await context.startRendering();
      const left = mixed.getChannelData(0);
      const right = mixed.getChannelData(1);
      const bytes = new ArrayBuffer(length * 4);
      const data = new DataView(bytes);
      const pcm = (value) => Math.round(value < 0 ? Math.max(-1, value) * 32768 : Math.min(1, value) * 32767);
      for (let sample = 0; sample < length; sample += 1) {
        data.setInt16(sample * 4, pcm(left[sample]), true);
        data.setInt16(sample * 4 + 2, pcm(right[sample]), true);
      }
      blocks.push(bytes);
      announce("Rendering WAV · " + Math.round((start + length) / frames * 100) + "%");
    }
    return new Blob(blocks, { type: "audio/wav" });
  }

  const peakCache = new WeakMap();
  const peakBlock = 256;

  function channelPeaks(buffer) {
    if (peakCache.has(buffer)) return peakCache.get(buffer);
    const tracks = [];
    const groupCount = Math.ceil(buffer.length / peakBlock);
    for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
      const data = buffer.getChannelData(channel);
      const minimums = new Float32Array(groupCount);
      const maximums = new Float32Array(groupCount);
      for (let group = 0; group < groupCount; group += 1) {
        let low = 0;
        let high = 0;
        const limit = Math.min((group + 1) * peakBlock, data.length);
        for (let sample = group * peakBlock; sample < limit; sample += 1) {
          low = Math.min(low, data[sample]);
          high = Math.max(high, data[sample]);
        }
        minimums[group] = low;
        maximums[group] = high;
      }
      tracks.push({ data, minimums, maximums });
    }
    peakCache.set(buffer, tracks);
    return tracks;
  }

  function paintClip(canvas, clip, width, color) {
    const columns = clamp(Math.round(width * (window.devicePixelRatio || 1)), 2, 4096);
    const height = 60;
    canvas.width = columns;
    canvas.height = height;
    const context = canvas.getContext("2d");
    const buffer = clip.source.buffer;
    const channels = channelPeaks(buffer);
    const channelHeight = height / channels.length;
    context.fillStyle = color;
    channels.forEach((channel, index) => {
      const center = (index + .5) * channelHeight;
      const amplitude = channelHeight * .45;
      context.globalAlpha = .28;
      context.fillRect(0, center, columns, 1);
      context.globalAlpha = .88;
      for (let column = 0; column < columns; column += 1) {
        const duration = clip.duration / columns;
        const time = clip.offset + column * duration;
        const first = Math.floor(time * buffer.sampleRate);
        const last = Math.min(channel.data.length, Math.ceil((time + duration) * buffer.sampleRate));
        let low = 0;
        let high = 0;
        let sample = first;
        if (last - first >= 2 * peakBlock) {
          for (; sample % peakBlock !== 0; sample += 1) {
            low = Math.min(low, channel.data[sample]);
            high = Math.max(high, channel.data[sample]);
          }
          for (; sample + peakBlock <= last; sample += peakBlock) {
            const block = sample / peakBlock;
            low = Math.min(low, channel.minimums[block]);
            high = Math.max(high, channel.maximums[block]);
          }
        }
        for (; sample < last; sample += 1) {
          low = Math.min(low, channel.data[sample]);
          high = Math.max(high, channel.data[sample]);
        }
        const fade = envelopeGain(clip, time + duration / 2);
        context.fillRect(column, center - high * amplitude * fade, 1, Math.max(1, (high - low) * amplitude * fade));
      }
    });
  }

  function createNode(tag, className, label) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (label) node.textContent = label;
    return node;
  }

  function audioButton(label, title, onClick) {
    const button = createNode("button", "studio-action-button", label);
    button.type = "button";
    if (title) {
      button.title = title;
      button.setAttribute("aria-label", title);
    }
    button.addEventListener("click", onClick);
    return button;
  }

  function initialClip(source) {
    return { id: id(), source, start: 0, offset: 0, duration: source.buffer.duration, fades: {} };
  }

  function newTrack(source, index) {
    return { id: id(), name: source.name.replace(/\.[^.]+$/, "").slice(0, 72) || "Track " + (index + 1),
      color: index % colors.length, gain: 0, pan: 0, mute: false, solo: false, clips: [initialClip(source)] };
  }

  function writeProject(name, tracks) {
    const sources = new Map();
    const data = tracks.map((track) => ({
      ...track, clips: track.clips.map((clip) => {
        if (!sources.has(clip.source.id)) sources.set(clip.source.id, clip.source);
        return { ...clip, source: clip.source.id };
      })
    }));
    const index = [...sources.values()].map((source) => ({ id: source.id, name: source.name, type: source.original.type, size: source.original.size }));
    const manifest = new TextEncoder().encode(JSON.stringify({ name, tracks: data, sources: index }));
    const prefix = new ArrayBuffer(4);
    new DataView(prefix).setUint32(0, manifest.byteLength, true);
    const file = new Blob([projectMagic, prefix, manifest, ...[...sources.values()].map((source) => source.original)], { type: "application/octet-stream" });
    if (file.size > maximumFileSize) throw new Error("This project exceeds 128 MB. Remove unused audio or export the mix as WAV.");
    return file;
  }

  async function readProject(file, decode) {
    if (!file || file.size < 13 || file.size > maximumFileSize || await file.slice(0, 8).text() !== projectMagic) {
      throw new Error("Choose a valid PX Audio project under 128 MB.");
    }
    const manifestSize = new DataView(await file.slice(8, 12).arrayBuffer()).getUint32(0, true);
    if (!manifestSize || manifestSize > 1000000 || manifestSize + 12 > file.size) throw new Error("The project index is incomplete.");
    const manifest = JSON.parse(await file.slice(12, 12 + manifestSize).text());
    if (!Array.isArray(manifest?.tracks) || manifest.tracks.length > maximumTracks ||
        !Array.isArray(manifest.sources) || manifest.sources.length > maximumClips) throw new Error("The project track list is invalid.");
    const sources = new Map();
    let position = 12 + manifestSize;
    let decodedSize = 0;
    for (const source of manifest.sources) {
      if (!source || typeof source.id !== "string" || sources.has(source.id) || !Number.isInteger(source.size) ||
          source.size < 1 || position + source.size > file.size) throw new Error("A source in this project is incomplete.");
      const type = typeof source.type === "string" ? source.type : "";
      const sourceName = String(source.name || "Imported audio").slice(0, 120);
      const original = file.slice(position, position + source.size, type);
      const decoded = await decode(original, sourceName);
      decodedSize += sizeOf(decoded);
      if (decodedSize > maximumDecodedSize) throw new Error("The decoded project exceeds Audio Studio's memory limit.");
      sources.set(source.id, { ...decoded, id: source.id });
      position += source.size;
    }
    let totalClips = 0;
    const tracks = manifest.tracks.map((track, index) => {
      if (!Array.isArray(track?.clips) || (totalClips += track.clips.length) > maximumClips) throw new Error("This project contains too many clips.");
      const clips = track.clips.map((clip) => {
        const source = sources.get(clip?.source);
        const { start, offset, duration } = clip || {};
        if (!source || ![start, offset, duration].every(Number.isFinite) || start < 0 || offset < 0 || duration < minimumClip ||
            start + duration > maximumTime + 1e-5 || offset + duration > source.buffer.duration + 1e-5) throw new Error("A clip in this project has an invalid range.");
        const fades = {};
        for (const direction of ["in", "out"]) {
          const points = clip.fades?.[direction];
          if (Array.isArray(points) && points.length === 2 && points.every(Number.isFinite) &&
              points[0] >= 0 && points[1] > points[0] && points[1] <= source.buffer.duration + 1e-5) fades[direction] = points;
        }
        return { id: id(), source, start, offset, duration, fades };
      });
      return { id: id(), name: String(track.name || "Track " + (index + 1)).slice(0, 72), color: index % colors.length, clips,
        gain: clamp(Number(track.gain) || 0, -48, 12), pan: clamp(Number(track.pan) || 0, -1, 1), mute: track.mute === true, solo: track.solo === true };
    });
    return { name: String(manifest.name || "Untitled audio").slice(0, 80), tracks };
  }

  function init(root, saveFile) {
    const get = (name) => root.querySelector("#audio" + name);
    const layout = get("TimelineGrid");
    const timeline = get("Timeline");
    const seek = get("Seek");
    const time = get("Time");
    const play = get("Play");
    const status = get("Status");
    let tracks = [];
    let history = [];
    let future = [];
    let selectedTrack = null;
    let selectedClip = null;
    let range = null;
    let cursor = 0;
    let selectedTool = "select";
    let loop = false;
    let recording = null;
    let recorderPending = false;
    let active = false;
    let context;
    let playback = null;
    let playToken = 0;
    let frame = 0;
    let drag = null;
    let busy = false;
    let displayedTime = 10;
    let timelineWidth = 0;
    let renderedLanes = [];
    let lastDrawnSelection = null;

    const announce = (message) => { status.textContent = message; };
    const duration = () => Math.max(0, ...tracks.flatMap((track) => track.clips.map(endOf)));
    const getSelectedTrack = () => tracks.find((track) => track.id === selectedTrack);
    const getSelected = () => getSelectedTrack()?.clips.find((clip) => clip.id === selectedClip);
    const getRange = () => {
      const clip = getSelected();
      if (!clip || !range) return null;
      const start = clamp(Math.min(range[0], range[1]), clip.start, endOf(clip));
      const end = clamp(Math.max(range[0], range[1]), clip.start, endOf(clip));
      return end - start >= minimumClip ? [start, end] : null;
    };
    const copyState = () => ({ tracks: tracks.map((track) => ({ ...track, clips: track.clips.map((clip) => ({ ...clip, fades: { ...clip.fades } })) })),
      selectedTrack, selectedClip, range: range?.slice() || null, cursor, name: get("ProjectName").value });

    function liveContext() {
      if (!context) context = new AudioContext({ sampleRate });
      return context;
    }

    async function decode(original, name) {
      let buffer;
      try { buffer = await liveContext().decodeAudioData(await original.arrayBuffer()); }
      catch (_error) { throw new Error("Could not decode " + name + ". Try PCM WAV, MP3, Ogg, or FLAC."); }
      if (buffer.duration < minimumClip || buffer.duration > maximumTime || buffer.numberOfChannels > 2 ||
          buffer.length * buffer.numberOfChannels * 4 > maximumDecodedSize) {
        throw new Error(name + " must be mono or stereo and fit within 20 minutes and the workspace's memory limit.");
      }
      return { id: id(), name, original, buffer };
    }

    function snapshot() {
      history.push(copyState());
      if (history.length > 36) history.shift();
      future = [];
    }

    function stopPlayback(at = cursor) {
      playToken += 1;
      if (playback) {
        for (const voice of playback.voices) {
          try { voice.stop(); } catch (_error) {}
        }
        playback.master.disconnect();
        playback = null;
      }
      cancelAnimationFrame(frame);
      frame = 0;
      cursor = clamp(at, 0, duration());
      displayTransport();
    }

    function playbackPosition() {
      if (!playback) return cursor;
      return clamp(playback.from + context.currentTime - playback.when, playback.from, playback.end);
    }

    function displayTransport() {
      const length = duration();
      const formattedCursor = timeLabel(cursor);
      const buttonText = playback ? "Ⅱ Pause" : "▶ Play";
      seek.value = String(cursor);
      seek.setAttribute("aria-valuetext", formattedCursor);
      time.value = formattedCursor + " / " + timeLabel(length);
      if (play.textContent !== buttonText) play.textContent = buttonText;
      for (const { playhead } of renderedLanes) playhead.style.left = cursor / displayedTime * 100 + "%";
      const selectionKey = [selectedTrack, selectedClip, ...(range || [])].join(":");
      if (selectionKey === lastDrawnSelection) return;
      lastDrawnSelection = selectionKey;
      for (const { selection, track, clips } of renderedLanes) {
        const selectedRange = track.id === selectedTrack && range;
        selection.hidden = !selectedRange;
        if (selectedRange) {
          selection.style.left = Math.min(...range) / displayedTime * 100 + "%";
          selection.style.width = Math.abs(range[1] - range[0]) / displayedTime * 100 + "%";
        }
        for (const [clip, node] of clips) node.setAttribute("aria-pressed", String(clip.id === selectedClip));
      }
    }

    function updateInspector() {
      const clip = getSelected();
      const selectedRange = getRange();
      get("ClipStart").value = clip ? formatSeconds(clip.start) : "";
      get("ClipStart").max = clip ? String(maximumTime - clip.duration) : String(maximumTime);
      get("RangeStart").value = clip ? formatSeconds(range?.[0] ?? cursor) : "";
      get("RangeEnd").value = clip ? formatSeconds(range?.[1] ?? cursor) : "";
      for (const label of ["ClipStart", "RangeStart", "RangeEnd", "Delete", "FadeIn", "FadeOut"]) get(label).disabled = !clip || busy;
      get("Split").disabled = !clip || busy || cursor <= clip.start + minimumClip || cursor >= endOf(clip) - minimumClip;
      get("Trim").disabled = !selectedRange || busy;
      get("Delete").textContent = selectedRange ? "Delete range" : "Delete clip";
      get("ClearFades").disabled = !clip || !Object.keys(clip.fades).length || busy;
    }

    function refreshControlStates() {
      const hasAudio = duration() > 0;
      play.disabled = !hasAudio || busy || !!recording;
      get("Stop").disabled = !hasAudio || busy;
      get("Loop").disabled = !hasAudio || busy;
      get("Undo").disabled = !history.length || busy || !!recording || recorderPending;
      get("Redo").disabled = !future.length || busy || !!recording || recorderPending;
      get("SaveProject").disabled = !tracks.length || busy || !!recording || recorderPending;
      get("Export").disabled = !hasAudio || busy || !!recording || recorderPending;
      get("OpenProject").disabled = busy || !!recording || recorderPending;
      get("Import").disabled = busy || !!recording || recorderPending;
      get("Record").disabled = busy || recorderPending;
      seek.disabled = !hasAudio || busy;
      seek.max = String(duration() || 1);
      get("Empty").hidden = !!tracks.length;
      updateInspector();
      displayTransport();
    }

    function startPlayback() {
      if (busy || recording || recorderPending || !duration() || !active) return;
      const token = ++playToken;
      const audio = liveContext();
      audio.resume().then(() => {
        if (playToken !== token || !active) return;
        const bounds = getRange();
        const end = loop && bounds ? bounds[1] : duration();
        const from = cursor < end && (!loop || !bounds || cursor >= bounds[0]) ? cursor : (loop && bounds ? bounds[0] : 0);
        const when = audio.currentTime + .025;
        const output = window.PXProgramAudio.output(audio);
        playback = { when, end, from, ...connectMix(audio, output, tracks, from, end, when) };
        const tick = () => {
          if (playToken !== token || !playback) return;
          cursor = playbackPosition();
          displayTransport();
          if (cursor < end) frame = requestAnimationFrame(tick);
          else {
            stopPlayback(loop ? bounds?.[0] ?? 0 : end);
            updateInspector();
            if (loop && active) startPlayback();
          }
        };
        displayTransport();
        frame = requestAnimationFrame(tick);
      }).catch((error) => announce(error.message || "Playback could not start."));
    }

    function seekTo(at, keepPlaying = false) {
      const wasPlaying = !!playback;
      stopPlayback(at);
      updateInspector();
      if (keepPlaying && wasPlaying) startPlayback();
    }

    function edit(change, message) {
      if (busy || !!recording || recorderPending) return;
      stopPlayback(playbackPosition());
      snapshot();
      change();
      cursor = clamp(cursor, 0, duration());
      renderTimeline();
      if (message) announce(message);
    }

    function restore(from, to, message) {
      if (!from.length || busy || !!recording || recorderPending) return;
      stopPlayback(playbackPosition());
      to.push(copyState());
      const state = from.pop();
      ({ tracks, selectedTrack, selectedClip, range, cursor } = state);
      get("ProjectName").value = state.name;
      renderTimeline();
      announce(message);
    }

    function focusClip(track, clip) {
      if (selectedClip !== clip?.id || selectedTrack !== track.id) range = null;
      selectedTrack = track.id;
      selectedClip = clip?.id || null;
    }

    function selectAt(lane, clientX) {
      const rect = lane.getBoundingClientRect();
      return clamp((clientX - rect.left) / Math.max(1, rect.width) * displayedTime, 0, duration());
    }

    function addLaneGestures(lane, track, clipViews) {
      lane.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || busy || !!recording || recorderPending) return;
        const clip = track.clips.find((item) => item.id === event.target.closest(".audio-clip")?.dataset.clipId);
        event.preventDefault();
        timeline.focus({ preventScroll: true });
        const at = selectAt(lane, event.clientX);
        focusClip(track, clip);
        seekTo(at);
        range = clip && selectedTool === "select" ? [at, at] : null;
        drag = { pointer: event.pointerId, track, clip, anchor: at, pixel: event.clientX, original: clip?.start,
          node: clipViews.find(([model]) => model === clip)?.[1], move: selectedTool === "move", moved: false };
        lane.setPointerCapture(event.pointerId);
        displayTransport();
        updateInspector();
      });
      lane.addEventListener("pointermove", (event) => {
        if (!drag?.clip || drag.pointer !== event.pointerId) return;
        const rect = lane.getBoundingClientRect();
        const delta = (event.clientX - drag.pixel) / Math.max(1, rect.width) * displayedTime;
        if (Math.abs(event.clientX - drag.pixel) > 3) drag.moved = true;
        if (drag.move) {
          drag.next = clamp(drag.original + delta, 0, maximumTime - drag.clip.duration);
          if (drag.node) drag.node.style.left = drag.next / displayedTime * 100 + "%";
        } else {
          const at = clamp(drag.anchor + delta, drag.clip.start, endOf(drag.clip));
          range = [drag.anchor, at];
          displayTransport();
          updateInspector();
        }
      });
      const finish = (event) => {
        if (drag?.pointer !== event.pointerId) return;
        const gesture = drag;
        drag = null;
        if (gesture.move && gesture.clip) {
          if (event.type === "pointerup" && gesture.moved && Number.isFinite(gesture.next)) {
            const start = Math.round(gesture.next * 1000) / 1000;
            edit(() => { gesture.clip.start = clamp(start, 0, maximumTime - gesture.clip.duration); cursor = gesture.clip.start; }, "Moved clip.");
            timeline.focus({ preventScroll: true });
          } else if (gesture.node) gesture.node.style.left = gesture.original / displayedTime * 100 + "%";
        }
      };
      lane.addEventListener("pointerup", finish);
      lane.addEventListener("pointercancel", finish);
      lane.addEventListener("lostpointercapture", finish);
    }

    function trackSlider(track, key, label, min, max, step, format) {
      const row = createNode("label", "audio-track-slider");
      const input = createNode("input");
      input.type = "range";
      input.min = min;
      input.max = max;
      input.step = step;
      input.value = track[key];
      input.setAttribute("aria-label", track.name + " " + label);
      input.disabled = busy || !!recording || recorderPending;
      const value = createNode("output", "", format(track[key]));
      input.setAttribute("aria-valuetext", value.textContent);
      let adjusting = false;
      input.addEventListener("input", () => {
        if (!adjusting) {
          stopPlayback(playbackPosition());
          snapshot();
          adjusting = true;
        }
        track[key] = Number(input.value);
        value.value = format(track[key]);
        input.setAttribute("aria-valuetext", value.value);
        refreshControlStates();
      });
      input.addEventListener("change", () => { adjusting = false; });
      row.append(createNode("span", "", label), input, value);
      return row;
    }

    function trackRail(track, index) {
      const rail = createNode("div", "audio-track-rail");
      const header = createNode("div", "audio-track-head");
      const name = createNode("input", "audio-track-name");
      name.type = "text";
      name.value = track.name;
      name.maxLength = 72;
      name.setAttribute("aria-label", "Name for " + track.name);
      name.addEventListener("change", () => {
        const next = name.value.trim() || "Track " + (index + 1);
        if (next !== track.name) edit(() => { track.name = next; }, "Renamed track.");
        name.value = next;
      });
      header.append(name, audioButton("×", "Remove " + track.name, () => {
        edit(() => {
          tracks = tracks.filter((item) => item !== track);
          if (selectedTrack === track.id) { selectedTrack = null; selectedClip = null; range = null; }
        }, "Removed track. Use Undo to restore it.");
      }));
      const toggles = createNode("div", "audio-track-toggles");
      const mute = audioButton("Mute", "Mute " + track.name, () => edit(() => { track.mute = !track.mute; }, track.mute ? "Track unmuted." : "Track muted."));
      const solo = audioButton("Solo", "Solo " + track.name, () => edit(() => { track.solo = !track.solo; }, track.solo ? "Track solo off." : "Track solo on."));
      mute.setAttribute("aria-pressed", String(track.mute));
      solo.setAttribute("aria-pressed", String(track.solo));
      const reorder = (delta) => edit(() => {
        const next = index + delta;
        [tracks[index], tracks[next]] = [tracks[next], tracks[index]];
      }, "Moved " + track.name + " " + (delta < 0 ? "up." : "down."));
      const up = audioButton("↑", "Move " + track.name + " up", () => reorder(-1));
      const down = audioButton("↓", "Move " + track.name + " down", () => reorder(1));
      up.classList.add("audio-track-arrow");
      down.classList.add("audio-track-arrow");
      up.disabled = index === 0 || busy || !!recording || recorderPending;
      down.disabled = index === tracks.length - 1 || busy || !!recording || recorderPending;
      toggles.append(mute, solo, up, down);
      rail.append(header, toggles,
        trackSlider(track, "gain", "Gain", -48, 12, .5, (value) => (value > 0 ? "+" : "") + value + " dB"),
        trackSlider(track, "pan", "Pan", -1, 1, .05, (value) => value === 0 ? "Center" : Math.round(Math.abs(value) * 100) + (value < 0 ? "% L" : "% R")));
      return rail;
    }

    function renderTimeline() {
      const length = duration();
      const zoom = get("Zoom").value;
      const available = Math.max(140, timeline.clientWidth - 118);
      displayedTime = Math.max(zoom === "fit" ? 1 : 3, length || 10);
      timelineWidth = zoom === "fit" ? available : clamp(displayedTime * Number(zoom), available, 100000);
      layout.style.minWidth = (timelineWidth + 118) + "px";
      layout.classList.toggle("audio-tool-move", selectedTool === "move");
      layout.replaceChildren();
      renderedLanes = [];
      lastDrawnSelection = null;
      layout.hidden = !tracks.length;
      if (tracks.length) {
        const ruler = createNode("div", "audio-track-row audio-ruler");
        const rulerName = createNode("div", "audio-track-rail", "TRACKS");
        const axis = createNode("div", "audio-axis");
        const secondsPerTick = [0.1, .25, .5, 1, 2, 5, 10, 15, 30, 60, 120, 240, 480].find((interval) => interval * timelineWidth / displayedTime >= 63) || 480;
        axis.setAttribute("aria-hidden", "true");
        for (let at = 0; at <= displayedTime; at += secondsPerTick) {
          const tick = createNode("span", "audio-axis-mark", timeLabel(at));
          tick.style.left = at / displayedTime * 100 + "%";
          axis.appendChild(tick);
        }
        axis.addEventListener("pointerdown", (event) => { if (event.button === 0 && !busy) seekTo(selectAt(axis, event.clientX), true); });
        ruler.append(rulerName, axis);
        layout.appendChild(ruler);
        tracks.forEach((track, index) => {
          const row = createNode("section", "audio-track-row");
          row.setAttribute("aria-label", track.name);
          const rail = trackRail(track, index);
          const lane = createNode("div", "audio-lane");
          lane.style.setProperty("--audio-axis-grid", secondsPerTick / displayedTime * 100 + "%");
          lane.style.setProperty("--audio-clip-color", colors[track.color]);
          const selection = createNode("div", "audio-range-overlay");
          selection.setAttribute("aria-hidden", "true");
          const playhead = createNode("div", "audio-playhead");
          playhead.setAttribute("aria-hidden", "true");
          const clips = track.clips.map((clip) => {
            const control = audioButton("", "Select " + track.name + " clip at " + timeLabel(clip.start), (event) => {
              if (event.detail === 0) { focusClip(track, clip); seekTo(clip.start); }
            });
            const percent = clip.duration / displayedTime * 100;
            control.className = "audio-clip";
            control.dataset.clipId = clip.id;
            control.style.left = clip.start / displayedTime * 100 + "%";
            control.style.width = percent + "%";
            const wave = createNode("canvas", "audio-wave");
            wave.setAttribute("aria-hidden", "true");
            const badge = createNode("span", "audio-clip-name", track.name);
            control.append(wave, badge);
            lane.appendChild(control);
            paintClip(wave, clip, timelineWidth * percent / 100, colors[track.color]);
            return [clip, control];
          });
          lane.append(selection, playhead);
          addLaneGestures(lane, track, clips);
          renderedLanes.push({ playhead, selection, track, clips });
          row.append(rail, lane);
          layout.appendChild(row);
        });
      }
      refreshControlStates();
    }

    function changeTool(tool) {
      selectedTool = tool;
      layout.classList.toggle("audio-tool-move", tool === "move");
      get("SelectTool").setAttribute("aria-pressed", String(tool === "select"));
      get("MoveTool").setAttribute("aria-pressed", String(tool === "move"));
    }

    function editClip(operation) {
      const track = getSelectedTrack();
      const clip = getSelected();
      if (!clip || !track) return;
      const slice = (from, to, clipId = id()) => ({ ...clip, id: clipId, start: from, offset: clip.offset + from - clip.start, duration: to - from });
      const replaces = (pieces) => {
        track.clips.splice(track.clips.indexOf(clip), 1, ...pieces);
        selectedClip = pieces[0]?.id || null;
        range = null;
      };
      if (operation === "split") {
        if (cursor > clip.start + minimumClip && cursor < endOf(clip) - minimumClip &&
            tracks.reduce((sum, item) => sum + item.clips.length, 0) < maximumClips) {
          const at = cursor;
          edit(() => replaces([slice(clip.start, at, clip.id), slice(at, endOf(clip))]), "Split clip at the cursor.");
        }
        return;
      }
      if (operation === "keep" || operation === "delete") {
        const bounds = getRange();
        if (operation === "keep" && !bounds) return;
        let pieces = [];
        if (operation === "keep") pieces = [slice(bounds[0], bounds[1], clip.id)];
        else if (bounds) {
          if (bounds[0] - clip.start >= minimumClip) pieces.push(slice(clip.start, bounds[0], clip.id));
          if (endOf(clip) - bounds[1] >= minimumClip) pieces.push(slice(bounds[1], endOf(clip)));
        }
        if (pieces.length === 2 && tracks.reduce((sum, item) => sum + item.clips.length, 0) >= maximumClips) {
          announce("Audio Studio supports up to " + maximumClips + " clips.");
          return;
        }
        edit(() => replaces(pieces), operation === "keep" ? "Kept the selected range." : bounds ? "Deleted the selected range." : "Deleted clip.");
        return;
      }
      const seconds = clamp(Number(get("FadeSeconds").value) || .5, minimumClip, Math.min(120, clip.duration));
      get("FadeSeconds").value = formatSeconds(seconds);
      edit(() => {
        if (operation === "clear") clip.fades = {};
        else if (operation === "in") clip.fades = { ...clip.fades, in: [clip.offset, clip.offset + seconds] };
        else clip.fades = { ...clip.fades, out: [clip.offset + clip.duration - seconds, clip.offset + clip.duration] };
      }, operation === "clear" ? "Cleared fades." : "Applied fade " + operation + ".");
    }

    async function withBusy(task) {
      if (busy || recording || recorderPending) return;
      stopPlayback(playbackPosition());
      busy = true;
      renderTimeline();
      try { await task(); }
      catch (error) { announce(error.message || "Audio Studio could not complete that action."); }
      finally { busy = false; renderTimeline(); }
    }

    async function addFiles(files) {
      await withBusy(async () => {
        const imported = [];
        const issues = [];
        const originalSources = new Set([...tracks, ...history.flatMap((state) => state.tracks), ...future.flatMap((state) => state.tracks)]
          .flatMap((track) => track.clips.map((clip) => clip.source)));
        let used = [...originalSources].reduce((sum, source) => sum + sizeOf(source), 0);
        const available = maximumTracks - tracks.length;
        if (available < 1) throw new Error("Audio Studio supports up to " + maximumTracks + " tracks.");
        announce("Reading audio…");
        for (const file of files.slice(0, available)) {
          try {
            if (!file.size || file.size > maximumFileSize) throw new Error(file.name + " must be under 128 MB.");
            const decoded = await decode(file, file.name);
            if (used + sizeOf(decoded) > maximumDecodedSize) throw new Error("The audio exceeds this workspace's memory limit. Save or restart the project to clear Undo history.");
            used += sizeOf(decoded);
            imported.push(decoded);
          } catch (error) { issues.push(error.message); }
        }
        if (imported.length) {
          snapshot();
          const additions = imported.map((source, index) => newTrack(source, tracks.length + index));
          tracks = tracks.concat(additions);
          if (!selectedClip) {
            focusClip(additions[0], additions[0].clips[0]);
            cursor = 0;
          }
        }
        if (files.length > available) issues.push("The track limit is " + maximumTracks + ".");
        const result = imported.length ? "Imported " + imported.length + " track" + (imported.length === 1 ? "." : "s.") : "";
        announce([result, issues[0]].filter(Boolean).join(" "));
      });
    }

    function stopRecording() {
      if (recording?.recorder.state === "recording") recording.recorder.stop();
      if (recording) {
        recording.stream.getTracks().forEach((track) => track.stop());
        announce("Finishing microphone recording…");
      }
    }

    async function startRecording() {
      if (recording) { stopRecording(); return; }
      if (busy || recorderPending || !active) return;
      if (tracks.length >= maximumTracks) { announce("Remove a track before recording."); return; }
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { announce("Microphone recording is unavailable in this window."); return; }
      stopPlayback(playbackPosition());
      recorderPending = true;
      refreshControlStates();
      announce("Waiting for microphone access…");
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        if (!active) { stream.getTracks().forEach((track) => track.stop()); announce("Recording cancelled."); return; }
        const recorder = new MediaRecorder(stream);
        const chunks = [];
        const recordAt = cursor;
        const earliestStop = Math.min(maximumTime - recordAt, 10 * 60);
        const timeout = setTimeout(stopRecording, earliestStop * 1000);
        recording = { recorder, stream, timeout };
        recorder.addEventListener("dataavailable", (event) => { if (event.data.size) chunks.push(event.data); });
        recorder.addEventListener("error", () => { announce("The microphone could not finish recording."); stopRecording(); });
        recorder.addEventListener("stop", async () => {
          clearTimeout(timeout);
          stream.getTracks().forEach((track) => track.stop());
          recording = null;
          get("Record").lastChild.textContent = " Record mic";
          get("Record").setAttribute("aria-pressed", "false");
          const type = recorder.mimeType || "audio/webm";
          const data = new File(chunks, "Recording " + (tracks.length + 1) + (type.includes("ogg") ? ".ogg" : ".webm"), { type });
          const count = tracks.length;
          if (data.size) await addFiles([data]);
          if (tracks.length > count) {
            const recordedTrack = tracks.at(-1);
            const clip = recordedTrack.clips[0];
            clip.start = clamp(recordAt, 0, maximumTime - clip.duration);
            focusClip(recordedTrack, clip);
            cursor = clip.start;
            renderTimeline();
            announce("Microphone recording added.");
          } else refreshControlStates();
        }, { once: true });
        recorder.start(1000);
        get("Record").lastChild.textContent = " Stop recording";
        get("Record").setAttribute("aria-pressed", "true");
        announce("Microphone recording in progress.");
      } catch (error) {
        if (recording) clearTimeout(recording.timeout);
        stream?.getTracks().forEach((track) => track.stop());
        recording = null;
        announce(error.name === "NotAllowedError" ? "Allow microphone access in your system settings to record, or import a recording." : (error.message || "The microphone could not start."));
      } finally { recorderPending = false; renderTimeline(); }
    }

    get("Import").addEventListener("click", () => get("ImportFiles").click());
    get("ImportFiles").addEventListener("change", (event) => { addFiles([...event.target.files]); event.target.value = ""; });
    get("Record").addEventListener("click", startRecording);
    get("OpenProject").addEventListener("click", () => get("ProjectFile").click());
    get("ProjectFile").addEventListener("change", (event) => {
      const file = event.target.files[0];
      event.target.value = "";
      if (!file) return;
      withBusy(async () => {
        announce("Opening audio project…");
        const project = await readProject(file, decode);
        tracks = project.tracks;
        get("ProjectName").value = project.name;
        history = [];
        future = [];
        selectedTrack = tracks[0]?.id || null;
        selectedClip = tracks[0]?.clips[0]?.id || null;
        cursor = 0;
        range = null;
        announce("Audio project opened.");
      });
    });
    const saveProject = () => withBusy(async () => {
      if (!tracks.length) return;
      const title = get("ProjectName").value.trim();
      if (await saveFile(fileStem(title) + ".pxaudio", writeProject(title, tracks)) === false) {
        throw new Error("Could not save the audio project. Check your download folder in Settings.");
      }
      announce("Project ready to reopen with Open project.");
    });
    get("SaveProject").addEventListener("click", saveProject);
    get("Export").addEventListener("click", () => withBusy(async () => {
      if (!duration()) return;
      if (await saveFile(fileStem(get("ProjectName").value) + ".wav", await renderWav(tracks, duration(), announce)) === false) {
        throw new Error("Could not save the WAV. Check your download folder in Settings.");
      }
      announce("Rendered stereo WAV at 48 kHz, 16 bit.");
    }));
    play.addEventListener("click", () => playback ? seekTo(playbackPosition()) : startPlayback());
    get("Stop").addEventListener("click", () => seekTo(0));
    get("Loop").addEventListener("click", () => {
      loop = !loop;
      get("Loop").setAttribute("aria-pressed", String(loop));
      if (playback) seekTo(playbackPosition(), true);
    });
    seek.addEventListener("input", () => seekTo(Number(seek.value), true));
    get("Undo").addEventListener("click", () => restore(history, future, "Undid the last edit."));
    get("Redo").addEventListener("click", () => restore(future, history, "Redid the last edit."));
    get("SelectTool").addEventListener("click", () => changeTool("select"));
    get("MoveTool").addEventListener("click", () => changeTool("move"));
    get("Zoom").addEventListener("change", renderTimeline);
    for (const [button, operation] of Object.entries({ Split: "split", Trim: "keep", Delete: "delete", FadeIn: "in", FadeOut: "out", ClearFades: "clear" })) {
      get(button).addEventListener("click", () => editClip(operation));
    }
    get("ClipStart").addEventListener("change", (event) => {
      const clip = getSelected();
      if (clip) edit(() => { clip.start = clamp(Number(event.target.value) || 0, 0, maximumTime - clip.duration); cursor = clip.start; range = null; }, "Moved clip.");
    });
    for (const input of [get("RangeStart"), get("RangeEnd")]) input.addEventListener("change", () => {
      const clip = getSelected();
      if (!clip) return;
      range = [clamp(Number(get("RangeStart").value), clip.start, endOf(clip)), clamp(Number(get("RangeEnd").value), clip.start, endOf(clip))];
      updateInspector();
      displayTransport();
    });
    root.addEventListener("dragover", (event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); });
    root.addEventListener("drop", (event) => {
      event.preventDefault();
      addFiles([...event.dataTransfer.files]);
    });
    document.addEventListener("keydown", (event) => {
      if (!active) return;
      const tag = event.target.tagName;
      const editable = event.target.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(tag);
      const command = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (command && key === "s") { event.preventDefault(); saveProject(); }
      else if (!editable && command && key === "z") {
        event.preventDefault();
        (event.shiftKey ? get("Redo") : get("Undo")).click();
      } else if (!editable && event.target.closest(".audio-timeline") && !event.target.closest("button")) {
        if (key === " ") { event.preventDefault(); play.click(); }
        else if (key === "delete") { event.preventDefault(); get("Delete").click(); }
        else if (key === "arrowleft" || key === "arrowright") {
          event.preventDefault();
          seekTo(cursor + (key === "arrowright" ? .25 : -.25));
        }
      }
    });
    new ResizeObserver(() => {
      if (active && !drag && timeline.clientWidth && (get("Zoom").value === "fit" ? timelineWidth !== Math.max(140, timeline.clientWidth - 118) : false)) renderTimeline();
    }).observe(timeline);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { stopPlayback(playbackPosition()); stopRecording(); }
    });
    window.addEventListener("pagehide", stopRecording);

    return {
      setActive(value) {
        if (active === value) return;
        active = value;
        if (active) renderTimeline();
        else { stopPlayback(playbackPosition()); stopRecording(); }
      }
    };
  }

  window.PXAudioStudio = { init };
})();
