const MIN_PARTIAL_NICK_LENGTH = 5;

function getLobbyPlayerEvidenceKey(player, normalizePlayerName) {
  return normalizePlayerName(String(player?.lobbyPlayerKey || player?.name || ""));
}

function normalizeLobbyRosterEvidence(value, officialTeams, normalizePlayerName) {
  const officialSlots = new Set(
    (Array.isArray(officialTeams) ? officialTeams : [])
      .map((team) => Number(team?.slot))
      .filter((slot) => Number.isInteger(slot) && slot >= 1 && slot <= 12),
  );
  const entries = (Array.isArray(value) ? value : []).slice(0, 12).flatMap((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const slot = Number(entry.slot);
    const players = (Array.isArray(entry.players) ? entry.players : []).slice(0, 8)
      .flatMap((rawPlayer) => {
        const name = typeof rawPlayer === "string"
          ? rawPlayer.trim().slice(0, 80)
          : rawPlayer && typeof rawPlayer === "object" && !Array.isArray(rawPlayer)
            && typeof rawPlayer.name === "string"
            ? rawPlayer.name.trim().slice(0, 80)
            : "";
        const key = normalizePlayerName(name);
        return key ? [{ name, key }] : [];
      });
    return [{
      slot,
      players,
      panelColumn: String(entry.panelColumn || "").trim().toLowerCase(),
    }];
  });

  const slotCounts = new Map();
  for (const entry of entries) {
    if (officialSlots.has(entry.slot)) {
      slotCounts.set(entry.slot, (slotCounts.get(entry.slot) || 0) + 1);
    }
  }

  const slotsByPlayer = new Map();
  const ambiguousPlayers = new Set();
  const blockedPlayers = new Set();
  for (const entry of entries) {
    const expectedColumn = entry.slot % 2 === 1 ? "left" : "right";
    if (
      !officialSlots.has(entry.slot) ||
      entry.panelColumn !== expectedColumn ||
      slotCounts.get(entry.slot) !== 1
    ) {
      entry.players.forEach((player) => blockedPlayers.add(player.key));
      continue;
    }
    for (const player of entry.players) {
      if (blockedPlayers.has(player.key) || ambiguousPlayers.has(player.key)) continue;
      const previousSlot = slotsByPlayer.get(player.key);
      if (previousSlot !== undefined && previousSlot !== entry.slot) {
        slotsByPlayer.delete(player.key);
        ambiguousPlayers.add(player.key);
      } else {
        slotsByPlayer.set(player.key, entry.slot);
      }
    }
  }
  for (const key of blockedPlayers) {
    slotsByPlayer.delete(key);
    ambiguousPlayers.add(key);
  }
  return {
    slotsByPlayer,
    ambiguousPlayers,
    hasRoster: slotsByPlayer.size > 0 || ambiguousPlayers.size > 0,
  };
}

function matchLobbyPlayerName(name, lobbyRoster, normalizePlayerName) {
  const key = normalizePlayerName(String(name || ""));
  const slotsByPlayer = lobbyRoster?.slotsByPlayer;
  const ambiguousPlayers = lobbyRoster?.ambiguousPlayers;
  if (!key || !(slotsByPlayer instanceof Map) || !(ambiguousPlayers instanceof Set)) {
    return { playerKey: key, slot: null, matched: false, ambiguous: false, matchType: "unmatched" };
  }
  if (ambiguousPlayers.has(key)) {
    return { playerKey: key, slot: null, matched: false, ambiguous: true, matchType: "ambiguous" };
  }
  const exactSlot = slotsByPlayer.get(key);
  if (key.length < MIN_PARTIAL_NICK_LENGTH) {
    return exactSlot === undefined
      ? { playerKey: key, slot: null, matched: false, ambiguous: false, matchType: "unmatched" }
      : { playerKey: key, slot: exactSlot, matched: true, ambiguous: false, matchType: "exact" };
  }
  const candidates = new Set();
  for (const candidate of [...slotsByPlayer.keys(), ...ambiguousPlayers]) {
    if (candidate.includes(key)) candidates.add(candidate);
  }
  if (candidates.size !== 1) {
    return {
      playerKey: key,
      slot: null,
      matched: false,
      ambiguous: candidates.size > 0,
      matchType: candidates.size > 0 ? "ambiguous" : "unmatched",
    };
  }
  const [candidate] = candidates;
  if (ambiguousPlayers.has(candidate)) {
    return { playerKey: key, slot: null, matched: false, ambiguous: true, matchType: "ambiguous" };
  }
  const slot = slotsByPlayer.get(candidate);
  return Number.isInteger(slot) && slot >= 1 && slot <= 12
    ? { playerKey: candidate, slot, matched: true, ambiguous: false, matchType: candidate === key ? "exact" : "partial" }
    : { playerKey: key, slot: null, matched: false, ambiguous: true, matchType: "ambiguous" };
}

