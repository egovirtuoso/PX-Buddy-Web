(function () {
  "use strict";

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const canAnimate = () => !reducedMotion.matches && !document.body.classList.contains("reduce-motion");

  function canvasBurst() {
    let particles = [];
    return {
      clear() { particles = []; },
      emit(x, y, color, count = 9, spread = 105) {
        if (!canAnimate()) return;
        for (let index = 0; index < count; index++) {
          const angle = Math.PI * (1.07 + Math.random() * .86);
          const speed = spread * (.4 + Math.random() * .9);
          particles.push({ x, y, color, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .28 + Math.random() * .32, size: 2 + Math.floor(Math.random() * 4) });
        }
        if (particles.length > 72) particles.splice(0, particles.length - 72);
      },
      draw(context, elapsed) {
        if (!canAnimate()) { particles = []; return false; }
        context.save();
        particles = particles.filter((particle) => {
          particle.life -= elapsed;
          if (particle.life <= 0) return false;
          particle.x += particle.vx * elapsed;
          particle.y += particle.vy * elapsed;
          particle.vy += 190 * elapsed;
          context.fillStyle = particle.color;
          context.globalAlpha = Math.min(1, particle.life * 3);
          context.fillRect(Math.round(particle.x), Math.round(particle.y), particle.size, particle.size);
          return true;
        });
        context.restore();
        return particles.length > 0;
      }
    };
  }

  function drawStar(context, item, time) {
    const phase = (time / 130 + item.x / 21) % 4;
    if (canAnimate()) {
      context.fillStyle = "rgba(255,214,131,.24)";
      for (let trail = 1; trail <= 3; trail++) {
        const size = 5 - trail;
        context.fillRect(item.x - size / 2, item.y - 9 - trail * 5, size, size);
      }
    }
    const radius = canAnimate() ? (phase < 2 ? 10 : 8) : 9;
    context.fillStyle = "#ffda72";
    context.fillRect(item.x - 4, item.y - 4, 8, 8);
    context.fillRect(item.x - radius, item.y - 2, radius * 2, 4);
    context.fillRect(item.x - 2, item.y - radius, 4, radius * 2);
    context.fillStyle = "#fff8d8";
    context.fillRect(item.x - 2, item.y - 2, 4, 4);
  }

  function drawPongTrail(context, trail, size) {
    if (!canAnimate()) return;
    context.save();
    context.fillStyle = "#fbbd78";
    trail.forEach((point, index) => {
      context.globalAlpha = (index + 1) / trail.length * .4;
      const length = size * (.25 + .52 * (index + 1) / trail.length);
      context.fillRect(point.x - length / 2, point.y - length / 2, length, length);
    });
    context.restore();
  }

  function recordPongTrail(trail, x, y) {
    if (!canAnimate()) { trail.length = 0; return; }
    const last = trail.at(-1);
    if (last && Math.hypot(last.x - x, last.y - y) < 5) return;
    if (trail.length === 7) trail.shift();
    trail.push({ x, y });
  }

  function battleEffect(action, from, to, color, details = {}) {
    if (!canAnimate() || !from) return;
    const arena = from.closest(".battle-arena");
    if (!arena?.getClientRects().length) return;
    const bounds = arena.getBoundingClientRect();
    const center = (sprite) => {
      const rect = sprite.getBoundingClientRect();
      return { x: rect.left + rect.width / 2 - bounds.left, y: rect.top + rect.height / 2 - bounds.top };
    };
    const origin = center(from);
    const target = center(to || from);
    const direction = Math.sign(target.x - origin.x);
    const add = (type, point, content = "") => {
      const effect = document.createElement("span");
      effect.className = "arcade-battle-fx " + type;
      effect.setAttribute("aria-hidden", "true");
      effect.style.setProperty("--fx-color", color);
      effect.style.left = point.x + "px";
      effect.style.top = point.y + "px";
      effect.textContent = content;
      arena.append(effect);
      return effect;
    };
    const animate = (node, frames, options) => {
      const animation = node.animate(frames, options);
      animation.finished.then(() => node.remove(), () => node.remove());
      return animation;
    };
    const rings = [
      { transform: "translate(-50%, -50%) scale(.45)", opacity: .2 },
      { transform: "translate(-50%, -50%) scale(1)", opacity: 1, offset: .33 },
      { transform: "translate(-50%, -50%) scale(1.45)", opacity: 0 }
    ];
    if (action === "guard" || action === "charge" || action === "victory") {
      animate(add("arcade-fx-ring is-" + action, origin), rings, { duration: action === "victory" ? 950 : 600, easing: "ease-out" });
      if (action === "victory") {
        for (let index = 0; index < 6; index++) {
          const angle = index * Math.PI / 3;
          animate(add("arcade-fx-pixel", origin), [
            { transform: "translate(-50%, -50%) scale(.7)", opacity: 1 },
            { transform: `translate(${Math.cos(angle) * 65}px, ${Math.sin(angle) * 60}px) rotate(45deg) scale(.25)`, opacity: 0 }
          ], { duration: 740, easing: "ease-out" });
        }
      }
      return;
    }
    from.animate([{ translate: "0 0" }, { translate: `${direction * 10}px -6px` }, { translate: "0 0" }], { duration: 290, easing: "ease-out" });
    const travel = animate(add(details.powerful ? "arcade-fx-bolt is-powerful" : "arcade-fx-bolt", origin), [
      { transform: "translate(-50%, -50%) scale(.55)", opacity: .75 },
      { transform: `translate(calc(-50% + ${target.x - origin.x}px),calc(-50% + ${target.y - origin.y}px)) scale(1.1)`, opacity: 1 }
    ], { duration: 285, easing: "ease-in" });
    travel.finished.then(() => {
      if (!canAnimate() || !arena.isConnected || !arena.getClientRects().length) return;
      animate(add("arcade-fx-ring is-hit", target), rings, { duration: 355, easing: "ease-out" });
      animate(add("arcade-fx-number", target, details.guarded ? "−" + details.damage + " · Blocked" : "−" + details.damage), [
        { opacity: 0, transform: "translate(-50%, -20%)" },
        { opacity: 1, transform: "translate(-50%, -85%)", offset: .24 },
        { opacity: 0, transform: "translate(-50%, -245%)" }
      ], { duration: 660, easing: "ease-out" });
      to?.animate([{ translate: "0 0" }, { translate: `${direction * 6}px 0` }, { translate: "0 0" }], { duration: 180, easing: "ease-out" });
    }).catch(() => {});
  }

  window.PXArcadeEffects = { canvasBurst, drawStar, drawPongTrail, recordPongTrail, battleEffect };
})();
