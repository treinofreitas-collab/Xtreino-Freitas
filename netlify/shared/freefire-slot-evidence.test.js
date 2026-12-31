const assert = require("node:assert/strict");
const test = require("node:test");
const {
  countDistinctLobbyPlayersBySlot,
  evaluateCurrentLobbySlotEvidence,
  matchLobbyPlayerName,
  normalizeLobbyRosterEvidence,
} = require("./freefire-slot-evidence");

function normalizeName(value) {
  return String(value || "")
    .normalize("NFKC")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function evidence(slot, ambiguous = false) {
  return { slots: new Set(Array.isArray(slot) ? slot : [slot]), ambiguous };
}

test("um nick único do lobby confirma o slot sem exigir outra leitura", () => {
  const players = [{ name: "Alpha", lobbyPlayerKey: "alpha" }];
  const assessment = evaluateCurrentLobbySlotEvidence(
    players,
    new Map([["alpha", evidence(12)]]),
    normalizeName,
  );
  assert.equal(assessment.slot, 12);
});

test("associa ao nome completo um trecho de cinco caracteres do nick cortado", () => {
  const roster = normalizeLobbyRosterEvidence([
    { slot: 11, panelColumn: "left", players: ["MATARAZZI A"] },
    { slot: 12, panelColumn: "right", players: ["VGTRIPPLO⁴⁴⁴"] },
  ], [{ slot: 11 }, { slot: 12 }], normalizeName);
  assert.equal(matchLobbyPlayerName("TRIPPLO⁴", roster, normalizeName).slot, 12);
  assert.equal(matchLobbyPlayerName("AZZIA", roster, normalizeName).slot, 11);
  assert.equal(matchLobbyPlayerName("TRIP", roster, normalizeName).matched, false);
});

test("recusa trechos que podem corresponder a mais de um nick", () => {
  const roster = {
    slotsByPlayer: new Map([["vgtripplo444", 12], ["trippnova", 11]]),
    ambiguousPlayers: new Set(),
    hasRoster: true,
  };
  const match = matchLobbyPlayerName("TRIPP", roster, normalizeName);
  assert.equal(match.matched, false);
  assert.equal(match.ambiguous, true);
});

test("não prefere o nick exato se ele também puder ser trecho de outro jogador", () => {
  const roster = {
    slotsByPlayer: new Map([["tripplo", 11], ["vgtripplo444", 12]]),
    ambiguousPlayers: new Set(),
    hasRoster: true,
  };
  const match = matchLobbyPlayerName("TRIPPLO", roster, normalizeName);
  assert.equal(match.matched, false);
  assert.equal(match.ambiguous, true);
});

test("só aceita coluna esquerda em slots ímpares e direita em pares", () => {
  const roster = normalizeLobbyRosterEvidence([
    { slot: 11, panelColumn: "left", players: ["Alpha"] },
    { slot: 12, panelColumn: "left", players: ["Bravo"] },
  ], [{ slot: 11 }, { slot: 12 }], normalizeName);
  assert.equal(roster.slotsByPlayer.get("alpha"), 11);
  assert.equal(roster.slotsByPlayer.has("bravo"), false);
  assert.equal(roster.ambiguousPlayers.has("bravo"), true);
});

test("slot duplicado invalida os jogadores dos grupos repetidos", () => {
  const roster = normalizeLobbyRosterEvidence([
    { slot: 11, panelColumn: "left", players: ["Alpha"] },
    { slot: 11, panelColumn: "left", players: ["Bravo"] },
  ], [{ slot: 11 }], normalizeName);
  assert.equal(roster.slotsByPlayer.size, 0);
  assert.equal(roster.ambiguousPlayers.size, 2);
});

test("nicks reconhecidos em slots diferentes bloqueiam a associação da linha", () => {
  const assessment = evaluateCurrentLobbySlotEvidence(
    [{ name: "Alpha" }, { name: "Bravo" }],
    new Map([["alpha", evidence(11)], ["bravo", evidence(12)]]),
    normalizeName,
  );
  assert.equal(assessment.slot, null);
});

test("duas grafias da mesma pessoa contam como um nick", () => {
  const counts = countDistinctLobbyPlayersBySlot([
    { name: "TRIPPLO", lobbyPlayerKey: "vgtripplo444", lobbySlot: 12, lobbyRosterMatched: true },
    { name: "VG TRIPPLO 444", lobbyPlayerKey: "vgtripplo444", lobbySlot: 12, lobbyRosterMatched: true },
  ], normalizeName);
  assert.equal(counts.get(12).size, 1);
});
