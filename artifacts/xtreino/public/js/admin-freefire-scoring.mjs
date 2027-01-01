import { createMatchResultView } from './admin-freefire-matchresult-view.mjs?v=matchresult-obs-multi-target-22';
import {
  MATCHRESULT_EVENT_TYPES,
  MAX_MATCHRESULT_FILE_BYTES,
  calculateMatchResultStandings,
  getMatchResultSetIssues,
  mapMatchResultTeamsToRoster,
  parseMatchResultRoster,
  parseMatchResultLog,
  matchResultTeamKey,
  resolveMatchResultTeam,
} from './freefire-matchresult.mjs?v=xtreino-sales-elite-clean-push-1';
import {
  SPEC_LOGO_HOURS,
  loadModoLigaSpecLogoCatalog,
  specLogoCodeForLetter,
} from './admin-spec-logos.mjs?v=modo-liga-spec-01-02-2';
import {
  accountRankingTeamId,
  aggregateGeneralRankingImport,
  generalRankingTeamKey,
  MIN_GENERAL_RANKING_SEED_ROWS,
  parseGeneralRankingImport,
  preferredGeneralRankingTeamId,
  resolveMatchResultRankingTeamId,
} from './freefire-general-ranking.mjs?v=ranking-team-identity-3';
import {
  getGeneralRankingSession,
  getGeneralRankingSessions,
  getGeneralRankingMeta,
  getGeneralRankingTeamsByNames,
  importGeneralRankingSeed,
  syncGeneralRankingLogoToTeam,
  upsertGeneralRankingSession,
} from './freefire-general-ranking-store.mjs?v=ranking-identity-picker-2';
import {
  aggregateMatchResultMvpPlayers,
  renderMatchResultLiveTable,
  renderMatchResultMvp,
  renderMatchResultPostDropPair,
} from './freefire-matchresult-art-exports.mjs?v=freitas-matchresult-art-exports-28';
import {
  MATCHRESULT_OBS_TARGETS,
  getSavedMatchResultObsFileHandle,
  isMatchResultObsFilePickerBlockedByFrame,
  isMatchResultObsFilePickerFrameError,
  requestMatchResultObsFileWritePermission,
  selectMatchResultObsFile,
  supportsMatchResultObsFileAccess,
  writeMatchResultObsFile,
} from './matchresult-obs-file.mjs?v=matchresult-obs-multi-target-6';

const EVENTS = [
  ['TREINO FREITAS', 'treino'],
  ['INTENSIVO FREITAS', 'intensivo'],
  ['CAMP FREITAS', 'camp'],
  ['SEMANAL FREITAS', 'semanal'],
];
const RANKING_HISTORY_PAGE_SIZE = 5;
const MATCHRESULT_OBS_TARGET_KEYS = Object.values(MATCHRESULT_OBS_TARGETS);
const MATCHRESULT_OBS_TARGET_LABELS = Object.freeze({
  [MATCHRESULT_OBS_TARGETS.liveTable]: 'Tabela Geral formato live',
  [MATCHRESULT_OBS_TARGETS.mvp]: 'MVP',
  [MATCHRESULT_OBS_TARGETS.postDrop1P1]: 'Pós-queda 1 P1',
  [MATCHRESULT_OBS_TARGETS.postDrop1P2]: 'Pós-queda 1 P2',
  [MATCHRESULT_OBS_TARGETS.postDrop2P1]: 'Pós-queda 2 P1',
  [MATCHRESULT_OBS_TARGETS.postDrop2P2]: 'Pós-queda 2 P2',
});
const IMAGE_EVENT_TEMPLATES = Object.freeze({
  treino: Object.freeze({
    name: 'TABELA_TREINO_FREITAS.webp',
    assetUrl: new URL('../assets/freefire-image-template-treino.webp', import.meta.url),
    layout: Object.freeze({
      rowTop: 0.444, rowPitch: 0.0378, nameX: 0.295, nameMaxWidth: 0.28,
      winsX: 0.468, killsX: 0.525, pointsX: 0.582,
      nameColor: '#000000', winsColor: '#ffffff', killsColor: '#ffffff', pointsColor: '#ffffff',
    }),
  }),
  intensivo: Object.freeze({
    name: 'TABELA_INTENSIVO_FREITAS.webp',
    assetUrl: new URL('../assets/freefire-image-template-intensivo.webp', import.meta.url),
    layout: Object.freeze({
      rowTop: 0.445, rowPitch: 0.03915, nameX: 0.413, nameMaxWidth: 0.40,
      winsX: 0.663, killsX: 0.737, pointsX: 0.810,
      nameColor: '#000000', winsColor: '#ffffff', killsColor: '#ffffff', pointsColor: '#000000',
    }),
  }),
  camp: Object.freeze({
    name: 'TABELA_CAMP_FREITAS.webp',
    assetUrl: new URL('../assets/freefire-image-template-camp.webp', import.meta.url),
    layout: Object.freeze({
      rowTop: 0.424, rowPitch: 0.0388, nameX: 0.413, nameMaxWidth: 0.43,
      winsX: 0.676, killsX: 0.755, pointsX: 0.838,
      nameColor: '#000000', winsColor: '#ffffff', killsColor: '#ffffff', pointsColor: '#ffffff',
    }),
  }),
  semanal: Object.freeze({
    name: 'TABELA_SEMANAL_FREITAS.webp',
    assetUrl: new URL('../assets/freefire-image-template-semanal.webp', import.meta.url),
    layout: Object.freeze({
      rowTop: 0.439, rowPitch: 0.04575, nameX: 0.416, nameMaxWidth: 0.38,
      winsX: 0.664, killsX: 0.748, pointsX: 0.835,
      nameColor: '#000000', winsColor: '#000000', killsColor: '#000000', pointsColor: '#ffffff',
    }),
  }),
});
const PLACE_POINTS = [12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0];
const SUPPORTED_IMAGES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_ANALYSIS_IMAGE_BYTES = 800 * 1024;
const MAX_ANALYSIS_TOTAL_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_ANALYSIS_REQUEST_BYTES = 5_700_000;
const MAX_DROPPED_REMOTE_IMAGE_BYTES = 25 * 1024 * 1024;
const MODO_LIGA_FIRST_ROW_CENTER = 0.4493;
const MODO_LIGA_ROW_PITCH = 0.031;
const MODO_LIGA_TEMPLATE_LAYOUT = Object.freeze({
  logoCenterX: 0.1304,
  logoSize: 0.028,
  teamNameCenterX: 0.2803,
  teamNameMaxWidth: 0.255,
  winsCenterX: 0.4375,
  killsCenterX: 0.4902,
  pointsCenterX: 0.5444,
});
const MODO_LIGA_TOP3_LOGO_POSITIONS = Object.freeze([
  Object.freeze({ centerX: 0.5, centerY: 0.566, size: 0.18 }),
  Object.freeze({ centerX: 0.186, centerY: 0.637, size: 0.18 }),
  Object.freeze({ centerX: 0.813, centerY: 0.637, size: 0.18 }),
]);
const MODO_LIGA_TOP3_TEMPLATE_URL = new URL('../assets/freefire-modo-liga-top3.webp', import.meta.url).href;
const MODO_LIGA_TOP3_PLACEHOLDER_URL = new URL('../assets/freefire-modo-liga-top3-placeholder.png', import.meta.url).href;
const MODO_LIGA_LOGO_TYPE = 'freefire-modo-liga-team-logo';
const MODO_LIGA_LOGO_ASSOCIATION_TYPE = 'freefire-modo-liga-spec-team-logo-association';
const MODO_LIGA_LOGO_COLLECTION = 'championship_config';
const ORGANIZATION_LOGO_URL = new URL('../assets/freefire-organizacao-logo.webp?v=logo-fallback-2', import.meta.url).href;
const MAX_TEAM_LOGO_FILE_BYTES = 5 * 1024 * 1024;
const MODO_LIGA_PURCHASE_SDK_TIMEOUT_MS = 10_000;
const MODO_LIGA_PURCHASE_QUERY_TIMEOUT_MS = 20_000;
let modoLigaLogoCatalog = new Map();
let modoLigaLogoAssociationCatalog = new Map();
let modoLigaLogoLoadPromise = null;
let modoLigaLogoCatalogLoaded = false;

export function withModoLigaPurchaseTimeout(promise, timeoutMs, message) {
  let timeoutId;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs);
    }),
  ]).finally(() => clearTimeout(timeoutId));
}

