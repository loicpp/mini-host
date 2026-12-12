/**
 * Formats a duration or position in seconds to "m:ss" (or "h:mm:ss" if >= 3600s).
 */
export function formatTimecode(seconds?: number | null): string {
  if (seconds === undefined || seconds === null || !Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }

  const totalSec = Math.floor(seconds);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Parses a user-entered timecode string ("mm:ss", "hh:mm:ss", or plain seconds "45")
 * into a positive integer number of seconds, or undefined if empty/zero/invalid.
 */
export function parseTimecodeInput(raw: string | number | null | undefined): number | undefined {
  if (raw === undefined || raw === null) return undefined;

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return undefined;
    const floored = Math.floor(raw);
    return floored > 0 ? floored : undefined;
  }

  const trimmed = String(raw).trim();
  if (!trimmed) return undefined;

  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').map((p) => p.trim());
    if (parts.length < 2 || parts.length > 3) return undefined;
    if (parts.some((p) => !/^\d+$/.test(p))) return undefined;

    const nums = parts.map((p) => parseInt(p, 10));
    if (parts.length === 2) {
      const [mins, secs] = nums;
      if (secs >= 60) return undefined;
      const total = mins * 60 + secs;
      return total > 0 ? total : undefined;
    } else {
      const [hours, mins, secs] = nums;
      if (mins >= 60 || secs >= 60) return undefined;
      const total = hours * 3600 + mins * 60 + secs;
      return total > 0 ? total : undefined;
    }
  }

  if (!/^\d+(\.\d+)?$/.test(trimmed)) return undefined;
  const parsed = Math.floor(parseFloat(trimmed));
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return parsed;
}
