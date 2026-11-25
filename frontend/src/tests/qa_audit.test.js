import { describe, test, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatLocalDateStr,
  getTodayDateStr,
  parseTimeStrToMinutes,
  isPastDateStr,
  isPastDateTime
} from '../utils/dateValidation';

describe('QA Audit Regression Tests (Date Validation & Feature Checks)', () => {
  const fixedNow = new Date(2026, 10, 25, 16, 0, 0); // 25 Nov 2026, 4:00 PM

  test('formatLocalDateStr preserves calendar dates cleanly', () => {
    expect(formatLocalDateStr('2026-11-25')).toBe('2026-11-25');
    expect(formatLocalDateStr('2026-11-26T00:00:00.000Z')).toBe('2026-11-26');
    expect(getTodayDateStr(fixedNow)).toBe('2026-11-25');
  });

  test('rejects past dates and past same-day times while permitting same-day future and future dates', () => {
    expect(isPastDateStr('2026-11-24', fixedNow)).toBe(true);
    expect(isPastDateStr('2026-11-25', fixedNow)).toBe(false);
    expect(isPastDateStr('2026-11-26', fixedNow)).toBe(false);

    // 25 Nov 2026 at 2:00 PM when current time is 4:00 PM -> rejected
    expect(isPastDateTime('2026-11-25', '14:00', fixedNow)).toBe(true);
    // Exact current minute (16:00) -> rejected
    expect(isPastDateTime('2026-11-25', '16:00', fixedNow)).toBe(true);
    // Same day 7:00 PM when current time is 4:00 PM -> allowed
    expect(isPastDateTime('2026-11-25', '19:00', fixedNow)).toBe(false);
    // Next day at 9:00 AM -> allowed
    expect(isPastDateTime('2026-11-26', '09:00', fixedNow)).toBe(false);
  });

  test('parseTimeStrToMinutes handles 24h and 12h formats and rejects invalid times', () => {
    expect(parseTimeStrToMinutes('14:30')).toBe(870);
    expect(parseTimeStrToMinutes('02:30 PM')).toBe(870);
    expect(parseTimeStrToMinutes('25:00')).toBeNull();
    expect(parseTimeStrToMinutes('12:75')).toBeNull();
  });

  test('Customers page removes customer photo add UI and fake transformation modal', () => {
    const customersSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/Customers.jsx'),
      'utf8'
    );
    expect(customersSrc).not.toContain('Add Transformation Photos');
    expect(customersSrc).not.toContain('Profile Photo Image URL');
    expect(customersSrc).not.toContain('INITIAL_BEFORE_AFTER');
  });
});
