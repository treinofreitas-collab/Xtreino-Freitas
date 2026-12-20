import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('Camp Season 8 has a unique /camp-s8 URL in Admin, Preview and Netlify', async () => {
  const [adminHtml, adminJs, eventHtml, netlifyConfig, viteConfig] = await Promise.all([
    read('../../artifacts/xtreino/public/admin.html'),
    read('../../artifacts/xtreino/public/admin.js'),
    read('../../artifacts/xtreino/public/evento.html'),
    read('../../netlify.toml'),
    read('../../artifacts/xtreino/vite.config.ts'),
  ]);

  assert.match(adminHtml, /<option value="camp-season-8">Camp Season 8 → \/camp-s8<\/option>/);
  assert.match(adminHtml, /admin\.js\?v=camp-season-8-export-v1/);
  assert.match(adminJs, /urlType === 'camp-season-8' && \(category !== 'camp' \|\| !isCampSeason8EventName\(name\)\)/);
  assert.match(adminJs, /usesCampSeason8Url \? 'camp-s8'/);
  assert.match(adminJs, /ev\.urlSlug === 'camp-s8'/);
  assert.match(eventHtml, /new Set\(\['camp-season-7', 'camp-s8', 'intensivo', 'solo'\]\)/);
  assert.match(netlifyConfig, /from = "\/camp-s8"\s+to = "\/evento\.html\?slug=camp-s8"\s+status = 200/);
  assert.match(viteConfig, /new Set\(\["camp-season-7", "camp-s8", "intensivo", "solo"\]\)/);
});
