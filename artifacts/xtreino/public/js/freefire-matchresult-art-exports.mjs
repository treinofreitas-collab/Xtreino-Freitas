import { mapMatchResultTeamsToRoster } from './freefire-matchresult.mjs?v=xtreino-sales-elite-clean-push-1';

const ASSETS = Object.freeze({
  liveTable: new URL('../assets/freitas-matchresult-live-table.jpg', import.meta.url).href,
  postDropP1: new URL('../assets/freitas-matchresult-postdrop-p1.png?v=postdrop-stream-fields-2', import.meta.url).href,
  postDropP2: new URL('../assets/freitas-matchresult-postdrop-p2.png?v=postdrop-stream-fields-2', import.meta.url).href,
  mvp: new URL('../assets/freitas-matchresult-mvp.jpg?v=matchresult-mvp-rows-2', import.meta.url).href,
});

const ART_FONT = 'Stapel, Arial, sans-serif';

export function getMatchResultArtworkLayout(format, width, height) {
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    return null;
  }

  if (format === 'liveTable') {
    return {
      rowStartY: height * 0.114,
      rowPitch: height * 0.0497,
      rowTextOffsetY: height * 0.006,
      logoCenterX: width * 0.549,
      logoSize: width * 0.024,
      nameCenterX: width * 0.683,
      nameMaxWidth: width * 0.22,
      winsCenterX: width * 0.829,
      killsCenterX: width * 0.876,
      pointsCenterX: width * 0.925,
    };
  }

  if (format === 'postDropP1' || format === 'postDropP2') {
    const isFirstPage = format === 'postDropP1';
    const xCentersAt1920 = isFirstPage
      ? [135.5, 287.5, 439.5, 590.75, 743.75, 897.5, 1051.5, 1205.75]
      : [146, 320, 494, 666.75, 841.5, 1017, 1193];
    const teamNameXCentersAt1920 = isFirstPage
      ? [135.5, 287.5, 439.5, 590.5, 743.5, 897.5, 1051.5, 1205.5]
      : [146, 320, 494, 666.5, 841, 1017, 1193];
    const pointsXCentersAt1920 = isFirstPage
      ? [135.5, 287.5, 439.5, 591, 744, 897.5, 1051.5, 1206]
      : [146, 320, 494, 667, 842, 1017, 1193];
    return {
      count: isFirstPage ? 8 : 7,
      firstRank: isFirstPage ? 1 : 9,
      xCenters: xCentersAt1920.map(value => width * value / 1920),
      teamNameXCenters: teamNameXCentersAt1920.map(value => width * value / 1920),
      pointsXCenters: pointsXCentersAt1920.map(value => width * value / 1920),
      logoShiftX: width * 0.003125,
      logoCenterY: height * (isFirstPage ? 0.7773 : 0.7792),
      logoMaxWidth: width * (isFirstPage ? 0.0475 : 0.054375),
      logoMaxHeight: height * (isFirstPage ? 0.1125 : 0.12375),
      teamLogoScale: 0.96,
      teamNameCenterY: height * (isFirstPage ? 0.8537 : 0.8597),
      teamNameMaxWidth: width * (isFirstPage ? 0.07 : 0.075),
      teamNameFontSize: Math.round(width * 0.008333),
      pointsFontSize: Math.round(width * 0.009375),
      pointsCenterY: height * (isFirstPage ? 0.8847037 : 0.8944037),
      pointsMaxWidth: width * 0.06,
    };
  }

  if (format === 'mvp') {
    return {
      players: [0.391, 0.615, 0.839].map(centerX => ({
        centerX: width * centerX,
        textCenterX: width * (centerX + 0.02),
        nameY: height * 0.628,
        teamNameY: height * 0.6875,
        killsY: height * 0.747,
        maxTextWidth: width * 0.145,
      })),
    };
  }

  return null;
}

