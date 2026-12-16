(() => {
  "use strict";

  const ELEMENTS = {
    Neutral: "#9d8ba9", Inferno: "#f37150", Hydro: "#55a5f2", Plant: "#72b879",
    Volt: "#edca55", Frost: "#8bdded", Terra: "#c39259", Stone: "#9d91a3",
    Spectral: "#9f8cf5", Umbral: "#8275cb", Wyrm: "#52c4cb", Aerial: "#75bed4",
    Swarm: "#b0bd58", Toxin: "#bc7bd0", Fae: "#ed89b6", Mind: "#d872a8",
    Alloy: "#91b7ba", Brawl: "#db9974"
  };
  const FAMILIES = [
    { id: "drake", noun: "winged drake", emoji: "🐉", subject: "dragon", feature: "spread wings", names: ["wing", "drift", "glint"], types: ["Wyrm", "Inferno", "Frost", "Aerial"], motion: "float" },
    { id: "wisp", noun: "lantern wisp", emoji: "✧", subject: "ghost creature", feature: "lantern tail", names: ["wisp", "glow", "veil"], types: ["Spectral", "Umbral", "Mind", "Fae"], motion: "float" },
    { id: "golem", noun: "rune golem", emoji: "◈", subject: "golem creature", feature: "chest gem", names: ["bit", "stead", "facet"], types: ["Stone", "Terra", "Alloy", "Brawl"], motion: "breathe" },
    { id: "moth", noun: "moon moth", emoji: "🦋", subject: "moth creature", feature: "spotted wings", names: ["dust", "flick", "noct"], types: ["Swarm", "Fae", "Umbral", "Volt"], motion: "float" },
    { id: "fungus", noun: "mushroom wanderer", emoji: "🍄", subject: "mushroom creature", feature: "spotted cap", names: ["spore", "bud", "cap"], types: ["Plant", "Toxin", "Terra", "Fae"], motion: "bounce" },
    { id: "crab", noun: "tide crab", emoji: "🦀", subject: "crab creature", feature: "raised pincers", names: ["snip", "pinch", "scuttle"], types: ["Hydro", "Stone", "Volt", "Brawl"], motion: "bounce" },
    { id: "jelly", noun: "jelly lantern", emoji: "✦", subject: "jellyfish creature", feature: "curling tentacles", names: ["pulse", "gloam", "lume"], types: ["Hydro", "Spectral", "Mind", "Frost"], motion: "float" },
    { id: "owl", noun: "dusk owl", emoji: "🦉", subject: "owl", feature: "pointed ear tufts", names: ["hoot", "swoop", "crest"], types: ["Aerial", "Mind", "Umbral", "Neutral"], motion: "breathe" },
    { id: "axolotl", noun: "cave axolotl", emoji: "≈", subject: "axolotl creature", feature: "branching gills", names: ["rill", "ripple", "fen"], types: ["Hydro", "Toxin", "Frost", "Fae"], motion: "breathe" },
    { id: "mimic", noun: "walking treasure chest", emoji: "✷", subject: "treasure chest creature", feature: "chunky legs", names: ["latch", "shard", "clink"], types: ["Alloy", "Spectral", "Stone", "Neutral"], motion: "bounce" },
    { id: "fox", noun: "brush-tail fox", emoji: "🦊", subject: "fox", feature: "fluffy tail", names: ["trot", "whisk", "pounce"], types: ["Inferno", "Neutral", "Umbral", "Plant"], motion: "breathe" },
    { id: "frog", noun: "rune frog", emoji: "🐸", subject: "frog", feature: "gold markings", names: ["hop", "croon", "pond"], types: ["Hydro", "Plant", "Toxin", "Terra"], motion: "bounce" }
  ];
  const PREFIXES = {
    Neutral: ["Mallow", "Pebble", "Nim"], Inferno: ["Cinder", "Soot", "Ember"],
    Hydro: ["Reef", "Foam", "Brine"], Plant: ["Moss", "Clover", "Fern"],
    Volt: ["Spark", "Static", "Volt"], Frost: ["Rime", "Sleet", "Flurry"],
    Terra: ["Clay", "Dune", "Loam"], Stone: ["Flint", "Slate", "Opal"],
    Spectral: ["Hush", "Wraith", "Boo"], Umbral: ["Shade", "Dusk", "Ink"],
    Wyrm: ["Rune", "Scale", "Rift"], Aerial: ["Gust", "Nimbus", "Zephyr"],
    Swarm: ["Buzz", "Silk", "Pollen"], Toxin: ["Ichor", "Nettle", "Bane"],
    Fae: ["Glitter", "Lilac", "Pix"], Mind: ["Dream", "Echo", "Muse"],
    Alloy: ["Rivet", "Copper", "Tin"], Brawl: ["Brisk", "Knurl", "Clout"]
  };
  const BIOMES = [
    { id: "grove", name: "Lanternroot Grove", description: "Faint lights blink beneath the roots.", families: ["fungus", "moth", "fox", "frog"] },
    { id: "tide", name: "Mirror Reservoir", description: "The flood marks are older than the stairway.", families: ["crab", "jelly", "axolotl", "frog"] },
    { id: "forge", name: "Clockwork Hollow", description: "Something keeps the gears turning below.", families: ["golem", "mimic", "drake", "crab"] },
    { id: "crypt", name: "Sundial Vault", description: "The shadows point in different directions.", families: ["wisp", "mimic", "owl", "moth"] },
    { id: "sky", name: "Fossil Observatory", description: "The ceiling has more stars than the sky.", families: ["owl", "drake", "golem", "wisp"] },
    { id: "crystal", name: "Prism Tunnels", description: "Footsteps ring through the crystal walls.", families: ["axolotl", "jelly", "golem", "wisp"] }
  ];
  const ROOM_OPTIONS = {
    fight: [
      ["✦", "Echoing steps", "A creature is waiting ahead."],
      ["◇", "Marked courtyard", "An encounter with a chance to recruit."],
      ["⚑", "Burrow gate", "A creature is guarding the entrance."]
    ],
    guest: [
      ["♡", "Quiet alcove", "Someone small is hiding here."],
      ["♡", "Luminous tracks", "Follow a creature with an open hand."]
    ],
    cache: [
      ["▣", "Lantern cache", "Look for healing snacks."],
      ["▤", "Travel pack", "Check the old pack by the wall."]
    ],
    spring: [
      ["≈", "Still spring", "Restore some health to the party."],
      ["☾", "Sheltered nook", "Pause and recover."]
    ],
    risk: [
      ["◆", "Shifting tiles", "Risk some health for a larger find."],
      ["✧", "Flickering switch", "An old mechanism may lead to supplies."]
    ],
    boss: [
      ["♜", "Guardian gate", "Defeat the floor guardian to reach the stairs."]
    ]
  };

  const SKIRMISH_COUNT = 6;
  const FLOOR_COUNT = 3;
  const ROOMS_PER_FLOOR = 4;
  const STARTING_HP = 100;
  const PARTY_SIZE = 4;
  const FRESH_PROGRESS = { level: 1, xp: 0, wins: 0, xpIntoLevel: 0, xpToNextLevel: 80 };
  const COLOR_WORDS = {
    Neutral: ["cream", "tan"], Inferno: ["red", "orange"], Hydro: ["blue", "navy"], Plant: ["green", "lime"],
    Volt: ["yellow", "golden"], Frost: ["white", "icy blue"], Terra: ["copper", "ochre"], Stone: ["slate", "gray"],
    Spectral: ["lavender", "violet"], Umbral: ["purple", "indigo"], Wyrm: ["teal", "jade"], Aerial: ["sky blue", "white"],
    Swarm: ["olive", "yellow"], Toxin: ["magenta", "violet"], Fae: ["pink", "peach"], Mind: ["rose", "maroon"],
    Alloy: ["silver", "steel blue"], Brawl: ["rust", "brown"]
  };

  function randomGenerator(seed) {
    let value = seed >>> 0;
    return () => {
      value = (Math.imul(1664525, value) + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  function choose(list, next) {
    return list[Math.floor(next() * list.length)];
  }

  function shuffled(list, next) {
    const copy = [...list];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(next() * (index + 1));
      [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    return copy;
  }

  function makeCreatureConcept(next, habitat, elite, usedNames) {
    const habitatFamilies = habitat ? FAMILIES.filter((family) => habitat.families.includes(family.id)) : FAMILIES;
    const family = choose(habitatFamilies, next);
    const element = choose(family.types, next);
    const ending = choose(family.names, next);
    const stem = choose(PREFIXES[element], next);
    let name = stem + ending;
    for (let index = 2; usedNames.has(name); index += 1) name = stem + ending + " " + index;
    usedNames.add(name);
    // Put the subject, color and distinguishing feature within the model's short caption window.
    const color = ELEMENTS[element];
    const colorWord = choose(COLOR_WORDS[element], next);
    const prompt = colorWord + " " + family.subject + ", " + family.feature
      + (elite ? ", gold crown" : "");
    const vibe = element + " " + family.noun + (elite ? " · Guardian" : "");
    return {
      id: "arcade-" + crypto.randomUUID(), name, emoji: family.emoji, kind: "custom", motion: family.motion, color, vibe, prompt, view: "front",
      pixels: null,
      arcadeElement: element
    };
  }

  function create(tag, className, title) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (title != null) element.textContent = title;
    return element;
  }

  function drawSprite(profile) {
    const sprite = create("canvas", "adventure-sprite");
    sprite.setAttribute("aria-hidden", "true");
    window.PixelArt.draw(sprite, profile.pixels, profile.kind, profile.color);
    return sprite;
  }

  const SCENE_COLORS = {
    crypt: ["#120f25", "#231b36", "#33264b", "#513862", "#886982", "#cf9b85", "#ffe1ac"],
    grove: ["#101c23", "#1a2c2d", "#2a4941", "#3b6551", "#75946a", "#afd58a", "#edf3ab"],
    tide: ["#111a2c", "#192940", "#2b4260", "#335c75", "#539291", "#7aced0", "#c4fbec"],
    forge: ["#1d1326", "#2d2031", "#4d2e3e", "#6e3e46", "#ad6655", "#f69c62", "#ffe29b"],
    sky: ["#141531", "#211f40", "#37335d", "#5d4c82", "#9181ba", "#bba9ed", "#f3dbfa"],
    crystal: ["#10152a", "#1c2442", "#2a3a60", "#3e5680", "#7289a6", "#7cd3d9", "#dafcf0"],
    arena: ["#191328", "#2a1c37", "#48304b", "#684b61", "#95697a", "#f9ad83", "#ffe5ac"]
  };

  function drawBackdrop(mode, biome, layout) {
    const art = create("canvas", "adventure-backdrop");
    art.width = 128;
    art.height = 160;
    art.setAttribute("aria-hidden", "true");
    const ctx = art.getContext("2d");
    if (!ctx) return art;
    const [ink, base, shade, stone, edge, glow, light] = SCENE_COLORS[biome] || SCENE_COLORS[mode === "dungeon" ? "crypt" : "arena"];
    const next = randomGenerator(1577 + (biome || mode).charCodeAt(0));
    const fill = (x, y, w, h, tint) => {
      ctx.fillStyle = tint;
      ctx.fillRect(x, y, w, h);
    };
    const sparkle = (x, y, large = false) => {
      fill(x - 2, y, 5, 1, glow);
      fill(x, y - 2, 1, 5, glow);
      fill(x, y, 1, 1, light);
      if (large) fill(x + 4, y + 5, 1, 1, edge);
    };
    function arch(cx, top, width, height, color) {
      const left = cx - width / 2;
      fill(left + 8, top, width - 16, 3, color);
      fill(left + 4, top + 3, width - 8, 5, color);
      fill(left, top + 8, width, height - 8, color);
    }
    function platform(cx, y, width) {
      fill(cx - width / 2 + 2, y + 4, width - 4, 7, ink);
      fill(cx - width / 2, y + 2, width, 5, shade);
      fill(cx - width / 2 + 2, y, width - 4, 3, stone);
      fill(cx - width / 2 + 5, y, width - 10, 1, edge);
      for (let x = cx - width / 2 + 8; x < cx + width / 2 - 4; x += 7) fill(x, y + 2, 2, 1, glow);
    }
    function torch(x, y) {
      fill(x - 3, y + 5, 7, 3, ink);
      fill(x - 1, y + 7, 3, 7, stone);
      fill(x - 2, y, 5, 5, glow);
      fill(x, y - 4, 2, 8, light);
      fill(x - 4, y - 2, 1, 2, edge);
      fill(x + 5, y + 1, 1, 1, glow);
    }
    function shard(x, y, size) {
      fill(x + size, y, size, size, light);
      fill(x, y + size, size * 3, size * 2, edge);
      fill(x + size, y + size, size, size * 2, glow);
      fill(x, y + size * 3, size * 3, size, shade);
    }
    function column(x, y, height) {
      fill(x, y, 13, height, ink);
      fill(x + 2, y, 9, height - 1, shade);
      fill(x + 3, y + 4, 2, height - 8, stone);
      for (let row = y + 6; row < y + height - 3; row += 8) fill(x + 4, row, 6, 1, base);
      fill(x - 2, y, 16, 3, stone);
      fill(x - 2, y + height - 3, 16, 4, stone);
      fill(x - 1, y + height - 3, 12, 1, edge);
    }
    fill(0, 0, 128, 160, ink);
    for (let y = 0; y < 120; y += 7) {
      for (let x = (y / 7 % 2) * -8; x < 128; x += 16) {
        fill(x, y, 15, 6, next() > .3 ? base : shade);
        if (next() > .48) fill(x + 2, y + 1, 8, 1, next() > .65 ? stone : shade);
      }
    }
    // Carve a stepped opening in the rear wall. Its innermost layers keep the silhouettes readable.
    arch(64, 8, 82, 113, ink);
    arch(64, 11, 76, 108, shade);
    arch(64, 14, 70, 106, edge);
    arch(64, 17, 64, 104, stone);
    arch(64, 20, 58, 100, ink);
    for (let y = 30; y < 102; y += 4) fill(37, y, 54, 4, y < 62 ? base : shade);
    for (let i = 0; i < 36; i += 1) {
      const x = 39 + Math.floor(next() * 50), y = 24 + Math.floor(next() * 78);
      if (i % 9 === 0) sparkle(x, y);
      else fill(x, y, i % 4 === 0 ? 2 : 1, 1, i % 3 === 0 ? glow : stone);
    }
    column(11, 26, 89);
    column(104, 26, 89);
    torch(16, 53);
    torch(109, 53);
    fill(0, 111, 128, 49, base);
    for (let y = 112; y < 160; y += 6) {
      const step = Math.floor((y - 106) / 2);
      for (let x = (y / 6 % 2) * -step; x < 128; x += step + 5) {
        fill(x, y, step + 4, 5, next() > .44 ? shade : stone);
        if (next() > .25) fill(x + 1, y, Math.max(1, step - 2), 1, next() > .72 ? edge : shade);
      }
    }
    if (layout === "duel") {
      platform(91, 63, 50);
      platform(36, 139, 59);
      for (const [x, y] of [[40, 70], [98, 13], [16, 112], [106, 113]]) sparkle(x, y, true);
    } else {
      // Dark brass doors and the stepped path that leads down to them.
      const gate = mode === "dungeon";
      const entranceWidth = gate ? 38 : 42;
      arch(64, 39, entranceWidth + 8, 68, stone);
      arch(64, 42, entranceWidth, 64, ink);
      arch(64, 46, entranceWidth - 6, 58, base);
      for (const x of gate ? [49, 56, 63, 70, 77] : [48, 55, 62, 69, 76]) {
        fill(x, 55, 2, 47, stone);
        fill(x, 58, 1, 39, edge);
      }
      fill(48, 70, 32, 2, edge);
      fill(48, 89, 32, 3, stone);
      sparkle(64, 56, true);
      torch(34, 88);
      torch(93, 88);
      for (let y = 104; y < 158; y += 5) {
        const width = 32 + Math.floor((y - 104) * .65);
        fill(64 - Math.floor(width / 2), y, width, 4, stone);
        fill(65 - Math.floor(width / 2), y, width - 2, 1, edge);
      }
      if (layout === "portrait") platform(64, 133, 52);
    }
    for (const [x, y, size] of [[5, 135, 4], [22, 147, 2], [110, 130, 3], [114, 144, 4]]) {
      shard(x, y, size);
    }
    switch (biome) {
      case "grove":
        for (const start of [4, 20, 103, 120]) {
          for (let y = 0; y <= 38; y += 4) {
            const x = start + (Math.floor(y / 8) % 2) * 2;
            fill(x, y, 2, 5, edge);
            fill(x - 2, y + 1, 5, 2, stone);
            fill(x + 1, y + 1, 3, 1, glow);
          }
          sparkle(start + 1, 41);
        }
        break;
      case "tide":
        for (const [x, y, width] of [[4, 119, 22], [14, 127, 21], [97, 118, 25], [102, 151, 20], [2, 155, 18]]) {
          fill(x, y, width, 3, shade);
          fill(x + 2, y + 1, width - 7, 1, glow);
          fill(x + 4, y + 3, width - 6, 1, edge);
        }
        break;
      case "forge":
        for (const x of [5, 24, 99, 119]) {
          for (let y = 0; y < 49; y += 6) {
            fill(x, y, 3, 4, stone);
            fill(x + 1, y + 1, 1, 2, ink);
            fill(x + 1, y + 4, 1, 2, edge);
          }
          torch(x, 55);
        }
        break;
      case "sky":
        for (const [x, y] of [[24, 12], [43, 22], [81, 8], [104, 20], [114, 8]]) sparkle(x, y, true);
        break;
      case "crystal":
        for (const [x, y, size] of [[25, 94, 4], [93, 95, 4], [2, 106, 5], [111, 108, 4]]) shard(x, y, size);
        break;
      default:
        for (const x of [7, 115]) {
          fill(x, 86, 6, 19, stone);
          fill(x + 2, 92, 2, 7, glow);
          sparkle(x + 3, 90, true);
        }
    }
    return art;
  }

  function mount(container, mode, options = {}) {
    if (!container || !["battler", "dungeon"].includes(mode)) throw new TypeError("Choose an adventure game.");
    const dungeon = mode === "dungeon";
    const availableProfiles = Array.isArray(options.profiles) ? [...options.profiles] : [];
    if (options.profile && !availableProfiles.some((profile) => profile.id === options.profile.id)) availableProfiles.unshift(options.profile);
    const savedIds = new Set(availableProfiles.map((profile) => profile.id));
    const pendingSaves = new Set();
    const app = create("section", "adventure-game");
    app.dataset.adventureMode = mode;
    app.tabIndex = -1;
    const header = create("div", "adventure-header");
    const brief = create("div", "adventure-header-title");
    const heading = create("h2", "", dungeon ? "Expedition" : "Monster Ladder");
    const indicator = create("span", "adventure-progress");
    brief.append(heading);
    header.append(brief, indicator);
    const scene = create("div", "adventure-scene");
    const feedback = create("p", "adventure-feedback");
    feedback.setAttribute("role", "status");
    const actions = create("div", "adventure-actions");
    const party = create("section", "adventure-party");
    party.setAttribute("aria-label", "Adventure party");
    const journal = create("details", "adventure-journal");
    journal.append(create("summary", "", dungeon ? "Expedition journal" : "Battle log"));
    const history = create("ol", "");
    history.setAttribute("aria-label", "Events, most recent first");
    journal.append(history);
    app.append(header, scene, feedback, actions, party, journal);
    container.replaceChildren(app);

    let leadId = options.profile?.id || availableProfiles[0]?.id;
    let leadElement = Object.hasOwn(ELEMENTS, options.profile?.arcadeElement) ? options.profile.arcadeElement : "Neutral";
    let state = null;
    let timer = null;
    let destroyed = false;
    let sceneKey = "";
    let battleNodes = null;
    let note = "Choose the companion who will lead.";
    let hotkeys = [];
    const artStates = new WeakMap();
    let activeArt = null;

    function illustratedStage(className = "", layout = "portrait") {
      const stage = create("div", "adventure-illustration " + className);
      stage.append(drawBackdrop(mode, scene.dataset.biome, layout));
      return stage;
    }

    function stopCreatureArt() {
      activeArt?.controller.abort();
      activeArt = null;
    }

    async function drawCreatureArt(profile) {
      if (profile.pixels || activeArt?.profile === profile) return;
      stopCreatureArt();
      const request = { profile, controller: new AbortController() };
      activeArt = request;
      artStates.set(profile, { status: "pending" });
      try {
        const art = await options.generateArt?.(profile.prompt, request.controller.signal);
        if (destroyed || activeArt !== request) return;
        if (!Array.isArray(art?.pixels) || art.pixels.length !== 1024 || !art.pixels.some(Boolean)) {
          throw new Error("PX Buddy did not receive any sprite art. Try again.");
        }
        profile.pixels = art.pixels.slice();
        profile.generatedPixels = art.pixels.slice();
        artStates.delete(profile);
      } catch (error) {
        if (destroyed || activeArt !== request || request.controller.signal.aborted) return;
        const message = String(error?.message || "The local image engine could not draw this creature.")
          .replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, "").slice(0, 180);
        artStates.set(profile, { status: "error", message });
      } finally {
        if (activeArt === request) {
          activeArt = null;
          if (!destroyed) render();
        }
      }
    }

    function creaturePortrait(profile) {
      if (profile.pixels) return drawSprite(profile);
      const failed = artStates.get(profile)?.status === "error";
      const portrait = create("span", "adventure-sprite adventure-art-placeholder" + (failed ? " is-error" : ""), failed ? "?" : "");
      portrait.setAttribute("aria-hidden", "true");
      if (!failed) portrait.append(create("span", "pixel-loader small"));
      return portrait;
    }

    function creatureArtStatus(profile, parent) {
      const art = artStates.get(profile);
      if (profile.pixels) return;
      if (art?.status === "error") {
        parent.append(
          create("span", "adventure-art-status", art.message),
          button("Retry artwork", () => { void drawCreatureArt(profile); render(); }, { id: "retry-art" })
        );
      } else {
        const status = create("span", "adventure-art-status");
        status.setAttribute("role", "status");
        status.append(create("span", "pixel-loader small"), create("span", "adventure-art-status-copy", "Drawing sprite on this device…"));
        parent.append(status);
      }
    }

    function tone(frequencies) {
      if (!document.hidden && !app.closest("[hidden]")) options.playTone?.(frequencies);
    }

    function tell(message) {
      note = message;
      if (state) {
        state.log.unshift(message);
        state.log = state.log.slice(0, 35);
      }
    }

    function button(label, run, { id = "", main = false, disabled = false, title = "", key = false } = {}) {
      const item = create("button", "adventure-button" + (main ? " adventure-primary" : ""), label);
      item.type = "button";
      item.disabled = disabled;
      item.dataset.action = id;
      if (title) item.title = title;
      item.addEventListener("click", run);
      if (key) {
        hotkeys.push(item);
        item.setAttribute("aria-keyshortcuts", String(hotkeys.length));
      }
      return item;
    }

    function currentAlly() {
      return state.party[state.lead];
    }

    function getProgress(profile) {
      if (savedIds.has(profile.id)) return options.getProgress?.(profile.id) || FRESH_PROGRESS;
      return FRESH_PROGRESS;
    }

    function levelHealth(level) {
      return Math.min(60, (level - 1) * 3);
    }

    function ladderDamageBonus(attacker, defender) {
      return Math.max(-6, Math.min(6, attacker.level - defender.level));
    }

    function makeAlly(profile, element = "Neutral") {
      const progress = dungeon ? FRESH_PROGRESS : getProgress(profile);
      const maxHp = STARTING_HP + levelHealth(progress.level);
      return { profile, element, hp: maxHp, maxHp, energy: 28, level: progress.level, progress };
    }

    function updateAllyProgress(ally, progress) {
      const maxHp = STARTING_HP + levelHealth(progress.level);
      if (ally.hp) ally.hp = Math.min(maxHp, ally.hp + Math.max(0, maxHp - ally.maxHp));
      ally.maxHp = maxHp;
      ally.level = progress.level;
      ally.progress = progress;
    }

    function startRun() {
      const lead = availableProfiles.find((profile) => profile.id === leadId) || availableProfiles[0];
      if (!lead) return;
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      const next = randomGenerator(seed);
      const ally = makeAlly(lead, leadElement);
      state = {
        next, phase: dungeon ? "doors" : "combat", lead: 0,
        party: [ally],
        usedNames: new Set(availableProfiles.map((profile) => profile.name)),
        trail: [], log: [], wins: 0, xpEarned: 0, snacks: 2, room: 1, floor: 1, round: 0,
        startingLevel: ally.level, escapeAttempts: 0,
        biomes: shuffled(BIOMES, next).slice(0, FLOOR_COUNT),
        encounter: null, recruit: null, locked: false, forcedSwap: false, choosingSwap: false, choices: []
      };
      if (dungeon) {
        prepareDoors();
        tell("You enter " + currentBiome().name + ".");
      } else {
        nextLadderFight();
      }
      tone([392, 523, 659]);
      render();
      app.focus({ preventScroll: true });
    }

    function currentBiome() {
      return state.biomes[state.floor - 1];
    }

    function prepareDoors() {
      let types;
      if (state.room === ROOMS_PER_FLOOR) {
        types = ["boss"];
      } else if (state.room === 1 && state.floor === 1) {
        types = ["fight", "guest", "cache"];
      } else {
        const peaceful = shuffled(["guest", "cache", "spring"], state.next).slice(0, 1);
        types = shuffled(["fight", ...peaceful, choose(["risk", "spring", "cache", "guest"].filter((value) => !peaceful.includes(value)), state.next)], state.next);
      }
      state.choices = types.map((type) => ({ type, description: choose(ROOM_OPTIONS[type], state.next) }));
      state.phase = "doors";
      state.recruit = null;
    }

    function makeEncounter(isElite) {
      const profile = makeCreatureConcept(state.next, dungeon ? currentBiome() : null, isElite, state.usedNames);
      const difficulty = dungeon ? state.floor - 1 : state.round - 1;
      const level = dungeon ? 1 : Math.min(100, state.startingLevel + [0, 0, 1, 1, 2, 3][difficulty]);
      const hp = 42 + (dungeon ? 9 : 5) * difficulty + (isElite ? 22 : 0)
        + Math.floor(state.next() * 11) + Math.floor(levelHealth(level) / 2);
      state.encounter = {
        profile, element: profile.arcadeElement, isElite, hp, maxHp: hp, energy: 20, level,
        power: 11 + difficulty * (dungeon ? 3 : 1) + (isElite ? 4 : 0),
        intent: "attack", guard: false,
        escapeResistance: dungeon ? 0 : Math.floor(state.next() * 17) - 8 + (isElite ? 14 : 0)
      };
      state.escapeAttempts = 0;
      state.phase = "combat";
      state.locked = false;
      state.forcedSwap = false;
      tell(profile.name + (isElite ? " guards the path." : " steps into the ring."));
      void drawCreatureArt(profile);
    }

    function nextLadderFight() {
      state.round += 1;
      state.recruit = null;
      makeEncounter(state.round % 3 === 0);
    }

    function healParty(amount) {
      state.party.forEach((ally) => { ally.hp = Math.min(ally.maxHp, ally.hp + amount); });
    }

    function chooseDoor(choice) {
      if (state.phase !== "doors") return;
      state.trail.push(choice.type);
      if (choice.type === "fight" || choice.type === "boss") {
        makeEncounter(choice.type === "boss");
      } else if (choice.type === "guest") {
        state.recruit = makeCreatureConcept(state.next, currentBiome(), false, state.usedNames);
        state.phase = "recruit";
        tell(state.recruit.name + " peers out to greet you.");
        void drawCreatureArt(state.recruit);
        tone([523, 659]);
      } else {
        state.phase = "reward";
        if (choice.type === "spring") {
          healParty(26);
          tell("The party rests and recovers up to 26 HP each.");
        } else if (choice.type === "risk" && state.next() < .42) {
          const ally = currentAlly();
          const lost = Math.min(ally.hp - 1, 12 + Math.floor(state.next() * 8));
          ally.hp -= lost;
          tell("The floor shifts. " + ally.profile.name + " loses " + lost + " HP, but makes it through.");
          tone([370, 311]);
        } else {
          const snacks = choice.type === "risk" ? 3 : 1 + Math.floor(state.next() * 2);
          state.snacks += snacks;
          tell("You found " + snacks + " healing snack" + (snacks === 1 ? "" : "s") + ".");
          tone([523, 698, 784]);
        }
      }
      render();
    }

    function continueRun() {
      if (state.phase !== "reward" && state.phase !== "recruit") return;
      stopCreatureArt();
      state.choosingSwap = false;
      if (!dungeon) {
        if (state.round >= SKIRMISH_COUNT) {
          finishRun(true);
        } else {
          nextLadderFight();
        }
      } else if (state.room === ROOMS_PER_FLOOR && state.floor === FLOOR_COUNT) {
        finishRun(true);
      } else {
        const newFloor = state.room === ROOMS_PER_FLOOR;
        if (newFloor) {
          healParty(24);
          state.snacks += 1;
          state.floor += 1;
          state.room = 1;
          tell("You descend into " + currentBiome().name + ". Your party recovers some health.");
        } else {
          state.room += 1;
          tell("Choose a route into the next room.");
        }
        prepareDoors();
      }
      render();
    }

    function finishRun(won) {
      stopCreatureArt();
      state.phase = won ? "victory" : "defeat";
      state.locked = false;
      state.forcedSwap = false;
      tell(won
        ? dungeon ? "Your party made it out of the dungeon." : "You cleared all six challenges."
        : "The party is out of health. Any creatures you saved are in Companion Creator.");
      tone(won ? [523, 659, 784, 1046] : [392, 311, 262]);
    }

    function defeatEnemy() {
      const foe = state.encounter;
      const ally = currentAlly();
      const result = !dungeon && savedIds.has(ally.profile.id)
        ? options.awardVictory?.(ally.profile.id, foe.level)
        : null;
      let progressMessage = "";
      if (result) {
        const previousLevel = ally.level;
        updateAllyProgress(ally, result.after);
        state.xpEarned += result.xpGained;
        progressMessage = result.xpGained
          ? " " + ally.profile.name + " earned " + result.xpGained + " XP."
            + (ally.level > previousLevel ? " Level up to Lv. " + ally.level + "!" : "")
          : " " + ally.profile.name + " recorded a win at max level.";
      } else if (!dungeon && !savedIds.has(ally.profile.id)) {
        progressMessage = " Save " + ally.profile.name + " to PX Buddy to earn XP in future victories.";
      } else if (!dungeon) {
        progressMessage = " XP from this victory could not be saved.";
      }
      state.wins += 1;
      healParty(foe.isElite ? 22 : dungeon ? 12 : 18);
      if (foe.isElite) state.snacks += 1;
      state.recruit = foe.profile;
      state.phase = "recruit";
      state.locked = false;
      tell(foe.profile.name + " yields." + progressMessage + (dungeon ? " You can recruit them or save them to PX Buddy." : ""));
      tone(result && result.after.level > result.before.level ? [523, 659, 784, 1046] : [523, 659, 784]);
      render();
    }

    function escapeChance() {
      const ally = currentAlly();
      const foe = state.encounter;
      const levelAdvantage = Math.max(-24, Math.min(24, (ally.level - foe.level) * 7));
      const injuredFoe = Math.round((1 - foe.hp / foe.maxHp) * 22);
      const distractedFoe = foe.intent === "charge" ? 8 : foe.intent === "burst" ? -8 : 0;
      return Math.max(15, Math.min(95, 55 + levelAdvantage + injuredFoe + distractedFoe
        - foe.escapeResistance + state.escapeAttempts * 16));
    }

    function flee() {
      if (dungeon || state.phase !== "combat" || state.locked || state.forcedSwap) return;
      if (state.next() * 100 < escapeChance()) {
        stopCreatureArt();
        window.clearTimeout(timer);
        timer = null;
        state.phase = "escaped";
        state.locked = false;
        tell(currentAlly().profile.name + " escaped. XP and victories already earned stay saved.");
        tone([659, 523, 440]);
        render();
        return;
      }
      state.escapeAttempts += 1;
      state.locked = true;
      tell(state.encounter.profile.name + " cut off the escape. The next attempt gets a bonus.");
      tone([330, 294]);
      render();
      schedule(applyEnemyTurn, 600);
    }

    function doEffect(name, side, damage = 0, tags = {}) {
      if (!battleNodes) return;
      const isAlly = side === "ally";
      const sprite = isAlly ? battleNodes.ally.sprite : battleNodes.foe.sprite;
      const target = isAlly ? battleNodes.foe.sprite : battleNodes.ally.sprite;
      const element = isAlly ? currentAlly().element : state.encounter.element;
      window.PXArcadeEffects?.battleEffect(name, sprite, target, ELEMENTS[element], { damage, ...tags });
    }

    function schedule(callback, milliseconds) {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        if (!destroyed) callback();
      }, milliseconds);
    }

    function act(move) {
      if (state.phase !== "combat" || state.locked || state.forcedSwap) return;
      const ally = currentAlly();
      const foe = state.encounter;
      if ((move === "burst" && ally.energy < 42) || (move === "snack" && (!state.snacks || ally.hp >= ally.maxHp))) return;
      state.locked = true;
      if (move === "guard") {
        ally.energy = Math.min(100, ally.energy + 22);
        tell(ally.profile.name + " braces for the next move and gains energy.");
        tone([330, 440]);
        render();
        doEffect("guard", "ally");
      } else if (move === "snack") {
        state.snacks -= 1;
        const healed = Math.min(32, ally.maxHp - ally.hp);
        ally.hp += healed;
        tell(ally.profile.name + " eats a snack and restores " + healed + " HP.");
        tone([659, 784]);
        render();
        doEffect("charge", "ally");
      } else {
        const burst = move === "burst";
        ally.energy = burst ? ally.energy - 42 : Math.min(100, ally.energy + 14);
        const level = Math.floor(state.wins / 2);
        const guarded = foe.guard;
        const rawDamage = (burst ? 32 : 17) + level + Math.floor(state.next() * 7)
          + (dungeon ? 0 : ladderDamageBonus(ally, foe));
        const damage = guarded ? Math.ceil(rawDamage * .44) : rawDamage;
        foe.hp = Math.max(0, foe.hp - damage);
        foe.guard = false;
        tell(ally.profile.name + (burst ? " releases a " + ally.element + " burst" : " strikes") + " for " + damage + (guarded ? " HP through a guard." : " HP."));
        tone(burst ? [440, 659, 880] : [587, 440]);
        render();
        doEffect("attack", "ally", damage, { guarded, powerful: burst });
      }
      if (foe.hp <= 0) schedule(defeatEnemy, 640);
      else schedule(() => applyEnemyTurn(move === "guard"), 600);
    }

    function applyEnemyTurn(guarded = false) {
      const foe = state.encounter;
      const ally = currentAlly();
      const intent = foe.intent;
      let damage = 0;
      if (intent === "guard") {
        foe.guard = true;
        foe.energy = Math.min(100, foe.energy + 17);
        tell(foe.profile.name + " guards. Your next hit will deal less damage.");
        tone([294, 392]);
      } else if (intent === "charge") {
        foe.energy = Math.min(100, foe.energy + 35);
        tell(foe.profile.name + " gathers energy for a burst.");
        tone([349, 466, 523]);
      } else {
        const burst = intent === "burst";
        const rawDamage = foe.power + (burst ? 13 : 0) + Math.floor(state.next() * 6)
          + (dungeon ? 0 : ladderDamageBonus(foe, ally));
        foe.energy = burst ? Math.max(0, foe.energy - 42) : Math.min(100, foe.energy + 8);
        damage = guarded ? Math.ceil(rawDamage * .36) : rawDamage;
        ally.hp = Math.max(0, ally.hp - damage);
        tell(foe.profile.name + (burst ? " fires a " + foe.element + " burst" : " hits back") + " for " + damage + " HP" + (guarded ? " through your guard." : "."));
        tone(burst ? [349, 523, 698] : [392, 311]);
      }
      const roll = state.next();
      foe.intent = foe.energy >= 42 && (intent === "charge" || roll > .82) ? "burst"
        : foe.energy < 52 && roll < .2 ? "charge"
        : roll > .66 && intent !== "guard" ? "guard" : "attack";
      render();
      if (intent === "guard" || intent === "charge") doEffect(intent, "foe");
      else doEffect("attack", "foe", damage, { guarded, powerful: intent === "burst" });

      schedule(() => {
        state.locked = false;
        if (!ally.hp) {
          if (state.party.some((member) => member.hp > 0)) {
            state.forcedSwap = true;
            tell(ally.profile.name + " needs a rest. Switch to another party member.");
          } else {
            finishRun(false);
          }
        }
        render();
      }, 495);
    }

    function selectAlly(index) {
      if (state.locked || index === state.lead || !state.party[index]?.hp) return;
      const takesTurn = state.phase === "combat" && !state.forcedSwap;
      state.lead = index;
      state.forcedSwap = false;
      state.locked = takesTurn;
      tell(currentAlly().profile.name + " takes the lead.");
      tone([523, 622]);
      render();
      if (takesTurn) schedule(applyEnemyTurn, 430);
    }

    function recruitCompanion(profile, replaceIndex = -1) {
      if (!profile?.pixels || state.party.some((ally) => ally.profile.id === profile.id)) return;
      const ally = makeAlly(profile, profile.arcadeElement);
      if (replaceIndex >= 0 && state.choosingSwap && state.party[replaceIndex]) {
        const previous = state.party[replaceIndex];
        state.party[replaceIndex] = ally;
        tell(profile.name + " takes " + previous.profile.name + "’s place for this run.");
      } else if (state.party.length < PARTY_SIZE) {
        state.party.push(ally);
        tell(profile.name + " joined your party.");
      } else return;
      state.choosingSwap = false;
      tone([523, 659, 784]);
      render();
    }

    async function saveCompanion(profile) {
      if (!profile?.pixels || pendingSaves.has(profile.id) || savedIds.has(profile.id)) return;
      pendingSaves.add(profile.id);
      render();
      try {
        if (!await options.saveCompanion?.(profile)) throw new Error("PX Buddy couldn't save this companion.");
        savedIds.add(profile.id);
        if (destroyed) return;
        if (!dungeon) {
          availableProfiles.push(profile);
          const ally = state?.party.find((member) => member.profile.id === profile.id);
          if (ally) updateAllyProgress(ally, getProgress(profile));
        }
        tell(profile.name + " is saved in Companion Creator.");
        tone([659, 880]);
      } catch (error) {
        if (destroyed) return;
        tell(error instanceof Error ? error.message : "The companion couldn't be saved.");
      } finally {
        pendingSaves.delete(profile.id);
        if (!destroyed) render();
      }
    }

    function fighter(profile, kind) {
      const card = create("div", "adventure-fighter adventure-" + kind);
      const hud = create("div", "adventure-fighter-hud");
      const portrait = create("div", "adventure-fighter-portrait");
      const name = create("strong", "adventure-fighter-name", profile.name);
      const elementTag = create("span", "adventure-element");
      const sprite = creaturePortrait(profile);
      const hp = create("meter", "adventure-hp");
      const energy = create("meter", "adventure-energy");
      const values = create("span", "adventure-fighter-values");
      const level = create("span", "adventure-level");
      const experience = !dungeon && kind === "ally" ? create("div", "adventure-fighter-xp") : null;
      hp.min = energy.min = 0;
      energy.max = 100;
      hp.setAttribute("aria-label", profile.name + " health");
      energy.setAttribute("aria-label", profile.name + " energy");
      const tags = create("div", "adventure-fighter-tags");
      if (!dungeon) tags.append(level);
      tags.append(elementTag);
      hud.append(name, tags, hp, energy, values);
      if (experience) hud.append(experience);
      portrait.append(sprite);
      card.append(hud, portrait);
      return { card, name, elementTag, sprite, hp, energy, values, level, experience };
    }

    function updateFighter(nodes, participant) {
      nodes.card.style.setProperty("--adventure-element", ELEMENTS[participant.element] || ELEMENTS.Neutral);
      nodes.name.textContent = participant.profile.name;
      nodes.elementTag.textContent = participant.element;
      if (!dungeon) nodes.level.textContent = "Lv. " + participant.level;
      nodes.hp.max = participant.maxHp;
      nodes.hp.value = participant.hp;
      nodes.energy.value = participant.energy;
      nodes.values.textContent = participant.hp + "/" + participant.maxHp + " HP · " + participant.energy + " EN";
      nodes.card.classList.toggle("adventure-ko", !participant.hp);
      if (nodes.experience) {
        if (savedIds.has(participant.profile.id)) {
          nodes.experience.replaceChildren(makeExperience(participant.profile.name, participant.progress, false));
        } else {
          nodes.experience.textContent = "Save to keep XP";
        }
      }
    }

    function makeExperience(name, progress, full) {
      const node = create("div", "adventure-experience");
      const capacity = Number(progress.xpToNextLevel);
      const stats = create("div", "adventure-experience-label");
      if (full) stats.append(create("span", "adventure-level", "Lv. " + progress.level));
      const amount = capacity > 0 ? progress.xpIntoLevel + " / " + capacity + " XP" : "Max level";
      stats.append(create("span", "", amount));
      if (full) stats.append(create("span", "", progress.wins + (progress.wins === 1 ? " victory" : " victories")));
      node.append(stats);
      const bar = create("progress", "adventure-xp-bar");
      bar.max = Math.max(1, capacity);
      bar.value = capacity > 0 ? progress.xpIntoLevel : 1;
      bar.setAttribute("aria-label", name + " experience toward the next level");
      bar.setAttribute("aria-valuetext", amount);
      node.append(bar);
      return node;
    }

    function saveButton(profile) {
      const saved = savedIds.has(profile.id);
      const pending = pendingSaves.has(profile.id);
      return button(saved ? "Saved to PX Buddy" : pending ? "Saving…" : "Save to PX Buddy", () => saveCompanion(profile), {
        id: "save-" + profile.id, disabled: saved || pending || !profile.pixels || !options.saveCompanion,
        title: "Keep this creature in your PX Buddy companion library"
      });
    }

    function renderSetup() {
      scene.replaceChildren();
      const stage = illustratedStage("adventure-setup-stage");
      const menu = create("div", "adventure-setup-menu");
      const introduction = create("p", "adventure-description", dungeon
        ? "Pick doors, battle guardians, and befriend the creatures you meet. Each expedition builds a new route."
        : "Lead a companion through six battles. The companion who wins each match earns lasting XP.");
      const deck = create("div", "adventure-setup");
      const profileField = create("label", "", "Lead companion");
      const profilePicker = create("select");
      availableProfiles.forEach((profile) => profilePicker.add(new Option(profile.name, profile.id)));
      profilePicker.value = leadId || "";
      const affinityField = create("label", "", "Lead element");
      const affinity = create("select");
      Object.keys(ELEMENTS).forEach((element) => affinity.add(new Option(element, element)));
      affinity.value = Object.hasOwn(ELEMENTS, leadElement) ? leadElement : "Neutral";
      const preview = create("div", "adventure-setup-preview");
      const advancement = dungeon ? null : create("div", "adventure-setup-xp");
      function refreshPortrait() {
        const profile = availableProfiles.find((entry) => entry.id === leadId) || availableProfiles[0];
        preview.replaceChildren();
        if (!profile) return;
        preview.append(drawSprite(profile));
        preview.style.setProperty("--adventure-element", ELEMENTS[leadElement] || ELEMENTS.Neutral);
        advancement?.replaceChildren(makeExperience(profile.name, getProgress(profile), true));
      }
      profilePicker.addEventListener("change", () => {
        leadId = profilePicker.value;
        const element = availableProfiles.find((profile) => profile.id === leadId)?.arcadeElement;
        leadElement = Object.hasOwn(ELEMENTS, element) ? element : "Neutral";
        affinity.value = leadElement;
        refreshPortrait();
      });
      affinity.addEventListener("change", () => {
        leadElement = affinity.value;
        refreshPortrait();
      });
      refreshPortrait();
      profileField.append(profilePicker);
      affinityField.append(affinity);
      deck.append(profileField, affinityField);
      menu.append(introduction, deck);
      if (advancement) menu.append(advancement);
      menu.append(button(dungeon ? "Enter the dungeon" : "Start challenge", startRun, {
        id: "start", main: true, disabled: !availableProfiles.length, key: true
      }));
      stage.append(preview, menu);
      scene.append(stage);
    }

    function renderDoors() {
      const biome = currentBiome();
      const floorTitle = create("h3", "", biome.name);
      const subtitle = create("p", "adventure-description", biome.description);
      const path = create("div", "adventure-map");
      path.setAttribute("aria-label", "Room progress");
      for (let room = 1; room <= ROOMS_PER_FLOOR; room += 1) {
        const waypoint = create("span", "adventure-waypoint", room === ROOMS_PER_FLOOR ? "♜" : String(room));
        if (room < state.room) waypoint.classList.add("is-visited");
        if (room === state.room) {
          waypoint.classList.add("is-current");
          waypoint.setAttribute("aria-current", "step");
        }
        waypoint.title = room === ROOMS_PER_FLOOR ? "Guardian room" : "Room " + room;
        path.append(waypoint);
      }
      const stage = illustratedStage("adventure-door-stage", "gate");
      const caption = create("div", "adventure-door-caption");
      caption.append(floorTitle, subtitle, path);
      stage.append(caption);
      scene.append(stage);
      const doors = create("div", "adventure-doors");
      state.choices.forEach((choice) => {
        const [symbol, title, clue] = choice.description;
        const door = button("", () => chooseDoor(choice), { id: "door-" + choice.type, key: true });
        door.classList.add("adventure-door");
        door.dataset.door = choice.type;
        const icon = create("span", "adventure-door-icon", symbol);
        icon.setAttribute("aria-hidden", "true");
        door.append(icon, create("strong", "", title), create("span", "adventure-door-clue", clue));
        doors.append(door);
      });
      stage.append(doors);
    }

    function renderBattle() {
      const participant = currentAlly();
      const foe = state.encounter;
      const key = "battle-" + participant.profile.id + "-" + foe.profile.id + "-" + (artStates.get(foe.profile)?.status || "ready");
      if (sceneKey !== key) {
        sceneKey = key;
        const board = illustratedStage("adventure-arena battle-arena", "duel");
        const left = fighter(participant.profile, "ally");
        const right = fighter(foe.profile, "foe");
        const divider = create("div", "adventure-versus", "VS");
        divider.setAttribute("aria-hidden", "true");
        board.append(left.card, divider, right.card);
        const intent = create("p", "adventure-intent");
        scene.replaceChildren(board, intent);
        battleNodes = { ally: left, foe: right, intent };
      }
      updateFighter(battleNodes.ally, participant);
      updateFighter(battleNodes.foe, foe);
      const intentName = {
        attack: "prepares a quick strike", burst: "is about to release a burst", guard: "prepares to guard", charge: "is gathering energy"
      }[foe.intent];
      battleNodes.intent.textContent = foe.hp > 0 ? foe.profile.name + " " + intentName + "." : foe.profile.name + " yields.";
      battleNodes.intent.classList.toggle("is-burst", foe.intent === "burst" && foe.hp > 0);
      actions.append(
        button("Strike", () => act("strike"), { id: "strike", main: true, disabled: state.locked || state.forcedSwap, key: true, title: "Deal damage and gain 14 energy" }),
        button("Guard", () => act("guard"), { id: "guard", disabled: state.locked || state.forcedSwap, key: true, title: "Reduce damage this turn and gain 22 energy" }),
        button("Burst · 42 EN", () => act("burst"), { id: "burst", disabled: state.locked || state.forcedSwap || participant.energy < 42, key: true, title: "A stronger attack that spends 42 energy" }),
        button("Snack · " + state.snacks, () => act("snack"), { id: "snack", disabled: state.locked || state.forcedSwap || !state.snacks || participant.hp >= participant.maxHp, key: true, title: "Restore up to 32 health and spend a turn" })
      );
      if (!dungeon) {
        const escape = button("Flee · " + escapeChance() + "%", flee, {
          id: "flee", disabled: state.locked || state.forcedSwap, key: true,
          title: "Attempt to leave the ladder. If blocked, your rival takes its turn."
        });
        escape.classList.add("adventure-flee");
        actions.append(escape);
      }
      creatureArtStatus(foe.profile, actions);
    }

    function renderRecruit() {
      const creature = state.recruit;
      const card = create("div", "adventure-recruit");
      card.style.setProperty("--adventure-element", ELEMENTS[creature.arcadeElement]);
      const stage = illustratedStage("adventure-recruit-stage");
      const portrait = create("div", "adventure-recruit-portrait");
      const name = create("h3", "", creature.name);
      const design = create("span", "adventure-element", creature.vibe);
      const copy = create("div", "adventure-recruit-copy");
      const prompt = create("details", "adventure-creature-prompt");
      prompt.append(create("summary", "", "Creature description"), create("p", "", creature.prompt));
      copy.append(design, name, prompt);
      creatureArtStatus(creature, copy);
      portrait.append(creaturePortrait(creature));
      stage.append(portrait, copy);
      card.append(stage);
      scene.append(card);
      const recruited = state.party.some((ally) => ally.profile.id === creature.id);
      const full = state.party.length >= PARTY_SIZE;
      const recruit = full && !recruited
        ? button(state.choosingSwap ? "Cancel party swap" : "Swap a party member", () => {
          state.choosingSwap = !state.choosingSwap;
          render();
        }, { id: "party-swap", disabled: !creature.pixels })
        : button(recruited ? "In your party" : "Recruit to party", () => recruitCompanion(creature), {
          id: "recruit", disabled: recruited || !creature.pixels, main: !recruited
        });
      actions.append(
        recruit,
        saveButton(creature),
        button(continueLabel(), continueRun, { id: "continue", key: true })
      );
      if (state.choosingSwap) {
        const swap = create("div", "adventure-party-swap");
        state.party.forEach((ally, index) => swap.append(button("Replace " + ally.profile.name, () => recruitCompanion(creature, index), {
          id: "replace-" + index, title: "Replace this companion for the current run"
        })));
        actions.append(swap);
      }
    }

    function continueLabel() {
      if (dungeon) {
        if (state.room === ROOMS_PER_FLOOR) return state.floor >= FLOOR_COUNT ? "Leave dungeon" : "Descend to next floor";
        return "Next room";
      }
      return state.round >= SKIRMISH_COUNT ? "Finish run" : "Next challenger";
    }

    function renderOutcome() {
      const won = state.phase === "victory";
      const escaped = state.phase === "escaped";
      const title = create("h3", "", won ? (dungeon ? "Dungeon cleared" : "Ladder cleared") : escaped ? "Escaped the ladder" : "Run complete");
      const recruits = state.party.length - 1;
      const summary = create("p", "adventure-description", state.wins + " win" + (state.wins === 1 ? "" : "s")
        + " · " + recruits + " recruit" + (recruits === 1 ? "" : "s")
        + (dungeon ? " · " + state.trail.length + " rooms visited" : " · " + state.xpEarned + " XP earned"));
      const emblem = create("div", "adventure-outcome-symbol", won ? "✦" : "◇");
      emblem.setAttribute("aria-hidden", "true");
      const stage = illustratedStage("adventure-result-stage", "gate");
      const result = create("div", "adventure-result-copy");
      result.append(emblem, title, summary);
      stage.append(result);
      scene.append(stage);
      actions.append(button("New run", () => {
        state = null;
        note = "Choose the companion who will lead.";
        render();
      }, { id: "new", main: true, key: true }));
    }

    function renderParty() {
      party.replaceChildren();
      party.hidden = !state;
      if (!state) return;
      const title = create("h3", "", "Party");
      const partyCount = create("span", "adventure-description", state.party.length + "/" + PARTY_SIZE + " · " + state.snacks + (state.snacks === 1 ? " snack" : " snacks"));
      const heading = create("div", "adventure-party-heading");
      heading.append(title, partyCount);
      const roster = create("div", "adventure-roster");
      state.party.forEach((ally, index) => {
        const tile = create("div", "adventure-roster-tile");
        const active = index === state.lead;
        const pick = button("", () => selectAlly(index), {
          id: "ally-" + index, disabled: state.locked || active || !ally.hp || ["victory", "defeat", "escaped"].includes(state.phase),
          title: state.phase === "combat" && !state.forcedSwap ? "Switching normally spends a turn" : "Choose the party leader"
        });
        pick.classList.add("adventure-roster-choice");
        const level = dungeon ? "" : ", level " + ally.level;
        pick.setAttribute("aria-label", active ? ally.profile.name + level + ", current leader" : "Switch to " + ally.profile.name + level + ", " + ally.hp + " health");
        const detail = create("span", "adventure-roster-detail");
        detail.append(create("strong", "", ally.profile.name),
          create("small", "", (dungeon ? (active ? "Lead · " : "") : "Lv. " + ally.level + " · ") + ally.hp + " HP"));
        pick.append(drawSprite(ally.profile), detail);
        tile.append(pick);
        if (!savedIds.has(ally.profile.id) && state.recruit?.id !== ally.profile.id) tile.append(saveButton(ally.profile));
        roster.append(tile);
      });
      party.append(heading, roster);
    }

    function captureFocus() {
      return app.contains(document.activeElement) ? document.activeElement.dataset.action || "" : "";
    }

    function restoreFocus(id) {
      if (!id || (app.contains(document.activeElement) && document.activeElement !== app)) return;
      const candidate = [...app.querySelectorAll("button:not(:disabled)")].find((item) => item.dataset.action === id);
      (candidate || app).focus({ preventScroll: true });
    }

    function render() {
      if (destroyed) return;
      const focus = captureFocus();
      const phase = state?.phase || "setup";
      const previousPhase = app.dataset.phase;
      app.dataset.phase = phase;
      if (phase !== "combat") {
        sceneKey = "";
        battleNodes = null;
        scene.replaceChildren();
      }
      scene.dataset.phase = phase;
      scene.dataset.biome = state && dungeon ? currentBiome().id : "";
      indicator.textContent = !state ? (dungeon ? FLOOR_COUNT + " floors" : SKIRMISH_COUNT + " rivals") : dungeon
        ? "Floor " + state.floor + "/" + FLOOR_COUNT + " · " + state.room + "/" + ROOMS_PER_FLOOR
        : "Match " + state.round + "/" + SKIRMISH_COUNT;
      if (feedback.textContent !== note) feedback.textContent = note;
      actions.replaceChildren();
      hotkeys = [];
      if (phase === "setup") renderSetup();
      else if (phase === "doors") renderDoors();
      else if (phase === "combat") renderBattle();
      else if (phase === "recruit") renderRecruit();
      else if (phase === "reward") {
        const stage = illustratedStage("adventure-door-stage", "gate");
        const caption = create("div", "adventure-door-caption");
        caption.append(create("h3", "", currentBiome().name), create("p", "adventure-description", "Gather the party before going deeper."));
        stage.append(caption);
        scene.append(stage);
        actions.append(button(continueLabel(), continueRun, { id: "continue", main: true, key: true }));
      } else renderOutcome();
      renderParty();
      journal.hidden = !state?.log.length;
      history.replaceChildren(...(state?.log || []).map((event) => create("li", "", event)));
      restoreFocus(focus);
      if (previousPhase && previousPhase !== phase) app.closest("main")?.scrollTo({ top: 0, behavior: "instant" });
    }

    function onKeydown(event) {
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.repeat) return;
      if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return;
      const key = Number(event.key);
      if (!Number.isInteger(key) || key < 1 || key > hotkeys.length) return;
      event.preventDefault();
      hotkeys[key - 1].click();
    }

    app.addEventListener("keydown", onKeydown);
    render();
    const cleanup = () => {
      destroyed = true;
      stopCreatureArt();
      window.clearTimeout(timer);
      app.removeEventListener("keydown", onKeydown);
      app.remove();
    };
    cleanup.refreshProgress = () => {
      if (destroyed || dungeon) return;
      state?.party.forEach((ally) => updateAllyProgress(ally, getProgress(ally.profile)));
      render();
    };
    return cleanup;
  }

  window.PXAdventure = { mount };
})();