function purchaseTimestampMs(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (Number.isFinite(Number(value?.seconds))) return Number(value.seconds) * 1000;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value < 100_000_000_000 ? value * 1000 : value;
  const parsed = Date.parse(String(value || ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function registrationLogoTimestampMs(registration) {
  return purchaseTimestampMs(registration?.teamLogoUpdatedAt)
    || purchaseTimestampMs(registration?.logoUpdatedAt)
    || purchaseTimestampMs(registration?.createdAt)
    || purchaseTimestampMs(registration?.updatedAt)
    || purchaseTimestampMs(registration?.paidAt);
}

export function getModoLigaTemplateLayout(imageWidth) {
  return Object.fromEntries(
    Object.entries(MODO_LIGA_TEMPLATE_LAYOUT).map(([key, ratio]) => [key, imageWidth * ratio]),
  );
}

export function getImageEventTemplateInfo(event) {
  const template = IMAGE_EVENT_TEMPLATES[event];
  return template ? { name: template.name, assetUrl: template.assetUrl.href } : null;
}

export function getImageEventTemplateLayout(event, imageWidth, imageHeight) {
  const template = IMAGE_EVENT_TEMPLATES[event];
  if (!template || !Number.isFinite(imageWidth) || imageWidth <= 0 ||
      !Number.isFinite(imageHeight) || imageHeight <= 0) return null;
  const layout = template.layout;
  return {
    rowTop: imageHeight * layout.rowTop,
    rowPitch: imageHeight * layout.rowPitch,
    nameX: imageWidth * layout.nameX,
    nameMaxWidth: imageWidth * layout.nameMaxWidth,
    winsX: imageWidth * layout.winsX,
    killsX: imageWidth * layout.killsX,
    pointsX: imageWidth * layout.pointsX,
    nameColor: layout.nameColor,
    winsColor: layout.winsColor,
    killsColor: layout.killsColor,
    pointsColor: layout.pointsColor,
  };
}

export function getModoLigaTemplateRowCenter(imageHeight, rowIndex) {
  return imageHeight * (MODO_LIGA_FIRST_ROW_CENTER + rowIndex * MODO_LIGA_ROW_PITCH);
}

export function getModoLigaLeaderboardLogoCenterY(imageHeight, rowIndex) {
  return getModoLigaTemplateRowCenter(imageHeight, rowIndex);
}

export function getModoLigaTop3LogoLayout(imageWidth, imageHeight) {
  return MODO_LIGA_TOP3_LOGO_POSITIONS.map(position => ({
    centerX: imageWidth * position.centerX,
    centerY: imageHeight * position.centerY,
    size: imageWidth * position.size,
  }));
}

export function getCenteredContainRect(sourceWidth, sourceHeight, centerX, centerY, maxWidth, maxHeight = maxWidth) {
  const scale = Math.min(maxWidth / sourceWidth, maxHeight / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return {
    x: centerX - width / 2,
    y: centerY - height / 2,
    width,
    height,
  };
}

export function getModoLigaTop3Teams(standings, logoCatalog = modoLigaLogoCatalog) {
  return standings.slice(0, 3).map((team, index) => ({
    ...team,
    podiumPosition: index + 1,
    customLogo: team.logoAsset || logoCatalog?.get?.(matchResultTeamKey(team.teamName)) || null,
  }));
}

export function applyMatchResultStandingsLogos(standings, roster, fallbackLogoUrl = ORGANIZATION_LOGO_URL) {
  const teams = Array.isArray(roster) ? roster : [];
  const byName = new Map(teams
    .map(team => [matchResultTeamKey(team?.teamName), team])
    .filter(([key]) => Boolean(key)));
  const bySlot = new Map(teams.map(team => [Number(team?.slot), team]));

  return (Array.isArray(standings) ? standings : []).map(row => {
    const team = byName.get(matchResultTeamKey(row?.teamName)) || bySlot.get(Number(row?.slot));
    return {
      ...row,
      logoUrl: team?.logoUrl || fallbackLogoUrl,
      logoSource: team?.logoSource || 'organization',
      logoAsset: team?.logoAsset || null,
    };
  });
}

export function getModoLigaSpecLogoForSlot(slot, logoCatalog = matchResultState?.specLogoCatalog) {
  const slotNumber = Number(slot);
  if (!Number.isInteger(slotNumber) || slotNumber < 1 || slotNumber > 15) return null;
  const letter = String.fromCharCode(64 + slotNumber);
  const code = specLogoCodeForLetter(letter);
  return code ? logoCatalog?.get?.(code) || null : null;
}

export function buildModoLigaPurchaseLogoCatalog(registrations, roster) {
  const catalog = new Map();
  const eligibleStatuses = new Set(['paid', 'approved', 'confirmed']);
  if (!Array.isArray(registrations) || !Array.isArray(roster) || !roster.length) return catalog;

  for (const registration of registrations) {
    const status = String(registration?.status || '').trim().toLowerCase();
    if (!eligibleStatuses.has(status)) continue;

    const purchasedTeamName = String(
      registration.teamName || registration.team || registration.squadName || '',
    ).trim();
    const logoUrl = String(
      registration.teamLogoUrl || registration.teamLogoThumb || registration.logoUrl || '',
    ).trim();
    if (!purchasedTeamName || !logoUrl) continue;

    const match = resolveMatchResultTeam(purchasedTeamName, roster);
    if (!['exact', 'partial'].includes(match.status) || !match.team?.teamName) continue;

    const key = matchResultTeamKey(match.team.teamName);
    if (!key) continue;
    const timestamp = registrationLogoTimestampMs(registration);
    const hasOriginalLogo = Boolean(registration.teamLogoUrl);
    const current = catalog.get(key);
    if (
      !current ||
      timestamp > current.purchaseTimestamp ||
      (timestamp === current.purchaseTimestamp && hasOriginalLogo && !current.hasOriginalLogo)
    ) {
      catalog.set(key, {
        teamName: match.team.teamName,
        logoUrl,
        storagePath: String(registration.teamLogoStoragePath || ''),
        purchaseTimestamp: timestamp,
        updatedAtMs: timestamp,
        hasOriginalLogo,
      });
    }
  }

  return catalog;
}

export function buildGeneralRankingLogoSyncTeams(registrations, savedLogoSources = []) {
  const teamsByKey = new Map();
  const add = (teamName, logoUrl) => {
    const name = String(teamName || '').trim();
    const key = matchResultTeamKey(name);
    if (!key || !String(logoUrl || '').trim() || teamsByKey.has(key)) return;
    teamsByKey.set(key, { key, teamName: name });
  };
  const eligibleStatuses = new Set(['paid', 'approved', 'confirmed']);
  for (const registration of Array.isArray(registrations) ? registrations : []) {
    if (!eligibleStatuses.has(String(registration?.status || '').trim().toLowerCase())) continue;
    add(
      registration.teamName || registration.team || registration.squadName,
      registration.teamLogoUrl || registration.teamLogoThumb || registration.logoUrl,
    );
  }
  for (const logo of Array.isArray(savedLogoSources) ? savedLogoSources : []) {
    add(logo?.teamName, logo?.logoUrl);
  }
  return [...teamsByKey.values()];
}

export function buildGeneralRankingIdLogoCandidates(registrations, rankingTeams) {
  const existingTeamsById = new Map();
  for (const team of Array.isArray(rankingTeams) ? rankingTeams : []) {
    const rankingTeamId = String(team?.rankingTeamId || team?.teamId || '').trim();
    const key = matchResultTeamKey(team?.teamName);
    if (rankingTeamId && key) existingTeamsById.set(rankingTeamId, { ...team, key, rankingTeamId });
  }
  const candidatesById = new Map();
  const eligibleStatuses = new Set(['paid', 'approved', 'confirmed']);
  for (const registration of Array.isArray(registrations) ? registrations : []) {
    if (!eligibleStatuses.has(String(registration?.status || '').trim().toLowerCase())) continue;
    const registrationName = registration.teamName || registration.team || registration.squadName;
    const registrationKey = matchResultTeamKey(registrationName);
    const rankingTeamId = String(registration.rankingTeamId || registration.teamId || '').trim();
    const team = existingTeamsById.get(rankingTeamId);
    const logoUrl = String(
      registration.teamLogoUrl || registration.teamLogoThumb || registration.logoUrl || '',
    ).trim();
    if (!team || !registrationKey || registrationKey !== team.key || !logoUrl) continue;

    const updatedAtMs = registrationLogoTimestampMs(registration);
    const hasOriginalLogo = Boolean(registration.teamLogoUrl);
    const current = candidatesById.get(rankingTeamId);
    if (
      !current ||
      updatedAtMs > current.updatedAtMs ||
      (updatedAtMs === current.updatedAtMs && hasOriginalLogo && !current.hasOriginalLogo)
    ) {
      candidatesById.set(rankingTeamId, {
        teamName: team.teamName,
        rankingTeamId,
        logoUrl,
        source: 'purchase',
        updatedAtMs,
        hasOriginalLogo,
      });
    }
  }
  return [...candidatesById.values()];
}

export function resolveModoLigaTeamLogo({
  manualLogo = null,
  purchaseLogo = null,
  specLogo = null,
  associationLogo = null,
  preferNewest = false,
} = {}) {
  const candidates = [
    [manualLogo, 'custom'],
    [specLogo, 'spec'],
    [purchaseLogo, 'purchase'],
    [associationLogo, 'association'],
  ].filter(([logo]) => logo?.logoUrl);
  const sourcePriority = { custom: 4, spec: 3, purchase: 2, association: 1 };
  const newestPriority = { custom: 4, purchase: 3, spec: 2, association: 1 };
  candidates.sort(([first, firstSource], [second, secondSource]) => {
    const priority = preferNewest ? newestPriority : sourcePriority;
    const priorityDifference = priority[secondSource] - priority[firstSource];
    const timestampDifference =
      Number(second.updatedAtMs || second.purchaseTimestamp || 0) -
      Number(first.updatedAtMs || first.purchaseTimestamp || 0);
    return preferNewest
      ? timestampDifference || priorityDifference
      : priorityDifference || timestampDifference;
  });
  const [logo, source] = candidates[0] || [];
  return logo ? {
    ...logo,
    source,
    updatedAtMs: Number(logo.updatedAtMs || logo.purchaseTimestamp || 0),
  } : null;
}

export function formatModoLigaRecoveredLogoStatus(roster) {
  const names = [];
  const seen = new Set();
  for (const team of Array.isArray(roster) ? roster : []) {
    if (team?.logoSource !== 'association') continue;
    const name = String(team.teamName || '').trim();
    const key = matchResultTeamKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  if (!names.length) return '';
  const label = names.length === 1
    ? 'Logo recuperada de lista anterior:'
    : 'Logos recuperadas de listas anteriores:';
  return `${label} ${names.join(', ')}.`;
}

export function buildModoLigaLogoAssociationCandidates(roster, {
  manualCatalog = new Map(),
  purchaseCatalog = new Map(),
  specCatalog = new Map(),
  associationCatalog = new Map(),
  eventHour = '',
  specLoadedHour = '',
} = {}) {
  const specReady = Boolean(eventHour) && String(eventHour) === String(specLoadedHour);
  return (Array.isArray(roster) ? roster : []).flatMap(team => {
    const teamName = String(team?.teamName || '').trim();
    const key = matchResultTeamKey(teamName);
    if (!key) return [];
    const logo = resolveModoLigaTeamLogo({
      manualLogo: manualCatalog.get(key),
      purchaseLogo: purchaseCatalog.get(key),
      specLogo: specReady ? getModoLigaSpecLogoForSlot(team.slot, specCatalog) : null,
      associationLogo: associationCatalog.get(key),
    });
    if (!logo || logo.source !== 'spec') return [];
    return [{ teamName, slot: Number(team.slot), logo }];
  });
}

export function getModoLigaPurchaseLookupRoster(parsedRoster) {
  if (!Array.isArray(parsedRoster?.roster)) return [];
  const blockingErrors = (parsedRoster.errors || []).filter(error =>
    !String(error).startsWith('A lista precisa conter exatamente 15') &&
    !String(error).endsWith('informe o nome da equipe.'),
  );
  if (blockingErrors.length) return [];
  return parsedRoster.roster.filter(team => Boolean(String(team?.teamName || '').trim()));
}

function brasiliaDateKey() {
  try {
    if (window.BrasiliaTime?.dateKey) return window.BrasiliaTime.dateKey();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function createSession(event) {
  return {
    event,
    dropsCount: 3,
    teams: Array.from({ length: 12 }, (_, i) => ({ slot: i + 1, teamName: '' })),
    rosterText: '',
    confirmedRosterFingerprint: '',
    rosterImages: [],
    slotImages: [],
    drops: Array.from({ length: 5 }, blankDrop),
    activeDrop: 0,
  };
}
const sessions = new Map(EVENTS.map(([, key]) => [key, createSession(key)]));
const imagePreviewUrls = new Map();
const state = {
  ...createSession('treino'),
  busy: false, error: '', message: '', built: false, template: null, templateName: '',
  imageQualityMode: 'original',
  rankingDate: brasiliaDateKey(),
  rankingHour: '',
  rankingStatus: '',
  rankingImportText: '',
  rankingImportName: '',
  rankingImportPreview: null,
  rankingImportBusy: false,
  rankingImportMessage: '',
  rankingImportMeta: null,
  rankingTableImport: {
    eventType: 'treino-freitas',
    date: brasiliaDateKey(),
    hour: '',
    file: null,
    previewUrl: '',
    firstRead: [],
    rows: [],
    conflicts: [],
    identityOptions: {},
    identityLoading: false,
    identityError: '',
    identityRequestId: 0,
    busy: false,
    reviewed: false,
    message: '',
    rowsVersion: 0,
  },
  rankingHistory: [],
  rankingHistoryLoading: false,
  rankingHistoryError: '',
  rankingHistoryDate: '',
  rankingHistoryHour: '',
  rankingHistoryPage: 0,
};
let imageRankingSaveTimer = null;
let imageRankingSavePromise = null;
let imageRankingSavedSignature = '';
let imageRankingAttemptedSignature = '';
let matchResultRankingSaveTimer = null;
let matchResultRankingSavePromise = null;
let matchResultRankingSavedSignature = '';
let matchResultRankingAttemptedSignature = '';
let rankingTableRenderedVersion = -1;
let rankingHistoryLoadSequence = 0;
function blankMatchResultDrop(index) {
  return { index, fileName: '', parsed: null, reviewed: false };
}
function createMatchResultSession(eventType) {
  return {
    eventType,
    eventHour: '',
    eventDate: brasiliaDateKey(),
    dropCount: 1,
    drops: Array.from({ length: 5 }, (_, index) => blankMatchResultDrop(index)),
    roster: [],
    rosterText: '',
    rosterFileName: '',
    rosterDirty: false,
    rosterError: '',
    logoStatus: '',
    logoAssociationStatus: '',
    logoAssociationSyncTimer: null,
    logoAssociationSyncRequestId: 0,
    logoAssociationSyncBusy: false,
    logoAssociationSyncPending: false,
    logoCatalogLoaded: false,
    logoBusySlots: new Set(),
    specLogoCatalog: new Map(),
    specLogoLoadedHour: '',
    specLogoLoading: false,
    specLogoRequestId: 0,
    specLogoStatus: 'Selecione o horário para carregar as logos SPEC pela letra dos slots.',
    purchaseLogoRows: [],
    purchaseLogoLoaded: false,
    purchaseLogoAttempted: false,
    purchaseLogoBusy: false,
    purchaseLogoStatus: '',
    template: null,
    templateError: '',
  };
}
const matchResultSessions = new Map(
  MATCHRESULT_EVENT_TYPES.map(({ value }) => [value, createMatchResultSession(value)]),
);
let matchResultState = matchResultSessions.get('modo-liga');
let matchResultView = null;
let matchResultObsFileHandles = new Map();
let matchResultObsFileNames = new Map();
let matchResultObsFileMessages = new Map();
let matchResultObsFileStatus = '';
let matchResultObsFileFrameBlocked = false;
let matchResultObsFileBusyTarget = '';
let matchResultObsFileLoaded = false;
let activeScoringMode = 'images';
let bundledMatchResultTemplate = null;
let previewUrl = '';
function blankDrop() {
  return {
    resultImages: [],
    placements: [],
    unmatchedPlayers: [],
    analyzed: false,
    reviewed: false,
    rosterFingerprint: '',
    rosterSnapshot: [],
  };
}
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const allowed = ['ceo', 'socio', 'sócio', 'gerente', 'admin'];
function canOpen() { return allowed.includes(String(window.lastAppliedRole || window.adminRoleLower || '').toLowerCase().trim()); }
function readOnly() { return ['socio', 'sócio'].includes(String(window.lastAppliedRole || window.adminRoleLower || '').toLowerCase().trim()); }
const rankingAdminSections = new Set(['sectionRanking']);
function visible() {
  const sectionId = String(window._activeAdminSection || '');
  return sectionId === 'sectionFreefireScoring' || rankingAdminSections.has(sectionId);
}

function moveRankingPanelsToDedicatedRoots() {
  const panels = [
    ['ffRankingImportPanel', 'rankingGeneralRoot'],
    ['ffRankingPhotoPanel', 'rankingPhotoRoot'],
    ['ffRankingHistoryPanel', 'rankingHistoryRoot'],
  ];
  for (const [panelId, rootId] of panels) {
    const panel = $(panelId);
    const root = $(rootId);
    if (!panel || !root) {
      throw new Error(`Não foi possível separar o painel ${panelId} da área de Ranking.`);
    }
    root.replaceChildren(panel);
  }
}

async function loadMatchResultTemplate() {
  matchResultState.templateError = '';
  try {
    if (matchResultState.eventType === 'modo-liga') {
      if (!bundledMatchResultTemplate) {
        const url = new URL('../assets/freefire-modo-liga.webp', import.meta.url);
        const response = await fetch(url);
        if (!response.ok) throw new Error('Modelo de Modo Liga indisponível.');
        bundledMatchResultTemplate = {
          blob: await response.blob(),
          name: 'TABELA_FREITAS_15_SLOTS.webp',
          bundled: true,
        };
      }
      matchResultState.template = bundledMatchResultTemplate;
      return;
    }

    matchResultState.template = null;
  } catch (error) {
    matchResultState.template = null;
    matchResultState.templateError = error.message || 'Não foi possível carregar o modelo deste evento.';
  }
}

function matchResultDropView(drop) {
  const parsed = drop.parsed;
  const mapping = parsed ? mapMatchResultTeamsToRoster(parsed, matchResultState.roster) : null;
  const errors = [
    ...(parsed?.errors || []),
    ...(mapping?.errors || []),
    ...(mapping?.teams || []).flatMap(team => team.errors || []),
  ];
  return {
    index: drop.index,
    fileName: drop.fileName,
    teams: (mapping?.teams || []).map(team => ({
      teamName: team.teamName,
      sourceTeamName: team.sourceTeamName,
      slotLabel: team.slotLabel,
      matchType: team.matchType,
      rank: team.rank,
      kills: team.kills,
      playerCount: team.playerCount,
    })),
    errors,
    warnings: [...(parsed?.warnings || []), ...(mapping?.warnings || [])],
    ignoredTeams: mapping?.ignored || [],
    reviewed: drop.reviewed,
  };
}

export function calculateMatchResultSingleDropStandings(drop, roster) {
  if (!drop?.parsed || !Array.isArray(roster) || roster.length !== 15 ||
      roster.some(team => !team?.teamName?.trim()) ||
      (Array.isArray(drop.parsed.errors) && drop.parsed.errors.length)) {
    return [];
  }

  const mapped = mapMatchResultTeamsToRoster(drop.parsed, roster);
  if (!mapped.teams.length || mapped.errors.length ||
      mapped.teams.some(team => team.errors?.length)) return [];
  const standings = calculateMatchResultStandings([
    { ...drop, parsed: { ...drop.parsed, teams: mapped.teams } },
  ], 1, roster);
  return standings
    .sort((left, right) => right.points - left.points || left.rank - right.rank)
    .map((team, index) => ({ ...team, rank: index + 1 }));
}

function matchResultViewState() {
  const drops = matchResultState.drops.slice(0, matchResultState.dropCount);
  const mappedDrops = matchResultState.drops.map(drop => {
    if (!drop.parsed) return drop;
    const mapping = mapMatchResultTeamsToRoster(drop.parsed, matchResultState.roster);
    return {
      ...drop,
      parsed: {
        ...drop.parsed,
        teams: mapping.teams,
        errors: [...drop.parsed.errors, ...mapping.errors],
        warnings: [...drop.parsed.warnings, ...mapping.warnings],
      },
    };
  });
  const hasAllRosterNames = matchResultState.roster.length === 15 &&
    matchResultState.roster.every(team => Boolean(team.teamName?.trim()));
  const rosterTextValidation = parseMatchResultRoster(matchResultState.rosterText);
  const rosterDraft = rosterTextValidation.roster;
  const purchaseLookupRoster = getModoLigaPurchaseLookupRoster(rosterTextValidation);
  const canManageLogos = matchResultState.eventType === 'modo-liga' &&
    canOpen() && !readOnly();
  const purchaseLogoCatalog = buildModoLigaPurchaseLogoCatalog(
    matchResultState.purchaseLogoRows,
    rosterDraft,
  );
  const rosterWithLogos = rosterDraft.map(team => {
    const key = matchResultTeamKey(team.teamName);
    const purchasedLogo = purchaseLogoCatalog.get(key);
    const specLogo = matchResultState.specLogoLoadedHour === matchResultState.eventHour
      ? getModoLigaSpecLogoForSlot(team.slot, matchResultState.specLogoCatalog)
      : null;
    const logo = resolveModoLigaTeamLogo({
      manualLogo: modoLigaLogoCatalog.get(key),
      purchaseLogo: purchasedLogo,
      specLogo,
      associationLogo: modoLigaLogoAssociationCatalog.get(key),
    });
    return {
      ...team,
      logoUrl: logo?.logoUrl || ORGANIZATION_LOGO_URL,
      logoSource: logo?.source || 'organization',
      logoAsset: logo || null,
      logoBusy: matchResultState.logoBusySlots.has(Number(team.slot)),
    };
  });
  const rosterIssue = matchResultState.rosterError ||
    (!hasAllRosterNames
      ? rosterTextValidation.lineCount > 15
        ? `A lista tem ${rosterTextValidation.lineCount} linhas. Use exatamente 15 equipes.`
        : 'Preencha os 15 nomes; os slots aparecem automaticamente ao colar a lista.'
      : '');
  const postDropExports = drops.map((drop, index) => {
    const mappedDrop = mappedDrops[index]?.parsed;
    return {
      index,
      available: matchResultState.eventType === 'modo-liga' &&
        !rosterIssue && !matchResultState.rosterDirty &&
        Boolean(drop.parsed) &&
        !(drop.parsed.errors || []).length &&
        Boolean(mappedDrop?.teams?.length) &&
        !mappedDrop?.teams?.some(team => team.errors?.length) &&
        !(mappedDrop?.errors || []).length,
    };
  });
  const issues = rosterIssue || matchResultState.rosterDirty
    ? [rosterIssue || 'Termine de editar a lista para atualizar os slots automaticamente.']
    : getMatchResultSetIssues(mappedDrops, matchResultState.dropCount);
  const standings = calculateMatchResultStandings(
    mappedDrops,
    matchResultState.dropCount,
    matchResultState.roster,
  );
  const standingsWithLogos = applyMatchResultStandingsLogos(
    standings,
    rosterWithLogos,
    ORGANIZATION_LOGO_URL,
  );
  const allReviewed = drops.every(drop => drop.parsed && drop.reviewed);
  const templateAvailable = matchResultState.eventType === 'modo-liga' &&
    Boolean(matchResultState.template?.blob);
  const specLogosReady = matchResultState.eventType !== 'modo-liga' ||
    (Boolean(matchResultState.eventHour) &&
      !matchResultState.specLogoLoading &&
      matchResultState.specLogoLoadedHour === matchResultState.eventHour);
  const canExport = !rosterIssue && !matchResultState.rosterDirty &&
    issues.length === 0 && allReviewed && templateAvailable && specLogosReady && standings.length === 15 &&
    (matchResultState.eventType !== 'modo-liga' || Boolean(matchResultState.eventDate));
  const canExportTop3 = matchResultState.eventType === 'modo-liga' &&
    !rosterIssue && !matchResultState.rosterDirty &&
    issues.length === 0 && allReviewed && specLogosReady && standings.length === 15 &&
    Boolean(matchResultState.eventDate);
  const showFreitasArtworks = matchResultState.eventType === 'modo-liga';
  const canExportFreitasArtworks = showFreitasArtworks &&
    !rosterIssue && !matchResultState.rosterDirty &&
    issues.length === 0 && allReviewed && standings.length === 15;
  const mvpPlayers = aggregateMatchResultMvpPlayers(
    matchResultState.drops,
    matchResultState.dropCount,
    matchResultState.roster,
  );
  const canExportMvpArtwork = canExportFreitasArtworks && mvpPlayers.length >= 3;
  let summary = matchResultState.exportMessage || '';
  if (!summary) {
    if (rosterIssue) summary = rosterIssue;
    else if (matchResultState.eventType === 'modo-liga' && !matchResultState.eventDate) {
      summary = 'Selecione a data do TREINO MODO LIGA para registrar no Ranking Geral.';
    }
    else if (matchResultState.eventType === 'modo-liga' && !matchResultState.eventHour) {
      summary = 'Selecione o horário do Modo Liga para vincular as logos SPEC aos slots corretos.';
    }
    else if (matchResultState.eventType === 'modo-liga' && matchResultState.specLogoLoading) {
      summary = `Carregando logos SPEC de ${matchResultState.eventHour}H…`;
    }
    else if (matchResultState.eventType === 'modo-liga' &&
      matchResultState.specLogoLoadedHour !== matchResultState.eventHour) {
      summary = matchResultState.specLogoStatus || `Não foi possível carregar as logos SPEC de ${matchResultState.eventHour}H.`;
    }
     else if (matchResultState.rosterDirty) summary = 'Termine de editar a lista para atualizar os slots automaticamente.';
    else if (matchResultState.templateError) summary = matchResultState.templateError;
    else if (issues.length) summary = issues[0];
    else if (!allReviewed) summary = 'Revise e confirme cada queda selecionada antes de exportar.';
    else if (matchResultState.eventType !== 'modo-liga') {
      summary = 'A prévia está pronta. A exportação será liberada quando o modelo próprio deste evento for integrado.';
    } else if (!templateAvailable) summary = 'O modelo visual de Modo Liga não carregou.';
    else summary = `${standings.length} equipes calculadas em ${matchResultState.dropCount} ${matchResultState.dropCount === 1 ? 'queda' : 'quedas'}.`;
  }
  const eventLabel = MATCHRESULT_EVENT_TYPES.find(event => event.value === matchResultState.eventType)?.label || 'Evento';
  return {
    eventType: matchResultState.eventType,
    eventLabel,
    eventHour: matchResultState.eventHour,
    eventDate: matchResultState.eventDate,
    eventHours: SPEC_LOGO_HOURS,
    dropCount: matchResultState.dropCount,
    drops: drops.map(matchResultDropView),
    standings: standingsWithLogos,
    rosterText: matchResultState.rosterText,
    rosterFileName: matchResultState.rosterFileName,
    rosterDraft: rosterWithLogos,
    rosterCount: rosterDraft.filter(team => team.teamName?.trim()).length,
    organizationLogoUrl: ORGANIZATION_LOGO_URL,
    rosterDirty: matchResultState.rosterDirty,
    rosterError: matchResultState.rosterError,
    logoStatus: matchResultState.logoStatus,
    logoAssociationStatus: formatModoLigaRecoveredLogoStatus(rosterWithLogos) ||
      matchResultState.logoAssociationStatus,
    specLogoStatus: matchResultState.specLogoStatus,
    purchaseLogoStatus: matchResultState.purchaseLogoStatus,
    purchaseLogoLoaded: matchResultState.purchaseLogoLoaded,
    purchaseLogoBusy: matchResultState.purchaseLogoBusy,
    canImportPurchaseLogos: canOpen() && matchResultState.eventType === 'modo-liga' &&
      !matchResultState.rosterError && purchaseLookupRoster.length > 0,
    canManageLogos,
    showTeamLogos: matchResultState.eventType === 'modo-liga',
    template: {
      name: matchResultState.template?.name || '',
      available: templateAvailable,
      bundled: Boolean(matchResultState.template?.bundled),
    },
    canExport,
    canExportTop3,
    showFreitasArtworks,
    canExportFreitasArtworks,
    obsFileSupported: supportsMatchResultObsFileAccess() && !matchResultObsFileFrameBlocked,
    obsFileBlockedInFrame: isMatchResultObsFilePickerBlockedByFrame() || matchResultObsFileFrameBlocked,
    obsFilesReady: matchResultObsFileLoaded,
    obsFileNames: Object.fromEntries(MATCHRESULT_OBS_TARGET_KEYS.map(key => [
      key,
      matchResultObsFileNames.get(key) || '',
    ])),
    obsFileMessages: Object.fromEntries(MATCHRESULT_OBS_TARGET_KEYS.map(key => [
      key,
      matchResultObsFileMessages.get(key) || '',
    ])),
    obsFileStatus: matchResultObsFileStatus,
    obsFileBusyTarget: matchResultObsFileBusyTarget,
    canExportMvpArtwork,
    postDropExports,
    mvpPlayers,
    artworkSummary: canExportFreitasArtworks
      ? canExportMvpArtwork
        ? 'A tabela live e o MVP usam os logs revisados; cada pós-queda usa somente o log da queda escolhida.'
        : 'Pós-queda libera por queda após a leitura do log. O MVP precisa de 3 jogadores com ID e abates nos logs revisados.'
      : 'Cada pós-queda libera individualmente após a leitura do respectivo log; tabela live e MVP aguardam a revisão das quedas.',
    summary,
  };
}

function updateMatchResultRosterText(text, fileName = '') {
  const rosterText = String(text ?? '');
  const parsed = parseMatchResultRoster(rosterText);
  const nextRoster = parsed.errors.length ? [] : parsed.roster;
  const previousSignature = JSON.stringify(matchResultState.roster.map(team => [
    Number(team.slot),
    String(team.teamName || '').trim(),
  ]));
  const nextSignature = JSON.stringify(nextRoster.map(team => [
    Number(team.slot),
    String(team.teamName || '').trim(),
  ]));
  matchResultState.rosterText = rosterText;
  matchResultState.rosterFileName = fileName;
  matchResultState.roster = nextRoster;
  matchResultState.rosterDirty = parsed.errors.length > 0;
  matchResultState.logoAssociationStatus = '';
  matchResultState.rosterError = parsed.errors
    .filter(error => !error.startsWith('A lista precisa conter exatamente 15') &&
      !error.endsWith('informe o nome da equipe.'))
    .join(' ');
  matchResultState.exportMessage = '';
  if (previousSignature !== nextSignature) {
    matchResultState.drops.forEach(drop => { if (drop.parsed) drop.reviewed = false; });
  }
  render();
  if (
    matchResultState.eventType === 'modo-liga' &&
    !matchResultState.purchaseLogoLoaded &&
    !matchResultState.purchaseLogoAttempted &&
    getModoLigaPurchaseLookupRoster(parsed).length > 0
  ) {
    matchResultState.purchaseLogoAttempted = true;
    loadModoLigaPurchaseLogos();
  }
  scheduleModoLigaLogoAssociationSync(matchResultState);
}

async function loadModoLigaLogoCatalog(force = false) {
  if (modoLigaLogoLoadPromise) return modoLigaLogoLoadPromise;
  const session = matchResultState;
  if (!force && modoLigaLogoCatalogLoaded) {
    session.logoCatalogLoaded = true;
    return;
  }
  if (!window.firebaseDb) {
    session.logoStatus = 'Logos personalizadas indisponíveis; será usada a logo padrão Freitas.';
    return;
  }

  modoLigaLogoLoadPromise = (async () => {
    const { collection, getDocs, query, where } =
      await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const logoCollection = collection(window.firebaseDb, MODO_LIGA_LOGO_COLLECTION);
    const [snapshot, associationSnapshot] = await Promise.all([
      getDocs(query(logoCollection, where('type', '==', MODO_LIGA_LOGO_TYPE))),
      getDocs(query(logoCollection, where('type', '==', MODO_LIGA_LOGO_ASSOCIATION_TYPE))),
    ]);
    const nextCatalog = new Map();
    snapshot.forEach(item => {
      const data = item.data();
      const key = matchResultTeamKey(data.teamName);
      if (key && data.logoUrl) {
        nextCatalog.set(key, {
          teamName: String(data.teamName || ''),
          logoUrl: String(data.logoUrl),
          storagePath: String(data.storagePath || ''),
          source: 'custom',
          updatedAtMs: purchaseTimestampMs(data.updatedAt),
        });
      }
    });
    const nextAssociationCatalog = new Map();
    associationSnapshot.forEach(item => {
      const data = item.data();
      const key = matchResultTeamKey(data.teamName);
      if (key && data.logoUrl && data.associatedFrom === 'spec') {
        nextAssociationCatalog.set(key, {
          teamName: String(data.teamName || ''),
          logoUrl: String(data.logoUrl),
          storagePath: String(data.storagePath || ''),
          source: 'association',
          associatedFrom: String(data.associatedFrom || ''),
          specCode: String(data.specCode || ''),
          specHour: String(data.specHour || ''),
          specLetter: String(data.specLetter || ''),
          updatedAtMs: purchaseTimestampMs(data.updatedAtMs || data.updatedAt),
        });
      }
    });
    modoLigaLogoCatalog = nextCatalog;
    modoLigaLogoAssociationCatalog = nextAssociationCatalog;
    modoLigaLogoCatalogLoaded = true;
    session.logoCatalogLoaded = true;
    session.logoStatus = nextCatalog.size
      ? `${nextCatalog.size} logo(s) personalizada(s) carregada(s); as demais usam a logo Freitas.`
      : 'Times sem logo personalizada usarão a logo Freitas.';
    session.logoAssociationStatus = nextAssociationCatalog.size
      ? `${nextAssociationCatalog.size} associação(ões) de logo guardada(s) disponíveis.`
      : '';
  })().catch(error => {
    modoLigaLogoCatalogLoaded = false;
    session.logoCatalogLoaded = false;
    session.logoStatus = `Não foi possível carregar as logos personalizadas. A logo Freitas será usada como padrão. (${error.message || 'erro de acesso'})`;
  }).finally(() => {
    modoLigaLogoLoadPromise = null;
    scheduleModoLigaLogoAssociationSync(session);
  });
  return modoLigaLogoLoadPromise;
}

function getModoLigaLogoCatalogForRoster(roster = matchResultState.roster) {
  const purchaseCatalog = buildModoLigaPurchaseLogoCatalog(
    matchResultState.purchaseLogoRows,
    roster,
  );
  const catalog = new Map();
  const specReady = matchResultState.eventHour &&
    matchResultState.specLogoLoadedHour === matchResultState.eventHour;
  for (const team of Array.isArray(roster) ? roster : []) {
    const key = matchResultTeamKey(team?.teamName);
    if (!key) continue;
    const logo = resolveModoLigaTeamLogo({
      manualLogo: modoLigaLogoCatalog.get(key),
      purchaseLogo: purchaseCatalog.get(key),
      specLogo: specReady
        ? getModoLigaSpecLogoForSlot(team.slot, matchResultState.specLogoCatalog)
        : null,
      associationLogo: modoLigaLogoAssociationCatalog.get(key),
    });
    if (logo) catalog.set(key, logo);
  }
  return catalog;
}

function modoLigaLogoAssociationDocumentId(teamName) {
  const key = matchResultTeamKey(teamName);
  if (!key) throw new Error('Preencha um nome de time válido antes de salvar a associação.');
  const safeKey = key.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/gu, '').slice(0, 100);
  return `freefire_modo_liga_logo_association_${safeKey}`;
}

function scheduleModoLigaLogoAssociationSync(session = matchResultState) {
  if (session?.eventType !== 'modo-liga') return;
  if (session.logoAssociationSyncTimer) clearTimeout(session.logoAssociationSyncTimer);
  const requestId = ++session.logoAssociationSyncRequestId;
  session.logoAssociationSyncTimer = setTimeout(() => {
    session.logoAssociationSyncTimer = null;
    persistModoLigaLogoAssociations(session, requestId);
  }, 700);
}

async function persistModoLigaLogoAssociations(session, requestId) {
  if (session.logoAssociationSyncBusy) {
    session.logoAssociationSyncPending = true;
    return;
  }
  session.logoAssociationSyncBusy = true;
  try {
    if (requestId !== session.logoAssociationSyncRequestId ||
      session.eventType !== 'modo-liga' ||
      session.rosterDirty ||
      !session.logoCatalogLoaded ||
      !session.purchaseLogoLoaded ||
      session.purchaseLogoBusy) return;
    if (!window.firebaseDb || !window.firebaseAuth?.currentUser) return;

    const parsedRoster = parseMatchResultRoster(session.rosterText);
    if (session.rosterError) return;
    const roster = getModoLigaPurchaseLookupRoster(parsedRoster);
    if (!roster.length) return;
    const candidates = buildModoLigaLogoAssociationCandidates(roster, {
      manualCatalog: modoLigaLogoCatalog,
      purchaseCatalog: buildModoLigaPurchaseLogoCatalog(session.purchaseLogoRows, roster),
      specCatalog: session.specLogoCatalog,
      associationCatalog: modoLigaLogoAssociationCatalog,
      eventHour: session.eventHour,
      specLoadedHour: session.specLogoLoadedHour,
    });
    if (!candidates.length || requestId !== session.logoAssociationSyncRequestId) return;

    const { doc, serverTimestamp, writeBatch } =
      await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    if (requestId !== session.logoAssociationSyncRequestId) return;

    const batch = writeBatch(window.firebaseDb);
    const changedAssociations = [];
    for (const candidate of candidates) {
      const key = matchResultTeamKey(candidate.teamName);
      const { logo } = candidate;
      const specCode = logo.source === 'spec' ? String(logo.code || '') : '';
      const specHour = logo.source === 'spec' ? String(session.eventHour || '') : '';
      const specLetter = logo.source === 'spec'
        ? String(logo.letter || String.fromCharCode(64 + Number(candidate.slot)))
        : '';
      const previous = modoLigaLogoAssociationCatalog.get(key);
      if (
        previous?.logoUrl === logo.logoUrl &&
        String(previous.storagePath || '') === String(logo.storagePath || '') &&
        String(previous.associatedFrom || '') === logo.source &&
        String(previous.specCode || '') === specCode &&
        String(previous.specHour || '') === specHour
      ) continue;

      const association = {
        type: MODO_LIGA_LOGO_ASSOCIATION_TYPE,
        teamName: candidate.teamName,
        logoUrl: String(logo.logoUrl),
        storagePath: String(logo.storagePath || ''),
        associatedFrom: logo.source,
        specCode,
        specHour,
        specLetter,
        updatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(window.firebaseDb, MODO_LIGA_LOGO_COLLECTION, modoLigaLogoAssociationDocumentId(candidate.teamName)), association);
      changedAssociations.push({ key, association });
    }
    if (!changedAssociations.length) return;
    await batch.commit();
    if (requestId !== session.logoAssociationSyncRequestId) return;
    for (const { key, association } of changedAssociations) {
      modoLigaLogoAssociationCatalog.set(key, {
        ...association,
        source: 'association',
      });
    }
    const rankingSyncResults = await Promise.allSettled(changedAssociations.map(({ association }) =>
      syncGeneralRankingLogoToTeam(window.firebaseDb, {
        teamName: association.teamName,
        logoUrl: association.logoUrl,
        source: association.associatedFrom === 'spec' ? 'association' : association.associatedFrom,
        updatedAtMs: association.updatedAtMs,
      })));
    const updatedRankingCount = rankingSyncResults.filter(result =>
      result.status === 'fulfilled' && result.value === true,
    ).length;
    const failedRankingCount = rankingSyncResults.filter(result => result.status === 'rejected').length;
    if (failedRankingCount) {
      session.logoAssociationStatus = 'Logo SPEC salva; não foi possível atualizar o Ranking Geral agora.';
    } else if (updatedRankingCount) {
      session.logoAssociationStatus = updatedRankingCount === 1
        ? `Logo de ${changedAssociations[0].association.teamName} salva e atualizada no Ranking Geral.`
        : `${updatedRankingCount} logos salvas e atualizadas no Ranking Geral.`;
    } else {
      session.logoAssociationStatus = changedAssociations.length === 1
        ? `Logo de ${changedAssociations[0].association.teamName} salva; o time ainda não está no Ranking ou já tem uma logo mais recente.`
        : `${changedAssociations.length} logos salvas; as equipes ainda não estão no Ranking ou já têm logos mais recentes.`;
    }
    if (matchResultState === session) render();
  } catch (error) {
    session.logoAssociationStatus = `Não foi possível guardar as associações de logos. ${error.message || 'Verifique o acesso ao Firebase.'}`;
    if (matchResultState === session) render();
  } finally {
    session.logoAssociationSyncBusy = false;
    if (session.logoAssociationSyncPending) {
      session.logoAssociationSyncPending = false;
      scheduleModoLigaLogoAssociationSync(session);
    }
  }
}

async function loadModoLigaSpecLogos(hour, force = false) {
  const session = matchResultSessions.get('modo-liga');
  const selectedHour = String(hour || '');
  if (!SPEC_LOGO_HOURS.includes(selectedHour)) return;
  if (!force && session.specLogoLoadedHour === selectedHour) return;

  const requestId = ++session.specLogoRequestId;
  session.specLogoCatalog = new Map();
  session.specLogoLoading = true;
  session.specLogoStatus = `Buscando logos SPEC de ${selectedHour}H…`;
  if (matchResultState === session) render();

  try {
    const catalog = await loadModoLigaSpecLogoCatalog(selectedHour);

    if (requestId !== session.specLogoRequestId || session.eventHour !== selectedHour) return;
    session.specLogoCatalog = catalog;
    session.specLogoLoadedHour = selectedHour;
    session.specLogoStatus = catalog.size
      ? `${catalog.size} logo(s) SPEC carregada(s) para ${selectedHour}H. Prioridade: logo manual, SPEC, compra e associação recuperada.`
      : `Nenhuma logo SPEC cadastrada para ${selectedHour}H. Logos manuais, de compras e recuperadas continuam disponíveis.`;
  } catch (error) {
    if (requestId === session.specLogoRequestId && session.eventHour === selectedHour) {
      session.specLogoCatalog = new Map();
      session.specLogoLoadedHour = '';
      session.specLogoStatus = `Não foi possível carregar as logos SPEC de ${selectedHour}H. ${error?.message || ''}`.trim();
    }
  } finally {
    if (requestId === session.specLogoRequestId) {
      session.specLogoLoading = false;
      if (matchResultState === session) render();
      scheduleModoLigaLogoAssociationSync(session);
    }
  }
}

async function loadModoLigaPurchaseLogos() {
  const session = matchResultState;
  if (session.eventType !== 'modo-liga' || session.purchaseLogoBusy) return;
  const parsedRoster = parseMatchResultRoster(session.rosterText);
  const purchaseLookupRoster = getModoLigaPurchaseLookupRoster(parsedRoster);
  if (!purchaseLookupRoster.length || session.rosterError) {
    session.purchaseLogoStatus = 'Informe pelo menos um nome de time válido para buscar as logos.';
    render();
    return;
  }
  if (!window.firebaseDb || !window.firebaseAuth?.currentUser) {
    session.purchaseLogoStatus = 'Entre no painel para buscar logos das compras do Modo Liga.';
    render();
    return;
  }

  session.purchaseLogoAttempted = true;
  session.purchaseLogoBusy = true;
  session.purchaseLogoStatus = 'Conectando ao Firebase para buscar as compras do Modo Liga…';
  render();
  try {
    const { collection, getDocs, query, where } =
      await withModoLigaPurchaseTimeout(
        import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js'),
        MODO_LIGA_PURCHASE_SDK_TIMEOUT_MS,
        'A conexão com o Firebase demorou mais de 10 segundos.',
      );
    session.purchaseLogoStatus = 'Consultando as inscrições do Modo Liga…';
    render();
    const snapshot = await withModoLigaPurchaseTimeout(
      getDocs(query(
        collection(window.firebaseDb, 'registrations'),
        where('eventType', '==', 'modo-liga'),
      )),
      MODO_LIGA_PURCHASE_QUERY_TIMEOUT_MS,
      'A consulta das inscrições demorou mais de 20 segundos. Verifique a conexão e tente novamente.',
    );
    session.purchaseLogoRows = snapshot.docs.map(item => item.data());
    session.purchaseLogoLoaded = true;
    const matchedCount = buildModoLigaPurchaseLogoCatalog(
      session.purchaseLogoRows,
      purchaseLookupRoster,
    ).size;
    session.purchaseLogoStatus = matchedCount
      ? `Encontramos ${matchedCount} logo${matchedCount === 1 ? '' : 's'} para ${purchaseLookupRoster.length} time${purchaseLookupRoster.length === 1 ? '' : 's'} informado${purchaseLookupRoster.length === 1 ? '' : 's'}, entre ${snapshot.size} inscrição(ões) do Modo Liga. A logo manual continua prioritária.`
      : `Consulta concluída: ${snapshot.size} inscrição(ões) do Modo Liga, sem logo aprovada correspondente aos ${purchaseLookupRoster.length} times informados. Confira os nomes nas inscrições.`;
  } catch (error) {
    session.purchaseLogoStatus = `Não foi possível buscar logos das compras do Modo Liga. (${error.message || 'erro de acesso'})`;
  } finally {
    session.purchaseLogoBusy = false;
    render();
    scheduleModoLigaLogoAssociationSync(session);
  }
}

function prepareModoLigaTeamLogo(file) {
  if (!file || !SUPPORTED_IMAGES.has(file.type)) {
    throw new Error('Escolha uma logo PNG, JPG ou WebP.');
  }
  if (file.size > MAX_TEAM_LOGO_FILE_BYTES) {
    throw new Error('A logo precisa ter até 5 MB.');
  }
  return createImageBitmap(file).then(bitmap => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const context = canvas.getContext('2d');
    if (!context) {
      bitmap.close?.();
      throw new Error('Não foi possível preparar a logo.');
    }
    const scale = Math.min(canvas.width / bitmap.width, canvas.height / bitmap.height);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    bitmap.close?.();
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Não foi possível converter a logo.')), 'image/webp', 0.9);
    });
  }).catch(error => {
    if (error instanceof Error && error.message.includes('logo')) throw error;
    throw new Error('Não foi possível abrir essa imagem como logo.');
  });
}

function logoDocumentId(teamName) {
  const key = matchResultTeamKey(teamName);
  if (!key) throw new Error('Preencha um nome de time válido antes de enviar a logo.');
  const safeKey = key.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/gu, '').slice(0, 100);
  return `freefire_modo_liga_logo_${safeKey}`;
}

function modoLigaLogoStoragePaths(teamName, userId, uploadedAtMs) {
  const safeUserId = String(userId || '').trim();
  if (!safeUserId || /[\\/]/.test(safeUserId)) {
    throw new Error('Não foi possível identificar uma pasta segura para salvar esta logo.');
  }
  const safeTeamName = String(teamName || 'time').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  const fileName = `${safeTeamName}_${uploadedAtMs}`;
  return {
    primary: `teams/modo-liga/logos/${fileName}`,
    userScoped: `profile-photos/${safeUserId}/team-logos/modo-liga/${fileName}`,
  };
}

async function saveModoLigaTeamLogo(slot, file) {
  const session = matchResultState;
  const team = session.roster.find(item => Number(item.slot) === Number(slot));
  if (!team?.teamName?.trim()) {
    session.logoStatus = 'Cole a lista de slots antes de enviar a logo do time.';
    render();
    return;
  }
  if (session.eventType !== 'modo-liga') return;
  if (!window.firebaseDb || !window.firebaseStorage || !window.firebaseAuth?.currentUser) {
    session.logoStatus = 'Entre no painel novamente para salvar logos personalizadas.';
    render();
    return;
  }

  const key = matchResultTeamKey(team.teamName);
  const docId = logoDocumentId(team.teamName);
  const oldLogo = modoLigaLogoCatalog.get(key);
  session.logoBusySlots.add(Number(slot));
  session.logoStatus = `Enviando logo de ${team.teamName}…`;
  render();

  let uploadedRef = null;
  try {
    const blob = await prepareModoLigaTeamLogo(file);
    const [{ ref, uploadBytes, getDownloadURL, deleteObject }, { doc, setDoc, serverTimestamp }] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js'),
      import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js'),
    ]);
    const paths = modoLigaLogoStoragePaths(
      team.teamName,
      window.firebaseAuth.currentUser.uid,
      Date.now(),
    );
    const uploadOptions = {
      contentType: 'image/webp',
      cacheControl: 'public,max-age=31536000,immutable',
    };
    const uploadAtPath = async path => {
      const targetRef = ref(window.firebaseStorage, path);
      const uploaded = await uploadBytes(targetRef, blob, uploadOptions);
      uploadedRef = uploaded.ref;
      return {
        storagePath: uploaded.ref.fullPath,
        logoUrl: await getDownloadURL(uploaded.ref),
      };
    };
    let savedLogo;
    try {
      savedLogo = await uploadAtPath(paths.primary);
    } catch (primaryError) {
      if (primaryError?.code !== 'storage/unauthorized') throw primaryError;
      if (uploadedRef) {
        try { await deleteObject(uploadedRef); } catch { /* ignore an unauthorized partial upload */ }
      }
      uploadedRef = null;
      savedLogo = await uploadAtPath(paths.userScoped);
    }
    const { storagePath, logoUrl } = savedLogo;
    await setDoc(doc(window.firebaseDb, MODO_LIGA_LOGO_COLLECTION, docId), {
      type: MODO_LIGA_LOGO_TYPE,
      teamName: team.teamName.trim(),
      logoUrl,
      storagePath,
      updatedAt: serverTimestamp(),
    });
    modoLigaLogoCatalog.set(key, {
      teamName: team.teamName.trim(),
      logoUrl,
      storagePath,
      blob,
      source: 'custom',
      updatedAtMs: Date.now(),
    });
    const logoUpdatedAtMs = modoLigaLogoCatalog.get(key).updatedAtMs;
    try {
      const rankingUpdated = await syncGeneralRankingLogoToTeam(window.firebaseDb, {
        teamName: team.teamName.trim(),
        logoUrl,
        source: 'custom',
        updatedAtMs: logoUpdatedAtMs,
      });
      session.logoAssociationStatus = rankingUpdated
        ? `Logo de ${team.teamName.trim()} salva e atualizada no Ranking Geral.`
        : `Logo de ${team.teamName.trim()} salva; o time ainda não está no Ranking ou já tem uma logo mais recente.`;
    } catch (error) {
      session.logoAssociationStatus = `Logo salva; não foi possível atualizar o Ranking Geral agora. ${error.message || ''}`.trim();
    }
    if (oldLogo?.storagePath && oldLogo.storagePath !== storagePath) {
      deleteObject(ref(window.firebaseStorage, oldLogo.storagePath)).catch(() => {});
    }
    session.logoStatus = `Logo personalizada salva para ${team.teamName}.`;
    scheduleModoLigaLogoAssociationSync(session);
  } catch (error) {
    if (uploadedRef) {
      try {
        const { deleteObject } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js');
        await deleteObject(uploadedRef);
      } catch { /* preserve the previous saved logo if cleanup is unavailable */ }
    }
    session.logoStatus = error?.code === 'storage/unauthorized'
      ? 'O Firebase Storage bloqueou os caminhos de envio. Verifique se as regras permitem gravação para usuários autenticados.'
      : error.message || 'Não foi possível salvar esta logo.';
  } finally {
    session.logoBusySlots.delete(Number(slot));
    render();
  }
}

