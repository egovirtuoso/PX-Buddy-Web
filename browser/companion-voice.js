(function () {
  "use strict";

  const baseFrequency = 740;
  const voices = new WeakMap();

  function normalizePitch(value) {
    return Number.isFinite(value) ? Math.max(-12, Math.min(12, Math.round(value))) : 0;
  }

  function stop(context) {
    const voice = voices.get(context);
    if (!voice) return;
    voices.delete(context);
    if (!voice.oscillator || context.state === "closed") return;
    const now = context.currentTime;
    voice.envelope.gain.cancelAndHoldAtTime(now);
    voice.envelope.gain.setTargetAtTime(0, now, .004);
    voice.oscillator.stop(now + .02);
  }

  function play(context, pitch, text) {
    const line = String(text || "").trim();
    if (!context || context.state === "closed" || !line) return;
    stop(context);
    const voice = {};
    voices.set(context, voice);

    function start() {
      if (voices.get(context) !== voice || context.state !== "running") return;
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      const filter = context.createBiquadFilter();
      voice.oscillator = oscillator;
      voice.envelope = envelope;
      oscillator.type = "square";
      envelope.gain.value = 0;
      filter.type = "lowpass";
      filter.frequency.value = 3600;
      oscillator.connect(filter);
      filter.connect(envelope);
      envelope.connect(window.PXProgramAudio.output(context));

      const count = Math.min(18, Math.max(4, Math.ceil(line.length / 6)));
      const center = baseFrequency * 2 ** (normalizePitch(pitch) / 12);
      const cadence = /\?$/.test(line) ? 3 : -3;
      const first = context.currentTime + .01;
      let next = first;
      for (let index = 0; index < count; index += 1) {
        const beat = .033 + Math.random() * .026;
        const noteEnd = next + beat * .82;
        const lift = index >= count - 2 ? cadence : 0;
        const shift = Math.round(Math.random() * 8 - 4) + lift;
        const frequency = center * 2 ** (shift / 12);
        oscillator.frequency.setValueAtTime(frequency, next);
        oscillator.frequency.exponentialRampToValueAtTime(frequency * .94, noteEnd);
        envelope.gain.setValueAtTime(0, next);
        envelope.gain.linearRampToValueAtTime(.022 + Math.random() * .012, next + .004);
        envelope.gain.linearRampToValueAtTime(0, noteEnd);
        next += beat + (index % 5 === 4 ? .024 : 0);
      }

      oscillator.addEventListener("ended", () => {
        oscillator.disconnect();
        filter.disconnect();
        envelope.disconnect();
        if (voices.get(context) === voice) voices.delete(context);
      }, { once: true });
      oscillator.start(first);
      oscillator.stop(next);
    }

    if (context.state === "running") start();
    else context.resume().then(start).catch(() => {
      if (voices.get(context) === voice) voices.delete(context);
    });
  }

  window.PXCompanionVoice = { normalizePitch, play, stop };
})();
