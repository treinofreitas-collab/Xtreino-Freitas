import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createMatchResultView } from '../../artifacts/xtreino/public/js/admin-freefire-matchresult-view.mjs';
import {
  applyMatchResultStandingsLogos,
  buildModoLigaPurchaseLogoCatalog,
  calculateMatchResultSingleDropStandings,
  getCenteredContainRect,
  getAutoConfirmedRosterFingerprint,
  getImageEventTemplateInfo,
  getImageEventTemplateLayout,
  getOfficialRosterFingerprint,
  getModoLigaPurchaseLookupRoster,
  getModoLigaLeaderboardLogoCenterY,
  getModoLigaSpecLogoForSlot,
  getModoLigaTemplateLayout,
  getModoLigaTemplateRowCenter,
  getModoLigaTop3LogoLayout,
  getModoLigaTop3Teams,
  parseRoster,
  buildModoLigaLogoAssociationCandidates,
  formatModoLigaRecoveredLogoStatus,
  resolveModoLigaTeamLogo,
  withModoLigaPurchaseTimeout,
} from '../../artifacts/xtreino/public/js/admin-freefire-scoring.mjs';
import { specLogoCodeForLetter } from '../../artifacts/xtreino/public/js/admin-spec-logos.mjs';
import {
  aggregateMatchResultMvpPlayers,
  getMatchResultArtworkLayout,
  renderMatchResultLiveTable,
  renderMatchResultMvp,
  renderMatchResultPostDropPair,
} from '../../artifacts/xtreino/public/js/freefire-matchresult-art-exports.mjs';
import {
  LBFF_PLACEMENT_POINTS_15,
  calculateMatchResultStandings,
  getMatchResultSetIssues,
  mapMatchResultTeamsToRoster,
  matchResultTeamKey,
  parseMatchResultRoster,
  parseMatchResultLog,
  resolveMatchResultTeam,
} from '../../artifacts/xtreino/public/js/freefire-matchresult.mjs';

function teamBlock(teamName, rank, playerKills, overrides = {}) {
  const kills = playerKills.reduce((sum, value) => sum + value, 0);
  const rankPoints = LBFF_PLACEMENT_POINTS_15[rank - 1];
  const reportedKills = overrides.reportedKills ?? kills;
  const reportedRankPoints = overrides.reportedRankPoints ?? rankPoints;
  const totalPoints = overrides.reportedTotalPoints ?? kills + rankPoints;
  return [
    `TeamName: ${teamName}  Rank: ${rank}  KillScore: ${reportedKills}  RankScore: ${reportedRankPoints}  TotalScore: ${totalPoints}`,
    ...playerKills.map((value, index) => `NAME: Player ${index + 1}  ID: ${1000 + index}  KILL: ${value}`),
  ].join('\n');
}

