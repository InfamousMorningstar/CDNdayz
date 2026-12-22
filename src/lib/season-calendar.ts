// A season runs from wipe to wipe: January, April, July and October. All UTC, end is exclusive.
// Keep parser/season_windows.py bounds() in step when changing the calendar.
const names = ['winter', 'spring', 'summer', 'autumn'];
const months = 3;
const keepAfterEnd = 13;

export function seasonAt(ms: number) {
  const date = new Date(ms);
  const year = date.getUTCFullYear();
  const index = Math.floor(date.getUTCMonth() / months);
  const startMonth = index * months;
  const start = Date.UTC(year, startMonth);
  return {
    id: year + '-' + names[index], start,
    end: Date.UTC(year, startMonth + months),
    expires: Date.UTC(year, startMonth + months + keepAfterEnd),
  };
}

export type Season = ReturnType<typeof seasonAt>;

export function retainedSeasons(now: number) {
  const seasons = [];
  for (let s = seasonAt(now); s.expires > now; s = seasonAt(s.start - 1)) seasons.push(s);
  return seasons;
}
