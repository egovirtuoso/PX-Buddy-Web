(() => {
  "use strict";

  const defaults = { bubbleStyle: "glass", bubbleAccent: "#343941", bubbleTextSize: 11, bubbleOpacity: 92 };
  const styles = ["glass", "mist", "midnight", "paper", "pixel"];
  const clamp = (value, min, max, fallback) =>
    typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

  function normalize(settings = {}, fallback = defaults) {
    return {
      bubbleStyle: styles.includes(settings.bubbleStyle) ? settings.bubbleStyle : fallback.bubbleStyle,
      bubbleAccent: typeof settings.bubbleAccent === "string" && /^#[\da-f]{6}$/i.test(settings.bubbleAccent)
        ? settings.bubbleAccent
        : fallback.bubbleAccent,
      bubbleTextSize: clamp(settings.bubbleTextSize, 10, 16, fallback.bubbleTextSize),
      bubbleOpacity: clamp(settings.bubbleOpacity, 64, 100, fallback.bubbleOpacity)
    };
  }

  function contrastingInk(hex) {
    const channels = hex.slice(1).match(/.{2}/g).map((part) => {
      const srgb = parseInt(part, 16) / 255;
      return srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4;
    });
    return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2] > .179 ? "#14131b" : "#ffffff";
  }

  function apply(bubble, settings) {
    const normalized = normalize(settings);
    bubble.dataset.style = normalized.bubbleStyle;
    bubble.style.setProperty("--bubble-accent", normalized.bubbleAccent);
    bubble.style.setProperty("--bubble-accent-ink", contrastingInk(normalized.bubbleAccent));
    bubble.style.setProperty("--bubble-opacity", String(normalized.bubbleOpacity / 100));
    bubble.style.setProperty("--bubble-text-size", normalized.bubbleTextSize + "px");
    return normalized;
  }

  const appearance = { defaults, normalize, apply };
  if (typeof module !== "undefined" && module.exports) module.exports = appearance;
  else window.PXBubbleAppearance = appearance;
})();
