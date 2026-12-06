import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTimeString, formatTimeParts, HOURS_12, MINUTES_60, PERIODS } from './timeUtils.js';

test('HOURS_12, MINUTES_60, and PERIODS contain complete selectable options', () => {
  assert.equal(HOURS_12.length, 12);
  assert.equal(MINUTES_60.length, 60);
  assert.deepEqual(PERIODS, ['AM', 'PM']);
});

test('parseTimeString parses 12-hour and 24-hour strings accurately', () => {
  assert.deepEqual(parseTimeString('10:30 AM'), { hour: '10', minute: '30', period: 'AM' });
  assert.deepEqual(parseTimeString('2:05 pm'), { hour: '02', minute: '05', period: 'PM' });
  assert.deepEqual(parseTimeString('14:45'), { hour: '02', minute: '45', period: 'PM' });
  assert.deepEqual(parseTimeString('00:15'), { hour: '12', minute: '15', period: 'AM' });
  assert.equal(parseTimeString(''), null);
  assert.equal(parseTimeString('invalid'), null);
});

test('formatTimeParts produces backend-compatible HH:MM AM/PM strings', () => {
  assert.equal(formatTimeParts({ hour: '9', minute: '5', period: 'AM' }), '09:05 AM');
  assert.equal(formatTimeParts({ hour: '11', minute: '45', period: 'PM' }), '11:45 PM');
});
