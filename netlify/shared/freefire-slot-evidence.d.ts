export interface LobbySlotPlayerEvidence {
  name?: unknown;
  lobbyPlayerKey?: unknown;
  lobbySlot?: unknown;
  lobbyRosterMatched?: boolean;
}

export interface LobbyPlayerMatch {
  playerKey: string;
  slot: number | null;
  matched: boolean;
  ambiguous: boolean;
  matchType: "exact" | "partial" | "ambiguous" | "unmatched";
}

export interface LobbyRosterEvidence {
  slotsByPlayer: Map<string, number>;
  ambiguousPlayers: Set<string>;
  hasRoster: boolean;
}

export interface CurrentLobbyPlayerEvidence {
  lobbyPlayerKey?: unknown;
  name?: unknown;
  slots: Set<number>;
  reads: Set<number>;
  ambiguous: boolean;
}

export interface CurrentLobbySlotAssessment {
  observedSlots: Set<number>;
  corroboratedPlayers: Map<string, number>;
  corroboratedBySlot: Map<number, Set<string>>;
  supportedSlots: Set<number>;
  hasAmbiguousPlayer: boolean;
  hasInsufficientEvidence: boolean;
  slot: number | null;
}

export function getLobbyPlayerEvidenceKey(
  player: LobbySlotPlayerEvidence | CurrentLobbyPlayerEvidence,
  normalizePlayerName: (value: string) => string,
): string;

export function normalizeLobbyRosterEvidence(
  value: unknown,
  officialTeams: readonly { slot: number }[],
  normalizePlayerName: (value: string) => string,
): LobbyRosterEvidence;

export function matchLobbyPlayerName(
  name: unknown,
  lobbyRoster: LobbyRosterEvidence,
  normalizePlayerName: (value: string) => string,
): LobbyPlayerMatch;

export function countDistinctLobbyPlayersBySlot(
  players: readonly LobbySlotPlayerEvidence[],
  normalizePlayerName: (value: string) => string,
): Map<number, Set<string>>;

export function evaluateCurrentLobbySlotEvidence(
  players: readonly LobbySlotPlayerEvidence[],
  evidenceByPlayer: Map<string, CurrentLobbyPlayerEvidence>,
  normalizePlayerName: (value: string) => string,
): CurrentLobbySlotAssessment;
