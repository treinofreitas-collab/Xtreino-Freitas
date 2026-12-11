import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const readProjectFile = path => readFile(new URL(`../../${path}`, import.meta.url), 'utf8');

test('Modo Liga 01h and 02h are accepted by the SPEC and MatchResult paths', async () => {
  const [
    adminSpec,
    matchResultView,
    apiSpecRoute,
    specModule,
    specLettersHandler,
    specDeleteHandler,
    specClearHandler,
    specExportHandler,
    adminScript,
  ] = await Promise.all([
    readProjectFile('artifacts/xtreino/public/js/admin-spec-logos.mjs'),
    readProjectFile('artifacts/xtreino/public/js/admin-freefire-matchresult-view.mjs'),
    readProjectFile('artifacts/api-server/src/routes/spec-logos.ts'),
    readProjectFile('netlify/shared/modo-liga-spec.js'),
    readProjectFile('netlify/functions/modo-liga-spec-letters.js'),
    readProjectFile('netlify/functions/spec-logo-delete.js'),
    readProjectFile('netlify/functions/spec-logos-clear.js'),
    readProjectFile('netlify/functions/spec-logos-export.js'),
    readProjectFile('artifacts/xtreino/public/admin.js'),
  ]);

  assert.match(adminSpec, /const HOURS = \['18', '19', '20', '21', '22', '23', '00', '01', '02'\]/);
  assert.match(matchResultView, /\["18", "19", "20", "21", "22", "23", "00", "01", "02"\]/);
  assert.match(apiSpecRoute, /new Set\(\["18", "19", "20", "21", "22", "23", "00", "01", "02"\]\)/);
  assert.match(specModule, /new Set\(\["18", "19", "20", "21", "22", "23", "00", "01", "02"\]\)/);
  assert.match(specLettersHandler, /body\.hours\.length > 9/);
  assert.match(adminScript, /\['18', '19', '20', '21', '22', '23', '00', '01', '02'\]\.includes\(targetHH\)/);
  for (const handler of [specDeleteHandler, specClearHandler, specExportHandler]) {
    assert.match(handler, /new Set\(\["18", "19", "20", "21", "22", "23", "00", "01", "02"\]\)/);
  }
});

test('admin recognizes acesso as a Modo Liga lock alias', async () => {
  const source = await readProjectFile('artifacts/xtreino/public/admin.js');
  const from = source.indexOf('  function getEventTypeConfig()');
  const to = source.indexOf('\n  // Retorna capacidade por horário', from);
  assert.ok(from >= 0 && to > from);

  const context = vm.createContext({});
  vm.runInContext(source.slice(from, to), context);
  assert.equal(context.canonicalType('acesso'), 'modo-liga');
  assert.ok(context.resolveAliases('modo-liga').includes('acesso'));

  const lockFrom = source.indexOf('  function permanentLockMatchesEvent(');
  const lockTo = source.indexOf('\n\n  function permanentLockHour(', lockFrom);
  assert.ok(lockFrom >= 0 && lockTo > lockFrom);
  vm.runInContext(source.slice(lockFrom, lockTo), context);
  assert.equal(context.permanentLockMatchesEvent({ eventType: 'acesso' }, 'modo-liga'), true);
});
