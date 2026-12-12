import { describe, it, expect } from 'vitest';
import { formatTimecode, parseTimecodeInput } from './timecodeUtils';

describe('timecodeUtils', () => {
  describe('formatTimecode', () => {
    it('formats zero, undefined, null, or negative numbers as 0:00', () => {
      expect(formatTimecode(0)).toBe('0:00');
      expect(formatTimecode(undefined)).toBe('0:00');
      expect(formatTimecode(null)).toBe('0:00');
      expect(formatTimecode(-10)).toBe('0:00');
      expect(formatTimecode(NaN)).toBe('0:00');
    });

    it('formats seconds and minutes as m:ss', () => {
      expect(formatTimecode(5)).toBe('0:05');
      expect(formatTimecode(45.8)).toBe('0:45');
      expect(formatTimecode(60)).toBe('1:00');
      expect(formatTimecode(75)).toBe('1:15');
      expect(formatTimecode(605)).toBe('10:05');
    });

    it('formats durations >= 1 hour as h:mm:ss', () => {
      expect(formatTimecode(3600)).toBe('1:00:00');
      expect(formatTimecode(3665)).toBe('1:01:05');
    });
  });

  describe('parseTimecodeInput', () => {
    it('returns undefined for empty, zero, or invalid inputs', () => {
      expect(parseTimecodeInput('')).toBeUndefined();
      expect(parseTimecodeInput('   ')).toBeUndefined();
      expect(parseTimecodeInput(null)).toBeUndefined();
      expect(parseTimecodeInput(undefined)).toBeUndefined();
      expect(parseTimecodeInput('0')).toBeUndefined();
      expect(parseTimecodeInput('0:00')).toBeUndefined();
      expect(parseTimecodeInput(0)).toBeUndefined();
      expect(parseTimecodeInput(-15)).toBeUndefined();
      expect(parseTimecodeInput('abc')).toBeUndefined();
      expect(parseTimecodeInput('1:75')).toBeUndefined();
      expect(parseTimecodeInput('1:2:3:4')).toBeUndefined();
    });

    it('parses plain seconds', () => {
      expect(parseTimecodeInput('45')).toBe(45);
      expect(parseTimecodeInput('90')).toBe(90);
      expect(parseTimecodeInput(32.9)).toBe(32);
    });

    it('parses mm:ss and hh:mm:ss formats', () => {
      expect(parseTimecodeInput('0:45')).toBe(45);
      expect(parseTimecodeInput('01:15')).toBe(75);
      expect(parseTimecodeInput('2:05')).toBe(125);
      expect(parseTimecodeInput('1:02:03')).toBe(3723);
    });
  });
});
