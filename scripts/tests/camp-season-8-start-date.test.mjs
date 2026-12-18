import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('Camp Season 8 starts reservations on 25/01/2027 across the booking flow', async () => {
  const [script, homepage, availability, purchase] = await Promise.all([
    readFile(new URL('../../artifacts/xtreino/public/script.js', import.meta.url), 'utf8'),
    readFile(new URL('../../artifacts/xtreino/public/index.html', import.meta.url), 'utf8'),
    readFile(new URL('../../netlify/shared/availability.js', import.meta.url), 'utf8'),
    readFile(new URL('../../netlify/shared/purchase.js', import.meta.url), 'utf8'),
  ]);

  assert.match(script, /const CAMP_SEASON_8_START_DATE = '2027-01-25'/);
  assert.match(script, /function isCampSeason8ScheduleConfig\(config\)/);
  assert.match(script, /dateStr >= \(activeConfig\.startDate \|\| CAMP_SEASON_8_START_DATE\)/);
  assert.match(availability, /const CAMP_SEASON_8_START_DATE = "2027-01-25"/);
  assert.match(availability, /isCampSeason8\(config\) && date < CAMP_SEASON_8_START_DATE/);
  assert.match(purchase, /const CAMP_SEASON_8_START_DATE = "2027-01-25"/);
  assert.match(purchase, /isSeason8 && date < CAMP_SEASON_8_START_DATE/);
  assert.match(homepage, /camp-season-8-start-20270125-date-links-v2/);
});
