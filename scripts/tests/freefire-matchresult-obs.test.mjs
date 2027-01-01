import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import {
  MATCHRESULT_OBS_TARGETS,
  isMatchResultObsFilePickerBlockedByFrame,
  isMatchResultObsFilePickerFrameError,
  writeMatchResultObsFile,
} from '../../artifacts/xtreino/public/js/matchresult-obs-file.mjs';
import { createMatchResultView } from '../../artifacts/xtreino/public/js/admin-freefire-matchresult-view.mjs';

test('defines six separate OBS outputs', () => {
  assert.deepEqual(Object.values(MATCHRESULT_OBS_TARGETS), [
    'live-table',
    'mvp',
    'post-drop-1-p1',
    'post-drop-1-p2',
    'post-drop-2-p1',
    'post-drop-2-p2',
  ]);
});

test('recognizes the browser cross-origin file picker failure', () => {
  assert.equal(isMatchResultObsFilePickerFrameError({
    name: 'SecurityError',
    message: "Failed to execute 'showOpenFilePicker' on 'Window': Cross origin sub frames are not allowed to show a file picker.",
  }), true);
  assert.equal(isMatchResultObsFilePickerFrameError({
    name: 'NotAllowedError',
    message: 'User cancelled the picker.',
  }), false);
});

test('loads OBS links on scoring open and keeps picker IDs within 32 characters', async () => {
  const readProjectFile = (path) => readFile(new URL(path, import.meta.url), 'utf8');
  const helper = await readProjectFile('../../artifacts/xtreino/public/js/matchresult-obs-file.mjs');
  const scoring = await readProjectFile('../../artifacts/xtreino/public/js/admin-freefire-scoring.mjs');
  const admin = await readProjectFile('../../artifacts/xtreino/public/admin.js');
  const adminHtml = await readProjectFile('../../artifacts/xtreino/public/admin.html');

  assert.match(helper, /id: `fr-obs-\$\{targetKey\}`/);
  assert.ok(Object.values(MATCHRESULT_OBS_TARGETS).every(target => `fr-obs-${target}`.length <= 32));
  assert.match(scoring, /openFreefireScoringAdmin\(\) \{[\s\S]*?loadMatchResultObsFileTarget\(\)/);
  assert.match(scoring, /matchresult-obs-file\.mjs\?v=matchresult-obs-multi-target-6/);
  assert.match(admin, /admin-freefire-scoring\.mjs\?v=matchresult-obs-multi-target-38/);
  assert.match(adminHtml, /matchresult-obs-multi-target=20261231-v8/);
});

test('writes an image to the selected target file', async () => {
  const writes = [];
  const handle = {
    name: 'queda-2-p2.png',
    async queryPermission() { return 'granted'; },
    async createWritable() {
      return {
        async write(blob) { writes.push(blob); },
        async close() {},
      };
    },
  };
  const image = new Blob(['png-data'], { type: 'image/png' });

  await writeMatchResultObsFile(MATCHRESULT_OBS_TARGETS.postDrop2P2, handle, image);

  assert.deepEqual(writes, [image]);
});

test('shows a top-level tab link when the Replit preview blocks file selection', () => {
  const originalWindow = globalThis.window;
  globalThis.window = {
    self: {},
    top: {},
    location: { pathname: '/admin.html', origin: 'https://preview.example' },
  };
  const container = {
    innerHTML: '',
    addEventListener() {},
    removeEventListener() {},
    replaceChildren() {},
    contains() { return false; },
  };
  try {
    assert.equal(isMatchResultObsFilePickerBlockedByFrame(), true);
    const view = createMatchResultView(container);
    view.render({
      eventType: 'modo-liga',
      dropCount: 2,
      drops: [],
      standings: [],
      rosterDraft: [],
      showFreitasArtworks: true,
      obsFileSupported: false,
      obsFileBlockedInFrame: true,
      obsFilesReady: true,
    });
    assert.match(container.innerHTML, /Preview do Replit bloqueia o seletor dentro do iframe/);
    assert.match(container.innerHTML, /href="https:\/\/preview\.example\/admin\.html"/);
    assert.match(container.innerHTML, /target="_blank" rel="noopener noreferrer"/);
    view.destroy();
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});
