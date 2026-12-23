import { servers } from '@/lib/servers';
import type { seasonView } from '@/lib/season-engine';
import type { profileSnapshot } from '@/lib/pvp-profile';

// Season numbers come in as seconds and Unix ms. Everything the page says lives here.

export type Season = ReturnType<typeof seasonView>;
export type Profile = ReturnType<ReturnType<typeof profileSnapshot>>;
export type Death = { at: number; cause: string; weapon?: string; animal?: string; zone?: string;
  distance?: number; faction?: string; assist?: string; assistAnimal?: string };

export const serverName = (id: string) => servers.find(s => s.id === id)?.name ?? id;

export function span(seconds: number) {
  if (seconds < 90) return seconds + ' seconds';
  if (seconds < 5400) return Math.round(seconds / 60) + ' minutes';
  return (seconds / 3600).toFixed(1).replace(/\.0$/, '') + ' hours';
}

/** A big number and the word that goes next to it. */
export function clock(seconds: number): [string, string] {
  if (seconds < 3600) return [String(Math.round(seconds / 60)), 'minutes played'];
  const h = seconds / 3600;
  return [h < 10 ? h.toFixed(1).replace(/\.0$/, '') : Math.round(h).toLocaleString(), 'hours played'];
}

export const day = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function seasonName(id: string) {
  const [year, part] = id.split('-');
  return part[0].toUpperCase() + part.slice(1) + ' ' + year;
}

export const styles: Record<string, [string, string]> = {
  'nail-hoarder': ['Nail Hoarder', "So that's where all the nails went."],
  'ridge-runner': ['Ridge Runner', 'Wave back. You might need a scope.'],
  'helmet-tester': ['Helmet Tester', 'Hope they kept the receipt for that helmet.'],
  'second-wind': ['Second Wind', 'Black screen. Quick nap. Back up.'],
  'night-shift': ['Night Shift', 'Midnight UTC. Plenty of time for one more run.'],
  'player-hunter': ['Gunfight Magnet', 'Someone fired a shot and the whole squad showed up.'],
  'bot-patrol': ['Bot Patrol', 'The AI put in a transfer request.'],
  'mixed-bag': ['Mixed Bag', 'Player or AI? Check the feed after.'],
  'long-haul': ['Long Haul', 'So much for a quick loot run.'],
  regular: ['The Regular', 'The trader knows your order by now.'],
};

// VPPAdminTools keeps AI kills out of the logs on these, so we never see them.
const quiet = ['chernarus-modded', 'chernarus-noob', 'walking-dead'];
export const killsHidden = (s: { serverId: string }) => quiet.includes(s.serverId);

export const axes: [string, string][] = [
  ['pvp', 'Kills on players'], ['range', 'Kills from 300 m+'], ['headshots', 'Headshots'],
  ['recovery', 'Got back up after a knockout'], ['night', 'Played midnight to 6 am UTC'],
];

export const causes: Record<string, string> = {
  player: 'Another player', ai: 'AI', infected: 'Infected', animal: 'Wildlife', fall: 'Falling',
  barbedWire: 'Barbed wire', suicide: 'By your own hand', respawn: 'Hit respawn',
  drowning: 'Drowning', dehydration: 'Thirst', starvation: 'Hunger', bleeding: 'Bled out', unknown: "Logs didn't say",
};

const zone = (z?: string) => z && z !== 'other' ? ', right in the ' + z.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase() : '';
const animal = (a?: string) => !a || a === 'other' ? 'an animal' : (/^[AEIOU]/.test(a) ? 'an ' : 'a ') + a.replace(/ T\d$/, '');

export function deathLine(d: Death) {
  const assist = d.assist === 'animal' ? `, with ${animal(d.assistAnimal)} helping` : d.assist ? ', with help' : '';
  const far = d.distance ? ` from ${Math.round(d.distance)} m` : '';
  const gun = d.weapon && d.weapon !== 'other' ? ', ' + d.weapon : '';
  switch (d.cause) {
    case 'player': return `Killed by a player${gun}${far}.`;
    case 'ai': return `Dropped by ${d.faction && d.faction !== 'other' ? d.faction : 'AI'}${gun}${far}.`;
    case 'infected': return `An infected got you${zone(d.zone)}${assist}.`;
    case 'animal': return `Mauled by ${animal(d.animal)}${zone(d.zone)}${assist}.`;
    case 'fall': return `Gravity won${assist}.`;
    case 'barbedWire': return 'Barbed wire. Honestly.';
    case 'suicide': return 'You took yourself out.';
    case 'respawn': return 'Hit respawn and started over.';
    case 'drowning': return 'Went for a swim. Stayed there.';
    case 'dehydration': return 'Forgot to drink.';
    case 'starvation': return 'Forgot to eat.';
    case 'bleeding': return 'Bled out before the bandage.';
    default: return 'Died. The logs kept the rest to themselves.';
  }
}

export function momentLine(m: Season['moments'][number]) {
  const f = m.facts as Record<string, number & string & boolean>;
  switch (m.type) {
    case 'firstConnect': return ['First log-in', 'The season starts here.'];
    case 'firstKill': return ['First kill', `${f.target === 'ai' ? (f.faction ?? 'AI') : 'A player'}, ${f.weapon}${f.headshot ? ', headshot' : ''}.`];
    case 'longestRecovery': return ['Longest blackout', `Out for ${span(f.seconds)} and still got up.`];
    case 'firstRecovery': return ['First comeback', 'Knocked out, then back on your feet.'];
    case 'longestShot': return ['Longest shot', `${Math.round(f.distance)} m with the ${f.weapon}${f.headshot ? ', headshot' : ''}.`];
    case 'death':
    case 'assistedDeath': return ['A death to remember', deathLine(m.facts as Death)];
    case 'longestLife': return ['Longest life', `${span(f.seconds)} without dying.`];
    case 'bestSession': return ['Best session', `${f.kills} kills and ${f.deaths} ${f.deaths === 1 ? 'death' : 'deaths'} in ${span(f.seconds)}.`];
    case 'shortestLife': return ['Shortest life', `${span(f.seconds)}. Blink and you missed it.`];
    case 'firstBuild': return ['First build', 'Base building has begun.'];
    case 'worstDay': return ['Rough day', `${f.deaths} deaths in one day.`];
    case 'streak': return ['Longest streak', `${f.days} days in a row.`];
    default: return [m.type, ''];
  }
}

const regions: [string, RegExp][] = [
  ['Head', /head|brain|neck/i], ['Body', /torso|pelvis|spine|heart|liver|lungs|shoulder/i],
  ['Arms', /arm|hand/i], ['Legs', /leg|foot|knee/i],
];

/** Damage as a share of the hits we could place on the body. */
export function hits(zones: Record<string, number>) {
  const sums = regions.map(([, match]) => Object.entries(zones).reduce((n, [z, v]) => match.test(z) ? n + v : n, 0));
  const all = sums.reduce((a, b) => a + b, 0);
  return all ? regions.map(([name], i) => ({ name, share: Math.round(100 * sums[i] / all) })) : null;
}

/** The hours come in UTC. Show them in whatever time you're on. */
export function localHours(utc: number[]) {
  const shift = Math.round(-new Date().getTimezoneOffset() / 60);
  return utc.map((_, h) => utc[(h - shift + 48) % 24]);
}

export const oclock = (h: number) => (h % 12 || 12) + (h < 12 ? ' am' : ' pm');

export const some = (n: number, one: string, many = one + 's') => n.toLocaleString() + ' ' + (n === 1 ? one : many);

export function sortedCounts(map: Record<string, number>) {
  return Object.entries(map).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
