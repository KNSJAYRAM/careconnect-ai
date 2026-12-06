import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTimeString,
  formatTimeParts,
  getNowInTimeZone,
  toMinutesSinceMidnight,
  minutesToTimeParts,
  isFutureDateTime,
  HOURS_12,
  MINUTES_60,
  PERIODS
} from './timeUtils.js';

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

test('toMinutesSinceMidnight and minutesToTimeParts convert 12-hour boundaries cleanly', () => {
  assert.equal(toMinutesSinceMidnight({ hour: '12', minute: '00', period: 'AM' }), 0);
  assert.equal(toMinutesSinceMidnight({ hour: '12', minute: '00', period: 'PM' }), 720);
  assert.equal(toMinutesSinceMidnight({ hour: '11', minute: '59', period: 'PM' }), 1439);
  assert.deepEqual(minutesToTimeParts(0), { hour: '12', minute: '00', period: 'AM' });
  assert.deepEqual(minutesToTimeParts(720), { hour: '12', minute: '00', period: 'PM' });
});

test('getNowInTimeZone and isFutureDateTime handle Asia/Kolkata timezone accurately', () => {
  // 2026-12-06T06:00:00Z === 2026-12-06 11:30 AM IST (Asia/Kolkata)
  const fixedNow = new Date('2026-12-06T06:00:00Z');
  const istNow = getNowInTimeZone('Asia/Kolkata', fixedNow);
  assert.equal(istNow.dateStr, '2026-12-06');
  assert.equal(istNow.minutes, 11 * 60 + 30);

  // Past date
  assert.equal(isFutureDateTime('2026-12-05', '11:59 PM', 'Asia/Kolkata', fixedNow), false);
  // Today's past & current time
  assert.equal(isFutureDateTime('2026-12-06', '11:29 AM', 'Asia/Kolkata', fixedNow), false);
  assert.equal(isFutureDateTime('2026-12-06', '11:30 AM', 'Asia/Kolkata', fixedNow), false);
  // Today's future time
  assert.equal(isFutureDateTime('2026-12-06', '11:31 AM', 'Asia/Kolkata', fixedNow), true);
  assert.equal(isFutureDateTime('2026-12-06', '04:00 PM', 'Asia/Kolkata', fixedNow), true);
  // Future date allows any valid time
  assert.equal(isFutureDateTime('2026-12-07', '12:01 AM', 'Asia/Kolkata', fixedNow), true);
});