export function aggregateMatchResultMvpPlayers(drops, dropCount, roster) {
  const selectedDrops = Array.isArray(drops) ? drops.slice(0, dropCount) : [];
  const playersById = new Map();
  let firstSeenOrder = 0;

  selectedDrops.forEach((drop, dropIndex) => {
    if (!drop?.parsed || drop.reviewed === false) return;
    const mapped = mapMatchResultTeamsToRoster(drop.parsed, roster);
    const seenIdsInDrop = new Set();

    for (const team of mapped.teams) {
      for (const player of Array.isArray(team.players) ? team.players : []) {
        const id = String(player?.id ?? '').trim();
        const name = String(player?.name ?? '').trim();
        const kills = Number(player?.kills);
        if (!id || !name || !Number.isSafeInteger(kills) || kills < 0 || seenIdsInDrop.has(id)) {
          continue;
        }
        seenIdsInDrop.add(id);

        let total = playersById.get(id);
        if (!total) {
          total = {
            id,
            name,
            teamName: team.teamName,
            teamSlot: team.slot,
            kills: 0,
            dropsPlayed: 0,
            firstSeenOrder: firstSeenOrder++,
          };
          playersById.set(id, total);
        }
        total.name = name;
        total.teamName = team.teamName;
        total.teamSlot = team.slot;
        total.kills += kills;
        total.dropsPlayed += 1;
      }
    }
  });

  return [...playersById.values()].sort((left, right) =>
    right.kills - left.kills ||
    left.firstSeenOrder - right.firstSeenOrder ||
    left.name.localeCompare(right.name, 'pt-BR'),
  );
}

