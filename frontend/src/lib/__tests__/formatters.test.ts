import { describe, it, expect } from 'vitest';
import { formatDate, formatTime, formatDateTime, getClinicTodayDateStr, getDayBoundariesUtc, normalizeClinicDate, CLINIC_TIMEZONE } from '../formatters';

describe('formatters and clinic date utilities', () => {
  it('returns valid formatted date and time in clinic timezone', () => {
    // 2026-10-16T18:35:00Z is 00:05 AM on Oct 17, 2026 in Asia/Kolkata
    const testDate = '2026-10-16T18:35:00Z';
    expect(formatDate(testDate)).toBe('Oct 17, 2026');
    expect(formatTime(testDate)).toBe('12:05 AM');
    expect(formatDateTime(testDate)).toContain('Oct 17, 2026');
    expect(formatDateTime(testDate)).toContain('12:05 AM');
  });

  it('getClinicTodayDateStr returns a YYYY-MM-DD date string in clinic timezone', () => {
    expect(CLINIC_TIMEZONE).toBe('Asia/Kolkata');
    const todayStr = getClinicTodayDateStr();
    expect(todayStr).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const [year, month, day] = todayStr.split('-').map(Number);
    expect(year).toBeGreaterThanOrEqual(2025);
    expect(month).toBeGreaterThanOrEqual(1);
    expect(month).toBeLessThanOrEqual(12);
    expect(day).toBeGreaterThanOrEqual(1);
    expect(day).toBeLessThanOrEqual(31);
  });

  it('calculates exact Asia/Kolkata day boundaries for Oct 17, 2026', () => {
    const boundaries = getDayBoundariesUtc('2026-10-17');
    // 1. The Oct 17, 2026 clinic day starts at 2026-10-16T18:30:00.000Z
    expect(boundaries.startIso).toBe('2026-10-16T18:30:00.000Z');
    // 2. The following clinic midnight is 2026-10-17T18:30:00.000Z (exclusive end)
    expect(boundaries.endIso).toBe('2026-10-17T18:30:00.000Z');

    const start = new Date(boundaries.startIso).getTime();
    const end = new Date(boundaries.endIso).getTime();
    expect(end - start).toBe(24 * 60 * 60 * 1000); // exactly 24 hours
  });

  it('includes appointments throughout the clinic day and excludes adjacent days', () => {
    const { startIso, endIso } = getDayBoundariesUtc('2026-10-17');
    const startTime = new Date(startIso).getTime();
    const endTime = new Date(endIso).getTime();

    // 3. Appointments shortly after midnight IST on the selected date are included (e.g., 00:05 IST = 18:35 UTC on Oct 16)
    const justAfterMidnightIst = new Date('2026-10-16T18:35:00.000Z').getTime();
    expect(justAfterMidnightIst).toBeGreaterThanOrEqual(startTime);
    expect(justAfterMidnightIst).toBeLessThan(endTime);

    // Midday appointment: 10:30 AM IST = 05:00 UTC on Oct 17
    const morningApt = new Date('2026-10-17T05:00:00.000Z').getTime();
    expect(morningApt).toBeGreaterThanOrEqual(startTime);
    expect(morningApt).toBeLessThan(endTime);

    // Evening appointment: 11:55 PM IST = 18:25 UTC on Oct 17
    const eveningApt = new Date('2026-10-17T18:25:00.000Z').getTime();
    expect(eveningApt).toBeGreaterThanOrEqual(startTime);
    expect(eveningApt).toBeLessThan(endTime);

    // 4. An appointment immediately before the selected clinic day is excluded (23:59:59.999 IST Oct 16 = 18:29:59.999 UTC)
    const justBeforeDayIst = new Date('2026-10-16T18:29:59.999Z').getTime();
    expect(justBeforeDayIst >= startTime).toBe(false);

    // 5. An appointment at the next clinic midnight is excluded from the preceding day (00:00:00 IST Oct 18 = 18:30:00 UTC Oct 17)
    const nextMidnightIst = new Date('2026-10-17T18:30:00.000Z').getTime();
    expect(nextMidnightIst < endTime).toBe(false);
  });

  it('calculates boundaries consistently across month, year, and leap year transitions', () => {
    // 6. The clinic date is calculated consistently regardless of the computer's local timezone
    const monthEnd = getDayBoundariesUtc('2026-10-31');
    expect(monthEnd.startIso).toBe('2026-10-30T18:30:00.000Z');
    expect(monthEnd.endIso).toBe('2026-10-31T18:30:00.000Z');

    const yearEnd = getDayBoundariesUtc('2026-12-31');
    expect(yearEnd.startIso).toBe('2026-12-30T18:30:00.000Z');
    expect(yearEnd.endIso).toBe('2026-12-31T18:30:00.000Z');

    const newYear = getDayBoundariesUtc('2026-01-01');
    expect(newYear.startIso).toBe('2025-12-31T18:30:00.000Z');
    expect(newYear.endIso).toBe('2026-01-01T18:30:00.000Z');

    const leapDay = getDayBoundariesUtc('2024-02-29');
    expect(leapDay.startIso).toBe('2024-02-28T18:30:00.000Z');
    expect(leapDay.endIso).toBe('2024-02-29T18:30:00.000Z');
  });

  it('handles strings with timestamps gracefully', () => {
    const withTimestamp = getDayBoundariesUtc('2026-10-17T14:30:00');
    expect(withTimestamp.startIso).toBe('2026-10-16T18:30:00.000Z');
    expect(withTimestamp.endIso).toBe('2026-10-17T18:30:00.000Z');
  });

  describe('normalizeClinicDate', () => {
    it('preserves valid YYYY-MM-DD date strings without conversion drift', () => {
      expect(normalizeClinicDate('2026-08-20')).toBe('2026-08-20');
      expect(normalizeClinicDate('2026-08-19')).toBe('2026-08-19');
      expect(normalizeClinicDate('2026-01-01')).toBe('2026-01-01');
      expect(normalizeClinicDate('2024-02-29')).toBe('2024-02-29');
    });

    it('normalizes UTC ISO timestamps to clinic date in Asia/Kolkata', () => {
      // 2026-08-19T18:30:00.000Z is 00:00:00 IST on August 20, 2026
      expect(normalizeClinicDate('2026-08-19T18:30:00.000Z')).toBe('2026-08-20');

      // 2026-08-20T18:29:59.999Z is 23:59:59 IST on August 20, 2026
      expect(normalizeClinicDate('2026-08-20T18:29:59.999Z')).toBe('2026-08-20');

      // 2026-08-20T18:30:00.000Z is 00:00:00 IST on August 21, 2026
      expect(normalizeClinicDate('2026-08-20T18:30:00.000Z')).toBe('2026-08-21');
    });

    it('returns empty string for empty, null, undefined, or invalid date values', () => {
      expect(normalizeClinicDate('')).toBe('');
      expect(normalizeClinicDate(null)).toBe('');
      expect(normalizeClinicDate(undefined)).toBe('');
      expect(normalizeClinicDate('not-a-date')).toBe('');
      expect(normalizeClinicDate('   ')).toBe('');
    });
  });
});
