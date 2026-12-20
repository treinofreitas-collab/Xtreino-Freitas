import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { formatCampSeason8Export } from '../../artifacts/xtreino/public/js/camp-season-8-export.mjs';

test('Season 8 export includes the selected date, hour, and all 12 teams', () => {
  const slots = Array.from({ length: 12 }, (_, index) => ({
    idx: index + 1,
    team: index === 0 ? 'VLS Vilões' : index === 1 ? 'TIME DO COUTE' : '',
  }));

  const text = formatCampSeason8Export('2027-01-26', '19:00', slots);

  assert.match(text, /𝟣ª ŦASΞ 19H/);
  assert.match(text, /ᎠᎪᎢᎪ: 26\/01/);
  assert.match(text, /ᏚᏞⲞᎢ 𝟢𝟣: VLS Vilões/);
  assert.match(text, /ᏚᏞⲞᎢ 𝟢𝟤: TIME DO COUTE/);
  assert.match(text, /╭﴾💙﴿╮ ᏚᏞⲞᎢ 𝟢𝟥:/);
  assert.match(text, /╰﴾🪩﴿╯ ᏚᏞⲞᎢ 𝟣𝟤:/);
  assert.equal(text.split('\n').filter(line => line.includes('ᏚᏞⲞᎢ')).length, 12);
});

test('admin export passes the selected date, hour, and event name to the Season 8 formatter', async () => {
  const admin = await readFile(
    new URL('../../artifacts/xtreino/public/admin.js', import.meta.url),
    'utf8',
  );

  assert.match(admin, /buildExportList\(date, ovEventType, h, eventName\)/);
  assert.match(admin, /if \(isCampSeason8EventName\(eventName\)\)/);
  assert.match(admin, /formatCampSeason8Export\(date, hh, slots\)/);
});