async function resetModoLigaTeamLogo(slot) {
  const session = matchResultState;
  const team = session.roster.find(item => Number(item.slot) === Number(slot));
  if (!team?.teamName?.trim()) return;
  const key = matchResultTeamKey(team.teamName);
  const existing = modoLigaLogoCatalog.get(key);
  if (!existing) return;
  if (!window.firebaseDb || !window.firebaseStorage || !window.firebaseAuth?.currentUser) {
    session.logoStatus = 'Entre no painel novamente para alterar logos salvas.';
    render();
    return;
  }

  session.logoBusySlots.add(Number(slot));
  session.logoStatus = `Restaurando a logo Freitas para ${team.teamName}…`;
  render();
  try {
    const [{ ref, deleteObject }, { doc, deleteDoc }] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js'),
      import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js'),
    ]);
    await deleteDoc(doc(window.firebaseDb, MODO_LIGA_LOGO_COLLECTION, logoDocumentId(team.teamName)));
    modoLigaLogoCatalog.delete(key);
    if (existing.storagePath) {
      try { await deleteObject(ref(window.firebaseStorage, existing.storagePath)); } catch { /* logo override is already removed */ }
    }
    session.logoStatus = `A logo Freitas voltou a ser o padrão para ${team.teamName}.`;
    scheduleModoLigaLogoAssociationSync(session);
  } catch (error) {
    session.logoStatus = error.message || 'Não foi possível restaurar a logo padrão.';
  } finally {
    session.logoBusySlots.delete(Number(slot));
    render();
  }
}

async function importMatchResultRosterFiles(files) {
  const selected = Array.from(files || []);
  if (selected.length !== 1) {
    matchResultState.rosterError = 'Selecione um arquivo CSV ou TXT por vez.';
    render();
    return;
  }
  const file = selected[0];
  const isTextFile = /\.(csv|txt)$/i.test(file.name) ||
    ['text/plain', 'text/csv'].includes(file.type);
  if (!isTextFile) {
    matchResultState.rosterError = 'Importe somente uma lista em arquivo CSV ou TXT.';
    render();
    return;
  }
  if (file.size > MAX_MATCHRESULT_FILE_BYTES) {
    matchResultState.rosterError = 'O arquivo da lista precisa ter até 2 MB.';
    render();
    return;
  }
  try {
    updateMatchResultRosterText(await file.text(), file.name);
    return;
  } catch {
    matchResultState.rosterError = 'Não foi possível ler o arquivo da lista.';
  }
  render();
}

async function readMatchResultFile(dropIndex, file) {
  const drop = matchResultState.drops[dropIndex];
  if (!drop || !file) return;
  drop.fileName = file.name;
  drop.reviewed = false;
  matchResultState.exportMessage = '';
  if (file.size > MAX_MATCHRESULT_FILE_BYTES) {
    drop.parsed = {
      teams: [],
      errors: ['O arquivo excede o limite de 2 MB.'],
      warnings: [],
      valid: false,
    };
  } else {
    try {
      drop.parsed = parseMatchResultLog(await file.text());
    } catch {
      drop.parsed = {
        teams: [],
        errors: ['Não foi possível ler este arquivo de texto.'],
        warnings: [],
        valid: false,
      };
    }
  }
  render();
}

async function changeMatchResultHour(hour) {
  const session = matchResultSessions.get('modo-liga');
  const selectedHour = String(hour || '');
  if (selectedHour && !SPEC_LOGO_HOURS.includes(selectedHour)) return;
  session.eventHour = selectedHour;
  session.specLogoCatalog = new Map();
  session.specLogoLoadedHour = '';
  session.specLogoRequestId += 1;
  session.specLogoLoading = false;
  session.exportMessage = '';
  session.specLogoStatus = selectedHour
    ? `Buscando logos SPEC de ${selectedHour}H…`
    : 'Selecione o horário para carregar as logos SPEC pela letra dos slots.';
  render();
  if (selectedHour) await loadModoLigaSpecLogos(selectedHour);
}
function changeMatchResultDate(date) {
  matchResultState.eventDate = String(date || '');
  matchResultState.exportMessage = '';
  render();
}

async function changeMatchResultEvent(eventType) {
  if (!MATCHRESULT_EVENT_TYPES.some(event => event.value === eventType)) return;
  matchResultSessions.set(matchResultState.eventType, matchResultState);
  matchResultState = matchResultSessions.get(eventType) || createMatchResultSession(eventType);
  matchResultSessions.set(eventType, matchResultState);
  await Promise.all([
    loadMatchResultTemplate(),
    eventType === 'modo-liga' ? loadModoLigaLogoCatalog() : Promise.resolve(),
    eventType === 'modo-liga' && matchResultState.eventHour
      ? loadModoLigaSpecLogos(matchResultState.eventHour, true)
      : Promise.resolve(),
  ]);
  render();
}

