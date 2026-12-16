(() => {
  "use strict";

  const storageKey = "pxbuddy.battler.progress.v1";
  const levelCap = 100;
  const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
  const xpForLevel = (level) => (level - 1) * (80 + 24 * (level - 2));
  const maxXp = xpForLevel(levelCap);

  function safeCounter(value, maximum) {
    return Number.isFinite(value) ? clamp(Math.floor(value), 0, maximum) : 0;
  }

  function describe(record, owned) {
    const xp = safeCounter(record?.xp, maxXp);
    const wins = safeCounter(record?.wins, Number.MAX_SAFE_INTEGER);
    let level = 1;
    while (level < levelCap && xp >= xpForLevel(level + 1)) level += 1;
    const floor = xpForLevel(level);
    return {
      owned, level, xp, wins,
      xpIntoLevel: xp - floor,
      xpToNextLevel: level === levelCap ? 0 : xpForLevel(level + 1) - floor
    };
  }

  function create(storage, isOwned) {
    const records = new Map();
    try {
      const saved = JSON.parse(storage.getItem(storageKey) || "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) {
        for (const [id, record] of Object.entries(saved)) {
          if (!record || typeof record !== "object") continue;
          records.set(id, {
            xp: safeCounter(record.xp, maxXp),
            wins: safeCounter(record.wins, Number.MAX_SAFE_INTEGER)
          });
        }
      }
    } catch (_error) {
      // Existing companions without a record already start at level one.
    }

    function getProgress(profileId) {
      const owned = Boolean(isOwned(profileId));
      return describe(owned ? records.get(profileId) : null, owned);
    }

    function awardVictory(profileId, opponentLevel) {
      const before = getProgress(profileId);
      if (!before.owned) return null;
      const rivalLevel = clamp(Number.isFinite(opponentLevel) ? Math.round(opponentLevel) : before.level, 1, levelCap);
      const advantage = clamp(rivalLevel - before.level, -8, 8);
      const reward = Math.max(12, 36 + Math.min(84, rivalLevel * 6) + advantage * 4);
      const record = { xp: Math.min(maxXp, before.xp + reward), wins: Math.min(Number.MAX_SAFE_INTEGER, before.wins + 1) };
      const next = new Map(records);
      next.set(profileId, record);
      try { storage.setItem(storageKey, JSON.stringify(Object.fromEntries(next))); }
      catch (_error) { return null; }
      records.set(profileId, record);
      const after = describe(record, true);
      return { before, after, xpGained: after.xp - before.xp };
    }

    return { getProgress, awardVictory };
  }

  window.PXBuddyProgression = { create };
})();
