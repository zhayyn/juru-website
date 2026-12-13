export function formatDayKey(date: Date, timeZone = 'Asia/Jakarta'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function computeNextResetIso(date: Date, timeZone = 'Asia/Jakarta'): string {
  const today = formatDayKey(date, timeZone);
  const [y, m, d] = today.split('-').map(Number);
  const tomorrowDate = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 1));
  const tomorrowKey = tomorrowDate.toISOString().slice(0, 10);

  let loSec = Math.floor(date.getTime() / 1000) + 1;
  let hiSec = loSec + 30 * 3600;
  while (loSec < hiSec) {
    const midSec = Math.floor((loSec + hiSec) / 2);
    if (formatDayKey(new Date(midSec * 1000), timeZone) >= tomorrowKey) {
      hiSec = midSec;
    } else {
      loSec = midSec + 1;
    }
  }
  return new Date(loSec * 1000).toISOString();
}