function countDistinctLobbyPlayersBySlot(players, normalizePlayerName) {
  const playersBySlot = new Map();
  for (const player of Array.isArray(players) ? players : []) {
    if (!player?.lobbyRosterMatched) continue;
    const slot = Number(player.lobbySlot);
    const key = getLobbyPlayerEvidenceKey(player, normalizePlayerName);
    if (!key || !Number.isInteger(slot) || slot < 1 || slot > 12) continue;
    const names = playersBySlot.get(slot) || new Set();
    names.add(key);
    playersBySlot.set(slot, names);
  }
  return playersBySlot;
}

function evaluateCurrentLobbySlotEvidence(players, evidenceByPlayer, normalizePlayerName) {
  const observedSlots = new Set();
  const corroboratedPlayers = new Map();
  const corroboratedBySlot = new Map();
  let hasAmbiguousPlayer = false;
  let hasInsufficientEvidence = false;
  for (const player of Array.isArray(players) ? players : []) {
    const key = getLobbyPlayerEvidenceKey(player, normalizePlayerName);
    const evidence = evidenceByPlayer.get(key);
    if (!key || !evidence) continue;
    for (const rawSlot of evidence.slots || []) {
      const slot = Number(rawSlot);
      if (Number.isInteger(slot) && slot >= 1 && slot <= 12) observedSlots.add(slot);
    }
    if (evidence.ambiguous || evidence.slots.size > 1) {
      hasAmbiguousPlayer = true;
      continue;
    }
    if (evidence.slots.size !== 1) continue;
    if (!evidence.reads || evidence.reads.size < 2) {
      hasInsufficientEvidence = true;
      continue;
    }
    const [slot] = evidence.slots;
    corroboratedPlayers.set(key, slot);
    const names = corroboratedBySlot.get(slot) || new Set();
    names.add(key);
    corroboratedBySlot.set(slot, names);
  }
  const supportedSlots = new Set(corroboratedBySlot.keys());
  const confirmedPlayerCount = [...corroboratedBySlot.values()]
    .reduce((total, names) => total + names.size, 0);
  const slot = observedSlots.size === 1 &&
    supportedSlots.size === 1 &&
    confirmedPlayerCount >= 2 &&
    !hasAmbiguousPlayer
    ? [...supportedSlots][0]
    : null;
  return {
    observedSlots,
    corroboratedPlayers,
    corroboratedBySlot,
    supportedSlots,
    hasAmbiguousPlayer,
    hasInsufficientEvidence,
    slot,
  };
}

exports.getLobbyPlayerEvidenceKey = getLobbyPlayerEvidenceKey;
exports.normalizeLobbyRosterEvidence = normalizeLobbyRosterEvidence;
exports.matchLobbyPlayerName = matchLobbyPlayerName;
exports.countDistinctLobbyPlayersBySlot = countDistinctLobbyPlayersBySlot;
exports.evaluateCurrentLobbySlotEvidence = evaluateCurrentLobbySlotEvidence;