async function loadLogoBitmap(url, blob = null) {
  if (blob) return createImageBitmap(blob);
  const imageUrl = new URL(url, window.location.origin);
  const isFirebaseStorageImage = isFirebaseStorageLogoUrl(imageUrl);
  const isReplitPreview = isReplitPreviewOrigin();
  const preferProxy = isFirebaseStorageImage && isReplitPreview;

  const loadThroughProxy = async () => {
    const currentUser = window.firebaseAuth?.currentUser;
    if (!currentUser?.getIdToken) throw new Error('Entre novamente no painel para baixar as logos.');
    const idToken = await currentUser.getIdToken();
    const proxyUrl = new URL('/api/spec-logos/image', window.location.origin);
    proxyUrl.searchParams.set('url', url);
    const response = await fetch(proxyUrl, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!response.ok) {
      let message = `O servidor não conseguiu carregar a logo (${response.status}).`;
      try {
        const payload = await response.json();
        if (typeof payload.error === 'string' && payload.error.trim()) message = payload.error;
      } catch { /* Keep the safe status message when the response isn't JSON. */ }
      throw new Error(message);
    }
    return createImageBitmap(await response.blob());
  };

  const loadDirectly = async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Não foi possível carregar a logo (${response.status}).`);
    return createImageBitmap(await response.blob());
  };

  if (preferProxy) {
    return loadThroughProxy();
  }

  let directError;
  try {
    return await loadDirectly();
  } catch (error) {
    directError = error;
  }

  try {
    return await loadThroughProxy();
  } catch {
    throw directError;
  }
}

function isFirebaseStorageLogoUrl(url) {
  return url.hostname === 'firebasestorage.googleapis.com' ||
    url.hostname === 'storage.googleapis.com';
}

function isReplitPreviewOrigin() {
  const hostname = window.location.hostname.toLowerCase();
  return hostname === 'localhost' || hostname === '127.0.0.1' ||
    hostname.endsWith('.replit.dev') || hostname.endsWith('.repl.co');
}

async function loadLogoBlobsThroughApi(urls) {
  const currentUser = window.firebaseAuth?.currentUser;
  if (!currentUser?.getIdToken) throw new Error('Entre novamente no painel para baixar as logos.');
  const idToken = await currentUser.getIdToken();
  const response = await fetch('/api/spec-logos/images', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ urls }),
  });
  if (!response.ok) {
    let message = `O servidor não conseguiu carregar as logos (${response.status}).`;
    try {
      const payload = await response.json();
      if (typeof payload.error === 'string' && payload.error.trim()) message = payload.error;
    } catch { /* Keep the safe status message when the response isn't JSON. */ }
    throw new Error(message);
  }
  const payload = await response.json();
  if (!Array.isArray(payload.images) || payload.images.length !== urls.length) {
    throw new Error('O servidor retornou uma lista incompleta de logos.');
  }
  return new Map(payload.images.map((image, index) => {
    const bytes = Uint8Array.from(atob(image.base64), character => character.charCodeAt(0));
    return [urls[index], new Blob([bytes], { type: image.contentType })];
  }));
}

async function loadLeaderboardLogoBitmap(url, blob = null) {
  // A classificação deve reproduzir a logo do slot oficial sem remover fundo ou recortar pixels.
  return loadLogoBitmap(url, blob);
}

async function loadMatchResultArtworkLogoBitmaps(standings) {
  const organizationLogo = await loadLeaderboardLogoBitmap(ORGANIZATION_LOGO_URL);
  const catalog = getModoLigaLogoCatalogForRoster(matchResultState.roster);
  const sources = new Map();
  const teamSourceKeys = new Map();
  const sourceTeams = new Map();

  for (const team of Array.isArray(standings) ? standings : []) {
    const customLogo = team.logoAsset || catalog.get(matchResultTeamKey(team.teamName));
    const sourceKey = !customLogo
      ? 'organization'
      : customLogo.source === 'spec'
        ? `spec:${customLogo.code}`
        : customLogo.storagePath || customLogo.logoUrl || `team:${matchResultTeamKey(team.teamName)}`;
    teamSourceKeys.set(team.teamName, sourceKey);
    if (sourceKey !== 'organization') {
      sources.set(sourceKey, customLogo);
      if (!sourceTeams.has(sourceKey)) sourceTeams.set(sourceKey, []);
      sourceTeams.get(sourceKey).push(team.teamName);
    }
  }

  let proxiedLogoBlobs = new Map();
  if (isReplitPreviewOrigin()) {
    const urls = [...new Set([...sources.values()]
      .filter(logo => !logo.blob && logo.logoUrl &&
        isFirebaseStorageLogoUrl(new URL(logo.logoUrl, window.location.origin)))
      .map(logo => logo.logoUrl))];
    if (urls.length) {
      try {
        proxiedLogoBlobs = await loadLogoBlobsThroughApi(urls);
      } catch { /* Each logo below can still try its normal direct/proxy path. */ }
    }
  }

  const logoBitmaps = new Map([['organization', organizationLogo]]);
  const missingNames = [];
  const loaded = await Promise.all([...sources].map(async ([key, logo]) => {
    try {
      const blob = logo.blob || proxiedLogoBlobs.get(logo.logoUrl) || null;
      const bitmap = await loadLeaderboardLogoBitmap(
        logo.logoUrl || ORGANIZATION_LOGO_URL,
        blob,
      );
      return [key, bitmap];
    } catch {
      missingNames.push(...(sourceTeams.get(key) || []));
      return [key, organizationLogo];
    }
  }));
  for (const [key, bitmap] of loaded) logoBitmaps.set(key, bitmap);

  const byTeamName = new Map();
  for (const [teamName, sourceKey] of teamSourceKeys) {
    byTeamName.set(teamName, logoBitmaps.get(sourceKey) || organizationLogo);
  }
  return {
    byTeamName,
    bitmaps: [...new Set(logoBitmaps.values())],
    missingNames: [...new Set(missingNames)],
  };
}

function closeMatchResultArtworkLogoBitmaps(logoData) {
  for (const bitmap of logoData?.bitmaps || []) bitmap.close?.();
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  try {
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

async function persistMatchResultGeneralRanking(data) {
  if (matchResultState.eventType !== 'modo-liga' || readOnly()) return null;
  if (!window.firebaseDb || !window.firebaseAuth?.currentUser) {
    throw new Error('Entre no painel com uma conta autorizada para atualizar o Ranking Geral.');
  }
  const date = matchResultState.eventDate;
  const hour = matchResultState.eventHour;
  let logoWarning = '';
  let rows = data.standings.map(row => ({
    teamName: row.teamName,
    slot: Number(row.slot) || null,
    wins: Number(row.wins || 0),
    kills: Number(row.kills || 0),
    points: Number(row.points || 0),
    logoUrl: row.logoUrl || '',
    logoSource: row.logoSource || '',
    storagePath: row.logoAsset?.storagePath || '',
  }));
  rows = await attachMatchResultRankingTeamIdentities(rows, 'modo-liga', date, hour);
  try {
    rows = await attachGeneralRankingLogos(rows);
  } catch (error) {
    logoWarning = ` Logos indisponíveis nesta gravação (${error.message || 'erro de leitura'}).`;
  }
  const result = await upsertGeneralRankingSession(window.firebaseDb, {
    eventType: 'modo-liga',
    date,
    hour,
    standings: rows,
    updatedBy: window.firebaseAuth.currentUser.uid,
  });
  matchResultRankingSavedSignature = generalRankingContributionSignature(
    'modo-liga',
    date,
    hour,
    rows,
  );
  void loadGeneralRankingSessionHistory();
  return { ...result, logoWarning, date, hour };
}

function rankingTableReadConflict(position, field) {
  return state.rankingTableImport.conflicts.find(conflict =>
    conflict.position === position && conflict.field === field);
}
function rankingTableIdentityOptionsForRow(row) {
  return state.rankingTableImport.identityOptions[generalRankingTeamKey(row?.teamName || '')] || [];
}
function rankingTableNameHasDuplicates(row) {
  const key = generalRankingTeamKey(row?.teamName || '');
  return Boolean(key && state.rankingTableImport.rows.filter(item =>
    generalRankingTeamKey(item?.teamName || '') === key).length > 1);
}
function rankingTableIdentityReviewMessage(session) {
  let unresolved = session.rows.filter(row =>
    rankingTableIdentityOptionsForRow(row).length > 0 && !row.rankingTeamId).length;
  const rowsByName = new Map();
  for (const row of session.rows) {
    const key = generalRankingTeamKey(row.teamName);
    if (!key) continue;
    const group = rowsByName.get(key) || [];
    group.push(row);
    rowsByName.set(key, group);
  }
  for (const group of rowsByName.values()) {
    if (group.length < 2) continue;
    const ids = group.map(row => String(row.rankingTeamId || '').trim());
    if (ids.some(id => !id) || new Set(ids).size !== ids.length) unresolved += group.length;
  }
  const readSummary = session.conflicts.length
    ? `${session.conflicts.length} divergência(s) entre as leituras. Confira os campos destacados na foto.`
    : 'Duas leituras independentes concordaram.';
  return unresolved
    ? `${readSummary} ${unresolved} equipe(s) já têm ID(s). Escolha o vínculo correto abaixo do nome ou crie um ID separado.`
    : `${readSummary} IDs consultados. Confira os dados na foto antes de salvar.`;
}
function rankingIdentityOptionLabel(candidate) {
  const source = candidate.sources.includes('purchase') ? 'Compra confirmada' : 'Já cadastrada';
  const shortId = candidate.rankingTeamId.slice(-7);
  const points = candidate.totalPoints === null || candidate.totalPoints === undefined
    ? ''
    : ` · ${Number(candidate.totalPoints).toLocaleString('pt-BR')} pts`;
  return `${source} · ID …${shortId}${points}`;
}
function renderRankingTableIdentityPicker(row) {
  const session = state.rankingTableImport;
  const options = rankingTableIdentityOptionsForRow(row);
  if (!options.length && !row.identityIsManual && !row.rankingTeamId &&
      !rankingTableNameHasDuplicates(row)) return '';
  const selectedId = String(row.rankingTeamId || '');
  const selectedOptionExists = options.some(option => option.rankingTeamId === selectedId);
  const manualOption = row.identityIsManual && selectedId && !selectedOptionExists
    ? `<option value="${esc(selectedId)}">ID separado deste time</option>`
    : '';
  return `<label class="ff-ranking-identity-picker">
    <span>Vínculo da equipe</span>
    <select data-ranking-table-identity-position="${row.position}"
      aria-label="Identificar equipe da linha ${row.position}"
      ${readOnly() || session.busy || session.identityLoading ? 'disabled' : ''}>
      <option value="">Selecione o ID correto</option>
      ${options.map(option => `<option value="${esc(option.rankingTeamId)}" ${selectedId === option.rankingTeamId ? 'selected' : ''}>${esc(rankingIdentityOptionLabel(option))}</option>`).join('')}
      ${manualOption}
      <option value="__new__">É outro time — criar ID separado</option>
    </select>
    <small>Times com o mesmo nome ficam separados pelo ID escolhido.</small>
  </label>`;
}
function rankingTableImportIssue() {
  const session = state.rankingTableImport;
  if (!session.file) return 'Selecione a foto da tabela pronta.';
  if (!session.rows.length) return 'Analise a foto para revisar os dados.';
  if (session.identityLoading) return 'Aguarde a consulta dos vínculos das equipes.';
  if (session.identityError) return 'Atualize os vínculos das equipes antes de salvar.';
  if (!session.eventType || !['treino-freitas', 'modo-liga'].includes(session.eventType)) {
    return 'Selecione o evento.';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(session.date)) return 'Selecione uma data válida.';
  if (!/^(?:[01]?\d|2[0-3])$/.test(String(session.hour))) return 'Selecione o horário do evento.';
  const positions = new Set();
  const teamsByName = new Map();
  for (const row of session.rows) {
    if (!Number.isInteger(row.position) || row.position < 1 || row.position > 15 ||
        positions.has(row.position)) return 'Corrija as posições repetidas ou inválidas.';
    positions.add(row.position);
    const name = String(row.teamName || '').trim();
    const key = generalRankingTeamKey(name);
    if (!name) return `Informe o nome da equipe na linha ${row.position}.`;
    const sameNameRows = teamsByName.get(key) || [];
    const rowsWithSameName = [...sameNameRows, row];
    if (rowsWithSameName.length > 1) {
      const identityIds = rowsWithSameName.map(item => String(item.rankingTeamId || '').trim());
      if (identityIds.some(id => !id)) {
        return `O nome "${name}" aparece mais de uma vez. Se são times distintos, escolha um ID diferente para cada linha.`;
      }
      if (new Set(identityIds).size !== identityIds.length) {
        return `As equipes "${name}" estão com o mesmo ID. Escolha IDs distintos para não somar seus pontos.`;
      }
    }
    teamsByName.set(key, rowsWithSameName);
    const identityOptions = rankingTableIdentityOptionsForRow(row);
    const selectedId = String(row.rankingTeamId || '').trim();
    if (identityOptions.length && !selectedId) {
      return `Selecione o ID correto ou crie um ID separado para "${name}".`;
    }
    if (selectedId && !row.identityIsManual &&
        !identityOptions.some(option => option.rankingTeamId === selectedId)) {
      return `Atualize o vínculo da equipe "${name}" antes de salvar.`;
    }
    for (const field of ['wins', 'kills', 'points']) {
      if (!Number.isSafeInteger(row[field]) || row[field] < 0 || row[field] > 99999) {
        return `Confira ${field === 'wins' ? 'as vitórias' : field === 'kills' ? 'os abates' : 'os pontos'} da equipe "${name}".`;
      }
    }
  }
  if (!session.reviewed) return 'Confira a leitura na foto e marque a confirmação antes de salvar.';
  return '';
}
function renderRankingTableReview() {
  const table = $('ffRankingTableReview');
  const body = $('ffRankingTableRows');
  const review = $('ffRankingTableConfirm');
  const session = state.rankingTableImport;
  if (!table || !body || !review) return;
  if (!session.rows.length) {
    table.hidden = true;
    body.innerHTML = '';
    review.hidden = true;
    return;
  }
  table.hidden = false;
  review.hidden = false;
  body.innerHTML = session.rows.map(row => {
    const teamConflict = rankingTableReadConflict(row.position, 'teamName');
    const rowConflict = rankingTableReadConflict(row.position, 'row');
    const cells = [
      ['teamName', 'Nome da equipe'],
      ['wins', 'Vitórias'],
      ['kills', 'Abates'],
      ['points', 'Pontos'],
    ];
    return `<tr>
      <td class="ff-ranking-table-position">${row.position}</td>
      ${cells.map(([field, label]) => {
        const conflict = rankingTableReadConflict(row.position, field) || rowConflict;
        const first = conflict?.field === 'row'
          ? conflict.first?.teamName || 'linha ausente'
          : conflict?.first === null || conflict?.first === undefined
          ? 'ilegível'
          : String(conflict.first);
        const second = conflict?.field === 'row'
          ? conflict.second?.teamName || 'linha ausente'
          : conflict?.second === null || conflict?.second === undefined
          ? 'ilegível'
          : String(conflict.second);
        const title = conflict
          ? `Leitura 1: ${first} · Leitura 2: ${second}`
          : label;
        const numeric = field !== 'teamName';
        return `<td><input data-ranking-table-position="${row.position}" data-ranking-table-field="${field}"
          aria-label="${label}, posição ${row.position}" title="${esc(title)}"
          class="${conflict ? 'ff-ranking-table-conflict' : ''}" ${numeric ? 'type="number" min="0" max="99999" step="1"' : 'type="text" maxlength="80"'}
          value="${esc(row[field] ?? '')}" placeholder="${numeric ? 'Conferir' : 'Nome da equipe'}"
          ${readOnly() || state.rankingTableImport.busy || state.rankingTableImport.identityLoading ? 'disabled' : ''}>${field === 'teamName' ? renderRankingTableIdentityPicker(row) : ''}</td>`;
      }).join('')}
      <td><button type="button" class="ff-ranking-table-remove" data-remove-ranking-table-position="${row.position}" aria-label="Remover equipe ${esc(row.position)}" title="Remover linha">×</button></td>
    </tr>`;
  }).join('');
  review.checked = session.reviewed;
  review.disabled = readOnly() || session.busy;
}
function updateRankingTableImportUI() {
  const session = state.rankingTableImport;
  const event = $('ffRankingTableEvent');
  const date = $('ffRankingTableDate');
  const hour = $('ffRankingTableHour');
  const fileInput = $('ffRankingTableFile');
  const fileName = $('ffRankingTableFileName');
  const image = $('ffRankingTableImage');
  const analyze = $('ffAnalyzeRankingTable');
  const save = $('ffSaveRankingTable');
  const message = $('ffRankingTableMessage');
  const confirmed = $('ffRankingTableConfirm');
  const identityRefresh = $('ffRankingIdentityRefresh');
  if (!event || !date || !hour || !fileInput || !fileName || !image || !analyze || !save || !message || !confirmed) return;
  const disabled = readOnly() || session.busy || session.identityLoading;
  event.value = session.eventType;
  date.value = session.date;
  hour.value = session.hour;
  event.disabled = disabled;
  date.disabled = disabled;
  hour.disabled = disabled;
  fileInput.disabled = disabled;
  fileName.textContent = session.file
    ? `${session.file.name} · ${Math.ceil(session.file.size / 1024)} KB`
    : 'Nenhuma foto selecionada.';
  image.hidden = !session.previewUrl;
  if (session.previewUrl && image.src !== session.previewUrl) image.src = session.previewUrl;
  analyze.disabled = disabled || !session.file;
  analyze.textContent = session.busy ? 'Analisando duas vezes…' : 'Analisar foto';
  message.textContent = session.message ||
    (session.conflicts.length
      ? `${session.conflicts.length} divergência(s) entre as duas leituras. Confira os campos destacados com a foto.`
      : session.rows.length
        ? (session.rows.length !== (session.eventType === 'modo-liga' ? 15 : 12)
          ? `Foram lidas ${session.rows.length} equipes; o esperado é ${session.eventType === 'modo-liga' ? 15 : 12}. Confira se faltou alguma.`
          : 'As duas leituras concordaram. Confira os dados na foto antes de salvar.')
        : 'A foto é enviada apenas para leitura e não fica armazenada.');
  if (identityRefresh) {
    identityRefresh.hidden = !session.rows.length || (!session.identityError && !session.identityLoading);
    identityRefresh.disabled = disabled;
    identityRefresh.textContent = session.identityLoading ? 'Consultando…' : 'Atualizar vínculos';
  }
  if (session.rowsVersion !== rankingTableRenderedVersion) {
    renderRankingTableReview();
    rankingTableRenderedVersion = session.rowsVersion;
  } else {
    confirmed.checked = session.reviewed;
    confirmed.disabled = disabled;
    $('ffRankingTableRows')?.querySelectorAll('input').forEach(input => {
      input.disabled = disabled;
    });
      $('ffRankingTableRows')?.querySelectorAll('[data-ranking-table-identity-position]').forEach(select => {
        select.disabled = disabled;
      });
  }
  const issue = rankingTableImportIssue();
  save.disabled = disabled || Boolean(issue);
  save.textContent = session.busy ? 'Aguarde…' : 'Confirmar e salvar no Ranking Geral';
  save.title = issue || 'Salvar esta sessão no Ranking Geral';
  const addRow = $('ffRankingTableAddRow');
  if (addRow) addRow.disabled = disabled || session.rows.length >= 15;
}
function resetRankingTableRead(message = '') {
  const session = state.rankingTableImport;
  session.firstRead = [];
  session.rows = [];
  session.conflicts = [];
  session.identityOptions = {};
  session.identityLoading = false;
  session.identityError = '';
  session.identityRequestId += 1;
  session.reviewed = false;
  session.message = message;
  session.rowsVersion += 1;
}
function handleRankingTableFile(file) {
  const session = state.rankingTableImport;
  if (session.previewUrl) URL.revokeObjectURL(session.previewUrl);
  session.file = file || null;
  session.previewUrl = '';
  if (file) {
    if (!SUPPORTED_IMAGES.has(file.type)) {
      session.file = null;
      session.message = 'Use uma foto PNG, JPG ou WebP.';
    } else if (file.size > MAX_DROPPED_REMOTE_IMAGE_BYTES) {
      session.file = null;
      session.message = 'A foto precisa ter até 25 MB.';
    } else {
      session.previewUrl = URL.createObjectURL(file);
      session.message = '';
    }
  } else {
    session.message = '';
  }
  resetRankingTableRead(session.message);
  updateRankingTableImportUI();
}
async function analyzeRankingTablePhoto() {
  const session = state.rankingTableImport;
  if (!session.file || session.busy || readOnly()) return;
  if (!session.date || !session.hour) {
    session.message = 'Selecione a data e o horário antes de analisar.';
    updateRankingTableImportUI();
    return;
  }
  session.busy = true;
  session.reviewed = false;
  session.message = 'Enviando a foto para duas leituras independentes…';
  updateRankingTableImportUI();
  try {
    const image = await toPayload(await optimizeAnalysisImage(session.file));
    const result = await requestAnalyze({ mode: 'ranking-table', image });
    if (!Array.isArray(result.rows) || !result.rows.length ||
        !Array.isArray(result.conflicts) || !Array.isArray(result.firstRead)) {
      throw new Error('A leitura retornou uma tabela incompleta. Nenhuma pontuação foi salva.');
    }
    session.rows = result.rows.map(row => ({
      position: Number(row.position),
      teamName: String(row.teamName || ''),
      wins: row.wins === null ? null : Number(row.wins),
      kills: row.kills === null ? null : Number(row.kills),
      points: row.points === null ? null : Number(row.points),
    }));
    session.identityOptions = {};
    session.identityError = '';
    session.firstRead = result.firstRead;
    session.conflicts = result.conflicts;
    session.reviewed = false;
    session.message = result.readsAgree
      ? 'Duas leituras independentes concordaram. Confira cada linha na foto antes de salvar.'
      : 'As leituras divergiram. Os campos destacados precisam ser conferidos na foto.';
    session.rowsVersion += 1;
    await refreshRankingTableIdentityOptions();
  } catch (error) {
    resetRankingTableRead(error.message || 'Não foi possível ler a tabela. Nenhuma pontuação foi salva.');
  } finally {
    session.busy = false;
    updateRankingTableImportUI();
  }
}
function editRankingTableCell(event) {
  const input = event.target.closest('[data-ranking-table-position][data-ranking-table-field]');
  if (!input) return;
  const session = state.rankingTableImport;
  const row = session.rows.find(item => item.position === Number(input.dataset.rankingTablePosition));
  if (!row) return;
  const field = input.dataset.rankingTableField;
  const previousName = row.teamName;
  row[field] = field === 'teamName'
    ? input.value
    : input.value === '' ? null : Number(input.value);
  if (field === 'teamName' && previousName !== row.teamName) {
    row.rankingTeamId = '';
    row.identitySource = '';
    row.identityIsManual = false;
  }
  session.reviewed = false;
  const review = $('ffRankingTableConfirm');
  if (review) review.checked = false;
  updateRankingTableImportUI();
}
function editRankingTableIdentity(event) {
  const select = event.target.closest('[data-ranking-table-identity-position]');
  if (!select) return;
  const session = state.rankingTableImport;
  const row = session.rows.find(item => item.position === Number(select.dataset.rankingTableIdentityPosition));
  if (!row) return;
  if (select.value === '__new__') {
    const randomId = globalThis.crypto?.randomUUID?.() ||
      `${Date.now()}_${Math.random().toString(16).slice(2)}`;
    row.rankingTeamId = `manual_${randomId}`;
    row.identitySource = 'manual';
    row.identityIsManual = true;
  } else {
    row.rankingTeamId = String(select.value || '');
    row.identitySource = row.rankingTeamId ? 'selected' : '';
    row.identityIsManual = false;
  }
  session.message = rankingTableIdentityReviewMessage(session);
  session.reviewed = false;
  const review = $('ffRankingTableConfirm');
  if (review) review.checked = false;
  session.rowsVersion += 1;
  renderRankingTableReview();
  rankingTableRenderedVersion = session.rowsVersion;
  updateRankingTableImportUI();
}
function refreshRankingTableIdentityForEditedName(event) {
  const input = event.target.closest('[data-ranking-table-field="teamName"]');
  if (input) void refreshRankingTableIdentityOptions();
}
function addRankingTableRow() {
  const session = state.rankingTableImport;
  if (session.rows.length >= 15 || readOnly() || session.busy) return;
  const usedPositions = new Set(session.rows.map(row => row.position));
  let position = 1;
  while (usedPositions.has(position) && position <= 15) position += 1;
  if (position > 15) return;
  session.rows.push({ position, teamName: '', wins: null, kills: null, points: null });
  session.rows.sort((left, right) => left.position - right.position);
  session.reviewed = false;
  session.rowsVersion += 1;
  renderRankingTableReview();
  rankingTableRenderedVersion = session.rowsVersion;
  updateRankingTableImportUI();
}
function removeRankingTableRow(position) {
  const session = state.rankingTableImport;
  if (readOnly() || session.busy) return;
  session.rows = session.rows.filter(row => row.position !== Number(position));
  session.reviewed = false;
  session.rowsVersion += 1;
  renderRankingTableReview();
  rankingTableRenderedVersion = session.rowsVersion;
  updateRankingTableImportUI();
}
async function saveRankingTableImport() {
  const session = state.rankingTableImport;
  const issue = rankingTableImportIssue();
  if (issue || session.busy || readOnly()) {
    session.message = issue || 'Não foi possível salvar esta leitura.';
    updateRankingTableImportUI();
    return;
  }
  if (!window.firebaseDb || !window.firebaseAuth?.currentUser) {
    session.message = 'Entre no painel com uma conta autorizada para salvar no Ranking Geral.';
    updateRankingTableImportUI();
    return;
  }
  const existing = state.rankingHistory.find(item =>
    item.eventType === session.eventType && item.date === session.date &&
    normalizeRankingSessionHour(item.hour) === String(Number(session.hour)).padStart(2, '0'));
  const eventLabel = session.eventType === 'modo-liga' ? 'MODO LIGA' : 'TREINO FREITAS';
  session.busy = true;
  session.message = existing
    ? `Substituindo a sessão de ${eventLabel} em ${formatRankingSessionDate(session.date)}, às ${session.hour}h…`
    : `Gravando ${session.rows.length} equipes de ${eventLabel} em ${formatRankingSessionDate(session.date)}, às ${session.hour}h…`;
  updateRankingTableImportUI();
  let savedSession = null;
  try {
    let rows = session.rows.map(row => ({
      teamName: String(row.teamName).trim(),
      wins: Number(row.wins),
      kills: Number(row.kills),
      points: Number(row.points),
      ...(row.rankingTeamId ? { rankingTeamId: row.rankingTeamId } : {}),
      ...(row.identityIsManual ? { identityIsManual: true } : {}),
    }));
    rows = attachGeneralRankingTeamIdentities(rows);
    const result = await upsertGeneralRankingSession(window.firebaseDb, {
      eventType: session.eventType,
      date: session.date,
      hour: session.hour,
      standings: rows,
      updatedBy: window.firebaseAuth.currentUser.uid,
    });
    savedSession = {
      sessionId: result.sessionId,
      eventType: session.eventType,
      eventLabel: session.eventType === 'modo-liga' ? 'TREINO MODO LIGA' : 'TREINO FREITAS',
      date: session.date,
      hour: normalizeRankingSessionHour(session.hour),
      teams: rows,
      updatedAt: new Date(),
    };
    session.reviewed = false;
    state.rankingHistoryDate = session.date;
    state.rankingHistoryHour = savedSession.hour;
    state.rankingHistoryPage = 0;
    mergeGeneralRankingSessionHistory(savedSession);

    let verificationIssue = '';
    try {
      const confirmedSession = await getGeneralRankingSession(window.firebaseDb, {
        eventType: session.eventType,
        date: session.date,
        hour: session.hour,
      });
      if (confirmedSession) savedSession = confirmedSession;
      else verificationIssue = `O servidor não retornou o documento freefire_general_ranking_sessions/${result.sessionId}.`;
    } catch (error) {
      verificationIssue = `Não foi possível confirmar o documento ${result.sessionId} no servidor (${error.message || 'erro de leitura'}).`;
    }

    await loadGeneralRankingSessionHistory();
    const listedSession = state.rankingHistory.find(item => item.sessionId === savedSession.sessionId);
    if (listedSession) {
      savedSession = listedSession;
      verificationIssue = '';
    } else {
      verificationIssue ||= `A consulta do histórico não retornou o documento ${result.sessionId}.`;
    }
    if (state.rankingHistoryError) verificationIssue ||= state.rankingHistoryError;
    mergeGeneralRankingSessionHistory(savedSession);
    session.message = verificationIssue
      ? `Pontuação gravada no Ranking Geral, mas a conferência do histórico falhou: ${verificationIssue} Ela foi mantida visível nesta tela; não salve novamente antes de conferir.`
      : `Pontuação gravada e confirmada no banco: ${result.teamCount} equipes em ${formatRankingSessionDate(session.date)}, às ${session.hour}h. O histórico e os totais do ranking foram atualizados.`;
    $('ffRankingHistoryTitle')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setNotice(verificationIssue ? 'error' : 'success', session.message);
  } catch (error) {
    if (savedSession) {
      mergeGeneralRankingSessionHistory(savedSession);
      session.message = `Pontuação gravada no Ranking Geral, mas não consegui atualizar a tela: ${error.message || 'erro de atualização'}. Não salve novamente antes de conferir o histórico.`;
      setNotice('error', session.message);
    } else {
      const message = error.message || 'erro de gravação';
      if (/já está vinculada a um ID|ID correto da equipe/i.test(message)) {
        session.reviewed = false;
        const review = $('ffRankingTableConfirm');
        if (review) review.checked = false;
        session.identityError = '';
        session.message = `${message} Vou atualizar as opções de vínculo para você escolher o ID certo.`;
        await refreshRankingTableIdentityOptions();
        setNotice('error', session.message);
      } else {
        session.message = `Não foi possível salvar no Ranking Geral: ${message}`;
      }
    }
  } finally {
    session.busy = false;
    updateRankingTableImportUI();
  }
}

async function exportMatchResultJpeg() {
  const data = matchResultViewState();
  if (!data.canExport) return;
  const bitmap = await createImageBitmap(matchResultState.template.blob);
  const logoBitmaps = new Map();
  const missingCustomLogos = [];
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('O navegador não conseguiu preparar a imagem.');
    context.drawImage(bitmap, 0, 0);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    const fontLoad = document.fonts.load(`700 ${Math.round(bitmap.width * 0.02)}px Stapel`);

    const {
      logoCenterX: logoX,
      logoSize,
      teamNameCenterX: nameX,
      teamNameMaxWidth: maxNameWidth,
      winsCenterX: winsX,
      killsCenterX: killsX,
      pointsCenterX: pointsX,
    } = getModoLigaTemplateLayout(bitmap.width);
    const teamLogoCatalog = getModoLigaLogoCatalogForRoster(matchResultState.roster);
    const customLogoSources = new Map();
    const customLogoTeamNames = new Map();
    for (const team of data.standings.slice(0, 15)) {
      const customLogo = team.logoAsset || teamLogoCatalog.get(matchResultTeamKey(team.teamName));
      if (!customLogo) continue;
      const cacheKey = customLogo.source === 'spec'
        ? `spec:${customLogo.code}`
        : customLogo.storagePath || customLogo.logoUrl;
      customLogoSources.set(cacheKey, customLogo);
      if (!customLogoTeamNames.has(cacheKey)) customLogoTeamNames.set(cacheKey, []);
      customLogoTeamNames.get(cacheKey).push(team.teamName);
    }

    const loadCustomLogoResults = async () => {
      let proxiedLogoBlobs = new Map();
      if (isReplitPreviewOrigin()) {
        const urls = [...new Set([...customLogoSources.values()]
          .filter(customLogo => !customLogo.blob && isFirebaseStorageLogoUrl(new URL(customLogo.logoUrl)))
          .map(customLogo => customLogo.logoUrl))];
        if (urls.length) {
          try {
            proxiedLogoBlobs = await loadLogoBlobsThroughApi(urls);
          } catch { /* Fall back to parallel per-logo proxy requests below. */ }
        }
      }
      return Promise.all([...customLogoSources].map(async ([cacheKey, customLogo]) => {
        try {
          const blob = customLogo.blob || proxiedLogoBlobs.get(customLogo.logoUrl) || null;
          return [cacheKey, await loadLeaderboardLogoBitmap(customLogo.logoUrl, blob)];
        } catch {
          return [cacheKey, null];
        }
      }));
    };

    const [organizationLogo, customLogoResults] = await Promise.all([
      loadLeaderboardLogoBitmap(ORGANIZATION_LOGO_URL),
      loadCustomLogoResults(),
      fontLoad,
    ]);
    logoBitmaps.set('organization', organizationLogo);
    for (const [cacheKey, logoBitmap] of customLogoResults) {
      if (logoBitmap) {
        logoBitmaps.set(cacheKey, logoBitmap);
      } else {
        missingCustomLogos.push(...(customLogoTeamNames.get(cacheKey) || []));
        logoBitmaps.set(cacheKey, organizationLogo);
      }
    }

    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (const [index, team] of data.standings.slice(0, 15).entries()) {
      const y = getModoLigaTemplateRowCenter(bitmap.height, index);
      const logoCenterY = getModoLigaLeaderboardLogoCenterY(bitmap.height, index);
      const customLogo = team.logoAsset || teamLogoCatalog.get(matchResultTeamKey(team.teamName));
      let teamLogo = organizationLogo;
      if (customLogo) {
        const cacheKey = customLogo.source === 'spec'
          ? `spec:${customLogo.code}`
          : customLogo.storagePath || customLogo.logoUrl;
        teamLogo = logoBitmaps.get(cacheKey) || organizationLogo;
      }
      const logoRect = getCenteredContainRect(
        teamLogo.width,
        teamLogo.height,
        logoX,
        logoCenterY,
        logoSize * 0.80,
        logoSize * 0.80,
      );
      context.drawImage(teamLogo, logoRect.x, logoRect.y, logoRect.width, logoRect.height);

      let fontSize = Math.round(bitmap.width * 0.0185);
      const name = team.teamName.toLocaleUpperCase('pt-BR');
      context.fillStyle = '#fff';
      context.font = `700 ${fontSize}px Stapel, Arial, sans-serif`;
      while (fontSize > 12 && context.measureText(name).width > maxNameWidth) {
        fontSize -= 1;
        context.font = `700 ${fontSize}px Stapel, Arial, sans-serif`;
      }
      context.fillText(name, nameX, y, maxNameWidth);

      context.font = `700 ${Math.round(bitmap.width * 0.019)}px Stapel, Arial, sans-serif`;
      context.fillStyle = '#fff';
      context.fillText(String(team.wins), winsX, y);
      context.fillText(String(team.kills), killsX, y);
      context.fillStyle = '#10201e';
      context.fillText(String(team.points), pointsX, y);
    }

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) throw new Error('O navegador não conseguiu gerar o JPEG.');
    triggerBlobDownload(blob, `freitas-${matchResultState.eventType}-leaderboard.jpg`);
    let rankingWarning = '';
    if (matchResultState.eventType === 'modo-liga' && !readOnly()) {
      try {
        const result = await persistMatchResultGeneralRanking(data);
        matchResultState.exportMessage =
          `Ranking Geral atualizado: ${result.teamCount} equipes em ${result.date}, ${result.hour}h.${result.logoWarning}`;
      } catch (error) {
        rankingWarning = `Imagem exportada, mas o Ranking Geral não foi atualizado: ${error.message || 'erro de gravação'}`;
      }
    }
    const fallbackNote = missingCustomLogos.length
      ? ` ${missingCustomLogos.length} logo(s) personalizada(s) não carregaram (${[...new Set(missingCustomLogos)].join(', ')}) e foram substituídas pela Freitas.`
      : '';
    if (rankingWarning) {
      matchResultState.exportMessage = `${rankingWarning}${fallbackNote}`;
    } else if (!matchResultState.exportMessage.startsWith('Ranking Geral atualizado:')) {
      matchResultState.exportMessage = `Imagem exportada com ${data.standings.length} equipes e ${matchResultState.dropCount} ${matchResultState.dropCount === 1 ? 'queda' : 'quedas'}.${fallbackNote}`;
    }
  } finally {
    const organizationLogo = logoBitmaps.get('organization');
    for (const logoBitmap of new Set(logoBitmaps.values())) {
      if (logoBitmap !== organizationLogo) logoBitmap.close?.();
    }
    organizationLogo?.close?.();
    bitmap.close?.();
    render();
  }
}

async function exportModoLigaTop3Jpeg() {
  const data = matchResultViewState();
  if (matchResultState.eventType !== 'modo-liga' || !data.canExportTop3) return;

  const templateResponse = await fetch(MODO_LIGA_TOP3_TEMPLATE_URL);
  if (!templateResponse.ok) throw new Error('O banner Top 3 do Modo Liga não carregou.');
  const bitmap = await createImageBitmap(await templateResponse.blob());
  const logoBitmaps = new Map();
  let questionMarkCount = 0;
  const missingCustomLogos = [];
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('O navegador não conseguiu preparar o banner Top 3.');
    context.drawImage(bitmap, 0, 0);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';

    const questionMark = await loadLogoBitmap(MODO_LIGA_TOP3_PLACEHOLDER_URL);
    logoBitmaps.set('placeholder', questionMark);
    const positions = getModoLigaTop3LogoLayout(bitmap.width, bitmap.height);
    const topThree = getModoLigaTop3Teams(
      data.standings,
      getModoLigaLogoCatalogForRoster(matchResultState.roster),
    ).map(team => ({
      ...team,
      customLogo: team.logoAsset || team.customLogo,
    }));

    for (const [index, team] of topThree.entries()) {
      let logo = questionMark;
      if (team.customLogo) {
        const cacheKey = team.customLogo.source === 'spec'
          ? `spec:${team.customLogo.code}`
          : `custom:${team.customLogo.storagePath || team.customLogo.logoUrl || matchResultTeamKey(team.teamName)}`;
        if (!logoBitmaps.has(cacheKey)) {
          try {
            logoBitmaps.set(
              cacheKey,
              await loadLogoBitmap(team.customLogo.logoUrl, team.customLogo.blob),
            );
          } catch {
            logoBitmaps.set(cacheKey, questionMark);
            missingCustomLogos.push(team.teamName);
          }
        }
        logo = logoBitmaps.get(cacheKey);
      } else {
        questionMarkCount += 1;
      }
      if (logo === questionMark && team.customLogo) questionMarkCount += 1;

      const { centerX, centerY, size } = positions[index];
      const logoRect = getCenteredContainRect(
        logo.width,
        logo.height,
        centerX,
        centerY,
        size,
        size,
      );
      context.drawImage(logo, logoRect.x, logoRect.y, logoRect.width, logoRect.height);
    }

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) throw new Error('O navegador não conseguiu gerar o banner Top 3.');
    triggerBlobDownload(blob, 'freitas-modo-liga-top-3.jpg');
    let rankingWarning = '';
    try {
      const result = await persistMatchResultGeneralRanking(data);
      matchResultState.exportMessage =
        `Ranking Geral atualizado: ${result.teamCount} equipes em ${result.date}, ${result.hour}h.${result.logoWarning}`;
    } catch (error) {
      rankingWarning = `Banner exportado, mas o Ranking Geral não foi atualizado: ${error.message || 'erro de gravação'}`;
    }
    const missingNote = missingCustomLogos.length
      ? ` Logo(s) sem carregamento: ${missingCustomLogos.join(', ')}.`
      : '';
    if (rankingWarning) {
      matchResultState.exportMessage = `${rankingWarning}${missingNote}`;
    } else if (!matchResultState.exportMessage.startsWith('Ranking Geral atualizado:')) {
      matchResultState.exportMessage = `Banner Top 3 exportado. ${questionMarkCount} time(s) aparecem com ponto de interrogação por não terem uma logo disponível.${missingNote}`;
    }
  } finally {
    for (const logoBitmap of new Set(logoBitmaps.values())) logoBitmap.close?.();
    bitmap.close?.();
    render();
  }
}

async function exportMatchResultLiveTableJpeg() {
  const data = matchResultViewState();
  if (!data.canExportFreitasArtworks) return;
  let logoData = null;
  try {
    logoData = await loadMatchResultArtworkLogoBitmaps(data.standings);
    const blob = await renderMatchResultLiveTable(data.standings, logoData.byTeamName);
    triggerBlobDownload(blob, `freitas-${matchResultState.eventType}-tabela-live.jpg`);
    const fallbackNote = logoData.missingNames.length
      ? ` ${logoData.missingNames.length} logo(s) não carregaram e foram substituídas pela Freitas.`
      : '';
    matchResultState.exportMessage = `Tabela formato live exportada com os dados dos ${matchResultState.dropCount} logs revisados.${fallbackNote}`;
  } finally {
    closeMatchResultArtworkLogoBitmaps(logoData);
    render();
  }
}

async function selectMatchResultObsTarget(targetKey) {
  if (!supportsMatchResultObsFileAccess()) {
    matchResultObsFileStatus = 'A gravação direta exige Chrome ou Edge atualizado. Os downloads continuam disponíveis.';
    render();
    return;
  }
  try {
    const handle = await selectMatchResultObsFile(targetKey);
    matchResultObsFileHandles.set(targetKey, handle);
    matchResultObsFileNames.set(targetKey, handle.name);
    matchResultObsFileMessages.set(targetKey, `Arquivo vinculado: ${handle.name}.`);
    matchResultState.exportMessage = '';
  } catch (error) {
    if (error?.name === 'AbortError') return;
    if (isMatchResultObsFilePickerFrameError(error)) {
      matchResultObsFileFrameBlocked = true;
      matchResultObsFileStatus =
        'O Preview do Replit bloqueia o seletor dentro do iframe. Abra este painel em uma aba normal para vincular os arquivos.';
      matchResultObsFileMessages.set(targetKey, 'Abra o painel em uma aba normal do navegador para vincular este arquivo.');
    } else {
      matchResultObsFileMessages.set(targetKey, error.message || 'Não foi possível selecionar este arquivo do OBS.');
    }
  }
  render();
}

async function writeMatchResultObsTargets(targetKeys, busyKey, createBlobs, successMessage) {
  if (matchResultObsFileBusyTarget) return;
  if (!supportsMatchResultObsFileAccess()) {
    throw new Error('A gravação direta exige Chrome ou Edge atualizado. Use os botões de download para salvar as imagens.');
  }
  const missingTargets = targetKeys.filter(key => !matchResultObsFileHandles.has(key));
  if (missingTargets.length) {
    throw new Error(`Vincule primeiro os arquivos do OBS: ${missingTargets.map(key => MATCHRESULT_OBS_TARGET_LABELS[key]).join(', ')}.`);
  }
  const handles = targetKeys.map(key => matchResultObsFileHandles.get(key));
  matchResultObsFileBusyTarget = busyKey;
  try {
    await Promise.all(handles.map(handle => requestMatchResultObsFileWritePermission(handle)));
    targetKeys.forEach(key => matchResultObsFileMessages.set(key, 'Preparando a imagem…'));
    render();
    const blobs = await createBlobs();
    if (!Array.isArray(blobs) || blobs.length !== targetKeys.length) {
      throw new Error('Não foi possível gerar todas as imagens selecionadas para o OBS.');
    }
    await Promise.all(targetKeys.map((key, index) =>
      writeMatchResultObsFile(key, handles[index], blobs[index]),
    ));
    targetKeys.forEach((key, index) =>
      matchResultObsFileMessages.set(key, `Atualizado: ${handles[index].name}.`),
    );
    matchResultState.exportMessage = successMessage(handles);
  } catch (error) {
    targetKeys.forEach(key =>
      matchResultObsFileMessages.set(key, `Falha ao atualizar: ${error.message || 'erro de gravação'}.`),
    );
    throw error;
  } finally {
    matchResultObsFileBusyTarget = '';
    render();
  }
}

async function exportMatchResultAllObsFiles() {
  const data = matchResultViewState();
  if (!data.canExportFreitasArtworks) return;
  if (!data.canExportMvpArtwork) {
    throw new Error('A atualização do OBS aguarda três jogadores MVP identificados nos logs revisados.');
  }
  const firstTwoDrops = [0, 1].every(index =>
    data.postDropExports.find(item => item.index === index)?.available,
  );
  if (!firstTwoDrops) {
    throw new Error('Confirme os logs das quedas 1 e 2 antes de atualizar as artes do OBS.');
  }
  const targetKeys = [
    MATCHRESULT_OBS_TARGETS.liveTable,
    MATCHRESULT_OBS_TARGETS.mvp,
    MATCHRESULT_OBS_TARGETS.postDrop1P1,
    MATCHRESULT_OBS_TARGETS.postDrop1P2,
    MATCHRESULT_OBS_TARGETS.postDrop2P1,
    MATCHRESULT_OBS_TARGETS.postDrop2P2,
  ];
  await writeMatchResultObsTargets(
    targetKeys,
    'all',
    async () => {
      const blobs = [];
      const liveLogoData = await loadMatchResultArtworkLogoBitmaps(data.standings);
      try {
        blobs.push(await renderMatchResultLiveTable(data.standings, liveLogoData.byTeamName));
      } finally {
        closeMatchResultArtworkLogoBitmaps(liveLogoData);
      }
      blobs.push(await renderMatchResultMvp(data.mvpPlayers.slice(0, 3)));
      for (const dropIndex of [0, 1]) {
        const dropStandings = calculateMatchResultSingleDropStandings(
          matchResultState.drops[dropIndex],
          matchResultState.roster,
        );
        if (!dropStandings.length) {
          throw new Error(`Não foi possível preparar as imagens da Queda ${dropIndex + 1}.`);
        }
        const dropStandingsWithLogos = applyMatchResultStandingsLogos(
          dropStandings,
          data.rosterDraft,
          data.organizationLogoUrl,
        );
        const logoData = await loadMatchResultArtworkLogoBitmaps(dropStandingsWithLogos);
        try {
          blobs.push(...await renderMatchResultPostDropPair(
            dropStandingsWithLogos,
            logoData.byTeamName,
          ));
        } finally {
          closeMatchResultArtworkLogoBitmaps(logoData);
        }
      }
      return blobs;
    },
    () => 'As seis artes do OBS foram atualizadas: tabela live, MVP e P1/P2 das quedas 1 e 2.',
  );
}

async function exportMatchResultPostDropImages(dropIndex) {
  const data = matchResultViewState();
  const dropExport = data.postDropExports.find(item => item.index === dropIndex);
  if (!dropExport?.available) return;
  const sourceDrop = matchResultState.drops[dropIndex];
  const dropStandings = calculateMatchResultSingleDropStandings(
    sourceDrop,
    matchResultState.roster,
  );
  if (!dropStandings.length) return;
  const dropStandingsWithLogos = applyMatchResultStandingsLogos(
    dropStandings,
    data.rosterDraft,
    data.organizationLogoUrl,
  );
  let logoData = null;
  try {
    logoData = await loadMatchResultArtworkLogoBitmaps(dropStandingsWithLogos);
    const [page1, page2] = await renderMatchResultPostDropPair(
      dropStandingsWithLogos,
      logoData.byTeamName,
    );
    const prefix = `freitas-${matchResultState.eventType}-pos-queda`;
    const dropNumber = dropIndex + 1;
    triggerBlobDownload(page1, `${prefix}-queda-${dropNumber}-p1.png`);
    triggerBlobDownload(page2, `${prefix}-queda-${dropNumber}-p2.png`);
    const fallbackNote = logoData.missingNames.length
      ? ` ${logoData.missingNames.length} logo(s) não carregaram e foram substituídas pela Freitas.`
      : '';
    matchResultState.exportMessage =
      `Pós-queda P1 e P2 da Queda ${dropNumber} exportados em ordem de pontos daquela queda.${fallbackNote}`;
  } finally {
    closeMatchResultArtworkLogoBitmaps(logoData);
    render();
  }
}

async function exportMatchResultMvpJpeg() {
  const data = matchResultViewState();
  if (!data.canExportMvpArtwork) return;
  const blob = await renderMatchResultMvp(data.mvpPlayers.slice(0, 3));
  triggerBlobDownload(blob, `freitas-${matchResultState.eventType}-mvp.jpg`);
  matchResultState.exportMessage =
    `Banner MVP exportado com os três jogadores que somaram mais abates nos logs revisados.`;
  render();
}

async function loadTemplate() {
  state.template = null;
  state.templateName = '';
  state.error = '';
  try {
    const template = IMAGE_EVENT_TEMPLATES[state.event];
    if (!template) throw new Error('Não existe uma tabela oficial configurada para este evento.');
    const response = await fetch(template.assetUrl);
    if (!response.ok) {
      const eventName = EVENTS.find(([, key]) => key === state.event)?.[0] || 'este evento';
      throw new Error(`A tabela oficial de ${eventName} não carregou.`);
    }
    state.template = await response.blob();
    state.templateName = template.name;
  } catch (error) {
    state.template = null;
    state.templateName = '';
    state.error = error.message || 'Não foi possível carregar a tabela oficial deste evento.';
  }
}
export function parseRoster(text) {
  const parsed = new Map();
  String(text || '').split(/\r?\n/).forEach(line => {
    const normalizedLine = line.normalize('NFKC')
      .replace(/[ႽᏞⲞƬⲟƭ]/gu, character => ({
        'Ⴝ': 'S',
        'Ꮮ': 'L',
        'Ⲟ': 'O',
        'Ƭ': 'T',
        'ⲟ': 'o',
        'ƭ': 't',
      })[character] || character)
      .trim().replace(
      /^[\s\u200b\ufeff\p{M}\p{P}\p{S}\p{Extended_Pictographic}\u200d\ufe0e\ufe0f]+(?=(?:slot\b|time\b|team\b|\d{1,2}\s*[,;:.\-]|[a-l]\s*[,;:.\-]))/iu,
      '',
    );
    if (/^(?:slot|time|team|position|posi[cç][aã]o|rank)\s*[,;|]\s*(?:equipe|team|nome(?:\s+da\s+equipe)?|name)\b/iu.test(normalizedLine)) return;
    const prefixedEntry = normalizedLine.match(
      /^(?:slot|time|team)\s*([0-9]{1,2}|[a-l])\s*(?:[,;:.\-]\s*|\s+)(.+?)\s*$/iu,
    );
    const numberedEntry = normalizedLine.match(/^([0-9]{1,2})\s*(?:[,;:.\-]\s*|\s+)(.+?)\s*$/u);
    const letteredEntry = normalizedLine.match(/^([a-l])\s*[,;:.\-]\s*(.+?)\s*$/iu);
    const match = prefixedEntry || numberedEntry || letteredEntry;
    if (!match) return;
    const slot = /^\d{1,2}$/u.test(match[1])
      ? Number(match[1])
      : match[1].toLocaleUpperCase('en-US').charCodeAt(0) - 64;
    const name = match[2]
      .trim()
      .replace(/[\s\u200b\ufeff]*[\p{Extended_Pictographic}\u200d\ufe0e\ufe0f]+[\s\u200b\ufeff]*$/gu, '')
      .trim();
    if (Number.isInteger(slot) && slot >= 1 && slot <= 12 && name) parsed.set(slot, name);
  });
  return Array.from({ length: 12 }, (_, i) => ({ slot: i + 1, teamName: parsed.get(i + 1) || '' }));
}
function normalizeOfficialTeamName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/\s+/g, ' ')
    .trim();
}
export function getOfficialRosterFingerprint(teams) {
  return JSON.stringify((Array.isArray(teams) ? teams : [])
    .map(team => [Number(team.slot), normalizeOfficialTeamName(team.teamName)])
    .sort((a, b) => a[0] - b[0]));
}
export function buildConfirmedPreviousDropReferences(drops, currentDropIndex, teams) {
  const currentIndex = Number.isInteger(currentDropIndex) ? Math.max(0, currentDropIndex) : 0;
  const fingerprint = getOfficialRosterFingerprint(teams);
  return (Array.isArray(drops) ? drops : [])
    .slice(0, currentIndex)
    .flatMap((drop, index) => {
      if (!drop?.analyzed || !drop.reviewed || drop.rosterFingerprint !== fingerprint
          || !Array.isArray(drop.placements)) return [];
      const placements = drop.placements.flatMap(placement => {
        const slot = Number(placement?.slot);
        if (!Number.isInteger(slot) || slot < 1 || slot > 12) return [];
        const players = [...new Set((Array.isArray(placement.players) ? placement.players : [])
          .map(player => String(player?.name || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 80))
          .filter(Boolean))].slice(0, 6).map(name => ({ name }));
        return players.length ? [{ slot, players }] : [];
      });
      return placements.length
        ? [{ dropNumber: index + 1, confirmed: true, placements }]
        : [];
    });
}
function getRosterValidationIssue(teams = state.teams) {
  if (!Array.isArray(teams) || teams.length !== 12 || teams.some(team => !String(team?.teamName || '').trim())) {
    return 'Preencha os 12 nomes para liberar a lista oficial.';
  }
  const names = teams.map(team => normalizeOfficialTeamName(team.teamName));
  if (new Set(names).size !== 12) {
    return 'Há nomes de equipe repetidos. Corrija a lista para continuar.';
  }
  return '';
}
export function getAutoConfirmedRosterFingerprint(teams) {
  return getRosterValidationIssue(teams) ? '' : getOfficialRosterFingerprint(teams);
}
function syncRosterConfirmation() {
  const nextFingerprint = getAutoConfirmedRosterFingerprint(state.teams);
  if (state.confirmedRosterFingerprint !== nextFingerprint) {
    state.drops.forEach(drop => { if (drop.analyzed) drop.reviewed = false; });
  }
  state.confirmedRosterFingerprint = nextFingerprint;
}
function hasCompleteRoster() {
  return !getRosterValidationIssue();
}
function isRosterConfirmed() {
  const fingerprint = getOfficialRosterFingerprint(state.teams);
  return hasCompleteRoster() && state.confirmedRosterFingerprint === fingerprint;
}
function renderRosterConfirmation() {
  const status = $('ffRosterConfirmStatus');
  if (!status) return;
  syncRosterConfirmation();
  const issue = getRosterValidationIssue();
  const confirmed = isRosterConfirmed();
  status.textContent = confirmed
    ? 'Lista completa confirmada automaticamente; será usada em todas as quedas.'
    : issue || 'A lista é confirmada automaticamente quando os 12 slots estiverem completos e sem duplicatas.';
  status.classList.toggle('confirmed', confirmed);
}
function canAnalyzeDrop(drop) {
  return !state.busy && state.slotImages.length === 3 && !!drop.resultImages.length &&
    hasCompleteRoster() && isRosterConfirmed();
}
function validateImageFiles(files, maxCount) {
  if (!files.length || files.length > maxCount) throw new Error(`Selecione de 1 a ${maxCount} imagens para esta etapa.`);
  if (files.some(file => !SUPPORTED_IMAGES.has(file.type))) throw new Error('Use imagens PNG, JPG ou WebP.');
}
function saveActiveSession() {
  sessions.set(state.event, {
    event: state.event,
    dropsCount: state.dropsCount,
    teams: state.teams,
    rosterText: state.rosterText,
    confirmedRosterFingerprint: state.confirmedRosterFingerprint,
    rosterImages: state.rosterImages,
    slotImages: state.slotImages,
    drops: state.drops,
    activeDrop: state.activeDrop,
  });
}
export function getImageDropValidationIssue(drop, teams) {
  if (!drop?.analyzed || !Array.isArray(drop.placements)) return 'Analise esta queda antes de pontuar.';
  const rosterIssue = getRosterValidationIssue(teams);
  if (rosterIssue) return rosterIssue;
  const positions = new Set();
  const slots = new Set();
  let identifiedTeams = 0;
  for (const placement of drop.placements) {
    const rawSlot = placement.slot;
    if (rawSlot === null || rawSlot === undefined || rawSlot === '') continue;
    const position = Number(placement.position);
    const slot = Number(rawSlot);
    if (!Number.isInteger(position) || position < 1 || position > 12) return 'Corrija as colocações para valores entre 1 e 12.';
    if (!Number.isInteger(slot) || slot < 1 || slot > 12 || !String(teams[slot - 1]?.teamName || '').trim()) return 'Associe cada colocação a um slot com equipe.';
    if (positions.has(position)) return 'Há colocações repetidas nesta queda.';
    if (slots.has(slot)) return 'Há equipes repetidas nesta queda.';
    const individualKills = sumReadablePlayerKills(placement.players);
    if (individualKills === null) return 'Nenhum abate individual legível; não use o total impresso do placar.';
    positions.add(position);
    slots.add(slot);
    identifiedTeams += 1;
  }
  if (identifiedTeams === 0) return 'Associe pelo menos uma equipe a um slot para pontuar; linhas sem slot ficam zeradas.';
  return '';
}
function dropApprovalIssue(drop) {
   if (!isRosterConfirmed()) return 'A lista oficial precisa ter 12 nomes únicos.';
  if (drop.rosterFingerprint !== getOfficialRosterFingerprint(state.teams)) {
    return 'A lista de slots mudou após a análise. Reanalise esta queda com o mapa confirmado.';
  }
  return getImageDropValidationIssue(drop, state.teams);
}
function dropReviewIssue(drop) {
  const approvalIssue = dropApprovalIssue(drop);
  if (approvalIssue) return approvalIssue;
  if (!drop.reviewed) return 'Confira os dados identificados e confirme esta queda.';
  return '';
}
function dropStatusLabel(drop) {
  if (!drop.analyzed) return 'Pendente';
   if (!isRosterConfirmed()) return 'Complete a lista';
  if (drop.rosterFingerprint !== getOfficialRosterFingerprint(state.teams)) return 'Reanalisar';
  if (getImageDropValidationIssue(drop, state.teams)) return 'Corrigir dados';
  return drop.reviewed ? 'Confirmada' : 'Aguardando revisão';
}
function refreshDropTabs() {
  const tabs = $('ffDropTabs');
  if (!tabs) return;
  tabs.innerHTML = Array.from({ length: state.dropsCount }, (_, i) =>
    `<button type="button" class="ff-drop-tab ${i === state.activeDrop ? 'active' : ''}" data-drop="${i}" ${state.busy ? 'disabled' : ''}>QUEDA ${String(i + 1).padStart(2, '0')}<small>${esc(dropStatusLabel(state.drops[i]))}</small></button>`).join('');
}
function canExport() {
  return !!state.template && isRosterConfirmed() &&
    state.drops.slice(0, state.dropsCount).every(drop => !dropReviewIssue(drop)) &&
    standings().some(row => row.teamName) && !state.busy &&
    (state.event !== 'treino' || (state.rankingDate && state.rankingHour));
}
function exportIssue() {
  if (!state.template) return 'A tabela oficial deste evento não carregou; atualize o painel e tente novamente.';
  if (!hasCompleteRoster()) return 'Preencha os nomes dos 12 slots antes de exportar.';
  if (state.event === 'treino' && (!state.rankingDate || !state.rankingHour)) {
    return 'Selecione a data e o horário do TREINO FREITAS para registrar no Ranking Geral.';
  }
   if (!isRosterConfirmed()) return 'Complete a lista oficial com 12 nomes únicos antes de exportar.';
  const issue = state.drops.slice(0, state.dropsCount).map(dropReviewIssue).find(Boolean);
  return issue || 'O JPEG preserva a proporção do modelo e limita o maior lado a 1080 px.';
}
let rankingPurchaseLogoRows = null;
let rankingPurchaseLogoRowsLoadedAt = 0;
const rankingIdentityRowsCache = new Map();
async function loadRankingPurchaseLogoRows({ forceRefresh = false } = {}) {
  if (!forceRefresh && Array.isArray(rankingPurchaseLogoRows) &&
      Date.now() - rankingPurchaseLogoRowsLoadedAt < 5 * 60 * 1000) {
    return rankingPurchaseLogoRows;
  }
  const role = String(window.lastAppliedRole || window.adminRoleLower || '').toLowerCase().trim();
  const { collection, getDocs, query, where } =
    await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
  const registrations = collection(window.firebaseDb, 'registrations');
  let registrationsQueries;
  if (role === 'admin') {
    registrationsQueries = [query(
      registrations,
      where('eventType', '==', 'modo-liga'),
    )];
  } else if (['ceo', 'gerente'].includes(role)) {
    registrationsQueries = ['teamLogoUrl', 'teamLogoThumb', 'logoUrl'].map(field => query(
      registrations,
      where(field, '>', ''),
    ));
  } else {
    return [];
  }
  const snapshots = await Promise.all(registrationsQueries.map(getDocs));
  const uniqueRegistrations = new Map();
  for (const snapshot of snapshots) {
    for (const item of snapshot.docs) uniqueRegistrations.set(item.id, item.data());
  }
  rankingPurchaseLogoRows = [...uniqueRegistrations.values()];
  rankingPurchaseLogoRowsLoadedAt = Date.now();
  return rankingPurchaseLogoRows;
}
function rankingHourKey(value) {
  const match = String(value || '').match(/(?:^|\D)(\d{1,2})(?:\s*h|:\d{2}|$)/i);
  return match ? String(Number(match[1])).padStart(2, '0') : '';
}
function rankingRegistrationSlot(registration) {
  for (const value of [registration.slotNumber, registration.slotNum, registration.slot]) {
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  const label = String(registration.slotDisplay || registration.title || '');
  const letter = label.match(/\bletra\s+([a-o])\b/i);
  if (letter) return letter[1].toLocaleUpperCase('en-US').charCodeAt(0) - 64;
  const match = label.match(/(?:slot|vaga)?\s*0*(\d{1,2})\b/i);
  return match ? Number(match[1]) : null;
}
function rankingEventMatchesRegistration(eventType, registration) {
  const type = String(registration.eventType || '').normalize('NFD')
    .replace(/\p{M}/gu, '').toLowerCase();
  const title = String(registration.title || registration.eventName || '').normalize('NFD')
    .replace(/\p{M}/gu, '').toLowerCase();
  if (eventType === 'modo-liga') return type.includes('modo-liga') || type.includes('treino-modo-liga') || title.includes('modo liga');
  return type.includes('treino-freitas') || type.includes('xtreino-tokens') ||
    (title.includes('treino') && title.includes('freitas'));
}
async function loadRankingIdentityRows(eventType, date, { forceRefresh = false } = {}) {
  const role = String(window.lastAppliedRole || window.adminRoleLower || '').toLowerCase().trim();
  if (role === 'admin' && eventType !== 'modo-liga') return [];
  const cacheKey = `${role}:${eventType}:${date}`;
  const cached = rankingIdentityRowsCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.loadedAt < 60_000) return cached.rows;
  const { collection, getDocsFromServer, query, where } =
    await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
  const constraints = [where('date', '==', date)];
  if (role === 'admin') constraints.push(where('eventType', '==', 'modo-liga'));
  const snapshot = await getDocsFromServer(
    query(collection(window.firebaseDb, 'registrations'), ...constraints),
  );
  const rows = snapshot.docs.map(item => item.data());
  rankingIdentityRowsCache.set(cacheKey, { rows, loadedAt: Date.now() });
  return rows;
}
async function getVerifiedRankingTeamIds(registrations) {
  const registrationsWithTeamId = registrations.filter(registration =>
    !registration.rankingTeamId && registration.teamId);
  const teamIds = [...new Set(registrationsWithTeamId
    .map(registration => String(registration.teamId).trim())
    .filter(Boolean))];
  if (!teamIds.length) return new Set();

  const { doc, getDoc } =
    await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
  const verifiedTeamIds = new Set();
  await Promise.all(teamIds.map(async teamId => {
    const matchingRegistrations = registrationsWithTeamId.filter(registration =>
      String(registration.teamId || '').trim() === teamId);
    const snapshot = await getDoc(doc(window.firebaseDb, 'teams', teamId));
    if (!snapshot.exists()) return;
    const profile = snapshot.data() || {};
    const memberUids = Array.isArray(profile.membrosUids) ? profile.membrosUids : [];
    const profileNameKey = generalRankingTeamKey(profile.nome || profile.name || '');
    if (matchingRegistrations.some(registration =>
      profileNameKey === generalRankingTeamKey(registration.teamName || registration.team || registration.squadName) &&
      (profile.capitaoId === registration.userId || memberUids.includes(registration.userId)))) {
      verifiedTeamIds.add(teamId);
    }
  }));
  return verifiedTeamIds;
}

async function loadGeneralRankingTeamIdentityOptions(rows, eventType, date, hour) {
  const teamNames = [...new Set((Array.isArray(rows) ? rows : [])
    .map(row => String(row?.teamName || '').trim())
    .filter(Boolean))];
  if (!teamNames.length) return {};

  const [registrations, existingTeams] = await Promise.all([
    loadRankingIdentityRows(eventType, date, { forceRefresh: true }),
    getGeneralRankingTeamsByNames(window.firebaseDb, teamNames),
  ]);
  const sessionHour = rankingHourKey(hour);
  const requestedNames = new Set(teamNames.map(generalRankingTeamKey));
  const eligibleRegistrations = registrations.filter(registration => {
    const status = String(registration.status || '').toLowerCase();
    const registrationName = generalRankingTeamKey(
      registration.teamName || registration.team || registration.squadName || '',
    );
    return ['paid', 'approved', 'confirmed'].includes(status) &&
      String(registration.date || registration.eventDate || '') === String(date || '') &&
      rankingEventMatchesRegistration(eventType, registration) &&
      rankingHourKey(registration.hour || registration.schedule) === sessionHour &&
      requestedNames.has(registrationName);
  });
  const verifiedTeamIds = await getVerifiedRankingTeamIds(eligibleRegistrations);
  const byName = new Map();
  const addCandidate = (teamName, rankingTeamId, source, totalPoints = null) => {
    const key = generalRankingTeamKey(teamName);
    const id = String(rankingTeamId || '').trim();
    const pointsValue = totalPoints === null || totalPoints === undefined || totalPoints === ''
      ? null
      : Number.isFinite(Number(totalPoints)) ? Number(totalPoints) : null;
    if (!key || !id) return;
    if (!byName.has(key)) byName.set(key, new Map());
    const candidates = byName.get(key);
    const existing = candidates.get(id);
    if (existing) {
      if (!existing.sources.includes(source)) existing.sources.push(source);
      if (pointsValue !== null) existing.totalPoints = pointsValue;
      return;
    }
    candidates.set(id, {
      rankingTeamId: id,
      teamName: String(teamName || '').trim(),
      sources: [source],
      totalPoints: pointsValue,
    });
  };

  for (const team of existingTeams) {
    addCandidate(team.teamName, team.rankingTeamId || team.teamId, 'ranking', team.totalPoints);
  }
  for (const registration of eligibleRegistrations) {
    const teamName = String(registration.teamName || registration.team || registration.squadName || '').trim();
    if (!generalRankingTeamKey(teamName)) continue;
    const rankingTeamId = String(
      registration.rankingTeamId ||
      (verifiedTeamIds.has(String(registration.teamId || '').trim()) ? registration.teamId : '') ||
      accountRankingTeamId(registration.userId, teamName),
    ).trim();
    addCandidate(teamName, rankingTeamId, 'purchase');
  }

  return Object.fromEntries([...byName.entries()].map(([key, candidates]) => [
    key,
    [...candidates.values()].sort((left, right) =>
      Number(right.sources.includes('purchase')) - Number(left.sources.includes('purchase')) ||
      Number(right.totalPoints ?? -1) - Number(left.totalPoints ?? -1) ||
      left.rankingTeamId.localeCompare(right.rankingTeamId)),
  ]));
}

function attachGeneralRankingTeamIdentities(rows) {
  const optionsByName = state.rankingTableImport.identityOptions || {};
  return (Array.isArray(rows) ? rows : []).map(row => {
    const key = generalRankingTeamKey(row?.teamName || '');
    const candidates = optionsByName[key] || [];
    const selectedId = String(row?.rankingTeamId || '').trim();
    if (row?.identityIsManual && selectedId.startsWith('manual_')) return { ...row };
    if (selectedId && candidates.some(candidate => candidate.rankingTeamId === selectedId)) {
      return { ...row, rankingTeamId: selectedId };
    }
    const preferredId = preferredGeneralRankingTeamId(candidates);
    if (preferredId) return { ...row, rankingTeamId: preferredId };
    if (candidates.length > 0) {
      throw new Error(`Identifique o ID correto da equipe "${row.teamName}" antes de salvar.`);
    }
    return { ...row };
  });
}

async function attachMatchResultRankingTeamIdentities(rows, eventType, date, hour) {
  const teamNames = [...new Set((Array.isArray(rows) ? rows : [])
    .map(row => String(row?.teamName || '').trim())
    .filter(Boolean))];
  const names = new Set(teamNames
    .map(teamName => generalRankingTeamKey(teamName))
    .filter(Boolean));
  const [registrations, existingTeams] = await Promise.all([
    loadRankingIdentityRows(eventType, date),
    getGeneralRankingTeamsByNames(window.firebaseDb, teamNames),
  ]);
  const sessionHour = rankingHourKey(hour);
  const eligibleRegistrations = registrations.filter(registration => {
    const status = String(registration.status || '').toLowerCase();
    const key = generalRankingTeamKey(
      registration.teamName || registration.team || registration.squadName || '',
    );
    return ['paid', 'approved', 'confirmed'].includes(status) &&
      String(registration.date || registration.eventDate || '') === String(date || '') &&
      rankingEventMatchesRegistration(eventType, registration) &&
      rankingHourKey(registration.hour || registration.schedule) === sessionHour &&
      names.has(key);
  });
  const verifiedTeamIds = await getVerifiedRankingTeamIds(eligibleRegistrations);
  const candidatesByName = new Map();
  for (const team of existingTeams) {
    const key = generalRankingTeamKey(team.teamName || '');
    const rankingTeamId = String(team.rankingTeamId || team.teamId || '').trim();
    if (!key || !rankingTeamId) continue;
    const candidates = candidatesByName.get(key) || [];
    candidates.push({ rankingTeamId, source: 'ranking', slot: null });
    candidatesByName.set(key, candidates);
  }
  for (const registration of eligibleRegistrations) {
    const teamName = String(registration.teamName || registration.team || registration.squadName || '').trim();
    const key = generalRankingTeamKey(teamName);
    const rankingTeamId = String(
      registration.rankingTeamId ||
      (verifiedTeamIds.has(String(registration.teamId || '').trim()) ? registration.teamId : '') ||
      accountRankingTeamId(registration.userId, teamName),
    ).trim();
    if (!key || !rankingTeamId) continue;
    const candidates = candidatesByName.get(key) || [];
    candidates.push({ rankingTeamId, source: 'purchase', slot: rankingRegistrationSlot(registration) });
    candidatesByName.set(key, candidates);
  }

  return (Array.isArray(rows) ? rows : []).map(row => {
    const key = generalRankingTeamKey(row?.teamName || '');
    const candidates = candidatesByName.get(key) || [];
    const slot = Number(row?.slot) || null;
    const purchaseCandidates = candidates.filter(candidate => candidate.source === 'purchase');
    const slotCandidates = slot ? purchaseCandidates.filter(candidate => candidate.slot === slot) : [];
    const relevantPurchases = slotCandidates.length ? slotCandidates : purchaseCandidates;
    const existingIds = [...new Set(candidates
      .filter(candidate => candidate.source === 'ranking')
      .map(candidate => candidate.rankingTeamId))];
    const registeredIds = [...new Set(relevantPurchases.map(candidate => candidate.rankingTeamId))];
    const selectedId = String(row?.rankingTeamId || '').trim();
    const rankingTeamId = resolveMatchResultRankingTeamId({
      existingRankingTeamIds: existingIds,
      registeredTeamIds: registeredIds,
      selectedTeamId: selectedId,
    });
    if (rankingTeamId) return { ...row, rankingTeamId };
    if (existingIds.length > 1) {
      throw new Error(
        `A equipe "${row.teamName}" tem mais de um ID no Ranking Geral. Revise a associação do slot ${slot || 'correspondente'} antes de salvar.`,
      );
    }
    if (registeredIds.length > 1) {
      throw new Error(
        `A equipe "${row.teamName}" tem mais de um ID nas compras deste horário. Revise a associação do slot ${slot || 'correspondente'} antes de salvar.`,
      );
    }
    return { ...row };
  });
}

async function refreshRankingTableIdentityOptions({ clearAutomaticSelections = false } = {}) {
  const session = state.rankingTableImport;
  if (!session.rows.length) return;
  const requestId = ++session.identityRequestId;
  if (!window.firebaseDb) {
    session.identityLoading = false;
    session.identityOptions = {};
    session.identityError = 'O banco do Ranking não está disponível para consultar os IDs.';
    session.message = session.identityError;
    session.rowsVersion += 1;
    updateRankingTableImportUI();
    return;
  }

  if (clearAutomaticSelections) {
    session.rows = session.rows.map(row => (
      row.identitySource === 'auto'
        ? { ...row, rankingTeamId: '', identitySource: '' }
        : row
    ));
  }
  session.identityLoading = true;
  session.identityError = '';
  session.message = 'Conferindo os IDs das equipes para não misturar times com nomes iguais…';
  updateRankingTableImportUI();

  try {
    session.identityOptions = await loadGeneralRankingTeamIdentityOptions(
      session.rows,
      session.eventType,
      session.date,
      session.hour,
    );
    if (requestId !== session.identityRequestId) return;
    session.rows = session.rows.map(row => {
      if (row.identityIsManual && String(row.rankingTeamId || '').startsWith('manual_')) return row;
      const options = session.identityOptions[generalRankingTeamKey(row.teamName)] || [];
      const selectedId = String(row.rankingTeamId || '').trim();
      if (
        row.identitySource === 'selected' &&
        options.some(option => option.rankingTeamId === selectedId)
      ) return row;
       const preferredId = preferredGeneralRankingTeamId(options);
       if (preferredId) {
         return { ...row, rankingTeamId: preferredId, identitySource: 'auto' };
      }
      return { ...row, rankingTeamId: '', identitySource: '' };
    });
    session.message = rankingTableIdentityReviewMessage(session);
  } catch (error) {
    if (requestId !== session.identityRequestId) return;
    session.identityError = `Não foi possível consultar os IDs das equipes: ${error.message || 'erro de leitura'}`;
    session.message = session.identityError;
  } finally {
    if (requestId !== session.identityRequestId) return;
    session.identityLoading = false;
    session.rowsVersion += 1;
    updateRankingTableImportUI();
  }
}

async function attachGeneralRankingLogos(rows) {
  const roster = (Array.isArray(rows) ? rows : []).map((row, index) => ({
    slot: Number(row.slot) || index + 1,
    teamName: String(row.teamName || '').trim(),
  })).filter(team => team.teamName);
  if (!roster.length) return rows;
  await loadModoLigaLogoCatalog();
  const registrations = matchResultState.purchaseLogoRows?.length
    ? matchResultState.purchaseLogoRows
    : await loadRankingPurchaseLogoRows();
  const purchaseCatalog = buildModoLigaPurchaseLogoCatalog(registrations, roster);
  return rows.map(row => {
    const key = matchResultTeamKey(row.teamName);
    const carriedLogo = row.logoUrl
      ? {
          logoUrl: row.logoUrl,
          storagePath: row.storagePath || '',
          source: row.logoSource || '',
          updatedAtMs: Number(row.logoUpdatedAt || 0),
        }
      : null;
    const bestLogo = resolveModoLigaTeamLogo({
      manualLogo: modoLigaLogoCatalog.get(key) || (carriedLogo?.source === 'custom' ? carriedLogo : null),
      purchaseLogo: purchaseCatalog.get(key) || (carriedLogo?.source === 'purchase' ? carriedLogo : null),
      specLogo: carriedLogo?.source === 'spec' ? carriedLogo : null,
      associationLogo: modoLigaLogoAssociationCatalog.get(key) ||
        (carriedLogo?.source === 'association' ? carriedLogo : null),
      preferNewest: true,
    });
    return bestLogo?.logoUrl
      ? {
          ...row,
          logoUrl: bestLogo.logoUrl,
          logoSource: bestLogo.source,
          logoUpdatedAt: Number(bestLogo.updatedAtMs || 0),
        }
      : row;
  });
}
async function buildGeneralRankingLogoCatalog(teams) {
  await loadModoLigaLogoCatalog();
  const registrations = await loadRankingPurchaseLogoRows();
  const eligibleStatuses = new Set(['paid', 'approved', 'confirmed']);
  const purchaseCatalog = new Map();
  for (const registration of registrations) {
    if (!eligibleStatuses.has(String(registration?.status || '').toLowerCase().trim())) continue;
    const teamName = String(registration.teamName || registration.team || registration.squadName || '').trim();
    const logoUrl = String(registration.teamLogoUrl || registration.teamLogoThumb || registration.logoUrl || '').trim();
    const key = matchResultTeamKey(teamName);
    if (!key || !logoUrl) continue;
    const timestamp = registrationLogoTimestampMs(registration);
    const current = purchaseCatalog.get(key);
    if (!current || timestamp > current.timestamp) {
      purchaseCatalog.set(key, {
        teamName,
        logoUrl,
        storagePath: String(registration.teamLogoStoragePath || ''),
        timestamp,
        updatedAtMs: timestamp,
      });
    }
  }
  return Object.fromEntries((Array.isArray(teams) ? teams : []).flatMap(team => {
    const key = String(team?.key || matchResultTeamKey(team?.teamName) || '');
    if (!key) return [];
    const bestLogo = resolveModoLigaTeamLogo({
      manualLogo: modoLigaLogoCatalog.get(key),
      purchaseLogo: purchaseCatalog.get(key),
      associationLogo: modoLigaLogoAssociationCatalog.get(key),
      preferNewest: true,
    });
    return bestLogo?.logoUrl
      ? [[key, {
          logoUrl: bestLogo.logoUrl,
          logoSource: bestLogo.source,
          logoUpdatedAt: Number(bestLogo.updatedAtMs || 0),
        }]]
      : [];
  }));
}

async function synchronizeRankingLogos() {
  const button = $('ffSyncRankingLogos');
  const status = $('ffRankingLogoSyncStatus');
  if (!button || !status || button.disabled) return;
  if (!canOpen() || readOnly()) {
    status.textContent = 'Seu perfil não pode atualizar as logos do Ranking Geral.';
    return;
  }
  if (!window.firebaseDb || !window.firebaseAuth?.currentUser) {
    status.textContent = 'Entre novamente no painel para sincronizar as logos.';
    return;
  }
  if (!window.confirm(
    'Buscar logos em compras aprovadas e associações SPEC já salvas? A ação atualiza apenas a logo da equipe e não altera pontos, nomes nem IDs.',
  )) return;

  button.disabled = true;
  button.textContent = 'Buscando logos…';
  status.textContent = 'Consultando compras aprovadas e associações SPEC…';
  try {
    await loadModoLigaLogoCatalog(true);
    if (!modoLigaLogoCatalogLoaded) {
      throw new Error('Não foi possível carregar as logos manuais e associações SPEC.');
    }
    const registrations = await loadRankingPurchaseLogoRows({ forceRefresh: true });
    const savedLogoSources = [
      ...modoLigaLogoCatalog.values(),
      ...modoLigaLogoAssociationCatalog.values(),
    ];
    const candidateTeams = buildGeneralRankingLogoSyncTeams(registrations, savedLogoSources);
    if (!candidateTeams.length) {
      status.textContent = 'Não encontrei logos aprovadas ou associações SPEC para sincronizar.';
      return;
    }

    const rankingRows = await getGeneralRankingTeamsByNames(
      window.firebaseDb,
      candidateTeams.map(team => team.teamName),
    );
    const rankingIdsByName = new Set(rankingRows
      .filter(team => String(team.rankingTeamId || team.teamId || '').trim())
      .map(team => matchResultTeamKey(team.teamName)));
    const idCandidates = buildGeneralRankingIdLogoCandidates(registrations, rankingRows)
      .flatMap(candidate => {
        const key = matchResultTeamKey(candidate.teamName);
        const logo = resolveModoLigaTeamLogo({
          manualLogo: modoLigaLogoCatalog.get(key),
          purchaseLogo: candidate,
          associationLogo: modoLigaLogoAssociationCatalog.get(key),
          preferNewest: true,
        });
        return logo ? [{ ...candidate, ...logo }] : [];
      });
    const unlinkedNameCandidates = candidateTeams.filter(team => !rankingIdsByName.has(team.key));
    const logoCatalog = unlinkedNameCandidates.length
      ? await buildGeneralRankingLogoCatalog(unlinkedNameCandidates)
      : {};
    const candidateByKey = new Map(unlinkedNameCandidates.map(team => [team.key, team]));
    const entries = Object.entries(logoCatalog).flatMap(([key, logo]) => {
      const team = candidateByKey.get(key);
      return team && logo?.logoUrl
        ? [{ teamName: team.teamName, ...logo }]
        : [];
    });
    entries.push(...idCandidates);
    if (!entries.length) {
      status.textContent = 'As fontes foram consultadas, mas não encontrei logos válidas para essas equipes.';
      return;
    }

    let updatedCount = 0;
    let unchangedCount = 0;
    let failedCount = 0;
    const batchSize = 8;
    for (let start = 0; start < entries.length; start += batchSize) {
      const batch = entries.slice(start, start + batchSize);
      const results = await Promise.allSettled(batch.map(entry =>
        syncGeneralRankingLogoToTeam(window.firebaseDb, {
          teamName: entry.teamName,
          rankingTeamId: entry.rankingTeamId || '',
          logoUrl: entry.logoUrl,
          source: entry.logoSource || 'purchase',
          updatedAtMs: entry.logoUpdatedAt ?? entry.updatedAtMs,
        }),
      ));
      for (const result of results) {
        if (result.status === 'rejected') failedCount += 1;
        else if (result.value) updatedCount += 1;
        else unchangedCount += 1;
      }
      status.textContent =
        `Sincronizando logos: ${Math.min(start + batch.length, entries.length)} de ${entries.length} equipes…`;
    }
    status.textContent = failedCount
      ? `Concluído: ${updatedCount} logo(s) atualizada(s), ${unchangedCount} sem alteração ou vínculo seguro e ${failedCount} falha(s). Pontos, nomes e IDs foram preservados.`
      : `Concluído: ${updatedCount} logo(s) atualizada(s); ${unchangedCount} já estavam atuais, não tinham vínculo seguro ou não tinham equipe no ranking. Pontos, nomes e IDs foram preservados.`;
  } catch (error) {
    status.textContent = `Não foi possível sincronizar as logos. ${error.message || 'Verifique o acesso ao Firebase.'}`;
  } finally {
    button.disabled = false;
    button.textContent = 'Sincronizar logos existentes';
  }
}

async function persistImageModeGeneralRanking() {
  if (state.event !== 'treino' || readOnly()) return null;
  if (!window.firebaseDb || !window.firebaseAuth?.currentUser) {
    throw new Error('Entre no painel com uma conta autorizada para atualizar o Ranking Geral.');
  }
  const date = state.rankingDate;
  const hour = state.rankingHour;
  let logoWarning = '';
  let rows = standings().map(row => ({
    teamName: row.teamName,
    slot: Number(row.slot) || null,
    wins: Number(row.wins || 0),
    kills: Number(row.kills || 0),
    points: Number(row.points || 0),
  }));
  rows = await attachMatchResultRankingTeamIdentities(rows, 'treino-freitas', date, hour);
  try {
    rows = await attachGeneralRankingLogos(rows);
  } catch (error) {
    logoWarning = ` Logos indisponíveis nesta gravação (${error.message || 'erro de leitura'}).`;
  }
  const result = await upsertGeneralRankingSession(window.firebaseDb, {
    eventType: 'treino-freitas',
    date,
    hour,
    standings: rows,
    updatedBy: window.firebaseAuth.currentUser.uid,
  });
  imageRankingSavedSignature = generalRankingContributionSignature(
    'treino-freitas',
    date,
    hour,
    rows,
  );
  state.rankingStatus =
    `Ranking Geral salvo para o treino de ${date}, às ${hour}h: ${result.teamCount} equipes.${logoWarning}`;
  void loadGeneralRankingSessionHistory();
  return result;
}
function generalRankingContributionSignature(eventType, date, hour, rows) {
  const teams = (Array.isArray(rows) ? rows : []).map(row => [
    matchResultTeamKey(row?.teamName),
    Number(row?.points || 0),
    Number(row?.wins || 0),
    Number(row?.kills || 0),
  ]).filter(row => row[0]).sort((left, right) => left[0].localeCompare(right[0]));
  return JSON.stringify({ eventType, date, hour: String(hour || '').replace(/[^\d]/g, '').padStart(2, '0'), teams });
}
function scheduleImageRankingSave() {
  if (state.event !== 'treino' || readOnly() || !canExport()) return;
  const signature = generalRankingContributionSignature(
    'treino-freitas',
    state.rankingDate,
    state.rankingHour,
    standings(),
  );
  if (signature === imageRankingSavedSignature || signature === imageRankingAttemptedSignature ||
      imageRankingSavePromise) return;
  clearTimeout(imageRankingSaveTimer);
  imageRankingSaveTimer = setTimeout(() => {
    imageRankingAttemptedSignature = signature;
    imageRankingSavePromise = persistImageModeGeneralRanking()
      .catch(error => {
        state.rankingStatus = `Ranking Geral não atualizado: ${error.message || 'erro de gravação'}`;
      })
      .finally(() => {
        imageRankingSavePromise = null;
        render();
        const currentSignature = generalRankingContributionSignature(
          'treino-freitas',
          state.rankingDate,
          state.rankingHour,
          standings(),
        );
        if (currentSignature !== imageRankingSavedSignature &&
            currentSignature !== imageRankingAttemptedSignature) scheduleImageRankingSave();
      });
  }, 350);
}
function scheduleMatchResultRankingSave(data) {
  if (matchResultState.eventType !== 'modo-liga' || readOnly() || !data?.canExport) return;
  const signature = generalRankingContributionSignature(
    'modo-liga',
    matchResultState.eventDate,
    matchResultState.eventHour,
    data.standings,
  );
  if (signature === matchResultRankingSavedSignature ||
      signature === matchResultRankingAttemptedSignature || matchResultRankingSavePromise) return;
  clearTimeout(matchResultRankingSaveTimer);
  matchResultRankingSaveTimer = setTimeout(() => {
    matchResultRankingAttemptedSignature = signature;
    matchResultRankingSavePromise = persistMatchResultGeneralRanking(data)
      .then(result => {
        matchResultRankingSavedSignature = signature;
        matchResultState.exportMessage =
          `Ranking Geral atualizado: ${result.teamCount} equipes em ${result.date}, ${result.hour}h.${result.logoWarning}`;
      })
      .catch(error => {
        matchResultState.exportMessage =
          `Ranking Geral não atualizado: ${error.message || 'erro de gravação'}`;
      })
      .finally(() => {
        matchResultRankingSavePromise = null;
        render();
        const currentData = matchResultViewState();
        const currentSignature = generalRankingContributionSignature(
          'modo-liga',
          matchResultState.eventDate,
          matchResultState.eventHour,
          currentData.standings,
        );
        if (currentData.canExport && currentSignature !== matchResultRankingSavedSignature &&
            currentSignature !== matchResultRankingAttemptedSignature) scheduleMatchResultRankingSave(currentData);
      });
  }, 350);
}
function updateRankingImportUI() {
  const preview = $('ffRankingImportPreview');
  const status = $('ffRankingImportStatus');
  const button = $('ffImportRanking');
  if (!preview || !status || !button) return;
  const meta = state.rankingImportMeta;
  if (meta?.initialImportStatus === 'complete') {
    preview.textContent = `Base importada: ${Number(meta.uniqueTeams || 0).toLocaleString('pt-BR')} equipes de ${Number(meta.sourceRows || 0).toLocaleString('pt-BR')} linhas.`;
  } else if (state.rankingImportPreview) {
    const { sourceRows, teams, duplicateNames } = state.rankingImportPreview;
    const sample = teams.slice(0, 3).map(team =>
      `${team.teamName} (${team.baselinePoints.toLocaleString('pt-BR')} pts)`,
    ).join(' · ');
    preview.textContent = `${sourceRows.toLocaleString('pt-BR')} linhas; ${teams.length.toLocaleString('pt-BR')} equipes únicas; ${duplicateNames} nome(s) repetido(s) somado(s). ${sample}`;
  } else if (!state.rankingImportBusy) {
    preview.textContent = 'Selecione o arquivo completo baixado do Challenge.place. Aceita CSV, TSV, TXT, JSON ou HTML até 40 MB.';
  }
  status.textContent = state.rankingImportMessage || (meta?.initialImportStatus === 'in_progress'
    ? 'Importação anterior incompleta. Reenvie o mesmo arquivo para continuar.'
    : '');
  button.disabled = readOnly() || state.rankingImportBusy || !state.rankingImportPreview ||
    meta?.initialImportStatus === 'complete';
  button.textContent = state.rankingImportBusy ? 'Importando…' :
    meta?.initialImportStatus === 'complete' ? 'Base importada' : 'Importar base inicial';
}
async function readRankingImportFile(file) {
  state.rankingImportText = '';
  state.rankingImportName = '';
  state.rankingImportPreview = null;
  state.rankingImportMessage = '';
  if (!file) {
    updateRankingImportUI();
    return;
  }
  try {
    if (file.size > 40 * 1024 * 1024) {
      throw new Error('O arquivo precisa ter no máximo 40 MB.');
    }
    const text = await file.text();
    const parsed = parseGeneralRankingImport(text);
    if (parsed.errors.length) throw new Error(parsed.errors.join(' '));
    if (parsed.rows.length < MIN_GENERAL_RANKING_SEED_ROWS) {
      throw new Error(
        `Só encontrei ${parsed.rows.length} linhas válidas. O ranking tem milhares de equipes; selecione o arquivo completo (mínimo ${MIN_GENERAL_RANKING_SEED_ROWS}).`,
      );
    }
    const teams = aggregateGeneralRankingImport(parsed.rows);
    state.rankingImportText = text;
    state.rankingImportName = file.name;
    state.rankingImportPreview = {
      sourceRows: parsed.rows.length,
      teams,
      duplicateNames: parsed.rows.length - teams.length,
    };
  } catch (error) {
    state.rankingImportMessage = error.message || 'Não foi possível ler esse arquivo.';
  }
  updateRankingImportUI();
}
async function importRankingBase() {
  if (!state.rankingImportPreview || !state.rankingImportText || state.rankingImportBusy) return;
  if (!window.firebaseDb || !window.firebaseAuth?.currentUser) {
    state.rankingImportMessage = 'Entre no painel com uma conta autorizada para importar a base.';
    updateRankingImportUI();
    return;
  }
  if (!window.confirm(
    `Importar ${state.rankingImportPreview.teams.length.toLocaleString('pt-BR')} equipes de "${state.rankingImportName}"? Duplicados serão unidos e os pontos somados. Esta importação inicial só pode ser feita uma vez.`,
  )) return;
  state.rankingImportBusy = true;
  state.rankingImportMessage = 'Preparando importação…';
  updateRankingImportUI();
  try {
    state.rankingImportMessage = 'Buscando logos de compras e SPEC…';
    updateRankingImportUI();
    let logoCatalog = {};
    let logoWarning = '';
    try {
      logoCatalog = await buildGeneralRankingLogoCatalog(state.rankingImportPreview.teams);
    } catch (error) {
      logoWarning = ` A importação continuará sem algumas logos (${error.message || 'erro de leitura'}).`;
    }
    const result = await importGeneralRankingSeed(
      window.firebaseDb,
      state.rankingImportText,
      progress => {
        state.rankingImportMessage =
          `Importando equipes: ${progress.completed.toLocaleString('pt-BR')} de ${progress.total.toLocaleString('pt-BR')}.`;
        updateRankingImportUI();
      },
      logoCatalog,
    );
    state.rankingImportMeta = {
      initialImportStatus: 'complete',
      sourceRows: result.sourceRows,
      uniqueTeams: result.uniqueTeams,
    };
    state.rankingImportPreview = null;
    state.rankingImportText = '';
    state.rankingImportMessage =
      `Importação concluída: ${result.uniqueTeams.toLocaleString('pt-BR')} equipes, com nomes repetidos unificados.${logoWarning}`;
    imageRankingAttemptedSignature = '';
    matchResultRankingAttemptedSignature = '';
    setNotice('success', state.rankingImportMessage);
    render();
  } catch (error) {
    state.rankingImportMessage = error.message || 'Não foi possível importar a base.';
  } finally {
    state.rankingImportBusy = false;
    updateRankingImportUI();
  }
}
async function loadRankingImportStatus() {
  if (!window.firebaseDb || !canOpen()) return;
  try {
    state.rankingImportMeta = await getGeneralRankingMeta(window.firebaseDb);
  } catch (error) {
    state.rankingImportMessage =
      `Não foi possível consultar o status da base do ranking: ${error.message || 'erro de acesso'}`;
  }
  updateRankingImportUI();
}
function formatRankingSessionDate(date) {
  const match = String(date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(date || 'Data indisponível');
}
function normalizeRankingSessionHour(hour) {
  const digits = String(hour || '').replace(/[^\d]/g, '');
  return digits ? digits.padStart(2, '0') : '';
}
function formatRankingSessionUpdatedAt(value) {
  const timestamp = typeof value?.toMillis === 'function'
    ? value.toMillis()
    : Number.isFinite(Number(value?.seconds))
      ? Number(value.seconds) * 1000
      : value instanceof Date
        ? value.getTime()
        : Number(value || 0);
  if (!timestamp) return '';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'America/Sao_Paulo',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}
function renderGeneralRankingSessionHistory() {
  const history = $('ffRankingHistory');
  const refresh = $('ffRankingHistoryRefresh');
  const dateFilter = $('ffRankingHistoryDate');
  const hourFilter = $('ffRankingHistoryHour');
  const clearDate = $('ffRankingHistoryClearDate');
  const count = $('ffRankingHistoryCount');
  const previous = $('ffRankingHistoryPrevious');
  const next = $('ffRankingHistoryNext');
  const pageLabel = $('ffRankingHistoryPage');
  if (!history || !refresh || !dateFilter || !hourFilter || !clearDate || !count || !previous || !next || !pageLabel) return;
  refresh.disabled = state.rankingHistoryLoading;
  refresh.textContent = state.rankingHistoryLoading ? 'Carregando…' : 'Atualizar lista';
  dateFilter.value = state.rankingHistoryDate;
  clearDate.disabled = !state.rankingHistoryDate;
  const dateSessions = state.rankingHistory.filter(session =>
    !state.rankingHistoryDate || session.date === state.rankingHistoryDate);
  const hours = [...new Set(dateSessions.map(session => normalizeRankingSessionHour(session.hour)).filter(Boolean))]
    .sort((a, b) => Number(b) - Number(a));
  if (state.rankingHistoryHour && !hours.includes(state.rankingHistoryHour)) {
    state.rankingHistoryHour = '';
  }
  hourFilter.innerHTML = '<option value="">Todos os horários</option>' +
    hours.map(hour => `<option value="${esc(hour)}">${esc(hour)}h</option>`).join('');
  hourFilter.value = state.rankingHistoryHour;
  dateFilter.disabled = state.rankingHistoryLoading && !state.rankingHistory.length;
  hourFilter.disabled = state.rankingHistoryLoading && !state.rankingHistory.length;
  if (state.rankingHistoryLoading && !state.rankingHistory.length) {
    history.innerHTML = '<p class="ff-ranking-history-empty">Carregando sessões gravadas…</p>';
    count.textContent = 'Carregando sessões…';
    previous.disabled = true;
    next.disabled = true;
    pageLabel.textContent = '';
    return;
  }
  if (state.rankingHistoryError && !state.rankingHistory.length) {
    history.innerHTML = `<p class="ff-ranking-history-error">${esc(state.rankingHistoryError)}</p>`;
    count.textContent = 'Histórico indisponível';
    previous.disabled = true;
    next.disabled = true;
    pageLabel.textContent = '';
    return;
  }
  if (!state.rankingHistory.length) {
    history.innerHTML = '<p class="ff-ranking-history-empty">Nenhuma sessão de pontuação gravada ainda.</p>';
    count.textContent = '0 sessões';
    previous.disabled = true;
    next.disabled = true;
    pageLabel.textContent = '';
    return;
  }
  const filteredSessions = dateSessions.filter(session =>
    !state.rankingHistoryHour || normalizeRankingSessionHour(session.hour) === state.rankingHistoryHour);
  const pageCount = Math.max(1, Math.ceil(filteredSessions.length / RANKING_HISTORY_PAGE_SIZE));
  state.rankingHistoryPage = Math.min(state.rankingHistoryPage, pageCount - 1);
  const start = state.rankingHistoryPage * RANKING_HISTORY_PAGE_SIZE;
  const visibleSessions = filteredSessions.slice(start, start + RANKING_HISTORY_PAGE_SIZE);
  count.textContent = filteredSessions.length
    ? `Mostrando ${start + 1}–${Math.min(start + RANKING_HISTORY_PAGE_SIZE, filteredSessions.length)} de ${filteredSessions.length} sessões`
    : '0 sessões encontradas';
  previous.disabled = state.rankingHistoryPage === 0;
  next.disabled = state.rankingHistoryPage >= pageCount - 1;
  pageLabel.textContent = filteredSessions.length ? `Página ${state.rankingHistoryPage + 1} de ${pageCount}` : '';
  if (!filteredSessions.length) {
    history.innerHTML = '<p class="ff-ranking-history-empty">Nenhuma sessão encontrada para esses filtros.</p>';
    return;
  }
  history.innerHTML = visibleSessions.map(session => {
    const teams = [...session.teams].sort((left, right) =>
      Number(right?.points || 0) - Number(left?.points || 0) ||
      Number(right?.wins || 0) - Number(left?.wins || 0) ||
      Number(right?.kills || 0) - Number(left?.kills || 0) ||
      String(left?.teamName || '').localeCompare(String(right?.teamName || ''), 'pt-BR'));
    const label = session.eventLabel ||
      (session.eventType === 'modo-liga' ? 'TREINO MODO LIGA' : 'TREINO FREITAS');
    const hour = String(session.hour || '').replace(/[^\d]/g, '').padStart(2, '0');
    const updatedAt = formatRankingSessionUpdatedAt(session.updatedAt);
    return `
      <details class="ff-ranking-history-item">
        <summary>
          <span class="ff-ranking-history-date">${esc(formatRankingSessionDate(session.date))} · ${esc(hour)}h</span>
          <span class="ff-ranking-history-event">${esc(label)}</span>
          <span class="ff-ranking-history-count">${teams.length} equipes</span>
        </summary>
        <div class="ff-ranking-history-content">
          ${updatedAt ? `<p class="ff-ranking-history-updated">Última gravação: ${esc(updatedAt)}</p>` : ''}
          <div class="ff-ranking-history-table-scroll">
            <table class="ff-ranking-history-table">
              <thead><tr><th>Equipe</th><th>Pontos</th><th>Vitórias</th><th>Abates</th></tr></thead>
              <tbody>${teams.map(team => `
                <tr>
                  <td>${esc(team?.teamName || 'Equipe sem nome')}</td>
                  <td>${Number(team?.points || 0)}</td>
                  <td>${Number(team?.wins || 0)}</td>
                  <td>${Number(team?.kills || 0)}</td>
                </tr>`).join('') || '<tr><td colspan="4">Sem equipes nesta sessão.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </details>`;
  }).join('');
  if (state.rankingHistoryError) {
    history.insertAdjacentHTML('afterbegin',
      `<p class="ff-ranking-history-error">${esc(state.rankingHistoryError)}</p>`);
  }
}
function mergeGeneralRankingSessionHistory(session) {
  if (!session?.sessionId) return;
  state.rankingHistory = [
    session,
    ...state.rankingHistory.filter(item => item.sessionId !== session.sessionId),
  ].sort((left, right) =>
    right.date.localeCompare(left.date) ||
    Number(normalizeRankingSessionHour(right.hour)) - Number(normalizeRankingSessionHour(left.hour)) ||
    left.eventType.localeCompare(right.eventType));
  renderGeneralRankingSessionHistory();
}
async function loadGeneralRankingSessionHistory() {
  if (!window.firebaseDb || !canOpen()) return;
  const requestSequence = ++rankingHistoryLoadSequence;
  state.rankingHistoryLoading = true;
  state.rankingHistoryError = '';
  renderGeneralRankingSessionHistory();
  try {
    const sessions = await getGeneralRankingSessions(window.firebaseDb);
    if (requestSequence !== rankingHistoryLoadSequence) return;
    state.rankingHistory = sessions.sort((left, right) =>
      right.date.localeCompare(left.date) ||
      Number(right.hour.replace(/[^\d]/g, '') || 0) - Number(left.hour.replace(/[^\d]/g, '') || 0) ||
      left.eventType.localeCompare(right.eventType));
  } catch (error) {
    if (requestSequence !== rankingHistoryLoadSequence) return;
    state.rankingHistoryError =
      `Não foi possível carregar o histórico: ${error.message || 'erro de leitura'}`;
  } finally {
    if (requestSequence === rankingHistoryLoadSequence) {
      state.rankingHistoryLoading = false;
      renderGeneralRankingSessionHistory();
    }
  }
}
function setNotice(type, message) {
  state.error = type === 'error' ? message : '';
  state.message = type === 'success' ? message : '';
  const box = $('ffNotice');
  if (!box) return;
  box.className = `ff-notice ${type}`;
  box.textContent = message;
}
function render() {
  const root = $('freefireScoringRoot');
  if (!root || !canOpen() || !visible()) return;
  if (!state.built || !root.querySelector('#ffEvent') || !root.querySelector('#ffMatchResultView')) {
    build(root);
  }
  updateRankingTableImportUI();
  $('ffEvent').value = state.event;
  $('ffEvent').disabled = readOnly() || state.busy;
  $('ffRankingSessionFields').hidden = state.event !== 'treino';
  $('ffRankingDate').value = state.rankingDate;
  $('ffRankingDate').disabled = readOnly() || state.busy;
  $('ffRankingHour').value = state.rankingHour;
  $('ffRankingHour').disabled = readOnly() || state.busy;
  $('ffDrops').value = String(state.dropsCount);
  $('ffDrops').disabled = readOnly() || state.busy;
  $('ffImageQualityMode').value = state.imageQualityMode;
  $('ffImageQualityHint').textContent = state.imageQualityMode === 'original'
    ? 'Envia as imagens sem recompressão ou redimensionamento. Limite total: 4 MB por análise.'
    : 'Arquivos até 800 KB vão sem alteração; os maiores podem ser reduzidos para caber no limite.';
  $('ffRosterFileLabel').textContent = state.rosterImages.length
    ? state.rosterImages.map(file => `${file.name} · ${file.size.toLocaleString('pt-BR')} bytes`).join(' | ')
    : 'Nenhuma imagem selecionada';
  const viewer = readOnly();
  $('ffImageQualityMode').disabled = viewer || state.busy;
  $('ffRosterText').disabled = viewer || state.busy;
  $('ffRosterUpload').disabled = viewer || state.busy;
  $('ffAnalyzeRoster').disabled = viewer || state.busy || !state.rosterImages.length;
  $('ffTemplateName').textContent = state.templateName || 'Nenhum modelo configurado para este evento';
  $('ffTemplateHint').textContent = state.template
    ? 'Modelo oficial fixado para este evento e disponível para todos os administradores.'
    : 'A tabela oficial deste evento não carregou.';
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = state.template ? URL.createObjectURL(state.template) : '';
  $('ffTemplatePreview').innerHTML = state.template
    ? `<img alt="Prévia do modelo ${esc(state.event)}" src="${previewUrl}">`
    : '<div class="ff-template-empty"><span>—</span><b>Modelo indisponível</b><small>Não há arte de tabela cadastrada para este evento.</small></div>';
  $('ffRosterText').value = state.rosterText;
  $('ffRosterRows').innerHTML = state.teams.map(team => `
    <label class="ff-roster-row"><span class="ff-slot">${String(team.slot).padStart(2, '0')}</span>
      <input data-team-slot="${team.slot}" aria-label="Equipe do slot ${team.slot}" value="${esc(team.teamName)}" placeholder="Nome da equipe" ${viewer || state.busy ? 'disabled' : ''}></label>`).join('');
  renderRosterConfirmation();
  refreshDropTabs();
  const dropIndex = Math.min(state.activeDrop || 0, state.dropsCount - 1);
  state.activeDrop = dropIndex;
  const drop = state.drops[dropIndex];
  $('ffCurrentDrop').textContent = `Queda ${dropIndex + 1}`;
  renderSelectedImages('ffSlotFiles', 'ffSlotPreviews', state.slotImages, 'lobby', !viewer && !state.busy);
  renderSelectedImages('ffResultFiles', 'ffResultPreviews', drop.resultImages, 'result', !viewer && !state.busy);
  $('ffSlotHelp').textContent = state.slotImages.length === 3
    ? '3 fotos cadastradas. Elas serão reutilizadas em todas as quedas deste evento.'
    : `Adicione ${3 - state.slotImages.length} foto(s) do lobby para liberar a análise das quedas.`;
  const totalImageBytes = [...state.slotImages, ...drop.resultImages].reduce((total, file) => total + file.size, 0);
  $('ffAnalyzeDrop').disabled = viewer || !canAnalyzeDrop(drop);
  const uploadHelp = $('ffUploadHelp');
  uploadHelp.classList.remove('error');
  uploadHelp.textContent = totalImageBytes
    ? `Imagens selecionadas: ${(totalImageBytes / 1024 / 1024).toFixed(1)} MB. Arraste imagens diretamente para as áreas ou use os botões; elas serão enviadas ao analisar.`
    : 'Arraste imagens diretamente para as áreas ou use os botões. Até 3 fotos do lobby e 2 do placar; algumas páginas bloqueiam a importação direta.';
  $('ffSlotUpload').disabled = viewer || state.busy;
  $('ffResultUpload').disabled = viewer || state.busy;
  $('ffExtraction').classList.toggle('ff-readonly', viewer);
  $('ffBusy').classList.toggle('hidden', !state.busy);
  $('ffBusyLabel').textContent = state.imageQualityMode === 'original'
    ? 'Enviando imagens originais e comparando leituras'
    : 'Otimizando imagens e comparando leituras';
  const ranked = standings();
  $('ffStandingsCount').textContent = `${confirmedDropCount()}/${state.dropsCount} quedas confirmadas`;
  $('ffStandings').innerHTML = ranked.filter(row => row.teamName).map((row, index) => `
    <tr><td class="ff-rank">${String(index + 1).padStart(2, '0')}</td><td><strong>${esc(row.teamName)}</strong><small>Slot ${String(row.slot).padStart(2, '0')}</small></td>
    <td>${row.wins}</td><td>${row.kills}</td><td class="ff-total">${row.points}</td></tr>`).join('') ||
    '<tr><td colspan="5" class="ff-empty-row">Cadastre as equipes e analise os resultados para montar o placar.</td></tr>';
  $('ffExport').disabled = !canExport();
  $('ffExportNote').textContent = state.rankingStatus || exportIssue();
  updateRankingImportUI();
  renderPlacements(drop);
  if (state.error) setNotice('error', state.error);
  else if (state.message) setNotice('success', state.message);
  else $('ffNotice').className = 'ff-notice hidden';

  const showMatchResult = activeScoringMode === 'matchresult';
  $('ffImageModeView').hidden = showMatchResult;
  $('ffMatchResultView').hidden = !showMatchResult;
  $('ffModeImages').setAttribute('aria-pressed', String(!showMatchResult));
  $('ffModeMatchResult').setAttribute('aria-pressed', String(showMatchResult));
  const matchResultData = matchResultViewState();
  matchResultView?.render(matchResultData);
  if (showMatchResult) scheduleMatchResultRankingSave(matchResultData);
  else if (state.event === 'treino') scheduleImageRankingSave();
}
function filesLabel(files) {
  return files.length ? files.map(file => file.name).join(' · ') : 'Nenhuma imagem selecionada';
}
export function appendImages(current, incoming, maxCount, label) {
  if (incoming.some(file => !SUPPORTED_IMAGES.has(file.type))) {
    throw new Error('Use somente imagens PNG, JPG ou WebP.');
  }
  const keys = new Set(current.map(file => `${file.name}\u0000${file.size}\u0000${file.lastModified}`));
  const additions = incoming.filter(file => {
    const key = `${file.name}\u0000${file.size}\u0000${file.lastModified}`;
    if (keys.has(key)) return false;
    keys.add(key);
    return true;
  });
  if (current.length + additions.length > maxCount) {
    throw new Error(`Você pode adicionar até ${maxCount} imagens ${label}. Já há ${current.length} selecionada(s).`);
  }
  return [...current, ...additions];
}
function renderSelectedImages(labelId, previewId, files, scope, allowRemove) {
  const label = $(labelId);
  label.textContent = filesLabel(files);
  label.title = files.map(file => file.name).join('\n');
  const previews = $(previewId);
  previews.innerHTML = files.map((file, index) => {
    let url = imagePreviewUrls.get(file);
    if (!url) {
      url = URL.createObjectURL(file);
      imagePreviewUrls.set(file, url);
    }
    return `<div class="ff-image-preview" title="${esc(file.name)}"><img src="${url}" alt=""><span class="ff-image-meta"><b>${esc(file.name)}</b><small data-image-meta="${index}">Lendo dimensões…</small></span>${allowRemove ? `<button type="button" class="ff-remove-image" data-remove-image="${scope}" data-image-index="${index}" aria-label="Remover ${esc(file.name)}" title="Remover imagem">×</button>` : ''}</div>`;
  }).join('');
  previews.querySelectorAll('.ff-image-preview img').forEach((image, index) => {
    const updateMeta = () => {
      const file = files[index];
      const meta = image.parentElement.querySelector('[data-image-meta]');
      if (!file || !meta) return;
      const dimensions = image.naturalWidth && image.naturalHeight
        ? `${image.naturalWidth} × ${image.naturalHeight} px`
        : 'Resolução indisponível';
      const bytes = `${file.size.toLocaleString('pt-BR')} bytes`;
      const status = state.imageQualityMode === 'original'
        ? 'vai como original'
        : file.size <= MAX_ANALYSIS_IMAGE_BYTES ? 'sem alteração' : 'será otimizada';
      meta.textContent = `${dimensions} · ${bytes} · ${status}`;
      meta.title = meta.textContent;
    };
    if (image.complete) updateMeta();
    else image.addEventListener('load', updateMeta, { once: true });
  });
}
function revokeImagePreviews(files) {
  files.forEach(file => {
    const url = imagePreviewUrls.get(file);
    if (!url) return;
    URL.revokeObjectURL(url);
    imagePreviewUrls.delete(file);
  });
}
function resetDropAnalysis(drop) {
  drop.analyzed = false;
  drop.reviewed = false;
  drop.placements = [];
  drop.unmatchedPlayers = [];
  drop.rosterFingerprint = '';
  drop.rosterSnapshot = [];
}
function removeUploadedImage(scope, index) {
  if (readOnly() || state.busy || !Number.isInteger(index) || index < 0) return;
  const currentDrop = state.drops[state.activeDrop];
  const files = scope === 'lobby' ? state.slotImages : currentDrop?.resultImages;
  const file = files?.[index];
  if (!file) return;

  const affectedDrops = scope === 'lobby'
    ? state.drops.filter(drop => drop.analyzed)
    : currentDrop?.analyzed ? [currentDrop] : [];
  if (affectedDrops.length) {
    const message = scope === 'lobby'
      ? 'Remover esta foto do lobby invalida as análises de todas as quedas já analisadas. Continuar?'
      : 'Remover esta foto invalida a análise desta queda. Continuar?';
    if (!window.confirm(message)) return;
  }

  files.splice(index, 1);
  revokeImagePreviews([file]);
  affectedDrops.forEach(resetDropAnalysis);
  render();
}
export function normalizeExtractedKillCount(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 0 && value <= 99 ? value : null;
  }
  if (typeof value !== 'string' || !/^\d{1,2}$/.test(value.trim())) return null;
  const parsed = Number(value.trim());
  return parsed <= 99 ? parsed : null;
}
export function sumReadablePlayerKills(players) {
  if (!Array.isArray(players)) return null;
  let total = 0;
  let readableCount = 0;
  for (const player of players) {
    const kills = normalizeExtractedKillCount(player?.kills);
    if (kills === null) continue;
    total += kills;
    readableCount += 1;
  }
  return readableCount ? total : null;
}
export function normalizeAnalyzedPlacement(item, teams) {
  const slot = item.slot === null || item.slot === undefined || item.slot === ''
    ? null
    : Number(item.slot);
  const players = Array.isArray(item.players)
    ? item.players
        .filter(player => player && typeof player === 'object' && !Array.isArray(player))
        .map(player => ({
          ...player,
          name: typeof player.name === 'string' ? player.name.trim() : '',
          kills: normalizeExtractedKillCount(player.kills),
        }))
    : [];
  return {
    position: Number(item.position) || 0,
    slot,
    teamName: slot ? teams[slot - 1]?.teamName || '' : '',
    kills: sumReadablePlayerKills(players),
    players,
    confidence: String(item.confidence || 'low'),
    reviewFields: Array.isArray(item.reviewFields) ? item.reviewFields.map(String) : [],
    readAgreement: String(item.readAgreement || ''),
    notes: String(item.notes || ''),
  };
}
function readingStatusLabel(placement) {
  if (String(placement.readAgreement || '').startsWith('2 de 3')) return '2 de 3 concordam';
  if ((placement.reviewFields || []).length || placement.confidence === 'low') return 'Revisar manualmente';
  return placement.readAgreement || '2 leituras concordam';
}
function renderPlacements(drop) {
  const wrap = $('ffExtraction');
  if (!drop.analyzed) {
    wrap.innerHTML = '<div class="ff-empty-extraction"><span class="ff-empty-mark">01</span><div><b>A extração aparece aqui para conferência</b><p>Envie as imagens do lobby e do placar. A análise só começa quando você clicar em analisar.</p></div></div>';
    return;
  }
  const low = drop.placements.filter(p => (p.reviewFields || []).length || p.confidence === 'low');
  const unmatched = drop.unmatchedPlayers || [];
  const unassignedRows = drop.placements.filter(p => p.slot == null).length;
  const needsSlotRuleNotice = !drop.reviewed && drop.placements.some(
    placement => placement.slot == null || (placement.reviewFields || []).includes('slot'),
  );
  const identifiedSlots = new Set(drop.placements
    .map(placement => Number(placement.slot))
    .filter(slot => Number.isInteger(slot) && slot >= 1 && slot <= 12));
  const configuredTeamCount = state.teams.filter(team => String(team.teamName || '').trim()).length;
  const absentTeamCount = Math.max(0, configuredTeamCount - identifiedSlots.size);
  const dataIssue = getImageDropValidationIssue(drop, state.teams);
  const rosterChanged = !isRosterConfirmed() ||
    drop.rosterFingerprint !== getOfficialRosterFingerprint(state.teams);
  const reviewDetails = [];
  if (low.length) reviewDetails.push(`${low.length} linha(s) precisam de conferência. Valores sem consenso ficam em branco.`);
  if (unassignedRows) reviewDetails.push(`${unassignedRows} linha(s) sem slot seguro: selecione o slot manualmente ou deixe sem associação para ficar zerada.`);
  if (absentTeamCount === 1) reviewDetails.push('1 equipe ausente ou não identificada ficará zerada nesta queda.');
  else if (absentTeamCount > 1) reviewDetails.push(`${absentTeamCount} equipes ausentes ou não identificadas ficarão zeradas nesta queda.`);
  const reviewSummary = drop.reviewed
    ? 'Queda confirmada. Os dados conferidos já entram na classificação.'
    : dataIssue
      ? dataIssue
      : rosterChanged
        ? 'Confirme o mapa oficial. Se ele mudou, reanalise esta queda.'
        : reviewDetails.length
          ? reviewDetails.join(' ')
          : 'As leituras automáticas concordam. Confira os dados identificados antes de confirmar.';
  const reviewAttemptIssue = drop.reviewAttemptIssue || '';
  wrap.innerHTML = `
      ${needsSlotRuleNotice ? `<div class="ff-slot-rule-banner" role="note" aria-label="Regra anti-troca de equipes">
        <span class="ff-slot-rule-kicker">REGRA ANTI-TROCA</span>
        <strong>2 jogadores únicos + 2 leituras independentes</strong>
        <span>Cada jogador precisa aparecer no mesmo slot em duas leituras das imagens atuais. Slots ímpares ficam à esquerda e pares à direita. Se houver menos de dois jogadores confirmados, conflito ou dúvida na coluna, confira manualmente; a equipe não será associada automaticamente.</span>
      </div>` : ''}
      ${(!drop.reviewed && (low.length || unmatched.length || dataIssue || rosterChanged)) ? `<div class="ff-review-alert"><b>Conferência necessária</b><span>${esc(reviewSummary)}</span>
      ${unmatched.length ? `<small>Jogadores sem associação segura: ${unmatched.map(esc).join(' · ')}</small>` : ''}</div>` : `<div class="${drop.reviewed ? 'ff-clean-alert' : 'ff-review-alert'}"><b>${drop.reviewed ? 'Queda confirmada' : 'Revisão final'}</b><span>${esc(reviewSummary)}</span>
      ${unmatched.length ? `<small>Confira também os jogadores sem associação segura: ${unmatched.map(esc).join(' · ')}</small>` : ''}</div>`}
     <div class="ff-table-scroll"><table class="ff-edit-table"><thead><tr><th>Slot</th><th>Equipe</th><th>Colocação</th><th>Soma individual</th><th>Conferência</th></tr></thead><tbody>
    ${drop.placements.map((p, i) => `<tr>
      <td><select data-edit="slot" data-index="${i}" aria-label="Slot da equipe" ${readOnly() || state.busy ? 'disabled' : ''}><option value="" ${p.slot == null ? 'selected' : ''}>—</option>${Array.from({ length: 12 }, (_, x) => `<option value="${x + 1}" ${Number(p.slot) === x + 1 ? 'selected' : ''}>${String(x + 1).padStart(2, '0')}</option>`).join('')}</select></td>
      <td><strong class="ff-reviewed-team">${esc(drop.rosterSnapshot?.[Number(p.slot) - 1]?.teamName || state.teams[Number(p.slot) - 1]?.teamName || p.teamName || 'Não identificada')}</strong>
          ${p.players?.length ? `<div class="ff-player-list">${p.players.map((player, playerIndex) => {
            const playerName = String(player.name || '').trim() || 'Jogador sem associação';
            const reserveLabel = player.lobbyReserveInferred ? '<small class="ff-reserve-label">Reserva associada pelo grupo</small>' : '';
            const partialMatchLabel = player.lobbyMatchType === 'partial' ? '<small class="ff-partial-match-label">Trecho do nick reconhecido</small>' : '';
            return `<label class="ff-player-kill"><span>${esc(playerName)}${partialMatchLabel}${reserveLabel}</span><input data-edit-player-kills data-index="${i}" data-player-index="${playerIndex}" type="number" min="0" max="99" aria-label="Abates de ${esc(playerName)}" placeholder="?" value="${Number.isInteger(player.kills) ? esc(player.kills) : ''}" ${readOnly() || state.busy ? 'disabled' : ''}></label>`;
          }).join('')}</div>` : '<small class="ff-player-list">Jogadores não identificados</small>'}</td>
      <td><input data-edit="position" data-index="${i}" aria-label="Colocação" type="number" min="1" max="12" value="${esc(p.position)}" ${readOnly() || state.busy ? 'disabled' : ''}></td>
       <td><input data-kill-total="${i}" aria-label="Soma individual de abates" type="number" min="0" max="99" readonly placeholder="Sem leitura" value="${Number.isInteger(sumReadablePlayerKills(p.players)) ? esc(sumReadablePlayerKills(p.players)) : ''}"></td>
      <td><span class="ff-reading-status ${(p.reviewFields || []).length || p.confidence === 'low' ? 'needs-review' : 'confirmed'}">${esc(readingStatusLabel(p))}</span>${p.notes ? `<small class="ff-row-note">${esc(p.notes)}</small>` : ''}</td>
    </tr>`).join('') || '<tr><td colspan="5" class="ff-empty-row">Nenhuma equipe identificada nesta queda.</td></tr>'}</tbody></table></div>
      ${drop.placements.length ? `<label class="ff-review-confirm"><input type="checkbox" data-review-drop ${drop.reviewed ? 'checked' : ''} ${readOnly() || state.busy ? 'disabled' : ''}><span>Conferi os dados identificados desta queda nas imagens originais. Equipes ausentes ou não identificadas ficam zeradas; somente quedas confirmadas entram na classificação.</span></label>
     ${reviewAttemptIssue ? `<div class="ff-review-blocker" role="alert">${esc(reviewAttemptIssue)}</div>` : ''}` : ''}`;
}
export function calculateStandings(teams, drops, dropsCount, { rosterConfirmed = true } = {}) {
  const totals = new Map();
  teams.forEach(team => {
    if (!team.teamName.trim()) return;
    totals.set(team.slot, {
      slot: team.slot,
      teamName: team.teamName.trim(),
      wins: 0,
      kills: 0,
      points: 0,
      placementsByDrop: Array.from({ length: dropsCount }, () => null),
    });
  });
  const selectedDrops = drops.slice(0, dropsCount);
  const rosterFingerprint = getOfficialRosterFingerprint(teams);
  const countedDropIndexes = [];
  selectedDrops.forEach((drop, dropIndex) => {
    if (
      !rosterConfirmed ||
      !drop.analyzed ||
      !drop.reviewed ||
      drop.rosterFingerprint !== rosterFingerprint ||
      getImageDropValidationIssue(drop, teams)
    ) return;
    countedDropIndexes.push(dropIndex);
    drop.placements.forEach(p => {
      const slot = Number(p.slot), total = totals.get(slot);
      if (!total) return;
       const pos = Number(p.position), kills = sumReadablePlayerKills(p.players);
      if (!Number.isInteger(pos) || pos < 1 || pos > 12 || !Number.isInteger(kills) || kills < 0) return;
      total.placementsByDrop[dropIndex] = pos;
      total.wins += pos === 1 ? 1 : 0;
      total.kills += kills;
      total.points += PLACE_POINTS[pos - 1] + kills;
    });
  });
  const standings = [...totals.values()].sort((a, b) =>
    b.points - a.points || b.wins - a.wins || b.kills - a.kills || a.slot - b.slot
  );
  const samePrimaryScore = (a, b) =>
    a.points === b.points && a.wins === b.wins && a.kills === b.kills;

  for (let start = 0; start < standings.length;) {
    let end = start + 1;
    while (end < standings.length && samePrimaryScore(standings[start], standings[end])) end += 1;
    const tiedTeams = standings.slice(start, end);

    if (tiedTeams.length > 1) {
      const lastDropIndex = countedDropIndexes.at(-1) ?? -1;
      const allPlayedLastDrop = lastDropIndex >= 0 &&
        tiedTeams.every(team => team.placementsByDrop[lastDropIndex] !== null);

      if (allPlayedLastDrop) {
        tiedTeams.sort((a, b) =>
          a.placementsByDrop[lastDropIndex] - b.placementsByDrop[lastDropIndex] ||
          a.slot - b.slot
        );
      } else {
        const headToHeadWins = new Map(tiedTeams.map(team => [team.slot, 0]));
        for (const dropIndex of countedDropIndexes) {
          for (let left = 0; left < tiedTeams.length; left += 1) {
            for (let right = left + 1; right < tiedTeams.length; right += 1) {
              const teamA = tiedTeams[left], teamB = tiedTeams[right];
              const positionA = teamA.placementsByDrop[dropIndex];
              const positionB = teamB.placementsByDrop[dropIndex];
              if (positionA === null || positionB === null || positionA === positionB) continue;
              const winnerSlot = positionA < positionB ? teamA.slot : teamB.slot;
              headToHeadWins.set(winnerSlot, headToHeadWins.get(winnerSlot) + 1);
            }
          }
        }
        tiedTeams.sort((a, b) =>
          headToHeadWins.get(b.slot) - headToHeadWins.get(a.slot) ||
          a.slot - b.slot
        );
      }
      standings.splice(start, tiedTeams.length, ...tiedTeams);
    }
    start = end;
  }
  return standings;
}
function standings() {
  return calculateStandings(state.teams, state.drops, state.dropsCount, {
    rosterConfirmed: isRosterConfirmed(),
  });
}
function confirmedDropCount() {
  return state.drops
    .slice(0, state.dropsCount)
    .filter(drop => !dropReviewIssue(drop))
    .length;
}
function build(root) {
  root.innerHTML = `
    <nav class="ff-scoring-mode-switch" aria-label="Modo de pontuação">
      <button type="button" id="ffModeImages" aria-pressed="true">Analisar por imagens</button>
      <button type="button" id="ffModeMatchResult" aria-pressed="false">MatchResult · 15 equipes</button>
    </nav>
    <div id="ffImageModeView">
    <header class="ff-hero">
      <div><div class="ff-eyebrow"><span></span> OPERAÇÕES / COMPETITIVO</div><h1>Placar <em>Free Fire</em></h1>
        <p>Da leitura do lobby à tabela oficial. Revise cada extração antes de fechar a pontuação.</p></div>
      <div class="ff-session"><span class="ff-session-dot"></span><div><b>Sessão em andamento</b><small>Dados não salvos após sair desta tela</small></div></div>
    </header>
    <section id="ffRankingImportPanel" class="ff-panel ff-ranking-import-panel" aria-labelledby="ffRankingImportTitle">
      <div class="ff-panel-heading"><div class="ff-step">🏆</div><div><h2 id="ffRankingImportTitle">Ranking Geral</h2><p>Importe uma vez a tabela baixada. Nomes duplicados serão unidos e os pontos somados.</p></div></div>
      <div class="ff-ranking-import-controls">
        <label class="ff-field">Arquivo inicial do ranking<input id="ffRankingImportFile" type="file" accept=".csv,.tsv,.txt,.json,.html,.htm,text/csv,text/plain,application/json,text/html" ${readOnly() ? 'disabled' : ''}></label>
        <div id="ffRankingImportPreview" class="ff-ranking-import-preview" aria-live="polite">Selecione o arquivo completo baixado do Challenge.place. Aceita CSV, TSV, TXT, JSON ou HTML.</div>
        <div class="ff-ranking-import-actions">
          <button type="button" id="ffImportRanking" class="ff-button ff-button-primary" disabled>Importar base inicial</button>
          <button type="button" id="ffSyncRankingLogos" class="ff-button ff-button-light" ${readOnly() ? 'disabled' : ''}>Sincronizar logos existentes</button>
        </div>
        <p id="ffRankingImportStatus" class="ff-export-note" role="status" aria-live="polite"></p>
        <p id="ffRankingLogoSyncStatus" class="ff-export-note" role="status" aria-live="polite">Atualiza somente logos de compras aprovadas e associações SPEC já salvas.</p>
      </div>
    </section>
    <section id="ffRankingPhotoPanel" class="ff-panel ff-ranking-photo-panel" aria-labelledby="ffRankingPhotoTitle">
      <div class="ff-panel-heading"><div class="ff-step">📷</div><div><h2 id="ffRankingPhotoTitle">Adicionar pontuação pela foto da tabela</h2><p>Envie a tabela pronta. A leitura dupla é revisada antes de atualizar o Ranking Geral.</p></div></div>
      <div class="ff-ranking-photo-fields">
        <label class="ff-field">Evento<select id="ffRankingTableEvent"><option value="treino-freitas">Treino Freitas</option><option value="modo-liga">Modo Liga</option></select></label>
        <label class="ff-field">Data<input id="ffRankingTableDate" type="date" value="${esc(state.rankingTableImport.date)}"></label>
        <label class="ff-field">Horário<select id="ffRankingTableHour"><option value="">Selecione</option>${Array.from({ length: 24 }, (_, hour) => `<option value="${String(hour).padStart(2, '0')}">${String(hour).padStart(2, '0')}h</option>`).join('')}</select></label>
      </div>
      <div id="ffRankingPhotoDropzone" class="ff-ranking-photo-upload ff-ranking-photo-dropzone" role="region" aria-label="Área para soltar a foto da tabela">
        <div class="ff-ranking-photo-drop-copy">
          <i class="fas fa-cloud-upload-alt" aria-hidden="true"></i>
          <span><b>Arraste e solte a foto aqui</b><small>ou escolha um arquivo pelo botão</small></span>
        </div>
        <label class="ff-button ff-button-light" for="ffRankingTableFile"><i class="fas fa-image"></i> Escolher foto da tabela</label>
        <input id="ffRankingTableFile" type="file" accept="image/png,image/jpeg,image/webp" hidden>
        <span id="ffRankingTableFileName" class="ff-file-label" role="status" aria-live="polite">Nenhuma foto selecionada.</span>
      </div>
      <div class="ff-ranking-photo-workspace">
        <div class="ff-ranking-photo-preview"><img id="ffRankingTableImage" alt="Foto da tabela selecionada" hidden></div>
        <div class="ff-ranking-photo-results">
          <button type="button" id="ffAnalyzeRankingTable" class="ff-button ff-button-primary" disabled>Analisar foto</button>
          <p id="ffRankingTableMessage" class="ff-ranking-photo-message" role="status" aria-live="polite">A foto é enviada apenas para leitura e não fica armazenada.</p>
          <div id="ffRankingTableReview" class="ff-ranking-table-review" hidden>
            <div class="ff-ranking-table-scroll">
              <table class="ff-ranking-history-table ff-ranking-photo-table">
                <thead><tr><th>#</th><th>Equipe</th><th>Vitórias</th><th>Abates</th><th>Pontos</th><th></th></tr></thead>
                <tbody id="ffRankingTableRows"></tbody>
              </table>
            </div>
            <button type="button" id="ffRankingIdentityRefresh" class="ff-button ff-button-light" hidden>Atualizar vínculos</button>
            <button type="button" id="ffRankingTableAddRow" class="ff-button ff-button-light">Adicionar equipe</button>
            <div class="ff-ranking-photo-confirm">
              <label><input id="ffRankingTableConfirm" type="checkbox"> Conferi os dados. Se já houver sessão nesse horário, autorizo substituí-la.</label>
              <button type="button" id="ffSaveRankingTable" class="ff-button ff-button-primary" disabled>Confirmar e salvar no Ranking Geral</button>
            </div>
          </div>
        </div>
      </div>
      <p class="ff-ranking-photo-footnote">Uma pontuação já gravada para o mesmo evento, data e horário será substituída, não somada novamente.</p>
    </section>
    <section id="ffRankingHistoryPanel" class="ff-panel ff-ranking-history-panel" aria-labelledby="ffRankingHistoryTitle">
      <div class="ff-ranking-history-heading">
        <div><h2 id="ffRankingHistoryTitle">Histórico de pontuações gravadas</h2><p>Consulte cada sessão por data, horário e evento.</p></div>
        <button type="button" id="ffRankingHistoryRefresh" class="ff-button ff-button-light">Atualizar lista</button>
      </div>
      <div class="ff-ranking-history-filters">
        <label class="ff-field">Data<input id="ffRankingHistoryDate" type="date" aria-label="Filtrar histórico por data"></label>
        <label class="ff-field">Horário<select id="ffRankingHistoryHour"><option value="">Todos os horários</option></select></label>
        <button type="button" id="ffRankingHistoryClearDate" class="ff-button ff-button-light" disabled>Todas as datas</button>
      </div>
      <div id="ffRankingHistory" aria-live="polite"><p class="ff-ranking-history-empty">As sessões gravadas aparecerão aqui.</p></div>
      <div class="ff-ranking-history-pagination">
        <span id="ffRankingHistoryCount" aria-live="polite">Sessões gravadas</span>
        <div><button type="button" id="ffRankingHistoryPrevious" class="ff-button ff-button-light" disabled>Anterior</button><span id="ffRankingHistoryPage"></span><button type="button" id="ffRankingHistoryNext" class="ff-button ff-button-light" disabled>Próximas</button></div>
      </div>
    </section>
    <div id="ffNotice" class="ff-notice hidden" role="status"></div>
    <div id="ffBusy" class="ff-busy hidden"><span class="ff-skeleton"></span><div><b id="ffBusyLabel">Analisando imagens</b><small>Isso pode levar alguns instantes. Não feche esta seção.</small></div></div>
    <div class="ff-layout">
      <div class="ff-work-column">
        <section class="ff-panel ff-event-panel">
          <div class="ff-panel-heading"><div class="ff-step">01</div><div><h2>Configuração do evento</h2><p>Selecione o formato e a quantidade de quedas.</p></div></div>
          <div class="ff-config-grid">
            <label class="ff-field">Evento<select id="ffEvent">${EVENTS.map(([label, key]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
            <label class="ff-field">Quantidade de quedas<select id="ffDrops">${[1, 2, 3, 4, 5].map(n => `<option value="${n}">${n} ${n === 1 ? 'queda' : 'quedas'}</option>`).join('')}</select></label>
          </div>
          <div id="ffRankingSessionFields" class="ff-ranking-session-fields">
            <label class="ff-field">Data do TREINO FREITAS<input id="ffRankingDate" type="date" value="${esc(state.rankingDate)}"></label>
            <label class="ff-field">Horário do treino<select id="ffRankingHour"><option value="">Selecione</option>${Array.from({ length: 10 }, (_, index) => index + 14).map(hour => `<option value="${hour}">${hour}h</option>`).join('')}</select></label>
            <small>Data e horário identificam esta apuração para que correções não dupliquem pontos.</small>
          </div>
          <div class="ff-quality-setting"><label for="ffImageQualityMode">Qualidade das imagens para análise</label><select id="ffImageQualityMode"><option value="auto">Otimizar automaticamente (recomendado)</option><option value="original" selected>Enviar original sem recompressão</option></select><small id="ffImageQualityHint"></small></div>
          <div class="ff-template-config"><div class="ff-template-preview" id="ffTemplatePreview"></div><div class="ff-template-meta"><span class="ff-mini-label">TABELA EM BRANCO</span><b id="ffTemplateName"></b><small id="ffTemplateHint"></small></div></div>
          <p class="ff-note">Cada evento tem sua tabela oficial fixa no sistema. O JPEG preserva a proporção e limita o maior lado a 1080 px.</p>
        </section>
        <section class="ff-panel">
          <div class="ff-panel-heading"><div class="ff-step">02</div><div><h2>Lista oficial de slots</h2><p>Os 12 nomes únicos são confirmados automaticamente para todas as quedas.</p></div></div>
          <label class="ff-field">Cole lista ou CSV <span class="ff-field-hint">Os slots são preenchidos automaticamente. Aceita TIME A–L, SLOT 01–12, linhas numeradas e fontes decorativas.</span><textarea id="ffRosterText" rows="4" placeholder="TIME A: Nome do time&#10;1, Nome do time&#10;╔💛╗ႽᏞⲞƬ 𝟢𝟣: Nome do time 🍀&#10;..."></textarea></label>
          <div class="ff-roster-actions"><label class="ff-button ff-button-light" for="ffRosterUpload"><i class="fas fa-image"></i> Importar ou arrastar lista</label><input id="ffRosterUpload" type="file" accept="image/png,image/jpeg,image/webp,.csv,.txt" multiple hidden><span id="ffRosterFileLabel" class="ff-file-label">Nenhuma imagem selecionada</span><button type="button" id="ffAnalyzeRoster" class="ff-button ff-button-light" disabled><i class="fas fa-wand-magic-sparkles"></i> Analisar foto da lista</button></div>
          <div id="ffRosterRows" class="ff-roster-grid"></div>
          <div class="ff-roster-confirm-row"><span id="ffRosterConfirmStatus" role="status"></span></div>
        </section>
        <section class="ff-panel ff-lobby-panel">
          <div class="ff-panel-heading"><div class="ff-step">03</div><div><h2>Slots do lobby</h2><p>Envie as 3 fotos uma vez. A IA relê essas imagens em cada queda.</p></div></div>
          <div class="ff-lobby-upload">
            <label class="ff-upload-tile"><input id="ffSlotUpload" type="file" accept="image/png,image/jpeg,image/webp" multiple><i class="fas fa-border-all"></i><b>Slots do lobby (3 fotos)</b><small id="ffSlotFiles">Nenhuma imagem selecionada</small><span>Arraste ou clique para adicionar</span></label>
            <div id="ffSlotPreviews" class="ff-image-previews" aria-live="polite"></div>
          </div>
          <p id="ffSlotHelp" class="ff-upload-help">Adicione as 3 fotos do lobby uma única vez.</p>
        </section>
        <section class="ff-panel ff-drop-panel">
          <div class="ff-panel-heading"><div class="ff-step">04</div><div><h2>Placar final por queda</h2><p>Envie o resultado de cada queda. As fotos fixas do lobby serão usadas automaticamente.</p></div></div>
          <div id="ffDropTabs" class="ff-drop-tabs"></div>
          <div class="ff-current-drop"><div><span class="ff-mini-label">IMAGENS DA</span><h3 id="ffCurrentDrop">Queda 1</h3></div>
            <div class="ff-image-inputs">
              <div class="ff-upload-column">
                <label class="ff-upload-tile"><input id="ffResultUpload" type="file" accept="image/png,image/jpeg,image/webp" multiple><i class="fas fa-list-ol"></i><b>Placar final (até 2 fotos)</b><small id="ffResultFiles">Nenhuma imagem selecionada</small><span>Arraste ou clique para adicionar</span></label>
                <div id="ffResultPreviews" class="ff-image-previews" aria-live="polite"></div>
              </div>
            </div>
            <button type="button" id="ffAnalyzeDrop" class="ff-button ff-button-primary"><i class="fas fa-wand-magic-sparkles"></i> Analisar esta queda</button>
          </div>
          <p id="ffUploadHelp" class="ff-upload-help">As 3 fotos dos slots serão enviadas e lidas novamente junto com o placar desta queda. Adicione até 2 fotos do placar.</p>
          <div id="ffExtraction" class="ff-extraction"></div>
        </section>
      </div>
      <aside class="ff-panel ff-standings-panel">
        <div class="ff-standings-head"><div><span class="ff-mini-label">CLASSIFICAÇÃO GERAL</span><h2>Leaderboard</h2></div><span id="ffStandingsCount" class="ff-count"></span></div>
        <div class="ff-score-key"><span><b>B!</b> Vitórias</span><span><b>A!</b> Abates</span><span><b>P!</b> Pontos</span></div>
        <div class="ff-table-scroll"><table class="ff-standing-table"><thead><tr><th>#</th><th>Equipe</th><th>B!</th><th>A!</th><th>P!</th></tr></thead><tbody id="ffStandings"></tbody></table></div>
        <div class="ff-points-rule"><i class="fas fa-circle-info"></i><span><b>Pontuação oficial</b><br>12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0 pontos por colocação + 1 ponto por abate.<br><b>Desempate após P!:</b> B! → A! → colocação na última queda (se todos jogaram) → confronto direto (vitórias nas quedas em comum).</span></div>
        <button type="button" id="ffExport" class="ff-button ff-button-export" disabled><i class="fas fa-file-image"></i> Exportar tabela JPEG</button>
        <p class="ff-export-note" id="ffExportNote">Envie o modelo em branco deste evento para habilitar o JPEG.</p>
      </aside>
    </div>
    </div>
    <div id="ffMatchResultView" hidden></div>`;
  moveRankingPanelsToDedicatedRoots();
  matchResultView = createMatchResultView($('ffMatchResultView'), {
    onEventChange: eventType => { changeMatchResultEvent(eventType); },
    onEventHourChange: hour => { changeMatchResultHour(hour); },
    onEventDateChange: date => { changeMatchResultDate(date); },
    onDropCountChange: count => {
      matchResultState.dropCount = Math.max(1, Math.min(5, Number(count) || 1));
      matchResultState.exportMessage = '';
      render();
    },
    onRosterTextInput: text => { updateMatchResultRosterText(text); },
    onRosterSlotInput: (slot, teamName) => {
      if (!Number.isInteger(slot) || slot < 1 || slot > 15) return;
      const draft = parseMatchResultRoster(matchResultState.rosterText).roster;
      draft[slot - 1].teamName = String(teamName ?? '');
      const text = draft.map((team, index) =>
        `TIME ${String.fromCharCode(65 + index)}: ${team.teamName}`,
      ).join('\n');
      updateMatchResultRosterText(text);
    },
    onRosterLogoFile: (slot, file) => { saveModoLigaTeamLogo(slot, file); },
    onRosterLogoReset: slot => { resetModoLigaTeamLogo(slot); },
    onImportPurchaseLogos: () => { loadModoLigaPurchaseLogos(); },
    onRosterFiles: files => { importMatchResultRosterFiles(files); },
    onDropFile: (dropIndex, file) => { readMatchResultFile(dropIndex, file); },
    onClearDrop: dropIndex => {
      matchResultState.drops[dropIndex] = blankMatchResultDrop(dropIndex);
      matchResultState.exportMessage = '';
      render();
    },
    onDropReview: (dropIndex, reviewed) => {
      if (matchResultState.drops[dropIndex]) {
        matchResultState.drops[dropIndex].reviewed = reviewed;
        matchResultState.exportMessage = '';
        render();
      }
    },
    onExport: () => {
      exportMatchResultJpeg().catch(error => {
        matchResultState.exportMessage = error.message || 'Falha ao exportar a classificação.';
        render();
      });
    },
    onExportTop3: () => {
      exportModoLigaTop3Jpeg().catch(error => {
        matchResultState.exportMessage = error.message || 'Falha ao exportar o banner Top 3.';
        render();
      });
    },
    onExportLiveTable: () => {
      exportMatchResultLiveTableJpeg().catch(error => {
        matchResultState.exportMessage = error.message || 'Falha ao exportar a tabela formato live.';
        render();
      });
    },
    onUpdateAllObsFiles: () => {
      exportMatchResultAllObsFiles().catch(error => {
        matchResultObsFileStatus = error.message || 'Falha ao atualizar as artes do OBS.';
        matchResultState.exportMessage = matchResultObsFileStatus;
        render();
      });
    },
    onSelectObsFile: targetKey => { selectMatchResultObsTarget(targetKey); },
    onExportPostDrop: dropIndex => {
      exportMatchResultPostDropImages(dropIndex).catch(error => {
        matchResultState.exportMessage = error.message || 'Falha ao exportar as imagens pós-queda.';
        render();
      });
    },
    onExportMvp: () => {
      exportMatchResultMvpJpeg().catch(error => {
        matchResultState.exportMessage = error.message || 'Falha ao exportar o banner MVP.';
        render();
      });
    },
  });
  $('ffModeImages').addEventListener('click', () => {
    activeScoringMode = 'images';
    render();
  });
  $('ffModeMatchResult').addEventListener('click', async () => {
    activeScoringMode = 'matchresult';
    await loadMatchResultTemplate();
    render();
  });
  $('ffEvent').addEventListener('change', async e => {
    saveActiveSession();
    state.rankingStatus = '';
    const nextEvent = e.target.value;
    const session = sessions.get(nextEvent) || createSession(nextEvent);
    sessions.set(nextEvent, session);
    Object.assign(state, session, { error: '', message: '' });
    await loadTemplate();
    render();
  });
  $('ffRankingDate').addEventListener('change', e => {
    state.rankingDate = String(e.target.value || '');
    state.rankingStatus = '';
    render();
  });
  $('ffRankingHour').addEventListener('change', e => {
    state.rankingHour = String(e.target.value || '');
    state.rankingStatus = '';
    render();
  });
  $('ffRankingImportFile').addEventListener('change', e => {
    readRankingImportFile(e.target.files?.[0]);
  });
  $('ffImportRanking').addEventListener('click', importRankingBase);
  $('ffSyncRankingLogos').addEventListener('click', synchronizeRankingLogos);
  $('ffRankingTableEvent').addEventListener('change', e => {
    state.rankingTableImport.eventType = String(e.target.value || '');
    state.rankingTableImport.reviewed = false;
    state.rankingTableImport.message = '';
    updateRankingTableImportUI();
    void refreshRankingTableIdentityOptions({ clearAutomaticSelections: true });
  });
  $('ffRankingTableDate').addEventListener('change', e => {
    state.rankingTableImport.date = String(e.target.value || '');
    state.rankingTableImport.reviewed = false;
    state.rankingTableImport.message = '';
    updateRankingTableImportUI();
    void refreshRankingTableIdentityOptions({ clearAutomaticSelections: true });
  });
  $('ffRankingTableHour').addEventListener('change', e => {
    state.rankingTableImport.hour = String(e.target.value || '');
    state.rankingTableImport.reviewed = false;
    state.rankingTableImport.message = '';
    updateRankingTableImportUI();
    void refreshRankingTableIdentityOptions({ clearAutomaticSelections: true });
  });
  $('ffRankingTableFile').addEventListener('change', e => {
    handleRankingTableFile(e.target.files?.[0]);
    e.target.value = '';
  });
  $('ffAnalyzeRankingTable').addEventListener('click', () => {
    analyzeRankingTablePhoto();
  });
  $('ffRankingTableRows').addEventListener('input', editRankingTableCell);
  $('ffRankingTableRows').addEventListener('change', e => {
    if (e.target.closest('[data-ranking-table-identity-position]')) {
      editRankingTableIdentity(e);
      return;
    }
    refreshRankingTableIdentityForEditedName(e);
  });
  $('ffRankingTableRows').addEventListener('click', e => {
    const remove = e.target.closest('[data-remove-ranking-table-position]');
    if (remove) removeRankingTableRow(remove.dataset.removeRankingTablePosition);
  });
  $('ffRankingTableAddRow').addEventListener('click', addRankingTableRow);
  $('ffRankingTableConfirm').addEventListener('change', e => {
    state.rankingTableImport.reviewed = Boolean(e.target.checked);
    updateRankingTableImportUI();
  });
  $('ffRankingIdentityRefresh').addEventListener('click', () => {
    void refreshRankingTableIdentityOptions();
  });
  $('ffSaveRankingTable').addEventListener('click', saveRankingTableImport);
  $('ffRankingHistoryRefresh').addEventListener('click', () => {
    loadGeneralRankingSessionHistory();
  });
  $('ffRankingHistoryDate').addEventListener('change', e => {
    state.rankingHistoryDate = String(e.target.value || '');
    state.rankingHistoryHour = '';
    state.rankingHistoryPage = 0;
    renderGeneralRankingSessionHistory();
  });
  $('ffRankingHistoryClearDate').addEventListener('click', () => {
    state.rankingHistoryDate = '';
    state.rankingHistoryHour = '';
    state.rankingHistoryPage = 0;
    renderGeneralRankingSessionHistory();
  });
  $('ffRankingHistoryHour').addEventListener('change', e => {
    state.rankingHistoryHour = String(e.target.value || '');
    state.rankingHistoryPage = 0;
    renderGeneralRankingSessionHistory();
  });
  $('ffRankingHistoryPrevious').addEventListener('click', () => {
    state.rankingHistoryPage = Math.max(0, state.rankingHistoryPage - 1);
    renderGeneralRankingSessionHistory();
  });
  $('ffRankingHistoryNext').addEventListener('click', () => {
    state.rankingHistoryPage += 1;
    renderGeneralRankingSessionHistory();
  });
  $('ffDrops').addEventListener('change', e => { state.dropsCount = Number(e.target.value); render(); });
  $('ffImageQualityMode').addEventListener('change', e => {
    state.imageQualityMode = e.target.value === 'original' ? 'original' : 'auto';
    render();
  });
  $('ffRosterText').addEventListener('input', e => {
    state.rosterText = e.target.value;
    const parsed = parseRoster(state.rosterText);
    state.teams = parsed;
    syncRosterConfirmation();
    state.drops.forEach(drop => { if (drop.analyzed) drop.reviewed = false; });
    $('ffRosterRows').innerHTML = state.teams.map(team => `<label class="ff-roster-row"><span class="ff-slot">${String(team.slot).padStart(2, '0')}</span><input data-team-slot="${team.slot}" aria-label="Equipe do slot ${team.slot}" value="${esc(team.teamName)}" placeholder="Nome da equipe"></label>`).join('');
    renderRosterConfirmation();
    refreshDropTabs();
    $('ffAnalyzeDrop').disabled = !canAnalyzeDrop(state.drops[state.activeDrop || 0]);
    refreshStandings();
  });
  $('ffRosterRows').addEventListener('input', e => {
    const slot = Number(e.target.dataset.teamSlot);
    if (!slot) return;
    state.teams[slot - 1].teamName = e.target.value;
    syncRosterConfirmation();
    state.drops.forEach(drop => { if (drop.analyzed) drop.reviewed = false; });
    state.rosterText = state.teams.filter(team => team.teamName.trim()).map(team => `${team.slot}, ${team.teamName}`).join('\n');
    $('ffRosterText').value = state.rosterText;
    renderRosterConfirmation();
    refreshDropTabs();
    $('ffAnalyzeDrop').disabled = !canAnalyzeDrop(state.drops[state.activeDrop || 0]);
    renderPlacements(state.drops[state.activeDrop || 0]);
    refreshStandings();
  });
  $('ffRosterUpload').addEventListener('change', async e => {
    const selected = [...e.target.files || []];
    const imageFiles = selected.filter(file => SUPPORTED_IMAGES.has(file.type));
    const textFiles = selected.filter(file => /\.(csv|txt)$/i.test(file.name) || ['text/plain', 'text/csv'].includes(file.type));
    const invalidFiles = selected.filter(file => !imageFiles.includes(file) && !textFiles.includes(file));
    state.rosterImages = imageFiles.length > 2 ? [] : imageFiles;
    if (imageFiles.length > 2) setNotice('error', 'Selecione no máximo duas imagens da lista oficial.');
    else if (invalidFiles.length) setNotice('error', 'Alguns arquivos foram ignorados. Use PNG, JPG, WebP, CSV ou TXT.');
    if (textFiles.length > 1) setNotice('error', 'Use apenas um arquivo CSV ou TXT por vez.');
    const textFile = textFiles[0];
    if (textFile) {
      try {
      state.rosterText = await textFile.text();
      state.teams = parseRoster(state.rosterText);
      syncRosterConfirmation();
      state.drops.forEach(drop => { if (drop.analyzed) drop.reviewed = false; });
      } catch {
        setNotice('error', 'Não foi possível ler o arquivo da lista.');
      }
    }
    $('ffRosterFileLabel').textContent = state.rosterImages.length ? filesLabel(state.rosterImages) : 'Nenhuma imagem selecionada';
    e.target.value = '';
    render();
  });
  $('ffAnalyzeRoster').addEventListener('click', analyzeRoster);
  $('ffDropTabs').addEventListener('click', e => {
    if (state.busy) return;
    const tab = e.target.closest('[data-drop]');
    if (tab) { state.activeDrop = Number(tab.dataset.drop); render(); }
  });
  $('ffSlotUpload').addEventListener('change', e => {
    const selected = [...e.target.files];
    try {
      const next = appendImages(state.slotImages, selected, 3, 'do lobby');
      if (next.length !== state.slotImages.length) {
        state.slotImages = next;
        state.drops.forEach(resetDropAnalysis);
      }
    } catch (error) {
      setNotice('error', error.message);
    }
    e.target.value = '';
    render();
  });
  $('ffResultUpload').addEventListener('change', e => {
    const selected = [...e.target.files];
    const drop = state.drops[state.activeDrop];
    try {
      const next = appendImages(drop.resultImages, selected, 2, 'do placar');
      if (next.length !== drop.resultImages.length) {
        drop.resultImages = next;
        resetDropAnalysis(drop);
      }
    } catch (error) {
      setNotice('error', error.message);
    }
    e.target.value = '';
    render();
  });
  const handleRemoveImage = e => {
    const button = e.target.closest('[data-remove-image]');
    if (!button) return;
    e.preventDefault();
    e.stopPropagation();
    removeUploadedImage(button.dataset.removeImage, Number(button.dataset.imageIndex));
  };
  $('ffSlotPreviews').addEventListener('click', handleRemoveImage);
  $('ffResultPreviews').addEventListener('click', handleRemoveImage);
  $('ffAnalyzeDrop').addEventListener('click', analyzeDrop);
  $('ffExtraction').addEventListener('input', e => {
    if (state.busy) return;
    if (e.target.matches('[data-edit-player-kills]')) {
      const drop = state.drops[state.activeDrop];
      const placementIndex = Number(e.target.dataset.index);
      const placement = drop.placements[placementIndex];
      const player = placement?.players?.[Number(e.target.dataset.playerIndex)];
      if (!placement || !player) return;
      drop.reviewAttemptIssue = '';
      drop.reviewed = false;
      player.kills = normalizeExtractedKillCount(e.target.value);
      placement.kills = sumReadablePlayerKills(placement.players);
      const totalInput = $('ffExtraction').querySelector(`[data-kill-total="${placementIndex}"]`);
      if (totalInput) totalInput.value = Number.isInteger(placement.kills) ? String(placement.kills) : '';
      const reviewCheckbox = $('ffExtraction').querySelector('[data-review-drop]');
      if (reviewCheckbox) reviewCheckbox.checked = false;
      const row = e.target.closest('tr');
      const rowStatus = row?.querySelector('.ff-reading-status');
      if (rowStatus) {
        rowStatus.textContent = 'Conferir após edição';
        rowStatus.classList.add('needs-review');
        rowStatus.classList.remove('confirmed');
      }
      const alert = $('ffExtraction').querySelector('.ff-clean-alert, .ff-review-alert');
      if (alert) {
        alert.classList.remove('ff-clean-alert');
        alert.classList.add('ff-review-alert');
        const title = alert.querySelector('b');
        const detail = alert.querySelector('span');
        if (title) title.textContent = 'Revisão final';
        if (detail) detail.textContent = 'Abates individuais alterados. Confira a soma e confirme novamente.';
      }
      $('ffExtraction').querySelector('.ff-review-blocker')?.remove();
      refreshStandings();
      return;
    }
    const field = e.target.dataset.edit;
    if (!field) return;
    const drop = state.drops[state.activeDrop];
    drop.reviewAttemptIssue = '';
    const placement = drop.placements[Number(e.target.dataset.index)];
    if (!placement) return;
    drop.reviewed = false;
    placement[field] = field === 'slot'
      ? (e.target.value ? Number(e.target.value) : null)
      : field === 'teamName' ? e.target.value : field === 'kills' ? normalizeExtractedKillCount(e.target.value) : Number(e.target.value);
    if (field === 'slot') placement.teamName = state.teams[Number(placement.slot) - 1]?.teamName || '';
    refreshStandings();
  });
  $('ffExtraction').addEventListener('change', e => {
    if (state.busy) return;
    if (e.target.matches('[data-review-drop]')) {
      const drop = state.drops[state.activeDrop];
      if (e.target.checked) {
        const issue = dropApprovalIssue(drop);
        if (issue) {
          e.target.checked = false;
          drop.reviewed = false;
          drop.reviewAttemptIssue = issue;
          setNotice('error', issue);
          render();
          return;
        }
      }
      drop.reviewAttemptIssue = '';
      drop.reviewed = e.target.checked;
      render();
      return;
    }
    const field = e.target.dataset.edit;
    if (!field) return;
    const drop = state.drops[state.activeDrop];
    drop.reviewAttemptIssue = '';
    const placement = drop.placements[Number(e.target.dataset.index)];
    if (placement) {
      drop.reviewed = false;
      placement[field] = field === 'slot'
        ? (e.target.value ? Number(e.target.value) : null)
        : field === 'teamName' ? e.target.value : field === 'kills' ? normalizeExtractedKillCount(e.target.value) : Number(e.target.value);
      if (field === 'slot') placement.teamName = state.teams[Number(placement.slot) - 1]?.teamName || '';
      render();
    }
  });
  attachImageDropTarget(document.querySelector('label[for="ffRosterUpload"]'), $('ffRosterUpload'));
  attachImageDropTarget($('ffSlotUpload').closest('.ff-upload-tile'), $('ffSlotUpload'));
  attachImageDropTarget($('ffResultUpload').closest('.ff-upload-tile'), $('ffResultUpload'));
  attachImageDropTarget(
    $('ffRankingPhotoDropzone'),
    $('ffRankingTableFile'),
    files => handleRankingTableFile(files[0]),
  );
  $('ffExport').addEventListener('click', exportJpeg);
  state.built = true;
  render();
}
function refreshStandings() {
  const sorted = standings();
  $('ffStandingsCount').textContent = `${confirmedDropCount()}/${state.dropsCount} quedas confirmadas`;
  refreshDropTabs();
  $('ffStandings').innerHTML = sorted.filter(row => row.teamName).map((row, index) =>
    `<tr><td class="ff-rank">${String(index + 1).padStart(2, '0')}</td><td><strong>${esc(row.teamName)}</strong><small>Slot ${String(row.slot).padStart(2, '0')}</small></td><td>${row.wins}</td><td>${row.kills}</td><td class="ff-total">${row.points}</td></tr>`).join('') ||
    '<tr><td colspan="5" class="ff-empty-row">Cadastre as equipes e analise os resultados para montar o placar.</td></tr>';
  $('ffExport').disabled = !canExport();
  $('ffExportNote').textContent = exportIssue();
}
export async function optimizeAnalysisImage(file) {
  if (file.size <= MAX_ANALYSIS_IMAGE_BYTES) return file;
  if (typeof createImageBitmap !== 'function') {
    throw new Error('Este navegador não consegue otimizar a imagem. Tente usar imagens menores.');
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch (_) {
    throw new Error(`Não foi possível preparar ${file.name} para análise.`);
  }
  let scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
  let quality = 0.9;
  let blob = null;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) break;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size <= MAX_ANALYSIS_IMAGE_BYTES) {
      bitmap.close?.();
      return blob;
    }
    if (quality > 0.66) quality -= 0.08;
    else { quality = 0.86; scale *= 0.82; }
  }
  bitmap.close?.();
  throw new Error(`Não foi possível reduzir ${file.name} para análise. Tente uma captura com menor resolução.`);
}

