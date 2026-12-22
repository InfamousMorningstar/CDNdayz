// All boundaries are UTC and end is exclusive. Winter takes its December year.
// Keep parser/season_windows.py bounds() in step when changing the calendar.
const names = ['winter', 'spring', 'summer', 'autumn'];
const firstMonth = 11;
const months = 3;
const keepAfterEnd = 13;

export function seasonAt(ms: number) {
  const date = new Date(ms);
  const month = (date.getUTCMonth() + 12 - firstMonth) % 12;
  const year = date.getUTCFullYear() - Number(date.getUTCMonth() < firstMonth);
  const index = Math.floor(month / months);
  const startMonth = firstMonth + index * months;
  const start = Date.UTC(year, startMonth);
  return {
    id: new Date(start).getUTCFullYear() + '-' + names[index], start,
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
