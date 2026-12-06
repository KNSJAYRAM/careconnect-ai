/**
 * Backend Pure Unit Test Suite (using Node.js built-in test runner & assert)
 * Covers:
 * - Input sanitization (NoSQL operator stripping, prototype pollution protection, regex escaping)
 * - Query filtering, ordering, and grouping helpers
 * - AI JSON extraction & Markdown fence cleaning
 * - File upload magic-byte signature validation
 * - Transaction fallback wrapper on standalone/in-memory mode
 * - Scheduled maintenance job execution
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { sanitizeValue, escapeRegex } from '../middleware/sanitizeMiddleware.js';
import { applyFilterSortGroup, buildMongoSort } from '../utils/queryHelpers.js';
import { extractCleanJson, CARECONNECT_NAVIGATION_TOOLS } from '../services/aiService.js';
import { validateFileMagicBytes } from '../middleware/uploadMiddleware.js';
import { runWithTransaction } from '../utils/dbTransaction.js';
import { runFollowUpMaintenanceJob } from '../services/schedulerService.js';
import { validateFutureAppointment, getNowInTimeZone, DEFAULT_TIMEZONE } from '../utils/dateTimeValidation.js';

test('sanitizeValue strips MongoDB operator keys ($ne, $gt) and dotted keys', () => {
  const malicious = {
    email: 'user@example.com',
    password: { $ne: null },
    'nested.path': 'inject',
    nested: { $gt: '', safeKey: 'hello\0world' },
    tags: ['a', { $where: '1==1', ok: 'yes' }]
  };

  const cleaned = sanitizeValue(malicious);
  assert.equal(cleaned.email, 'user@example.com');
  assert.deepEqual(cleaned.password, {});
  assert.equal(cleaned['nested.path'], undefined);
  assert.equal(cleaned.nested.$gt, undefined);
  assert.equal(cleaned.nested.safeKey, 'helloworld');
  assert.deepEqual(cleaned.tags[1], { ok: 'yes' });
});

test('escapeRegex escapes regex special characters safely', () => {
  assert.equal(escapeRegex('a+b*(c)?[d]'), 'a\\+b\\*\\(c\\)\\?\\[d\\]');
});

test('applyFilterSortGroup filters, sorts, and groups records accurately', () => {
  const sample = [
    { _id: '1', title: 'Alpha', severity: 'Low', date: '2026-01-01' },
    { _id: '2', title: 'Beta Pain', severity: 'Severe', date: '2026-03-01' },
    { _id: '3', title: 'Gamma', severity: 'Severe', date: '2026-02-01' }
  ];

  const filtered = applyFilterSortGroup(sample, {
    filters: { severity: 'Severe' },
    sortBy: 'date',
    order: 'desc',
    allowedSortFields: ['date', 'title']
  });
  assert.equal(filtered.length, 2);
  assert.equal(filtered[0]._id, '2');
  assert.equal(filtered[1]._id, '3');

  const grouped = applyFilterSortGroup(sample, {
    groupBy: 'severity',
    sortBy: 'title',
    order: 'asc',
    allowedSortFields: ['title']
  });
  assert.equal(grouped.grouped, true);
  assert.equal(grouped.total, 3);
  assert.equal(grouped.groups.Severe.length, 2);
  assert.equal(grouped.groups.Low.length, 1);
});

test('buildMongoSort falls back to default when sortBy is not allowlisted', () => {
  assert.deepEqual(buildMongoSort('__proto__', 'asc', ['date']), { createdAt: -1 });
  assert.deepEqual(buildMongoSort('date', 'asc', ['date']), { date: 1 });
});

test('extractCleanJson handles Markdown fences and rejects malformed JSON', () => {
  const fenced = '```json\n{"category":"Prep","guidance":"Bring reports","suggestedSteps":["Step 1"]}\n```';
  const parsed = extractCleanJson(fenced);
  assert.equal(parsed.category, 'Prep');
  assert.deepEqual(parsed.suggestedSteps, ['Step 1']);

  assert.equal(extractCleanJson('not json at all'), null);
  assert.equal(extractCleanJson('```json\n{bad:}\n```'), null);
});

test('CARECONNECT_NAVIGATION_TOOLS declares read-only Gemini function schemas', () => {
  const decls = CARECONNECT_NAVIGATION_TOOLS[0].functionDeclarations;
  const names = decls.map(d => d.name);
  assert.ok(names.includes('get_upcoming_appointments'));
  assert.ok(names.includes('get_pending_followups'));
  assert.ok(names.includes('get_health_concerns_summary'));
});

test('validateFileMagicBytes validates PDF, PNG, JPEG signatures and rejects spoofed files', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-magic-'));
  try {
    const validPdf = path.join(tmpDir, 'valid.pdf');
    fs.writeFileSync(validPdf, Buffer.from('%PDF-1.4\n%mock'));
    assert.equal(validateFileMagicBytes(validPdf, '.pdf'), true);

    const fakePdf = path.join(tmpDir, 'fake.pdf');
    fs.writeFileSync(fakePdf, Buffer.from('MZ\x90\x00exe_payload'));
    assert.equal(validateFileMagicBytes(fakePdf, '.pdf'), false);

    const validPng = path.join(tmpDir, 'valid.png');
    fs.writeFileSync(validPng, Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]));
    assert.equal(validateFileMagicBytes(validPng, '.png'), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('runWithTransaction executes callback cleanly in memory mode', async () => {
  const res = await runWithTransaction(true, async (session) => {
    assert.equal(session, null);
    return 'committed';
  });
  assert.equal(res, 'committed');
});

test('runFollowUpMaintenanceJob transitions past-due Pending followups to Overdue', async () => {
  const mockApp = {
    locals: {
      useMemoryDb: true,
      inMemoryDb: {
        followups: [
          { _id: 'f1', status: 'Pending', dueDate: '2020-01-01' },
          { _id: 'f2', status: 'Pending', dueDate: '2099-12-31' },
          { _id: 'f3', status: 'Completed', dueDate: '2020-01-01' }
        ]
      }
    }
  };

  const summary = await runFollowUpMaintenanceJob(mockApp);
  assert.equal(summary.mode, 'in-memory');
  assert.equal(summary.updatedCount, 1);
  assert.equal(mockApp.locals.inMemoryDb.followups[0].status, 'Overdue');
  assert.equal(mockApp.locals.inMemoryDb.followups[1].status, 'Pending');
  assert.equal(mockApp.locals.inMemoryDb.followups[2].status, 'Completed');
});

test('validateFutureAppointment enforces Asia/Kolkata future date/time rules', () => {
  // 2026-12-06T06:00:00Z === 2026-12-06 11:30 AM IST
  const fixedNow = new Date('2026-12-06T06:00:00Z');
  const ist = getNowInTimeZone(DEFAULT_TIMEZONE, fixedNow);
  assert.equal(ist.dateStr, '2026-12-06');
  assert.equal(ist.minutes, 690);

  const pastDateRes = validateFutureAppointment('2026-12-05', '05:00 PM', 'Asia/Kolkata', fixedNow);
  assert.equal(pastDateRes.valid, false);
  assert.equal(pastDateRes.message, 'Please select a future appointment date and time.');

  const pastTimeToday = validateFutureAppointment('2026-12-06', '10:30 AM', 'Asia/Kolkata', fixedNow);
  assert.equal(pastTimeToday.valid, false);

  const futureTimeToday = validateFutureAppointment('2026-12-06', '02:00 PM', 'Asia/Kolkata', fixedNow);
  assert.equal(futureTimeToday.valid, true);

  const futureDateAnyTime = validateFutureAppointment('2026-12-07', '08:00 AM', 'Asia/Kolkata', fixedNow);
  assert.equal(futureDateAnyTime.valid, true);
});