function captureDroppedFiles(dataTransfer) {
  const files = [...(dataTransfer?.files || [])];
  if (files.length) return files;
  return [...(dataTransfer?.items || [])]
    .filter(item => item.kind === 'file')
    .map(item => item.getAsFile())
    .filter(Boolean);
}

function normalizeDroppedFile(file) {
  if (SUPPORTED_IMAGES.has(file.type)) return file;
  if (file.type && file.type !== 'application/octet-stream') return file;
  const extension = file.name.toLowerCase().split('.').pop();
  const mime = extension === 'png' ? 'image/png'
    : ['jpg', 'jpeg'].includes(extension) ? 'image/jpeg'
      : extension === 'webp' ? 'image/webp' : '';
  if (!mime) return file;
  return new File([file], file.name, { type: mime, lastModified: file.lastModified });
}

function imageUrlFromDrop(dataTransfer) {
  const uriList = (dataTransfer?.getData('text/uri-list') || '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .find(line => line && !line.startsWith('#')) || '';
  const html = dataTransfer?.getData('text/html') || '';
  if (html) {
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const source = parsed.querySelector('img[src]')?.getAttribute('src');
    if (source) {
      try { return new URL(source, uriList || window.location.href).href; } catch { return source; }
    }
  }
  const downloadUrl = dataTransfer?.getData('DownloadURL') || '';
  const downloadMatch = downloadUrl.match(/^[^:]+:[^:]+:(https?:\/\/\S+)$/i);
  if (downloadMatch) return downloadMatch[1];
  if (uriList) return uriList;
  const plainText = (dataTransfer?.getData('text/plain') || '').trim();
  return /^https?:\/\//i.test(plainText) ? plainText : '';
}

function validateDroppedImageUrl(url) {
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  const isIpAddress = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) || hostname.startsWith('[');
  const isLocalHost = hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local');
  if (url.origin !== window.location.origin && (url.protocol !== 'https:' || isIpAddress || isLocalHost)) {
    throw new Error('Por segurança, imagens da internet precisam usar um endereço HTTPS público.');
  }
}

