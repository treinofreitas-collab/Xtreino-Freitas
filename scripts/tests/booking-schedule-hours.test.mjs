import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../../artifacts/xtreino/public/script.js', import.meta.url),
  'utf8',
);

const normalizeStart = source.indexOf('function normalizeEventType(t)');
const normalizeEnd = source.indexOf('\nfunction parseHourFromText(', normalizeStart);
const slotsStart = source.indexOf('function getBookingTimeSlots(', normalizeStart);
const slotsEnd = source.indexOf('\n// Carrega travas do Firestore', slotsStart);
assert.ok(normalizeStart >= 0 && normalizeEnd > normalizeStart, 'event normalization should be present');
assert.ok(slotsStart >= 0 && slotsEnd > slotsStart, 'booking slot helper should be present');

const context = vm.createContext({});
assert.ok(normalizeEnd > normalizeStart, 'permanent-lock helpers should be present');
vm.runInContext(source.slice(normalizeStart, normalizeEnd), context);
vm.runInContext(source.slice(slotsStart, slotsEnd), context);

test('Modo Liga booking adds explicitly unlocked hours to its standard hours', () => {
  const slots = Array.from(context.getBookingTimeSlots(
    'modo-liga',
    { eventType: 'modo-liga' },
    [1, 2],
  ));

  assert.equal(slots.length, 13);
  assert.deepEqual(slots.map(slot => slot.value), [
    '0h', '1h', '2h', '14h', '15h', '16h', '17h', '18h', '19h', '20h', '21h', '22h', '23h',
  ]);
  assert.equal(slots[0].label, '00h00');
  assert.equal(slots[1].label, '01h');
  assert.equal(slots[2].label, '02h');
  assert.equal(slots[12].label, '23h');
});

test('only scoped permanent unlocks expose extra Modo Liga hours', () => {
  const matcher = context.matchesExplicitlyUnlockedModoLigaHour;
  assert.equal(matcher({
    event_type: 'acesso',
    hour: '01:00',
    locked: false,
  }, 'modo-liga', { eventType: 'modo-liga' }), true);
  assert.equal(matcher({
    eventType: 'modo-liga',
    hour: '02',
    locked: false,
  }, 'semanal-freitas', { eventType: 'semanal-freitas' }), false);
  assert.equal(matcher({
    hour: '03',
    locked: false,
  }, 'modo-liga', { eventType: 'modo-liga' }), false);
  assert.equal(matcher({
    eventType: 'modo-liga',
    hour: '04',
    locked: true,
  }, 'modo-liga', { eventType: 'modo-liga' }), false);
});

test('Modo Liga accepts persistent and date-scoped unlocked hour records', () => {
  const readHour = context.explicitlyUnlockedModoLigaHour;
  assert.equal(readHour({
    eventType: 'modo-liga',
    hour: '01:00',
    locked: false,
  }, 'modo-liga', { eventType: 'modo-liga' }), 1);
  assert.equal(readHour({
    event_type: 'acesso',
    hh: '02',
    locked: false,
  }, 'modo-liga', { eventType: 'modo-liga' }), 2);
  assert.equal(readHour({
    eventType: 'modo-liga',
    hour: '99',
    locked: false,
  }, 'modo-liga', { eventType: 'modo-liga' }), null);
});

test('other event types keep their existing booking hours', () => {
  const slots = Array.from(context.getBookingTimeSlots('semanal-freitas', {
    eventType: 'semanal-freitas',
  }));

  assert.deepEqual(slots.map(slot => slot.value), [
    '14h', '15h', '16h', '17h', '18h', '19h', '20h', '21h', '22h', '23h',
  ]);
});