async function fetchTemplate(url, label) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Não foi possível carregar a arte ${label}.`);
  return createImageBitmap(await response.blob());
}

function createCanvas(bitmap, errorMessage) {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error(errorMessage);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  return { canvas, context };
}

function createBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('O navegador não conseguiu gerar a imagem.'));
    }, type, quality);
  });
}

function fitText(context, text, x, y, maxWidth, maxFontSize, minFontSize, color, weight = 700, textBaseline = 'alphabetic') {
  const value = String(text ?? '').trim();
  if (!value) return;
  context.save();
  context.fillStyle = color;
  context.textBaseline = textBaseline;
  context.font = `${weight} ${maxFontSize}px ${ART_FONT}`;
  let size = maxFontSize;
  while (size > minFontSize && context.measureText(value).width > maxWidth) {
    size -= 1;
    context.font = `${weight} ${size}px ${ART_FONT}`;
  }
  context.fillText(value, x, y, maxWidth);
  context.restore();
}

function fitLogo(context, bitmap, centerX, centerY, maxWidth, maxHeight) {
  if (!bitmap?.width || !bitmap?.height) return;
  const scale = Math.min(maxWidth / bitmap.width, maxHeight / bitmap.height);
  const width = bitmap.width * scale;
  const height = bitmap.height * scale;
  context.drawImage(bitmap, centerX - width / 2, centerY - height / 2, width, height);
}

function teamLogoFor(logoBitmaps, teamName) {
  return logoBitmaps?.get?.(String(teamName ?? '').trim()) || null;
}

export async function renderMatchResultLiveTable(standings, logoBitmaps) {
  const bitmap = await fetchTemplate(ASSETS.liveTable, 'da tabela formato live');
  try {
    const { canvas, context } = createCanvas(bitmap, 'O navegador não conseguiu preparar a tabela live.');
    const layout = getMatchResultArtworkLayout('liveTable', bitmap.width, bitmap.height);
    await document.fonts?.load?.(`700 ${Math.round(bitmap.width * 0.018)}px Stapel`);

    for (const [index, team] of (Array.isArray(standings) ? standings : []).slice(0, 15).entries()) {
      const y = layout.rowStartY + layout.rowPitch * index;
      const textY = y + layout.rowTextOffsetY;
      fitLogo(
        context,
        teamLogoFor(logoBitmaps, team.teamName),
        layout.logoCenterX,
        y,
        layout.logoSize,
        layout.logoSize,
      );
      fitText(context, team.teamName.toLocaleUpperCase('pt-BR'), layout.nameCenterX, textY,
        layout.nameMaxWidth, Math.round(bitmap.width * 0.017), 12, '#173a32', 700, 'middle');
      fitText(context, team.wins, layout.winsCenterX, textY, bitmap.width * 0.04,
        Math.round(bitmap.width * 0.016), 12, '#123a35', 700, 'middle');
      fitText(context, team.kills, layout.killsCenterX, textY, bitmap.width * 0.04,
        Math.round(bitmap.width * 0.016), 12, '#123a35', 700, 'middle');
      fitText(context, team.points, layout.pointsCenterX, textY, bitmap.width * 0.04,
        Math.round(bitmap.width * 0.016), 12, '#123a35', 700, 'middle');
    }
    return await createBlob(canvas, 'image/jpeg', 0.94);
  } finally {
    bitmap.close?.();
  }
}

async function renderPostDropPage(standings, logoBitmaps, format) {
  const isFirstPage = format === 'postDropP1';
  const label = isFirstPage ? 'pós-queda P1' : 'pós-queda P2';
  const bitmap = await fetchTemplate(ASSETS[format], `de ${label}`);
  try {
    const { canvas, context } = createCanvas(bitmap, 'O navegador não conseguiu preparar a arte pós-queda.');
    const layout = getMatchResultArtworkLayout(format, bitmap.width, bitmap.height);
    await document.fonts?.load?.(`700 ${Math.round(bitmap.width * 0.014)}px Stapel`);
    const pageTeams = (Array.isArray(standings) ? standings : [])
      .slice(isFirstPage ? 0 : 8, isFirstPage ? 8 : 15);

    for (const [index, team] of pageTeams.entries()) {
      const centerX = layout.xCenters[index];
      const teamNameCenterX = layout.teamNameXCenters[index];
      const pointsCenterX = layout.pointsXCenters[index];
      fitLogo(
        context,
        teamLogoFor(logoBitmaps, team.teamName),
        centerX + layout.logoShiftX,
        layout.logoCenterY,
        layout.logoMaxWidth * layout.teamLogoScale,
        layout.logoMaxHeight * layout.teamLogoScale,
      );
      fitText(
        context,
        String(team.teamName ?? '').trim().toLocaleUpperCase('pt-BR'),
        teamNameCenterX,
        layout.teamNameCenterY,
        layout.teamNameMaxWidth,
        layout.teamNameFontSize,
        layout.teamNameFontSize,
        '#12201f',
        700,
        'middle',
      );
      fitText(
        context,
        `${Number.isSafeInteger(Number(team.points)) ? Math.max(0, Number(team.points)) : 0} PONTOS`,
        pointsCenterX,
        layout.pointsCenterY,
        layout.pointsMaxWidth,
        layout.pointsFontSize,
        10,
        '#ffffff',
        700,
        'middle',
      );
    }
    return await createBlob(canvas, 'image/png');
  } finally {
    bitmap.close?.();
  }
}

export async function renderMatchResultPostDropPair(standings, logoBitmaps) {
  const page1 = await renderPostDropPage(standings, logoBitmaps, 'postDropP1');
  try {
    const page2 = await renderPostDropPage(standings, logoBitmaps, 'postDropP2');
    return [page1, page2];
  } catch (error) {
    page1.close?.();
    throw error;
  }
}

export async function renderMatchResultMvp(players) {
  const bitmap = await fetchTemplate(ASSETS.mvp, 'do banner MVP');
  try {
    const { canvas, context } = createCanvas(bitmap, 'O navegador não conseguiu preparar o banner MVP.');
    const layout = getMatchResultArtworkLayout('mvp', bitmap.width, bitmap.height);
    await document.fonts?.load?.(`700 ${Math.round(bitmap.width * 0.015)}px Stapel`);

    for (const [index, position] of layout.players.entries()) {
      const player = players?.[index];
      if (!player) continue;
      const maxNameFont = Math.round(bitmap.width * 0.015);
      fitText(context, String(player.name ?? '').trim().toLocaleUpperCase('pt-BR'), position.textCenterX, position.nameY,
        position.maxTextWidth, maxNameFont, 11, '#ffffff');
      fitText(context, String(player.teamName ?? '').trim().toLocaleUpperCase('pt-BR'), position.textCenterX, position.teamNameY,
        position.maxTextWidth, maxNameFont, 11, '#ffffff');
      fitText(context, `${player.kills} ABATES`, position.textCenterX, position.killsY,
        position.maxTextWidth, maxNameFont, 11, '#ffffff');
    }
    return await createBlob(canvas, 'image/jpeg', 0.94);
  } finally {
    bitmap.close?.();
  }
}