function mimeFromImageUrl(url, responseType) {
  const mime = String(responseType || '').split(';')[0].trim().toLowerCase();
  if (SUPPORTED_IMAGES.has(mime)) return mime;
  const path = url.pathname.toLowerCase();
  if (/\.jpe?g$/.test(path)) return 'image/jpeg';
  if (/\.png$/.test(path)) return 'image/png';
  if (/\.webp$/.test(path)) return 'image/webp';
  return '';
}

function imageNameFromUrl(url, mime) {
  const extension = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
  let name = url.pathname.split('/').pop() || '';
  try { name = decodeURIComponent(name); } catch { /* Use the encoded filename as-is. */ }
  name = name.replace(/[^\p{L}\p{N}._-]+/gu, '-');
  if (!name || !/\.(png|jpe?g|webp)$/i.test(name)) name = `imagem-arrastada-${Date.now()}${extension}`;
  return name.slice(0, 120);
}

function imageImportError(message) {
  const error = new Error(message);
  error.name = 'ImageImportError';
  return error;
}

async function fetchDroppedImage(urlValue) {
  let url;
  try {
    url = new URL(urlValue, window.location.href);
  } catch {
    throw imageImportError('Não consegui identificar a imagem arrastada.');
  }
  validateDroppedImageUrl(url);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    let response;
    try {
      response = await fetch(url.href, {
        mode: 'cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      throw imageImportError('O site de origem bloqueou a importação direta. Tente arrastar o arquivo de imagem ou usar o botão para selecioná-lo.');
    }
    if (!response.ok) throw imageImportError('Não foi possível buscar a imagem no site de origem.');
    const finalUrl = new URL(response.url || url.href);
    validateDroppedImageUrl(finalUrl);
    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > MAX_DROPPED_REMOTE_IMAGE_BYTES) {
      throw imageImportError('A imagem arrastada é muito grande. O limite para importação direta é 25 MB.');
    }
    let blob;
    try {
      blob = await response.blob();
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      throw imageImportError('Não consegui receber a imagem completa do site de origem.');
    }
    if (!blob.size || blob.size > MAX_DROPPED_REMOTE_IMAGE_BYTES) {
      throw imageImportError('A imagem arrastada está vazia ou ultrapassa o limite de 25 MB.');
    }
    const mime = mimeFromImageUrl(finalUrl, blob.type);
    if (!mime) throw imageImportError('O link arrastado não retornou uma imagem PNG, JPG ou WebP.');
    return new File([blob], imageNameFromUrl(finalUrl, mime), { type: mime, lastModified: Date.now() });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw imageImportError('A importação direta demorou demais. Tente arrastar a imagem novamente.');
    }
    if (error?.name === 'ImageImportError') throw error;
    throw imageImportError('O site de origem bloqueou a importação direta. Tente arrastar o arquivo de imagem ou usar o botão para selecioná-lo.');
  } finally {
    clearTimeout(timeout);
  }
}

