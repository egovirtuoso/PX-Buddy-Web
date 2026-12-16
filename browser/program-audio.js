(() => {
  "use strict";

  const defaultVolume = 100;
  const gainAtDefault = 4;
  const buses = new Map();
  let volume = defaultVolume;
  let peakCurve;

  function normalizeVolume(value) {
    return Number.isFinite(value) ? Math.max(0, Math.min(150, Math.round(value))) : defaultVolume;
  }

  function outputGain() {
    return gainAtDefault * volume / defaultVolume;
  }

  function createPeakCurve() {
    const knee = .93;
    return Float32Array.from({ length: 2049 }, (_, index) => {
      const sample = index / 1024 - 1;
      const magnitude = Math.abs(sample);
      if (magnitude <= knee) return sample;
      const progress = (magnitude - knee) / (1 - knee);
      return Math.sign(sample) * (magnitude - (1 - knee) * progress ** 3 / 3);
    });
  }

  function output(context) {
    const existing = buses.get(context);
    if (existing) return existing;

    const bus = context.createGain();
    bus.gain.value = outputGain();
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -6;
    compressor.knee.value = 6;
    compressor.ratio.value = 16;
    compressor.attack.value = .002;
    compressor.release.value = .12;
    const peakGuard = context.createWaveShaper();
    peakCurve ||= createPeakCurve();
    peakGuard.curve = peakCurve;
    bus.connect(compressor).connect(peakGuard).connect(context.destination);
    buses.set(context, bus);
    context.addEventListener("statechange", () => {
      if (context.state === "closed") buses.delete(context);
    });
    return bus;
  }

  function setVolume(value) {
    const next = normalizeVolume(value);
    if (volume === next) return;
    volume = next;
    const level = outputGain();
    for (const [context, bus] of buses) {
      if (context.state === "closed") continue;
      const now = context.currentTime;
      if (context.state === "running") {
        bus.gain.cancelAndHoldAtTime(now);
        bus.gain.linearRampToValueAtTime(level, now + .025);
      } else {
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(level, now);
      }
    }
  }

  const preferences = { defaultVolume, normalizeVolume };
  if (typeof module !== "undefined" && module.exports) module.exports = preferences;
  else window.PXProgramAudio = { ...preferences, output, setVolume };
})();