test('ships fixed image tables for each event with event-specific export alignment', async () => {
  const expected = {
    treino: 'TABELA_TREINO_FREITAS.webp',
    intensivo: 'TABELA_INTENSIVO_FREITAS.webp',
    camp: 'TABELA_CAMP_FREITAS.webp',
    semanal: 'TABELA_SEMANAL_FREITAS.webp',
  };
  const layouts = new Map();

  for (const [event, name] of Object.entries(expected)) {
    const info = getImageEventTemplateInfo(event);
    assert.equal(info?.name, name);
    const image = await readFile(new URL(info.assetUrl));
    assert.equal(image.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(image.subarray(8, 12).toString('ascii'), 'WEBP');
    assert.ok(image.byteLength < 2 * 1024 * 1024, `${name} should stay optimized for publishing`);

    const layout = getImageEventTemplateLayout(event, event === 'camp' ? 800 : 1000, 1000);
    assert.ok(layout);
    assert.ok(layout.rowTop + 11 * layout.rowPitch < 1000);
    assert.ok(layout.nameX < layout.winsX && layout.winsX < layout.killsX && layout.killsX < layout.pointsX);
    layouts.set(event, layout);
  }

  assert.notEqual(layouts.get('treino').nameX, layouts.get('intensivo').nameX);
  assert.notEqual(layouts.get('camp').pointsX, layouts.get('semanal').pointsX);
  assert.deepEqual(layouts.get('treino'), {
    rowTop: 444,
    rowPitch: 37.8,
    nameX: 295,
    nameMaxWidth: 280,
    winsX: 468,
    killsX: 525,
    pointsX: 582,
    nameColor: '#000000',
    winsColor: '#ffffff',
    killsColor: '#ffffff',
    pointsColor: '#ffffff',
  });
  assert.deepEqual(layouts.get('intensivo'), {
    rowTop: 445,
    rowPitch: 39.15,
    nameX: 413,
    nameMaxWidth: 400,
    winsX: 663,
    killsX: 737,
    pointsX: 810,
    nameColor: '#000000',
    winsColor: '#ffffff',
    killsColor: '#ffffff',
    pointsColor: '#000000',
  });
  assert.deepEqual(layouts.get('semanal'), {
    rowTop: 439,
    rowPitch: 45.75,
    nameX: 416,
    nameMaxWidth: 380,
    winsX: 664,
    killsX: 748,
    pointsX: 835,
    nameColor: '#000000',
    winsColor: '#000000',
    killsColor: '#000000',
    pointsColor: '#ffffff',
  });
  const campLayout = layouts.get('camp');
  assert.deepEqual(
    [
      campLayout.rowTop,
      campLayout.rowPitch,
      campLayout.nameX,
      campLayout.nameMaxWidth,
      campLayout.winsX,
      campLayout.killsX,
      campLayout.pointsX,
    ].map(value => Number(value.toFixed(2))),
    [424, 38.8, 330.4, 344, 540.8, 604, 670.4],
  );
  assert.deepEqual(
    [campLayout.nameColor, campLayout.winsColor, campLayout.killsColor, campLayout.pointsColor],
    ['#000000', '#ffffff', '#ffffff', '#ffffff'],
  );
  assert.equal(getImageEventTemplateInfo('unknown'), null);
  assert.equal(getImageEventTemplateLayout('unknown', 1000, 1000), null);
  assert.equal(getImageEventTemplateLayout('treino', 0, 1000), null);
});

test('keeps the ranking-table remove button visible in the mobile review layout', async () => {
  const scoringSource = await readFile(
    new URL('../../artifacts/xtreino/public/js/admin-freefire-scoring.mjs', import.meta.url),
    'utf8',
  );
  const styles = await readFile(
    new URL('../../artifacts/xtreino/public/admin-styles.css', import.meta.url),
    'utf8',
  );
  assert.match(scoringSource, /class="ff-ranking-table-remove"[^>]*aria-label="Remover equipe/);
  assert.match(styles, /@media \(max-width: 540px\)[\s\S]*?\.ff-ranking-photo-table tbody tr\s*\{[\s\S]*?grid-template-columns:24px repeat\(3,minmax\(0,1fr\)\) 40px/);
  assert.match(styles, /\.ff-ranking-photo-table td:last-child\s*\{[\s\S]*?grid-column:5;[\s\S]*?grid-row:1;/);
  assert.match(styles, /\.ff-ranking-table-remove\s*\{[\s\S]*?width:40px;[\s\S]*?height:40px;/);
});

test('parses 15-team MatchResult logs and recomputes placement and kill totals', () => {
  const text = Array.from({ length: 15 }, (_, index) =>
    teamBlock(`Equipe ${index + 1}`, index + 1, [index === 0 ? 4 : 0, 1, 0, 0]),
  ).join('\n');
  const result = parseMatchResultLog(text);

  assert.equal(result.teams.length, 15);
  assert.equal(result.valid, true);
  assert.equal(result.teams[0].teamName, 'Equipe 1');
  assert.equal(result.teams[0].kills, 5);
  assert.equal(result.teams[0].rankPoints, 12);
  assert.equal(result.teams[14].rankPoints, 0);
  assert.deepEqual(result.errors, []);
});

test('flags header totals that disagree with individual player kills or LBFF points', () => {
  const result = parseMatchResultLog(teamBlock('Equipe A', 2, [2, 1], {
    reportedKills: 9,
    reportedRankPoints: 8,
    reportedTotalPoints: 14,
  }));

  assert.equal(result.valid, false);
  assert.match(result.teams[0].errors.join(' '), /KillScore do cabeçalho/);
  assert.match(result.teams[0].errors.join(' '), /RankScore informado/);
  assert.match(result.teams[0].errors.join(' '), /TotalScore informado/);
});

test('normalizes equivalent team names and requires one file for every selected drop', () => {
  assert.equal(matchResultTeamKey('  ＴＥＡＭ　A  '), matchResultTeamKey('team a'));
  assert.deepEqual(
    getMatchResultSetIssues([{ parsed: parseMatchResultLog(teamBlock('Equipe A', 1, [1])) }], 2),
    ['Adicione um arquivo MatchResult para cada queda selecionada.'],
  );
});

test('centers all 15 Modo Liga rows inside the supplied table slots', () => {
  const templateRowCenters = [
    459.9, 491.6, 523.4, 555.1, 586.9, 618.6, 650.4, 682.1,
    713.8, 745.6, 777.3, 809.1, 840.8, 872.6, 904.3,
  ];
  templateRowCenters.forEach((center, index) => {
    assert.ok(
      Math.abs(getModoLigaTemplateRowCenter(1024, index) - center) < 1.2,
      `updated Modo Liga slot ${index + 1} should be centered at approximately ${center}px`,
    );
  });
});

test('raises leaderboard logos slightly above the row center to avoid touching the bottom edge', () => {
  const rowCenter = getModoLigaTemplateRowCenter(1024, 0);
  const logoSize = getModoLigaTemplateLayout(1024).logoSize;
  assert.equal(getModoLigaLeaderboardLogoCenterY(1024, 0, logoSize), rowCenter - logoSize * 0.07);
  assert.ok(getModoLigaLeaderboardLogoCenterY(1024, 0, logoSize) < rowCenter);
});

test('aligns Modo Liga logos, names, and score values to the updated template columns', () => {
  const layout = getModoLigaTemplateLayout(1024);

  assert.deepEqual(
    {
      logoCenterX: layout.logoCenterX,
      teamNameCenterX: layout.teamNameCenterX,
      winsCenterX: layout.winsCenterX,
      killsCenterX: layout.killsCenterX,
      pointsCenterX: layout.pointsCenterX,
    },
    {
      logoCenterX: 133.5296,
      teamNameCenterX: 287.0272,
      winsCenterX: 448,
      killsCenterX: 501.9648,
      pointsCenterX: 557.4656,
    },
  );
  assert.equal(layout.logoSize, 28.672);
});

test('places top-three logos in the matching podium frames', () => {
  assert.deepEqual(getModoLigaTop3LogoLayout(1024, 1024), [
    { centerX: 512, centerY: 579.584, size: 184.32 },
    { centerX: 190.464, centerY: 652.288, size: 184.32 },
    { centerX: 832.512, centerY: 652.288, size: 184.32 },
  ]);
});

test('keeps the scoreboard export logo cache and fallback state in local scope', async () => {
  const source = await readFile(
    new URL('../../artifacts/xtreino/public/js/admin-freefire-scoring.mjs', import.meta.url),
    'utf8',
  );
  const regularStart = source.indexOf('async function exportMatchResultJpeg()');
  const top3Start = source.indexOf('async function exportModoLigaTop3Jpeg()', regularStart);
  const templateStart = source.indexOf('async function loadTemplate()', top3Start);
  assert.ok(regularStart >= 0 && top3Start > regularStart && templateStart > top3Start);

  const regularExport = source.slice(regularStart, top3Start);
  const top3Export = source.slice(top3Start, templateStart);
  assert.match(regularExport, /const logoBitmaps = new Map\(\)/);
  assert.match(regularExport, /const missingCustomLogos = \[\]/);
  assert.match(regularExport, /const teamLogoCatalog = getModoLigaLogoCatalogForRoster/);
  assert.match(top3Export, /const logoBitmaps = new Map\(\)/);
});

test('Top 3 button is wired to an export and keeps the generated download alive', async () => {
  const source = await readFile(
    new URL('../../artifacts/xtreino/public/js/admin-freefire-scoring.mjs', import.meta.url),
    'utf8',
  );
  const mountIndex = source.indexOf('matchResultView = createMatchResultView');
  const handlerIndex = source.indexOf('onExportTop3:', mountIndex);
  assert.ok(mountIndex >= 0 && handlerIndex > mountIndex);
  assert.match(source.slice(handlerIndex, handlerIndex + 300), /exportModoLigaTop3Jpeg\(\)\.catch/);

  const helperStart = source.indexOf('function triggerBlobDownload(blob, filename)');
  const regularStart = source.indexOf('async function exportMatchResultJpeg()', helperStart);
  const helper = source.slice(helperStart, regularStart);
  assert.match(helper, /document\.body\.appendChild\(link\)/);
  assert.match(helper, /link\.click\(\)/);
  assert.match(helper, /window\.setTimeout\(\(\) => URL\.revokeObjectURL\(url\), 1000\)/);

  const top3Start = source.indexOf('async function exportModoLigaTop3Jpeg()');
  const templateStart = source.indexOf('async function loadTemplate()', top3Start);
  assert.match(source.slice(top3Start, templateStart),
    /triggerBlobDownload\(blob, 'freitas-modo-liga-top-3\.jpg'\)/);
});

test('prepares leaderboard logos without solid edge backgrounds and keeps them inside their slots', async () => {
  const source = await readFile(
    new URL('../../artifacts/xtreino/public/js/admin-freefire-scoring.mjs', import.meta.url),
    'utf8',
  );
  const helperStart = source.indexOf('async function loadLeaderboardLogoBitmap(');
  const helperEnd = source.indexOf('\nfunction triggerBlobDownload', helperStart);
  const helper = source.slice(helperStart, helperEnd);
  assert.match(source, /spec-logo-image-tools\.mjs\?v=leaderboard-logo-cleanup-1/);
  assert.match(helper, /hasTransparentEdgeBackground\(imageData\)/);
  assert.match(helper, /hasUniformEdgeBackground\(imageData\)/);
  assert.match(helper, /removeConnectedEdgeBackground\(imageData, 42\)/);
  assert.match(helper, /getVisibleAlphaBounds\(imageData, 8\)/);
  assert.match(helper, /cropContext\.drawImage\(canvas,/);

  const exportStart = source.indexOf('async function exportMatchResultJpeg()');
  const top3Start = source.indexOf('async function exportModoLigaTop3Jpeg()', exportStart);
  const leaderboardExport = source.slice(exportStart, top3Start);
  assert.match(leaderboardExport, /loadLeaderboardLogoBitmap\(ORGANIZATION_LOGO_URL\)/);
  assert.match(leaderboardExport, /loadLogoBlobsThroughApi\(urls\)/);
  assert.match(leaderboardExport, /return Promise\.all\(\[\.\.\.customLogoSources\]/);
  assert.match(source, /const preferProxy = isFirebaseStorageImage && isReplitPreview/);
  assert.match(source, /\/api\/spec-logos\/images/);
  const apiRoute = await readFile(
    new URL('../../artifacts/api-server/src/routes/spec-logos.ts', import.meta.url),
    'utf8',
  );
  assert.match(apiRoute, /router\.post\("\/spec-logos\/images"/);
  assert.match(apiRoute, /requestedUrls\.length > MAX_LOGO_BATCH_COUNT/);
  assert.match(apiRoute, /Promise\.all\(files\.map\(\(\{ file \}\) => file\.download\(\)\)\)/);
  assert.match(leaderboardExport, /logoSize \* 0\.88/);

  const admin = await readFile(
    new URL('../../artifacts/xtreino/public/admin.js', import.meta.url),
    'utf8',
  );
  const adminPage = await readFile(
    new URL('../../artifacts/xtreino/public/admin.html', import.meta.url),
    'utf8',
  );
  assert.match(admin, /admin-freefire-scoring\.mjs\?v=ranking-photo-upload-mobile-1/);
  assert.match(adminPage, /admin\.js\?v=ranking-photo-upload-mobile-1/);
  assert.match(adminPage, /admin-styles\.css\?v=ranking-photo-upload-mobile-1/);
  assert.doesNotMatch(source, /ffTemplateUpload|ffTemplateReset|Substituir só neste navegador|Restaurar tabela oficial|table-templates|local-override/);
});

test('ranking-table upload accepts drops across the visible drop area', async () => {
  const source = await readFile(
    new URL('../../artifacts/xtreino/public/js/admin-freefire-scoring.mjs', import.meta.url),
    'utf8',
  );
  const styles = await readFile(
    new URL('../../artifacts/xtreino/public/admin-styles.css', import.meta.url),
    'utf8',
  );
  assert.match(source, /id="ffRankingPhotoDropzone" class="ff-ranking-photo-upload ff-ranking-photo-dropzone"/);
  assert.match(source, /attachImageDropTarget\([\s\S]*?\$\('ffRankingPhotoDropzone'\),[\s\S]*?\$\('ffRankingTableFile'\),[\s\S]*?files => handleRankingTableFile\(files\[0\]\)/);
  assert.match(source, /if \(onFilesDropped\)[\s\S]*?await onFilesDropped\(acceptedFiles\)/);
  assert.match(source, /<b>Arraste e solte a foto aqui<\/b>/);
  assert.match(styles, /\.ff-ranking-photo-dropzone\.ff-drop-target-active/);
  assert.match(styles, /@media \(max-width: 540px\)[\s\S]*?\.ff-ranking-photo-upload \{ grid-template-columns:minmax\(0,1fr\)/);
});

test('image analysis defaults to sending originals without recompression', async () => {
  const source = await readFile(
    new URL('../../artifacts/xtreino/public/js/admin-freefire-scoring.mjs', import.meta.url),
    'utf8',
  );
  assert.match(source, /imageQualityMode: 'original'/);
  assert.match(source, /<option value="original" selected>Enviar original sem recompressão<\/option>/);
});

test('returns Top 3 availability and exports requested text in white', async () => {
  const source = await readFile(
    new URL('../../artifacts/xtreino/public/js/admin-freefire-scoring.mjs', import.meta.url),
    'utf8',
  );
  const stateStart = source.indexOf('function matchResultViewState()');
  const stateEnd = source.indexOf('function updateMatchResultRosterText(', stateStart);
  const stateSource = source.slice(stateStart, stateEnd);
  assert.match(stateSource, /canExportTop3,/);

  const exportStart = source.indexOf('async function exportMatchResultJpeg()');
  const top3Start = source.indexOf('async function exportModoLigaTop3Jpeg()', exportStart);
  const exportSource = source.slice(exportStart, top3Start);
  const nameDraw = exportSource.indexOf('context.fillText(name, nameX, y, maxNameWidth)');
  const winsDraw = exportSource.indexOf('context.fillText(String(team.wins), winsX, y)');
  const killsDraw = exportSource.indexOf('context.fillText(String(team.kills), killsX, y)');
  const pointsDraw = exportSource.indexOf('context.fillText(String(team.points), pointsX, y)');

  assert.ok(exportSource.lastIndexOf("context.fillStyle = '#fff';", nameDraw) >= 0);
  const whiteNumbers = exportSource.lastIndexOf("context.fillStyle = '#fff';", winsDraw);
  assert.ok(whiteNumbers >= 0 && whiteNumbers < winsDraw && winsDraw < killsDraw);
  const pointsColor = exportSource.lastIndexOf("context.fillStyle = '#10201e';", pointsDraw);
  assert.ok(pointsColor > killsDraw && pointsColor < pointsDraw);
});

test('centers logos without stretching their original aspect ratio', () => {
  assert.deepEqual(getCenteredContainRect(100, 50, 100, 200, 40, 40), {
    x: 80,
    y: 190,
    width: 40,
    height: 20,
  });
});

test('uses the newest paid purchase logo and only associates unique participant matches', () => {
  const names = [
    'ISRAEL 67', 'ALPHA ONE', 'ALPHA OPS', 'TEAM 4', 'TEAM 5',
    'TEAM 6', 'TEAM 7', 'TEAM 8', 'TEAM 9', 'TEAM 10',
    'TEAM 11', 'TEAM 12', 'TEAM 13', 'TEAM 14', 'TEAM 15',
  ];
  const roster = parseMatchResultRoster(names.map((name, index) =>
    `TIME ${String.fromCharCode(65 + index)}: ${name}`,
  ).join('\n')).roster;
  const catalog = buildModoLigaPurchaseLogoCatalog([
    { teamName: 'ISRAEL 67', status: 'pending', teamLogoUrl: '/logos/pending.webp' },
    {
      teamName: 'ISRⱯEL⁶⁷',
      status: 'approved',
      teamLogoUrl: '/logos/israel-old.webp',
      createdAt: '2026-10-20T12:00:00.000Z',
      paidAt: '2026-11-11T12:00:00.000Z',
    },
    {
      teamName: 'ISRAEL 67',
      status: 'paid',
      teamLogoUrl: '/logos/israel-current.webp',
      createdAt: '2026-10-25T12:00:00.000Z',
    },
    { teamName: 'ALPHA', status: 'confirmed', teamLogoUrl: '/logos/ambiguous.webp' },
  ], roster);

  assert.equal(catalog.size, 1);
  assert.equal(catalog.get(matchResultTeamKey('ISRAEL 67')).logoUrl, '/logos/israel-current.webp');
});

test('allows purchase-logo lookup with a partial roster but rejects ambiguous slot lists', () => {
  const partialRoster = parseMatchResultRoster([
    'SLOT 01: ASHURA',
    'SLOT 02: LIVE ON TTK',
    'SLOT 03: Colômbia team',
  ].join('\n'));

  const lookupRoster = getModoLigaPurchaseLookupRoster(partialRoster);
  assert.deepEqual(
    lookupRoster.map(team => team.teamName),
    ['ASHURA', 'LIVE ON TTK', 'Colômbia team'],
  );
  const catalog = buildModoLigaPurchaseLogoCatalog([
    { teamName: 'ASHURA', status: 'paid', teamLogoUrl: '/logos/ashura.webp' },
    { teamName: 'LIVE ON TTK', status: 'confirmed', teamLogoThumb: '/logos/live.webp' },
    { teamName: 'Colômbia team', status: 'approved', logoUrl: '/logos/colombia.webp' },
  ], lookupRoster);
  assert.equal(catalog.size, 3);

  const duplicateRoster = parseMatchResultRoster([
    'SLOT 01: ASHURA',
    'SLOT 01: LIVE ON TTK',
  ].join('\n'));
  assert.deepEqual(getModoLigaPurchaseLookupRoster(duplicateRoster), []);
});

test('uses custom logos for the first three standings and leaves missing logos for the question-mark fallback', () => {
  const standings = [
    { rank: 1, teamName: 'Time A', points: 50 },
    { rank: 2, teamName: 'Time B', points: 40 },
    { rank: 3, teamName: 'Time C', points: 30 },
    { rank: 4, teamName: 'Time D', points: 20 },
  ];
  const logoCatalog = new Map([
    [matchResultTeamKey('time a'), { logoUrl: '/logos/time-a.webp' }],
    [matchResultTeamKey('Time C'), { logoUrl: '/logos/time-c.webp' }],
  ]);
  const podium = getModoLigaTop3Teams(standings, logoCatalog);

  assert.deepEqual(
    podium.map(({ podiumPosition, teamName, customLogo }) => ({
      podiumPosition,
      teamName,
      customLogo,
    })),
    [
      { podiumPosition: 1, teamName: 'Time A', customLogo: { logoUrl: '/logos/time-a.webp' } },
      { podiumPosition: 2, teamName: 'Time B', customLogo: null },
      { podiumPosition: 3, teamName: 'Time C', customLogo: { logoUrl: '/logos/time-c.webp' } },
    ],
  );
});

test('resolves Modo Liga SPEC logos by the official slot letter', () => {
  const logoA = { code: '902000034', letter: 'A', logoUrl: '/spec/19H/902000034.png' };
  const logoO = { code: '902000048', letter: 'O', logoUrl: '/spec/19H/902000048.png' };
  const catalog = new Map([
    [specLogoCodeForLetter('A'), logoA],
    [specLogoCodeForLetter('O'), logoO],
    [specLogoCodeForLetter('P'), { code: '902000049', letter: 'P' }],
  ]);

  assert.equal(getModoLigaSpecLogoForSlot(1, catalog), logoA);
  assert.equal(getModoLigaSpecLogoForSlot(15, catalog), logoO);
  assert.equal(getModoLigaSpecLogoForSlot(16, catalog), null);
  assert.equal(getModoLigaSpecLogoForSlot(0, catalog), null);
});

test('uses manual, purchase, SPEC, then previous-list logos but only remembers SPEC logos', () => {
  const teamManual = 'TEAM MANUAL';
  const teamPurchase = 'TEAM PURCHASE';
  const teamSpec = 'TEAM SPEC';
  const teamPrevious = 'TEAM PREVIOUS';
  const keys = [teamManual, teamPurchase, teamSpec, teamPrevious].map(matchResultTeamKey);
  const manualLogo = { logoUrl: '/logos/manual.webp' };
  const purchaseLogo = { logoUrl: '/logos/purchase.webp' };
  const specLogos = new Map([
    [specLogoCodeForLetter('A'), { code: specLogoCodeForLetter('A'), letter: 'A', logoUrl: '/logos/spec-a.png' }],
    [specLogoCodeForLetter('B'), { code: specLogoCodeForLetter('B'), letter: 'B', logoUrl: '/logos/spec-b.png' }],
    [specLogoCodeForLetter('C'), { code: specLogoCodeForLetter('C'), letter: 'C', logoUrl: '/logos/spec-c.png' }],
  ]);
  const manualCatalog = new Map([[keys[0], manualLogo]]);
  const purchaseCatalog = new Map([[keys[0], purchaseLogo], [keys[1], purchaseLogo]]);
  const associationLogo = { logoUrl: '/logos/previous.webp', source: 'association' };
  const associationCatalog = new Map([[keys[0], associationLogo], [keys[1], associationLogo], [keys[2], associationLogo], [keys[3], associationLogo]]);

  assert.equal(resolveModoLigaTeamLogo({
    manualLogo,
    purchaseLogo,
    specLogo: specLogos.get(specLogoCodeForLetter('A')),
    associationLogo,
  }).logoUrl, '/logos/manual.webp');
  assert.equal(resolveModoLigaTeamLogo({
    purchaseLogo,
    specLogo: specLogos.get(specLogoCodeForLetter('B')),
    associationLogo,
  }).logoUrl, '/logos/purchase.webp');
  assert.equal(resolveModoLigaTeamLogo({
    specLogo: specLogos.get(specLogoCodeForLetter('C')),
    associationLogo,
  }).logoUrl, '/logos/spec-c.png');
  assert.equal(resolveModoLigaTeamLogo({ associationLogo }).logoUrl, '/logos/previous.webp');

  const candidates = buildModoLigaLogoAssociationCandidates([
    { slot: 1, teamName: teamManual },
    { slot: 2, teamName: teamPurchase },
    { slot: 3, teamName: teamSpec },
    { slot: 4, teamName: teamPrevious },
  ], {
    manualCatalog,
    purchaseCatalog,
    specCatalog: specLogos,
    associationCatalog,
    eventHour: '19',
    specLoadedHour: '19',
  });
  assert.deepEqual(candidates.map(candidate => [candidate.teamName, candidate.logo.source]), [
    [teamSpec, 'spec'],
  ]);
});

test('reports team names whose logos came from an earlier list', () => {
  assert.equal(formatModoLigaRecoveredLogoStatus([
    { teamName: 'Salinas MG', logoSource: 'association' },
    { teamName: 'TEAM RAVEX', logoSource: 'association' },
    { teamName: 'TEAM RAVEX', logoSource: 'association' },
    { teamName: 'Celtic Base', logoSource: 'spec' },
  ]), 'Logos recuperadas de listas anteriores: Salinas MG, TEAM RAVEX.');
  assert.equal(formatModoLigaRecoveredLogoStatus([
    { teamName: 'Salinas MG', logoSource: 'association' },
  ]), 'Logo recuperada de lista anterior: Salinas MG.');
});

test('stops a stalled Modo Liga purchase-logo request with a visible timeout error', async () => {
  await assert.rejects(
    withModoLigaPurchaseTimeout(
      new Promise(() => {}),
      5,
      'A consulta das inscrições demorou demais.',
    ),
    /A consulta das inscrições demorou demais/,
  );
  assert.equal(
    await withModoLigaPurchaseTimeout(Promise.resolve('loaded'), 50, 'timeout'),
    'loaded',
  );
});

test('attaches SPEC and purchase logos to standings by official name before slot', () => {
  const specLogo = { code: '902000034', logoUrl: '/spec-A.png', source: 'spec' };
  const purchaseLogo = { logoUrl: '/purchase-hope.png', source: 'purchase' };
  const result = applyMatchResultStandingsLogos([
    { rank: 1, slot: 10, teamName: 'SALINAS MG' },
    { rank: 2, slot: 11, teamName: 'HOPE' },
    { rank: 3, slot: 3, teamName: 'SIX ESPORTS' },
  ], [
    { slot: 1, teamName: 'Salinas MG', logoUrl: '/spec-A.png', logoSource: 'spec', logoAsset: specLogo },
    { slot: 6, teamName: 'Hope', logoUrl: '/purchase-hope.png', logoSource: 'purchase', logoAsset: purchaseLogo },
    { slot: 3, teamName: 'Six Esports', logoUrl: '/freitas.png', logoSource: 'organization' },
  ], '/freitas.png');

  assert.deepEqual(result.map(row => [row.logoUrl, row.logoSource]), [
    ['/spec-A.png', 'spec'],
    ['/purchase-hope.png', 'purchase'],
    ['/freitas.png', 'organization'],
  ]);
  assert.equal(result[0].logoAsset, specLogo);
  assert.equal(result[1].logoAsset, purchaseLogo);
});

test('shows logo upload controls only for the Modo Liga slot list', () => {
  const container = {
    innerHTML: '',
    addEventListener() {},
    removeEventListener() {},
    replaceChildren() {},
    contains() { return false; },
  };
  const view = createMatchResultView(container);
  const rosterDraft = Array.from({ length: 15 }, (_, index) => ({
    slot: index + 1,
    teamName: `Time ${index + 1}`,
    logoUrl: index === 0 ? '/assets/logo-time-1.webp' : '/assets/freefire-organizacao-logo.webp?v=logo-fallback-2',
    logoSource: index === 0 ? 'custom' : 'organization',
  }));
  const baseState = {
    rosterDraft,
    rosterCount: 15,
    standings: [{
      rank: 1,
      slot: 1,
      teamName: 'Time 1',
      wins: 2,
      kills: 3,
      points: 15,
      logoUrl: '/assets/logo-time-1.webp',
    }],
    organizationLogoUrl: '/assets/freefire-organizacao-logo.webp?v=logo-fallback-2',
    drops: [],
    canManageLogos: true,
    canImportPurchaseLogos: true,
    purchaseLogoBusy: false,
    purchaseLogoStatus: 'Encontramos 1 logo para 3 times informados.',
    canExport: false,
    canExportTop3: true,
  };

  view.render({ ...baseState, eventType: 'modo-liga' });
  assert.equal((container.innerHTML.match(/data-roster-logo="/g) || []).length, 15);
  assert.match(container.innerHTML, /data-roster-logo-reset="1"/);
  assert.match(container.innerHTML, /class="ff-roster-grid mr-roster-grid-logos"/);
  assert.match(container.innerHTML, /class="mr-standing-logo" src="\/assets\/logo-time-1\.webp"/);
  assert.match(container.innerHTML, /logo Freitas é usada por padrão/);
  assert.match(container.innerHTML, /data-export-top3/);
  const top3Button = container.innerHTML.match(/<button\b[^>]*data-export-top3[^>]*>/)?.[0];
  assert.ok(top3Button);
  assert.equal(top3Button.includes('disabled'), false);
  assert.match(container.innerHTML, /ponto de interrogação/);
  assert.match(container.innerHTML, /data-import-purchase-logos/);
  assert.match(container.innerHTML, /Buscar logos nas compras/);
  assert.match(container.innerHTML, /Encontramos 1 logo para 3 times informados/);

  view.render({ ...baseState, eventType: 'modo-liga', rosterDraft: [], rosterCount: 0 });
  assert.equal(
    (container.innerHTML.match(/class="mr-roster-logo" src="\/assets\/freefire-organizacao-logo\.webp\?v=logo-fallback-2"/g) || []).length,
    15,
  );

  const withoutOrganizationLogo = {
    ...baseState,
    eventType: 'modo-liga',
    rosterDraft: [],
    rosterCount: 0,
  };
  delete withoutOrganizationLogo.organizationLogoUrl;
  view.render(withoutOrganizationLogo);
  assert.equal(
    (container.innerHTML.match(/class="mr-roster-logo" src="\/assets\/freefire-organizacao-logo\.webp\?v=logo-fallback-2"/g) || []).length,
    15,
  );

  view.render({ ...baseState, eventType: 'acesso' });
  assert.doesNotMatch(container.innerHTML, /data-roster-logo="/);
  assert.doesNotMatch(container.innerHTML, /data-roster-logo-reset="/);
  assert.doesNotMatch(container.innerHTML, /data-export-top3/);
  assert.doesNotMatch(container.innerHTML, /class="ff-roster-grid mr-roster-grid-logos"/);
  assert.doesNotMatch(container.innerHTML, /class="mr-roster-logo"/);
  assert.doesNotMatch(container.innerHTML, /data-import-purchase-logos/);
  assert.match(container.innerHTML, /class="ff-roster-row"/);
  view.destroy();
});

test('parses pasted lettered roster names immediately for image analysis slots', () => {
  const names = [
    'ALPHA STRIKE', 'BRAVO RED', 'CHARLIE BLOCK', 'DELTA FORCE',
    'ECHO FLAME', 'FALCON PRO', 'GHOST HUNTERS', 'HORIZON E-SPORTS',
    'IRON CAVALRY', 'JUPITER UNITY', 'KRAKEN SHARKS', 'LUNAR DN',
  ];
  const roster = parseRoster(names.map((name, index) =>
    `⃟🩵 𝑻𝑰𝑴𝑬 ${String.fromCharCode(65 + index)}: ${name} 🍀`,
  ).join('\n'));

  assert.equal(roster.length, 12);
  assert.equal(roster[0].teamName, 'ALPHA STRIKE');
  assert.equal(roster[11].teamName, 'LUNAR DN');

  const mixedFormats = parseRoster(names.map((name, index) =>
    index % 2
      ? `⃟🩵 𝑺𝑳𝑶𝑻 ${String(index + 1).padStart(2, '0')}: ${name} 🍀`
      : `${index + 1}, ${name}`,
  ).join('\n'));
  assert.equal(mixedFormats[0].teamName, 'ALPHA STRIKE');
  assert.equal(mixedFormats[11].teamName, 'LUNAR DN');
});

test('parses both decorated Intensivo slot-list formats and ignores announcement numbers', () => {
  const names = [
    'XLT IPHINITY', '4K EASY', 'PARADOX', 'K1 E-SPORTS',
    'NOCRYING', 'RANGERS', 'SALINAS MG', 'NK-ESPORTES',
    'REAL GAMER', 'WG E-SPORT', 'OS GALÁTICOS', 'TEMPEST',
  ];
  const styledDigits = Array.from('𝟢𝟣𝟤𝟥𝟦𝟧𝟨𝟩𝟪𝟫');
  const slotLines = names.map((name, index) => {
    const slot = String(index + 1).padStart(2, '0');
    const styledSlot = slot.replace(/\d/gu, digit => styledDigits[Number(digit)]);
    assert.equal(slot.length, 2);
    return `╔💛╗ႽᏞⲞƬ ${styledSlot}: ${name}🍀`;
  });
  const announcement = [
    'ㅤ⁞⁞ 𝗜𝗡𝗧𝗘𝗡𝗦𝗜𝗩𝗢 ŦᎡΞłͳΛS » 𝟭𝟵𝗛 ⁞⁞',
    '🆔⤑𝗘 𝗦𝗘𝗡𝗛𝗔 𝟭𝟬 𝗠𝗜𝗡 𝗔𝗡𝗧𝗘𝗦',
    '🪂⤑𝟱 𝗤𝗨𝗘𝗗𝗔𝗦: 𝗕 » 𝗣 » 𝗞 » 𝗕 » 𝗡',
    '🔖⤑𝗥𝗘𝗚𝗥𝗔𝗦 𝗡𝗔 𝗗𝗘𝗦𝗖𝗥𝗜𝗖̧𝗔̃𝗢ⵑ',
    ...slotLines,
    '⤑ᏟⲞᎪᏟᎻ: K1 VORTAX | COACH / Dacruz1v4 / IML GRINGO / Coach Scoth',
    '__ 𝗧𝗢𝗣 𝟭 𝗟𝗘𝗩𝗔 𝗥$𝟭𝟬,𝟬𝟬ⵑ __',
    '⎾‣⏌𝗙𝗥𝗘𝗜𝗧𝗔𝗦 𝗧𝗩 | @𝗫𝘁𝗿𝗲𝗶𝗻𝗼_𝗳𝗿𝗲𝗶𝘁𝗮𝘀',
  ].join('\n');

  const fullAnnouncementRoster = parseRoster(announcement);
  assert.deepEqual(fullAnnouncementRoster.map(team => team.teamName), names);

  const slotsOnlyRoster = parseRoster(['FOMRATO 2', ...slotLines].join('\n'));
  assert.deepEqual(slotsOnlyRoster.map(team => team.teamName), names);

  const missingSlotFive = parseRoster(announcement.replace(`${slotLines[4]}\n`, ''));
  assert.equal(missingSlotFive[4].teamName, '');
});

test('automatically confirms only complete unique pasted slot maps', () => {
  const teams = Array.from({ length: 12 }, (_, index) => ({
    slot: index + 1,
    teamName: `Equipe ${index + 1}`,
  }));
  assert.equal(
    getAutoConfirmedRosterFingerprint(teams),
    getOfficialRosterFingerprint(teams),
  );

  const incomplete = teams.map(team => ({ ...team }));
  incomplete[4].teamName = '';
  assert.equal(getAutoConfirmedRosterFingerprint(incomplete), '');

  const duplicate = teams.map(team => ({ ...team }));
  duplicate[11].teamName = duplicate[0].teamName;
  assert.equal(getAutoConfirmedRosterFingerprint(duplicate), '');
});

test('removes the separate manual slot-confirmation button', async () => {
  const source = await readFile(new URL(
    '../../artifacts/xtreino/public/js/admin-freefire-scoring.mjs',
    import.meta.url,
  ), 'utf8');
  assert.doesNotMatch(source, /ffConfirmRoster/);
  assert.match(source, /confirmada automaticamente/);
});

test('parses decorated 15-slot roster text supplied for each scoring run', () => {
  const names = [
    'ALPHA STRIKE', 'BRAVO RED', 'CHARLIE BLOCK', 'DELTA FORCE', 'ECHO FLAME',
    'FALCON PRO', 'GHOST HUNTERS', 'HORIZON E-SPORTS', 'IRON CAVALRY',
    'JUPITER UNITY', 'KRAKEN SHARKS', 'LUNAR DN', 'MAMMOTH', 'NEBULA JACK', 'NORTH BLADE',
  ];
  const text = names.map((name, index) =>
    `⃟🩵 𝑻𝑰𝑴𝑬 ${String.fromCharCode(65 + index)}: ${name} 🍀`,
  ).join('\n');
  const result = parseMatchResultRoster(text);

  assert.deepEqual(result.errors, []);
  assert.equal(result.roster.length, 15);
  assert.equal(result.roster[0].teamName, 'ALPHA STRIKE');
  assert.equal(result.roster[14].teamName, 'NORTH BLADE');
  assert.match(parseMatchResultRoster('TIME A:\nTIME B:').errors.join(' '), /exatamente 15/);
});

test('accepts numbered CSV rows and skips a header row', () => {
  const names = Array.from({ length: 15 }, (_, index) => `SQUAD ${String.fromCharCode(65 + index)}`);
  const result = parseMatchResultRoster([
    'Posição,Equipe',
    ...names.map((name, index) => `${index + 1},${name}`),
  ].join('\n'));

  assert.deepEqual(result.errors, []);
  assert.equal(result.roster.length, 15);
  assert.equal(result.roster[0].teamName, 'SQUAD A');
  assert.equal(result.roster[14].teamName, 'SQUAD O');
});

test('places explicitly numbered roster entries in their matching slots', () => {
  const names = Array.from({ length: 15 }, (_, index) => `SQUAD ${String.fromCharCode(65 + index)}`);
  const result = parseMatchResultRoster(
    names.map((name, index) => `${15 - index},${name}`).join('\n'),
  );

  assert.deepEqual(result.errors, []);
  assert.equal(result.roster[0].teamName, 'SQUAD O');
  assert.equal(result.roster[14].teamName, 'SQUAD A');
});

test('maps clear partial names to official slots and excludes teams outside the submitted roster', () => {
  const names = [
    'ALPHA STRIKE', 'BRAVO RED', 'CHARLIE BLOCK', 'DELTA FORCE', 'ECHO FLAME',
    'FALCON PRO', 'GHOST HUNTERS', 'HORIZON E-SPORTS', 'IRON CAVALRY',
    'JUPITER UNITY', 'KRAKEN SHARKS', 'LUNAR DN', 'MAMMOTH', 'NEBULA JACK', 'NORTH BLADE',
  ];
  const roster = parseMatchResultRoster(names.map((name, index) =>
    `TIME ${String.fromCharCode(65 + index)}: ${name}`,
  ).join('\n')).roster;
  const parsed = parseMatchResultLog([
    teamBlock('FALCON', 1, [2]),
    teamBlock('TIME DE OUTRA LIGA', 2, [9]),
  ].join('\n'));
  const mapped = mapMatchResultTeamsToRoster(parsed, roster);
  const standings = calculateMatchResultStandings([
    { index: 0, parsed: { ...parsed, teams: mapped.teams, errors: mapped.errors } },
  ], 1, roster);

  assert.equal(resolveMatchResultTeam('HORIZON E', roster).team.teamName, 'HORIZON E-SPORTS');
  assert.equal(resolveMatchResultTeam('TEAM', roster).status, 'unmatched');
  assert.deepEqual(mapped.teams.map(team => [team.teamName, team.kills]), [['FALCON PRO', 2]]);
  assert.deepEqual(mapped.ignored, ['TIME DE OUTRA LIGA']);
  assert.equal(standings.length, 15);
  assert.equal(standings[0].teamName, 'FALCON PRO');
  assert.equal(standings[0].points, 14);
  assert.equal(standings.find(team => team.teamName === 'ALPHA STRIKE').points, 0);
});

test('maps stylized Israel 67 glyphs to the official roster and preserves its score', () => {
  const roster = Array.from({ length: 15 }, (_, index) => ({
    slot: index + 1,
    label: `TIME ${String.fromCharCode(65 + index)}`,
    teamName: `EQUIPE ${index + 1}`,
  }));
  roster[12].teamName = 'ISRAEL 67';

  const parsed = parseMatchResultLog(teamBlock('ISRⱯEL⁶⁷', 2, [3, 2, 1]));
  const mapped = mapMatchResultTeamsToRoster(parsed, roster);
  const standings = calculateMatchResultStandings([{
    index: 0,
    parsed: { ...parsed, teams: mapped.teams, errors: mapped.errors },
  }], 1, roster);
  const israel = standings.find(team => team.teamName === 'ISRAEL 67');

  assert.deepEqual(mapped.ignored, []);
  assert.equal(mapped.teams[0].slot, 13);
  assert.equal(mapped.teams[0].matchType, 'partial');
  assert.equal(israel.kills, 6);
  assert.equal(israel.points, 15);
  assert.equal(
    resolveMatchResultTeam('ISRⱯEL⁶⁷', [
      { slot: 1, teamName: 'ISRAEL 67' },
      { slot: 2, teamName: 'ISRɐEL 67' },
    ]).status,
    'ambiguous',
  );
});

test('does not guess when a shortened name has multiple official matches', () => {
  const result = resolveMatchResultTeam('ALPHA', [
    { slot: 1, teamName: 'ALPHA ONE' },
    { slot: 2, teamName: 'ALPHA OPS' },
  ]);

  assert.equal(result.status, 'ambiguous');
  assert.equal(result.candidates.length, 2);
});

test('aggregates B!, A!, and P! across drops and preserves earned points for a missed drop', () => {
  const firstDrop = {
    parsed: parseMatchResultLog([
      teamBlock('Equipe A', 1, [3, 1]),
      teamBlock('Equipe B', 2, [2, 0]),
      teamBlock('Equipe C', 15, [0, 0]),
    ].join('\n')),
  };
  const secondDrop = {
    parsed: parseMatchResultLog([
      teamBlock('Equipe B', 1, [4, 1]),
      teamBlock('Equipe C', 14, [2, 0]),
    ].join('\n')),
  };
  const standings = calculateMatchResultStandings([firstDrop, secondDrop], 2);

  assert.deepEqual(standings.map(({ teamName, wins, kills, points }) => ({
    teamName, wins, kills, points,
  })), [
    { teamName: 'Equipe B', wins: 1, kills: 7, points: 28 },
    { teamName: 'Equipe A', wins: 1, kills: 4, points: 16 },
    { teamName: 'Equipe C', wins: 0, kills: 2, points: 2 },
  ]);
});

test('renders the Modo Liga hour selector for SPEC logo matching', () => {
  const container = {
    innerHTML: '',
    addEventListener() {},
    removeEventListener() {},
    replaceChildren() { this.innerHTML = ''; },
  };
  const view = createMatchResultView(container);

  view.render({
    eventType: 'modo-liga',
    eventLabel: 'Modo Liga',
    eventHour: '19',
    eventHours: ['19', '20', '21', '22', '23', '00', '01', '02'],
    dropCount: 1,
    drops: [],
    standings: [],
    rosterText: '',
    rosterDraft: [],
    rosterCount: 0,
    canManageLogos: false,
    canExport: false,
    canExportTop3: false,
    template: { available: true },
    specLogoStatus: '3 logos SPEC carregadas.',
  });

  assert.match(container.innerHTML, /Horário do Modo Liga/);
  assert.match(container.innerHTML, /<option value="19" selected>19H<\/option>/);
  assert.match(container.innerHTML, /<option value="01" >01H<\/option>/);
  assert.match(container.innerHTML, /<option value="02" >02H<\/option>/);
  assert.match(container.innerHTML, /data-event-hour/);
});

test('renders MatchResult safely and keeps exports blocked for missing event artwork', () => {
  const container = {
    innerHTML: '',
    addEventListener() {},
    removeEventListener() {},
    replaceChildren() { this.innerHTML = ''; },
  };
  const view = createMatchResultView(container);

  view.render({
    eventType: 'acesso',
    eventLabel: 'Acesso <evento>',
    dropCount: 1,
    drops: [{ index: 0, fileName: 'queda.log', teams: [], errors: [], warnings: [], reviewed: true }],
    standings: [{ rank: 1, teamName: '<script>alert(1)</script>', wins: 1, kills: 3, points: 15 }],
    rosterText: '',
    rosterFileName: '',
    rosterCount: 0,
    rosterDraft: [],
    rosterDirty: false,
    rosterError: '',
    template: { available: false, bundled: false },
    canExport: false,
    summary: 'A prévia está pronta.',
  });

  assert.match(container.innerHTML, /Acesso &lt;evento&gt;/);
  assert.match(container.innerHTML, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(container.innerHTML, /Modelo próprio aguardando envio/);
  assert.match(container.innerHTML, /Lista oficial de slots/);
  assert.match(container.innerHTML, /Cole lista ou CSV/);
  assert.match(container.innerHTML, /Importar ou arrastar lista/);
  assert.doesNotMatch(container.innerHTML, /Analisar lista|data-apply-roster/);
  assert.match(container.innerHTML, /accept="\.csv,\.txt,text\/csv,text\/plain"/);
  assert.match(container.innerHTML, /placeholder="TIME A: Nome do time/);
  assert.match(container.innerHTML, /data-roster-text[^>]*><\/textarea>/);
  assert.match(container.innerHTML, /data-roster-slot="15"/);
  assert.match(container.innerHTML, /0 \/ 15 slots preenchidos/);
  assert.doesNotMatch(container.innerHTML, /OS MELHORES|A7 RED/);
  assert.match(container.innerHTML, /disabled/);
  assert.doesNotMatch(container.innerHTML, /data-template-file/);
  view.destroy();
  assert.equal(container.innerHTML, '');
});
function identifiedTeamBlock(teamName, rank, players) {
  const kills = players.reduce((sum, player) => sum + player.kills, 0);
  const rankPoints = LBFF_PLACEMENT_POINTS_15[rank - 1];
  return [
    `TeamName: ${teamName}  Rank: ${rank}  KillScore: ${kills}  RankScore: ${rankPoints}  TotalScore: ${kills + rankPoints}`,
    ...players.map(player => `NAME: ${player.name}  ID: ${player.id}  KILL: ${player.kills}`),
  ].join('\n');
}

test('aggregates MVPs by unique player ID from the selected MatchResult drops', () => {
  const roster = [
    { slot: 1, teamName: 'ASTON VILLA' },
    { slot: 2, teamName: 'WG7-KIDS' },
  ];
  const drops = [
    {
      reviewed: true,
      parsed: parseMatchResultLog([
        identifiedTeamBlock('ASTON VILLA', 1, [
          { name: 'Player A', id: '100', kills: 3 },
          { name: 'Player B', id: '200', kills: 1 },
        ]),
        identifiedTeamBlock('WG7-KIDS', 2, [
          { name: 'Player C', id: '300', kills: 2 },
        ]),
      ].join('\n')),
    },
    {
      reviewed: true,
      parsed: parseMatchResultLog([
        identifiedTeamBlock('ASTON VILLA', 1, [
          { name: 'Player A', id: '100', kills: 2 },
        ]),
        identifiedTeamBlock('WG7-KIDS', 2, [
          { name: 'Player C', id: '300', kills: 4 },
          { name: 'Player D', id: '400', kills: 3 },
        ]),
      ].join('\n')),
    },
  ];

  const mvps = aggregateMatchResultMvpPlayers(drops, 2, roster);
  assert.deepEqual(mvps.slice(0, 3).map(({ id, name, teamName, kills }) => ({
    id, name, teamName, kills,
  })), [
    { id: '300', name: 'Player C', teamName: 'WG7-KIDS', kills: 6 },
    { id: '100', name: 'Player A', teamName: 'ASTON VILLA', kills: 5 },
    { id: '400', name: 'Player D', teamName: 'WG7-KIDS', kills: 3 },
  ]);
  assert.equal(aggregateMatchResultMvpPlayers(drops, 1, roster)[0].kills, 3);
  const onlyReviewed = aggregateMatchResultMvpPlayers(
    [{ ...drops[0], reviewed: false }, drops[1]],
    2,
    roster,
  );
  assert.equal(onlyReviewed.length, 3);
  assert.equal(onlyReviewed.find(player => player.id === '100').kills, 2);
});

test('calculates post-drop standings from only the selected MatchResult log', () => {
  const roster = Array.from({ length: 15 }, (_, index) => ({
    slot: index + 1,
    teamName: `TEAM ${index + 1}`,
  }));
  const drop1 = {
    index: 0,
    parsed: parseMatchResultLog([
      teamBlock('TEAM 1', 1, [3]),
      teamBlock('TEAM 2', 2, [5]),
      teamBlock('TEAM 3', 3, [20]),
    ].join('\n')),
  };
  const drop2 = {
    index: 1,
    parsed: parseMatchResultLog([
      teamBlock('TEAM 1', 1, [9]),
      teamBlock('TEAM 2', 2, [11]),
    ].join('\n')),
  };

  const standings = calculateMatchResultSingleDropStandings(drop1, roster);
  assert.equal(standings.length, 15);
  assert.equal(standings[0].teamName, 'TEAM 3');
  assert.equal(standings[0].points, 28);
  for (let index = 1; index < standings.length; index += 1) {
    assert.ok(standings[index - 1].points >= standings[index].points);
  }
  assert.equal(standings.find(team => team.teamName === 'TEAM 1').kills, 3);
  assert.equal(standings.find(team => team.teamName === 'TEAM 2').kills, 5);
  assert.notEqual(
    standings.find(team => team.teamName === 'TEAM 1').kills,
    calculateMatchResultSingleDropStandings(drop2, roster)
      .find(team => team.teamName === 'TEAM 1').kills,
  );
});

test('keeps each Freitas MatchResult artwork layout inside its supplied 1920x1080 canvas', async () => {
  const live = getMatchResultArtworkLayout('liveTable', 1920, 1080);
  const p1 = getMatchResultArtworkLayout('postDropP1', 1920, 1080);
  const p2 = getMatchResultArtworkLayout('postDropP2', 1920, 1080);
  const mvp = getMatchResultArtworkLayout('mvp', 1920, 1080);

  assert.ok(Math.abs(live.rowStartY - 123.12) < 1);
  assert.ok(Math.abs(live.rowPitch - 53.676) < 1);
  assert.ok(Math.abs(live.rowTextOffsetY - 6.48) < 0.1);
  assert.ok(Math.abs(live.winsCenterX - 1591.68) < 0.1);
  assert.ok(Math.abs(live.killsCenterX - 1681.92) < 0.1);
  assert.ok(Math.abs(live.pointsCenterX - 1776) < 0.1);
  assert.ok(Math.abs((live.rowStartY + live.rowPitch * 14) - 874.584) < 2);
  assert.equal(live.rowStartY + live.rowPitch * 14 < 1080, true);
  assert.equal(p1.count, 8);
  assert.equal(p2.count, 7);
  assert.equal(p1.firstRank, 1);
  assert.equal(p2.firstRank, 9);
  assert.equal(p1.xCenters.length, 8);
  assert.equal(p2.xCenters.length, 7);
  assert.ok(Math.abs(p1.logoMaxWidth - 91.2) < 0.1);
  assert.ok(Math.abs(p1.logoMaxHeight - 121.5) < 0.1);
  assert.ok(Math.abs(p2.logoMaxWidth - 104.4) < 0.1);
  assert.ok(Math.abs(p2.logoMaxHeight - 133.65) < 0.1);
  assert.equal(p1.teamLogoScale, 1.2);
  assert.equal(p2.teamLogoScale, 1.2);
  assert.ok(Math.abs(p1.logoCenterY - 839.484) < 0.1);
  assert.ok(Math.abs(p2.logoCenterY - 841.536) < 0.1);
  assert.ok(Math.abs(p1.teamNameCenterY - 921.996) < 0.1);
  assert.ok(Math.abs(p2.teamNameCenterY - 928.476) < 0.1);
  assert.ok(Math.abs(p1.pointsCenterY - 955.48) < 0.1);
  assert.ok(Math.abs(p2.pointsCenterY - 965.956) < 0.1);
  assert.equal(p1.logoShiftX, 6);
  assert.equal(p2.logoShiftX, 6);
  assert.equal(p1.teamNameFontSize, 16);
  assert.equal(p2.teamNameFontSize, 16);
  assert.equal(p1.pointsFontSize, 18);
  assert.equal(p2.pointsFontSize, 18);
  assert.deepEqual(p1.xCenters.map(value => Math.round(value)), [
    136, 288, 440, 591, 744, 898, 1052, 1206,
  ]);
  assert.deepEqual(p1.teamNameXCenters.map(value => Math.round(value)), [
    136, 288, 440, 591, 744, 898, 1052, 1206,
  ]);
  assert.deepEqual(p1.pointsXCenters.map(value => Math.round(value)), [
    136, 288, 440, 591, 744, 898, 1052, 1206,
  ]);
  assert.deepEqual(p2.xCenters.map(value => Math.round(value)), [
    146, 320, 494, 667, 842, 1017, 1193,
  ]);
  assert.deepEqual(p2.teamNameXCenters.map(value => Math.round(value)), [
    146, 320, 494, 667, 841, 1017, 1193,
  ]);
  assert.deepEqual(p2.pointsXCenters.map(value => Math.round(value)), [
    146, 320, 494, 667, 842, 1017, 1193,
  ]);
  assert.equal(mvp.players.length, 3);
  for (const player of mvp.players) {
    assert.ok(Math.abs(player.textCenterX - player.centerX - 38.4) < 1);
    assert.ok(Math.abs(player.nameY - 667.44) < 1);
    assert.ok(Math.abs(player.teamNameY - 731.7) < 1);
    assert.ok(Math.abs(player.killsY - 795.96) < 1);
  }

  for (const name of [
    'freitas-matchresult-live-table.jpg',
    'freitas-matchresult-postdrop-p1.png',
    'freitas-matchresult-postdrop-p2.png',
    'freitas-matchresult-mvp.jpg',
  ]) {
    const asset = await readFile(new URL(`../../artifacts/xtreino/public/assets/${name}`, import.meta.url));
    assert.ok(asset.byteLength > 100_000, `${name} should contain the supplied artwork`);
  }
});

test('renders team standings, transparent post-drop pages, and MVP data into the supplied artwork', async () => {
  const originalFetch = globalThis.fetch;
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const originalDocument = globalThis.document;
  const drawCalls = { text: [], images: [] };
  const contextStack = [];
  const context = {
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {
      contextStack.push({
        font: this.font,
        fillStyle: this.fillStyle,
        textAlign: this.textAlign,
        textBaseline: this.textBaseline,
      });
    },
    restore() {
      Object.assign(this, contextStack.pop() || {});
    },
    drawImage(...args) { drawCalls.images.push(args); },
    measureText(value) {
      const fontSize = Number(this.font.match(/(\d+)px/)?.[1]) || 16;
      return { width: String(value).length * fontSize * 0.55 };
    },
    fillText(value, x, y, maxWidth) {
      drawCalls.text.push({
        value: String(value),
        x,
        y,
        maxWidth,
        font: this.font,
        textAlign: this.textAlign,
        textBaseline: this.textBaseline,
      });
    },
  };
  globalThis.fetch = async () => ({ ok: true, blob: async () => new Blob(['template']) });
  globalThis.createImageBitmap = async () => ({ width: 1920, height: 1080, close() {} });
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => context,
      toBlob(callback, type) { callback(new Blob(['rendered'], { type })); },
    }),
    fonts: { load: async () => [] },
  };

  try {
    const standings = Array.from({ length: 15 }, (_, index) => ({
      rank: index + 1,
      teamName: `EQUIPE ${index + 1}`,
      wins: index === 0 ? 1 : 0,
      kills: index + 2,
      points: 30 - index,
    }));
    const logos = new Map(standings.map(team => [
      team.teamName,
      { width: 100, height: 100 },
    ]));
    const organizationLogo = { width: 100, height: 100 };
    logos.set('EQUIPE 15', organizationLogo);
    const live = await renderMatchResultLiveTable(standings, logos);
    assert.equal(live.type, 'image/jpeg');
    assert.equal(drawCalls.text.filter(item => /^EQUIPE \d+$/.test(item.value)).length, 15);
    const liveRowLabels = drawCalls.text.filter(item =>
      /^EQUIPE \d+$/.test(item.value) || /^\d+$/.test(item.value));
    assert.equal(liveRowLabels.length, 60);
    assert.ok(liveRowLabels.every(item => item.textAlign === 'center'));
    assert.ok(liveRowLabels.every(item => item.textBaseline === 'middle'));
    const liveLayout = getMatchResultArtworkLayout('liveTable', 1920, 1080);
    for (let rowIndex = 0; rowIndex < 15; rowIndex += 1) {
      const rowLabels = liveRowLabels.slice(rowIndex * 4, rowIndex * 4 + 4);
      const expectedY = liveLayout.rowStartY + liveLayout.rowPitch * rowIndex + liveLayout.rowTextOffsetY;
      assert.ok(rowLabels.every(item => Math.abs(item.y - expectedY) < 0.1));
    }
    assert.ok(drawCalls.text.some(item => item.value === 'EQUIPE 15'));
    assert.ok(drawCalls.text.some(item => item.value === '30'));

    drawCalls.text = [];
    drawCalls.images = [];
    const [page1, page2] = await renderMatchResultPostDropPair(standings, logos);
    assert.equal(page1.type, 'image/png');
    assert.equal(page2.type, 'image/png');
    assert.ok(drawCalls.text.some(item => item.value === 'EQUIPE 1'));
    assert.ok(drawCalls.text.some(item => item.value === '30 PONTOS'));
    assert.ok(drawCalls.text.some(item => item.value === '16 PONTOS'));
    const p1Layout = getMatchResultArtworkLayout('postDropP1', 1920, 1080);
    const p2Layout = getMatchResultArtworkLayout('postDropP2', 1920, 1080);
    const pointLabels = drawCalls.text.filter(item => /^\d+ PONTOS$/.test(item.value));
    assert.equal(pointLabels.length, 15);
    assert.ok(pointLabels.every(item => item.textAlign === 'center'));
    assert.ok(pointLabels.every(item => item.textBaseline === 'middle'));
    assert.ok(pointLabels.every(item => item.font.includes('18px')));
    const teamNameLabels = drawCalls.text.filter(item => /^EQUIPE \d+$/.test(item.value));
    assert.equal(teamNameLabels.length, 15);
    assert.equal(new Set(teamNameLabels.map(item => item.font)).size, 1);
    assert.ok(teamNameLabels.every(item => item.font.includes('16px')));
    assert.ok(teamNameLabels.every(item => item.textBaseline === 'middle'));
    for (const [index, teamNameLabel] of teamNameLabels.entries()) {
      const isP1 = index < p1Layout.count;
      const layout = isP1 ? p1Layout : p2Layout;
      const teamIndex = isP1 ? index : index - p1Layout.count;
      assert.ok(Math.abs(teamNameLabel.x - layout.teamNameXCenters[teamIndex]) < 0.1);
      assert.ok(Math.abs(teamNameLabel.y - layout.teamNameCenterY) < 0.1);
    }
    for (const [index, pointLabel] of pointLabels.entries()) {
      const expectedCenterX = index < p1Layout.count
        ? p1Layout.pointsXCenters[index]
        : p2Layout.pointsXCenters[index - p1Layout.count];
      const expectedCenterY = index < p1Layout.count
        ? p1Layout.pointsCenterY
        : p2Layout.pointsCenterY;
      assert.ok(Math.abs(pointLabel.x - expectedCenterX) < 0.1);
      assert.ok(Math.abs(pointLabel.y - expectedCenterY) < 0.1);
    }
    const postDropLogos = drawCalls.images.filter(call => call.length === 5);
    assert.equal(postDropLogos.length, 15);
    for (const [index, logo] of postDropLogos.entries()) {
      const layout = index < p1Layout.count ? p1Layout : p2Layout;
      const expectedCenterX = index < p1Layout.count
        ? p1Layout.xCenters[index]
        : p2Layout.xCenters[index - p1Layout.count];
      const expectedCenterY = index < p1Layout.count
        ? p1Layout.logoCenterY
        : p2Layout.logoCenterY;
      assert.ok(Math.abs(logo[1] + logo[3] / 2 - expectedCenterX - layout.logoShiftX) < 0.1);
      assert.ok(Math.abs(logo[2] + logo[4] / 2 - expectedCenterY) < 0.1);
      const logoScale = layout.teamLogoScale;
      assert.ok(logo[3] <= layout.logoMaxWidth * logoScale);
      assert.ok(logo[4] <= layout.logoMaxHeight * logoScale);
    }
    assert.ok(postDropLogos[p1Layout.count][4] > postDropLogos[0][4]);
    assert.ok(Math.abs(postDropLogos[0][3] - p1Layout.logoMaxWidth * p1Layout.teamLogoScale) < 0.1);
    assert.ok(Math.abs(postDropLogos[14][3] - p2Layout.logoMaxWidth * p2Layout.teamLogoScale) < 0.1);

    drawCalls.text = [];
    const mvp = await renderMatchResultMvp([
      { name: 'PLAYER A', teamName: 'EQUIPE 1', kills: 12 },
      { name: 'PLAYER B', teamName: 'EQUIPE 2', kills: 9 },
      { name: 'PLAYER C', teamName: 'EQUIPE 3', kills: 7 },
    ]);
    assert.equal(mvp.type, 'image/jpeg');
    assert.ok(drawCalls.text.some(item => item.value === 'PLAYER A'));
    assert.ok(drawCalls.text.some(item => item.value === 'EQUIPE 1'));
    assert.ok(drawCalls.text.some(item => item.value === '12 ABATES'));
    const firstPlayerText = drawCalls.text.filter(item =>
      ['PLAYER A', 'EQUIPE 1', '12 ABATES'].includes(item.value));
    assert.equal(firstPlayerText.length, 3);
    assert.equal(new Set(firstPlayerText.map(item => item.x)).size, 1);
    const firstPlayerLayout = getMatchResultArtworkLayout('mvp', 1920, 1080).players[0];
    assert.equal(firstPlayerText[0].x, firstPlayerLayout.textCenterX);
    assert.deepEqual(firstPlayerText.map(item => item.y), [
      firstPlayerLayout.nameY,
      firstPlayerLayout.teamNameY,
      firstPlayerLayout.killsY,
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.createImageBitmap = originalCreateImageBitmap;
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test('shows all requested automatic MatchResult artwork exports', async () => {
  const source = await readFile(
    new URL('../../artifacts/xtreino/public/js/admin-freefire-matchresult-view.mjs', import.meta.url),
    'utf8',
  );
  const scoringSource = await readFile(
    new URL('../../artifacts/xtreino/public/js/admin-freefire-scoring.mjs', import.meta.url),
    'utf8',
  );
  const artworkSource = await readFile(
    new URL('../../artifacts/xtreino/public/js/freefire-matchresult-art-exports.mjs', import.meta.url),
    'utf8',
  );
  const adminSource = await readFile(
    new URL('../../artifacts/xtreino/public/admin.js', import.meta.url),
    'utf8',
  );
  const adminHtml = await readFile(
    new URL('../../artifacts/xtreino/public/admin.html', import.meta.url),
    'utf8',
  );
  assert.match(source, /ARTES STREAM MODO LIGA/);
  assert.doesNotMatch(source, /ARTES TREINO FREITAS/);
  assert.match(source, /data-export-live/);
  assert.match(source, /data-export-postdrop/);
  assert.match(source, /data-export-mvp/);
  assert.match(source, /P1 \(posições 1–8\) e P2 \(9–15\)/);
  assert.match(scoringSource, /onExportLiveTable:[\s\S]*?exportMatchResultLiveTableJpeg/);
  assert.match(scoringSource, /onExportPostDrop: dropIndex =>[\s\S]*?exportMatchResultPostDropImages\(dropIndex\)/);
  assert.match(scoringSource, /onExportMvp:[\s\S]*?exportMatchResultMvpJpeg/);
  assert.match(scoringSource, /freefire-matchresult-art-exports\.mjs\?v=freitas-matchresult-art-exports-28/);
  assert.match(artworkSource, /freitas-matchresult-mvp\.jpg\?v=matchresult-mvp-rows-2/);
  assert.match(artworkSource, /freitas-matchresult-postdrop-p1\.png\?v=postdrop-stream-fields-2/);
  assert.match(artworkSource, /freitas-matchresult-postdrop-p2\.png\?v=postdrop-stream-fields-2/);
  assert.match(adminSource, /admin-freefire-scoring\.mjs\?v=matchresult-freitas-art-exports-28/);
  assert.match(adminHtml, /admin\.js\?v=matchresult-freitas-art-exports-28/);
  assert.match(source, /A faixa amarela mostra o nome do time; a cinza mostra “X PONTOS”/);
});

test('renders an independent post-drop button for each selected drop', () => {
  const listeners = new Map();
  const onPostDropExport = [];
  const container = {
    innerHTML: '',
    addEventListener(type, listener) { listeners.set(type, listener); },
    removeEventListener(type) { listeners.delete(type); },
    contains() { return true; },
    replaceChildren() { this.innerHTML = ''; },
  };
  const originalElement = globalThis.Element;
  globalThis.Element = class FakeElement {
    constructor() {
      this.disabled = false;
      this.dataset = { exportPostdrop: '1' };
    }
    closest() { return this; }
    hasAttribute(name) { return name === 'data-export-postdrop'; }
  };

  try {
    const view = createMatchResultView(container, {
      onExportPostDrop: index => onPostDropExport.push(index),
    });
    view.render({
      eventType: 'modo-liga',
      dropCount: 2,
      drops: [
        { index: 0, fileName: 'queda-1.log', teams: [], errors: [], warnings: [] },
        { index: 1, fileName: '', teams: [], errors: [], warnings: [] },
      ],
      postDropExports: [
        { index: 0, available: true },
        { index: 1, available: false },
      ],
      showFreitasArtworks: true,
      canExportFreitasArtworks: false,
      canExportMvpArtwork: false,
      rosterDraft: [],
      standings: [],
    });

    const buttons = container.innerHTML.match(/<button[^>]*data-export-postdrop="\d+"[^>]*>[^<]*<\/button>/g) || [];
    assert.equal(buttons.length, 2);
    assert.match(buttons[0], /Exportar pós-queda P1 e P2 \(Queda 1\)/);
    assert.doesNotMatch(buttons[0], /\sdisabled(?:\s|>)/);
    assert.match(buttons[1], /Exportar pós-queda P1 e P2 \(Queda 2\)/);
    assert.match(buttons[1], /\sdisabled(?:\s|>)/);
    listeners.get('click')({ target: new globalThis.Element() });
    assert.deepEqual(onPostDropExport, [1]);
    view.destroy();
  } finally {
    if (originalElement === undefined) delete globalThis.Element;
    else globalThis.Element = originalElement;
  }
});
