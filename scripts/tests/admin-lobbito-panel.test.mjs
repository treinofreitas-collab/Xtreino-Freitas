import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const [html, adminJs, backend] = await Promise.all([
  readFile(new URL('../../artifacts/xtreino/public/admin.html', import.meta.url), 'utf8'),
  readFile(new URL('../../artifacts/xtreino/public/admin.js', import.meta.url), 'utf8'),
  readFile(new URL('../../netlify/shared/lobbito-rooms.js', import.meta.url), 'utf8'),
]);

function roleArray(role) {
  const match = adminJs.match(new RegExp(`${role}:\\s*\\[([^\\]]*)\\]`));
  return match?.[1] || '';
}

test('exposes room creation as its own Operations menu item and dashboard section', () => {
  assert.match(html, /adminNav\('operacoes','sectionRoomCreation',this\)[^>]*>[\s\S]*?Criação de Salas/);
  assert.match(html, /id="sectionRoomCreation"[^>]*aria-label="Criação de Salas"/);
  assert.match(html, /room-creation-menu=20270101-v4/);
  assert.match(adminJs, /case 'sectionRoomCreation':\s+await loadRoomCreationEvents\(\);/);
});

test('shows the menu to staff and managers but preserves Admin and Socio boundaries', () => {
  for (const role of ['ceo', 'gerente', 'staff', 'moderador']) {
    assert.match(roleArray(role), /sectionRoomCreation/);
  }
  assert.doesNotMatch(roleArray('admin'), /sectionRoomCreation/);
  assert.doesNotMatch(roleArray('socio'), /sectionRoomCreation/);
  assert.match(backend, /new Set\(\["ceo", "gerente", "staff", "moderador"\]\)/);
});

test('keeps room credentials on the staff-only endpoint instead of the customer flow', () => {
  assert.match(adminJs, /\/\.netlify\/functions\/lobbito-rooms/);
  assert.match(backend, /async function requireRoomStaff/);
  assert.match(backend, /password: record\.password \|\| null/);
  assert.match(html, /os clientes não recebem essas credenciais pelo site/);
});