function attachImageDropTarget(target, input, onFilesDropped = null) {
  if (!target || !input) return;
  let dragDepth = 0;
  const hasImagePayload = dataTransfer => {
    if (!dataTransfer) return false;
    if (dataTransfer.files?.length) return true;
    if ([...(dataTransfer.items || [])].some(item => item.kind === 'file')) return true;
    return [...(dataTransfer.types || [])]
      .some(type => ['files', 'text/uri-list', 'text/html', 'text/plain', 'downloadurl'].includes(type.toLowerCase()));
  };
  const clearDragState = () => {
    dragDepth = 0;
    target.classList.remove('ff-drop-target-active', 'ff-drop-target-loading');
    target.removeAttribute('aria-busy');
  };

  target.addEventListener('dragenter', event => {
    if (input.disabled || !hasImagePayload(event.dataTransfer)) return;
    event.preventDefault();
    dragDepth += 1;
    target.classList.add('ff-drop-target-active');
  });
  target.addEventListener('dragover', event => {
    if (input.disabled || !hasImagePayload(event.dataTransfer)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });
  target.addEventListener('dragleave', event => {
    if (!target.classList.contains('ff-drop-target-active')) return;
    event.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) target.classList.remove('ff-drop-target-active');
  });
  target.addEventListener('drop', async event => {
    if (!hasImagePayload(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    clearDragState();
    if (input.disabled) {
      setNotice('error', 'Este campo está somente para leitura.');
      return;
    }
    const files = captureDroppedFiles(event.dataTransfer);
    const imageUrl = files.length ? '' : imageUrlFromDrop(event.dataTransfer);
    try {
      let acceptedFiles = files.map(normalizeDroppedFile);
      if (!acceptedFiles.length && imageUrl) {
        target.classList.add('ff-drop-target-loading');
        target.setAttribute('aria-busy', 'true');
        acceptedFiles = [await fetchDroppedImage(imageUrl)];
      }
      if (!acceptedFiles.length) {
        throw new Error('Arraste um arquivo de imagem ou uma imagem da página para esta área.');
      }
      if (!input.multiple && acceptedFiles.length > 1) {
        throw new Error('Arraste uma imagem por vez para esta área.');
      }
      if (onFilesDropped) {
        state.error = '';
        state.message = '';
        await onFilesDropped(acceptedFiles);
        return;
      }
      const transfer = new DataTransfer();
      acceptedFiles.forEach(file => transfer.items.add(file));
      input.files = transfer.files;
      state.error = '';
      state.message = '';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (error) {
      setNotice('error', error.message || 'Não foi possível importar a imagem arrastada.');
    } finally {
      clearDragState();
    }
  });
}
async function toPayload(file) {
  const optimized = state.imageQualityMode === 'original' ? file : await optimizeAnalysisImage(file);
  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error(`Não foi possível ler ${file.name}.`));
    reader.readAsDataURL(optimized);
  });
  return { mimeType: optimized.type || file.type || 'application/octet-stream', base64 };
}
function validateOriginalImageTotal(files) {
  if (state.imageQualityMode !== 'original') return;
  const totalBytes = files.reduce((total, file) => total + file.size, 0);
  if (totalBytes > MAX_ANALYSIS_TOTAL_IMAGE_BYTES) {
    throw new Error(`As imagens originais somam ${(totalBytes / 1024 / 1024).toFixed(2)} MB. O limite é 4 MB por análise; remova imagens ou use a otimização automática.`);
  }
}
async function requestAnalyze(payload) {
  const user = window.firebaseAuth?.currentUser;
  if (!user) throw new Error('Sua sessão expirou. Entre novamente no painel.');
  const token = await user.getIdToken();
  const body = JSON.stringify(payload);
  const bodyBytes = new TextEncoder().encode(body).byteLength;
  if (bodyBytes > MAX_ANALYSIS_REQUEST_BYTES) {
    throw new Error('O envio ultrapassa o limite seguro do serviço. Remova uma imagem ou use a otimização automática.');
  }
  let response;
  try {
    response = await fetch('/api/freefire/analyze', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body,
    });
  } catch (_) {
    throw new Error('O serviço de análise está indisponível. Nenhuma imagem foi processada; tente novamente mais tarde.');
  }
  if (!response.ok) {
    let detail = '';
    try { detail = (await response.json()).error || ''; } catch (_) {}
    if (response.status === 404 || response.status === 501) throw new Error('O endpoint de análise Free Fire não está disponível no servidor. Nenhuma pontuação foi aplicada.');
    if (response.status === 504) throw new Error('A análise excedeu o tempo limite do servidor. Nenhuma pontuação foi aplicada; aguarde alguns segundos e tente novamente.');
    throw new Error(detail || `Falha na análise (HTTP ${response.status}). Nenhuma pontuação foi aplicada.`);
  }
  return response.json();
}
async function analyzeRoster() {
  if (!state.rosterImages.length || state.busy) return;
  state.busy = true; state.error = ''; state.message = 'Analisando lista oficial…'; render();
  try {
    validateImageFiles(state.rosterImages, 2);
    validateOriginalImageTotal(state.rosterImages);
    const result = await requestAnalyze({ mode: 'roster', images: await Promise.all(state.rosterImages.map(toPayload)) });
    if (!Array.isArray(result.teams)) throw new Error('Resposta inválida do serviço: lista de equipes ausente.');
    const next = Array.from({ length: 12 }, (_, i) => ({ slot: i + 1, teamName: '' }));
    result.teams.forEach(team => {
      const slot = Number(team.slot);
      if (Number.isInteger(slot) && slot > 0 && slot <= 12) next[slot - 1] = { slot, teamName: String(team.teamName || '') };
    });
    state.teams = next;
    state.confirmedRosterFingerprint = '';
    state.drops.forEach(drop => { if (drop.analyzed) drop.reviewed = false; });
    state.rosterText = next.filter(team => team.teamName).map(team => `${team.slot}, ${team.teamName}`).join('\n');
    state.message = 'Lista extraída. Revise e corrija os nomes e slots antes de continuar.';
  } catch (error) { state.error = error.message; state.message = ''; }
  finally { state.busy = false; render(); }
}
async function analyzeDrop() {
  const dropIndex = state.activeDrop, drop = state.drops[dropIndex];
  if (state.slotImages.length !== 3 || !drop.resultImages.length || state.busy) return;
  state.busy = true; state.error = ''; state.message = ''; render();
  try {
    if (!hasCompleteRoster()) throw new Error('Preencha os nomes dos 12 slots antes de analisar a queda.');
    if (!isRosterConfirmed()) throw new Error('Preencha os 12 slots com nomes únicos antes de analisar a queda.');
    const analyzedRosterFingerprint = getOfficialRosterFingerprint(state.teams);
    const analyzedRosterSnapshot = state.teams.map(team => ({ slot: team.slot, teamName: team.teamName }));
    if (state.slotImages.length !== 3) throw new Error('Cadastre as 3 fotos na área fixa de slots do lobby.');
    validateImageFiles(state.slotImages, 3);
    validateImageFiles(drop.resultImages, 2);
    validateImageFiles([...state.slotImages, ...drop.resultImages], 5);
    validateOriginalImageTotal([...state.slotImages, ...drop.resultImages]);
    const [slotImages, resultImages] = await Promise.all([
      Promise.all(state.slotImages.map(toPayload)), Promise.all(drop.resultImages.map(toPayload)),
    ]);
    const result = await requestAnalyze({
      mode: 'drop', dropNumber: dropIndex + 1, teams: state.teams,
      previousDropReferences: buildConfirmedPreviousDropReferences(state.drops, dropIndex, state.teams),
      slotImages, resultImages,
    });
    if (!Array.isArray(result.placements)) throw new Error('Resposta inválida do serviço: resultados da queda ausentes.');
    drop.placements = result.placements.map(item => normalizeAnalyzedPlacement(item, state.teams));
    drop.unmatchedPlayers = Array.isArray(result.unmatchedPlayers) ? result.unmatchedPlayers.map(String) : [];
    drop.rosterFingerprint = analyzedRosterFingerprint;
    drop.rosterSnapshot = analyzedRosterSnapshot;
    drop.analyzed = true;
    drop.reviewed = false;
    state.message = `Queda ${dropIndex + 1}: duas leituras feitas${drop.placements.some(placement => placement.readAgreement.includes('3')) ? ' e divergências conferidas em uma terceira leitura' : ''}. Revise os dados identificados; equipes ausentes ou sem identificação ficam zeradas.`;
  } catch (error) { state.error = error.message; state.message = ''; }
  finally { state.busy = false; render(); }
}
async function exportJpeg() {
  if (!state.template) return;
  try {
    const bitmap = await createImageBitmap(state.template);
    const scale = Math.min(1, 1080 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('O navegador não conseguiu preparar a imagem JPEG.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(bitmap, 0, 0);
    await document.fonts.load('700 48px Stapel');
    const rows = standings();
    const layout = getImageEventTemplateLayout(state.event, bitmap.width, bitmap.height);
    if (!layout) throw new Error('Não existe uma configuração de tabela para este evento.');
    const fontSize = Math.max(24, Math.round(bitmap.width * 0.017));
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${fontSize}px Stapel`;
    ctx.textAlign = 'center';
    rows.slice(0, 12).forEach((row, index) => {
      const y = layout.rowTop + index * layout.rowPitch;
      ctx.save();
      ctx.font = `700 ${fontSize}px Stapel`;
      ctx.textAlign = 'center';
      ctx.fillStyle = layout.nameColor;
      let name = row.teamName.toLocaleUpperCase('pt-BR');
      while (name.length > 2 && ctx.measureText(name).width > layout.nameMaxWidth) name = `${name.slice(0, -2).trim()}…`;
      ctx.fillText(name, layout.nameX, y, layout.nameMaxWidth);
      ctx.fillStyle = layout.winsColor;
      ctx.fillText(String(row.wins), layout.winsX, y);
      ctx.fillStyle = layout.killsColor;
      ctx.fillText(String(row.kills), layout.killsX, y);
      ctx.fillStyle = layout.pointsColor;
      ctx.fillText(String(row.points), layout.pointsX, y);
      ctx.restore();
    });
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) throw new Error('O navegador não conseguiu gerar o arquivo JPEG.');
    triggerBlobDownload(blob, `freitas-${state.event}-leaderboard.jpg`);
    const downloadMessage =
      `JPEG exportado em ${canvas.width} × ${canvas.height} px (${Math.round(blob.size / 1024)} KB).`;
    if (state.event === 'treino' && !readOnly()) {
      const signature = generalRankingContributionSignature(
        'treino-freitas',
        state.rankingDate,
        state.rankingHour,
        standings(),
      );
      if (signature !== imageRankingSavedSignature) {
        imageRankingAttemptedSignature = '';
        state.rankingStatus = 'JPEG baixado. Atualizando o Ranking Geral em segundo plano…';
        scheduleImageRankingSave();
      }
    }
    setNotice('success', downloadMessage);
  } catch (error) { setNotice('error', error.message || 'Falha ao exportar a tabela.'); }
  render();
}
export async function openFreefireScoringAdmin() {
  if (!canOpen() || !visible()) return;
  loadMatchResultObsFileTarget();
  state.error = '';
  let stage = 'montagem inicial';
  try {
    // Render the workspace first; optional templates and logo catalogs must not
    // prevent the scoring tools from opening when a network/storage request fails.
    render();
    stage = 'carregamento dos modelos e logos';
    await Promise.allSettled([
      loadTemplate(),
      loadMatchResultTemplate(),
      matchResultState.eventType === 'modo-liga' ? loadModoLigaLogoCatalog(true) : Promise.resolve(),
    ]);
    stage = 'atualização final da tela';
    render();
  } catch (cause) {
    const detail = cause?.message || String(cause || 'erro sem mensagem');
    const error = new Error(`Falha na etapa ${stage}: ${detail}`, { cause });
    error.scoringStage = stage;
    throw error;
  }
}

export async function openFreefireRankingAdmin() {
  if (!canOpen() || !visible()) return;
  loadMatchResultObsFileTarget();
  state.error = '';
  render();
  const status = $('rankingLoadError');
  if (status) {
    status.hidden = true;
    status.textContent = '';
  }
  updateRankingTableImportUI();
  await Promise.all([
    loadRankingImportStatus(),
    loadGeneralRankingSessionHistory(),
  ]);
  updateRankingTableImportUI();
}

function loadMatchResultObsFileTarget() {
  if (matchResultObsFileLoaded) return;
  if (!supportsMatchResultObsFileAccess()) {
    matchResultObsFileLoaded = true;
    matchResultObsFileStatus = isMatchResultObsFilePickerBlockedByFrame()
      ? 'O Preview incorporado bloqueia a seleção de arquivos. Abra o painel em uma aba normal para vincular as artes.'
      : 'Gravação direta indisponível neste navegador. O download normal continua disponível.';
    return;
  }
  matchResultObsFileStatus = 'Verificando se já existe um arquivo do OBS vinculado…';
  Promise.all(MATCHRESULT_OBS_TARGET_KEYS.map(async key => {
    try {
      const handle = await getSavedMatchResultObsFileHandle(key);
      if (!handle) return;
      matchResultObsFileHandles.set(key, handle);
      matchResultObsFileNames.set(key, handle.name);
      matchResultObsFileMessages.set(key, `Arquivo vinculado: ${handle.name}.`);
    } catch (error) {
      matchResultObsFileMessages.set(
        key,
        error.message || `Não foi possível ler o arquivo vinculado para ${MATCHRESULT_OBS_TARGET_LABELS[key]}.`,
      );
    }
  }))
    .finally(() => {
      matchResultObsFileStatus = '';
      matchResultObsFileLoaded = true;
      render();
    });
}
