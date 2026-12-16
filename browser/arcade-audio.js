(function () {
  "use strict";

  const profiles = {
    sprint: { tempo: [140, 152], mode: "major", roots: [[0, 4, 5, 3], [0, 3, 4, 4]], pattern: [0, 2, 3, 6, 8, 10, 13, 14] },
    battler: { tempo: [122, 134], mode: "minor", roots: [[0, 5, 2, 4], [0, 3, 5, 4]], pattern: [0, 3, 6, 8, 9, 11, 14] },
    pairs: { tempo: [86, 96], mode: "major", roots: [[0, 5, 1, 4], [0, 2, 3, 4]], pattern: [0, 3, 6, 10, 14] },
    catch: { tempo: [104, 116], mode: "major", roots: [[0, 4, 5, 3], [0, 1, 3, 4]], pattern: [0, 4, 7, 8, 12, 15] },
    pong: { tempo: [116, 128], mode: "minor", roots: [[0, 3, 5, 4], [0, 5, 6, 4]], pattern: [0, 2, 5, 7, 10, 12, 14] },
    dungeon: { tempo: [79, 89], mode: "minor", roots: [[0, 5, 3, 4], [0, 2, 5, 4]], pattern: [0, 2, 7, 10, 13] }
  };
  const scales = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
  const musicMaxGain = .55;
  const effectPeak = .035;
  const maxEffectVoices = 16;
  const choose = (options) => options[Math.floor(Math.random() * options.length)];
  const frequency = (note) => 440 * 2 ** ((note - 69) / 12);

  function compose(profile) {
    const scale = scales[profile.mode];
    const key = choose([57, 59, 60, 62, 64, 65]);
    const roots = choose(profile.roots);
    const interval = 15 / (profile.tempo[0] + Math.random() * (profile.tempo[1] - profile.tempo[0]));
    const pitch = (degree) => key + scale[degree % 7] + 12 * Math.floor(degree / 7);
    const motif = profile.pattern.map((beat) => ({
      beat, degree: choose([0, 0, 2, 2, 4, 4, 7]), duration: choose([.7, 1.35, 1.8])
    }));
    const steps = Array.from({ length: 128 }, () => []);
    for (let bar = 0; bar < 8; bar++) {
      const offset = bar * 16;
      const root = roots[bar % 4];
      for (const [index, note] of motif.entries()) {
        if (bar % 2 === 1 && index % 3 === 2 && Math.random() < .45) continue;
        const degree = bar === 7 && index === motif.length - 1 ? 4 : root + note.degree;
        steps[offset + note.beat].push({ note: pitch(degree), duration: note.duration, wave: "square", level: .043 });
      }
      for (const beat of [0, 4, 8, 12]) {
        const degree = beat === 12 && bar % 2 === 1 ? root + 4 : root;
        steps[offset + beat].push({ note: pitch(degree) - 24, duration: 2.1, wave: "triangle", level: .1 });
      }
      if (profile !== profiles.battler) {
        for (const beat of [2, 6, 10, 14]) {
          steps[offset + beat].push({ note: pitch(root + choose([0, 2, 4])) - 12, duration: .65, wave: "square", level: .023 });
        }
      }
      for (const beat of [0, 4, 8, 12]) {
        steps[offset + beat].push({ note: beat % 8 ? 29 : 34, duration: .65, wave: "triangle", level: .065, kick: true });
      }
    }
    return { interval, steps };
  }

  let context = null;
  let current = null;
  let game = null;
  let gameSong = null;
  let enabled = true;
  let musicVolume = .8;
  let sfxVolume = 1;
  let sfxEnabled = true;
  let effects = null;
  let timer = null;
  let resuming = false;

  function fadeGain(bus, target) {
    const now = context.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setTargetAtTime(target, now, .011);
  }

  function releaseBus(bus) {
    fadeGain(bus, 0);
    window.setTimeout(() => bus.disconnect(), 60);
  }

  function stopLoop() {
    clearInterval(timer);
    timer = null;
    if (!current) return;
    releaseBus(current.bus);
    current = null;
  }

  function stopEffects() {
    if (!effects) return;
    releaseBus(effects.bus);
    effects = null;
  }

  function scheduleVoice(bus, voice, start, interval) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    const end = start + voice.duration * interval;
    oscillator.type = voice.wave;
    oscillator.frequency.setValueAtTime(frequency(voice.note), start);
    if (voice.kick) oscillator.frequency.exponentialRampToValueAtTime(40, end);
    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.exponentialRampToValueAtTime(voice.level, start + .007);
    envelope.gain.exponentialRampToValueAtTime(.0001, end);
    oscillator.connect(envelope);
    envelope.connect(bus);
    oscillator.addEventListener("ended", () => { oscillator.disconnect(); envelope.disconnect(); }, { once: true });
    oscillator.start(start);
    oscillator.stop(end + .01);
  }

  function schedule() {
    if (!current || context.state !== "running") return;
    const { bus, song } = current;
    const now = context.currentTime;
    if (current.nextNote < now) current.nextNote = now + .01;
    while (current.nextNote < now + .15) {
      song.steps[current.step].forEach((voice) => scheduleVoice(bus, voice, current.nextNote, song.interval));
      current.nextNote += song.interval;
      current.step = (current.step + 1) % song.steps.length;
    }
  }

  function startLoop(activation) {
    if (!game || !enabled || document.hidden || current) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      context ||= new Audio();
      if (context.state !== "running") {
        if (resuming && !activation?.isTrusted) return;
        resuming = true;
        context.resume().then(() => { resuming = false; startLoop(); }).catch(() => { resuming = false; });
        return;
      }
      const bus = context.createGain();
      bus.gain.value = musicVolume * musicMaxGain;
      bus.connect(window.PXProgramAudio.output(context));
      gameSong ||= compose(profiles[game]);
      current = { bus, song: gameSong, nextNote: context.currentTime + .02, step: 0 };
      schedule();
      timer = window.setInterval(schedule, 45);
    } catch (_error) {
      stopLoop();
    }
  }

  function playEffects(notes) {
    if (!game || !sfxEnabled || sfxVolume === 0 || document.hidden || !Array.isArray(notes) || !notes.length) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      context ||= new Audio();
      if (context.state !== "running") context.resume().catch(() => {});
      if (!effects) {
        const bus = context.createGain();
        bus.gain.value = sfxVolume;
        bus.connect(window.PXProgramAudio.output(context));
        effects = { bus, voices: 0 };
      }
      const channel = effects;
      const now = context.currentTime;
      const voices = notes.slice(0, maxEffectVoices - channel.voices);
      voices.forEach((pitch, index) => {
        const start = now + index * .07;
        const oscillator = context.createOscillator();
        oscillator.type = "square";
        oscillator.frequency.value = pitch;
        const envelope = context.createGain();
        envelope.gain.setValueAtTime(.0001, start);
        envelope.gain.exponentialRampToValueAtTime(effectPeak, start + .006);
        envelope.gain.exponentialRampToValueAtTime(.0001, start + .06);
        oscillator.connect(envelope);
        envelope.connect(channel.bus);
        oscillator.addEventListener("ended", () => {
          oscillator.disconnect();
          envelope.disconnect();
          channel.voices -= 1;
        }, { once: true });
        oscillator.start(start);
        oscillator.stop(start + .065);
        channel.voices += 1;
      });
    } catch (_error) {}
  }

  function setMusicEnabled(value) {
    enabled = value !== false;
    if (enabled) startLoop();
    else stopLoop();
  }

  window.addEventListener("pointerdown", startLoop, { passive: true });
  window.addEventListener("keydown", startLoop);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopLoop();
      stopEffects();
    } else {
      startLoop();
    }
  });
  window.addEventListener("pagehide", () => {
    stopLoop();
    stopEffects();
    context?.close().catch(() => {});
    context = null;
  });

  window.PXArcadeAudio = {
    setGame(id, remix = false) {
      const next = Object.hasOwn(profiles, id) ? id : null;
      if (game !== next || remix) {
        stopLoop();
        stopEffects();
        gameSong = null;
      }
      game = next;
      startLoop();
    },
    setEnabled: setMusicEnabled,
    setMixer(options) {
      musicVolume = Math.max(0, Math.min(1, options.musicVolume));
      sfxVolume = Math.max(0, Math.min(1, options.sfxVolume));
      sfxEnabled = options.sfxEnabled;
      if (current) fadeGain(current.bus, musicVolume * musicMaxGain);
      if (effects) fadeGain(effects.bus, sfxEnabled ? sfxVolume : 0);
      setMusicEnabled(options.musicEnabled);
    },
    playEffects
  };
})();
