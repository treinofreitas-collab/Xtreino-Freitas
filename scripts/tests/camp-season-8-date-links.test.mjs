import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('Camp Season 8 exposes a date picker and keeps access links scoped to each date', async () => {
  const [adminHtml, indexHtml, adminLinks, bookingScript, eventAccess] = await Promise.all([
    read('../../artifacts/xtreino/public/admin.html'),
    read('../../artifacts/xtreino/public/index.html'),
    read('../../artifacts/xtreino/public/js/admin-event-links.mjs'),
    read('../../artifacts/xtreino/public/script.js'),
    read('../../netlify/shared/event-access.js'),
  ]);

  assert.match(adminHtml, /admin-event-links\.mjs\?v=camp-season-8-date-links-v1/);
  assert.match(indexHtml, /script\.js\?v=camp-season-7-start-20261221-camp-season-8-start-20270125-date-links-v2/);
  assert.match(adminLinks, /const CAMP_SEASON_8_START_DATE = '2027-01-25'/);
  assert.match(adminLinks, /function isCampSeason8\(event\)/);
  assert.match(adminLinks, /const startDate = dateScopedStartDate\(event\)/);
  assert.match(adminLinks, /l\.eventId === selectedEvent\.id/);
  assert.match(bookingScript, /dateScopedEventLinks: isSeason7 \|\| isSeason8/);
  assert.match(eventAccess, /const CAMP_SEASON_8_START_DATE = "2027-01-25"/);
  assert.match(eventAccess, /isCampSeason8\(selectedEvent\.label\)/);
  assert.match(eventAccess, /linkKey\(eventType, schedule, eventDate, data\.adminEventId\)/);
});
