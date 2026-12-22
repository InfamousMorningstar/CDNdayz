export interface StyleInput {
  seconds: number;
  days: number;
  sessions: number;
  playerKills: number;
  aiKills: number;
  headshots: number;
  distantKills: number;
  deaths: number;
  knockouts: number;
  recoveries: number;
  nightSeconds: number;
  placements: number | null;
  builds: number | null;
}

export type StyleCode = 'nail-hoarder' | 'ridge-runner' | 'helmet-tester' | 'second-wind' | 'night-shift'
  | 'player-hunter' | 'bot-patrol' | 'mixed-bag' | 'long-haul' | 'regular';

// An unmatched recovery, for example, can put the count over the total.
function percent(part: number, total: number, enough: boolean) {
  return enough && part >= 0 && part <= total ? part * 100 / total : null;
}

function rounded(value: number | null) {
  return value === null ? null : Math.round(value);
}

export function seasonStyle(input: StyleInput) {
  const { seconds, days, sessions, nightSeconds, placements, builds } = input;
  const { playerKills, aiKills, distantKills, headshots, knockouts, recoveries } = input;
  const kills = playerKills + aiKills;
  const enoughTime = seconds >= 10800 && days >= 3 && sessions >= 3;
  const pvp = percent(playerKills, kills, kills >= 10);
  const range = percent(distantKills, kills, kills >= 10);
  const headshotRate = percent(headshots, kills, kills >= 10);
  const recovery = percent(recoveries, knockouts, knockouts >= 5);
  const night = percent(nightSeconds, seconds, enoughTime);
  const axes = {
    pvp: rounded(pvp), range: rounded(range), headshots: rounded(headshotRate),
    recovery: rounded(recovery), night: rounded(night),
  };

  function result(style: StyleCode | null, evidence: Partial<Record<keyof StyleInput | 'kills', number>>) {
    const facts = Object.entries(evidence).map(([key, value]) => ({ key, value }));
    return { style, axes, facts };
  }

  // First match wins. Only round for display.
  if (builds !== null && builds >= 10 && placements !== null && placements >= 5) {
    return result('nail-hoarder', { builds, placements });
  }
  if (range !== null && range >= 30) return result('ridge-runner', { distantKills, kills });
  if (headshotRate !== null && headshotRate >= 50) return result('helmet-tester', { headshots, kills });
  if (recovery !== null && recovery >= 80) return result('second-wind', { recoveries, knockouts });
  if (night !== null && night >= 60) return result('night-shift', { nightSeconds, seconds, days });
  if (pvp !== null) {
    if (pvp >= 75) return result('player-hunter', { playerKills, kills });
    if (pvp <= 25) return result('bot-patrol', { aiKills, kills });
    return result('mixed-bag', { playerKills, aiKills });
  }
  if (enoughTime && seconds >= 7200 * sessions) return result('long-haul', { seconds, sessions });
  if (enoughTime && days >= 5 && sessions >= 5) return result('regular', { days, sessions });
  return result(null, {});
}
