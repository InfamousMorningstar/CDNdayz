export const systems = ['BBP', 'Expansion', 'Vanilla'] as const;
export type System = (typeof systems)[number];
export const kinds = ['Foundation', 'Floor', 'Wall', 'Door', 'Stairs', 'Fence', 'Gate'] as const;
export type Kind = (typeof kinds)[number];
export const size = 8;
export const levels = 4;
export type Piece = { kind: Kind; x: number; z: number; level: number; turn: number };
export type Plan = { system: System; parts: Piece[] };
export const edge = (kind: Kind) => ['Wall', 'Door', 'Fence', 'Gate'].includes(kind);

// Wooden structures only. BBP costs include frames and T1, with the plank option where applicable.
export const recipes: Record<System, Partial<Record<Kind, Record<string, number>>>> = {
  Vanilla: {
    Fence: { Logs: 2, Planks: 18, Nails: 36 },
    Gate: { Logs: 2, Planks: 18, Nails: 36, 'Metal wire': 1 },
  },
  Expansion: {
    Floor: { '3 m lumber': 4, Planks: 10, Nails: 30 },
    Wall: { '3 m lumber': 2, Planks: 10, Nails: 30 },
    Door: { '3 m lumber': 2, Planks: 10, Nails: 30, 'Code locks': 1 },
    Stairs: { '3 m lumber': 4, Planks: 10, Nails: 45 },
  },
  BBP: {
    Foundation: { Logs: 2, Planks: 8, Nails: 20 },
    Floor: { Planks: 13, Nails: 20 },
    Wall: { Planks: 11, Nails: 20 },
    Door: { Planks: 15, Nails: 30 },
    Stairs: { Planks: 5, Nails: 10 },
  },
};
export const sources = {
  Vanilla: 'https://dayz.wiki.gg/wiki/Fence',
  Expansion: 'https://guided.news/en/guides/dayz-expansion-base-building-guide-2/',
  BBP: 'https://isdeadservers.com/guides/bbp/',
};
export function bill({ parts, system }: Plan) {
  const total: Record<string, number> = {};
  for (const part of parts) {
    for (const [item, qty] of Object.entries(recipes[system][part.kind] ?? {})) {
      total[item] = (total[item] ?? 0) + qty;
    }
  }
  return total;
}

// A shared edge has the same address from either neighbouring square.
export function slot({ x, z, turn, level, kind }: Piece) {
  if (!edge(kind)) return [level, x, z, kind === 'Stairs' ? 'stair' : 'surface'].join(':');
  return [level, x + Number(turn === 1), z + Number(turn === 2), turn % 2].join(':');
}

export function encode(plan: Plan) {
  return '1' + systems.indexOf(plan.system) + plan.parts.map(p => '' + kinds.indexOf(p.kind) + p.x + p.z + p.level + p.turn).join('');
}

export function decode(code: string): Plan | null {
  if (code.length > 5500 || !/^1[0-2](?:[0-6][0-7][0-7][0-3][0-3])*$/.test(code)) return null;
  const system = systems[Number(code[1])];
  const parts: Piece[] = [];
  const used = new Set<string>();
  for (let i = 2; i < code.length; i += 5) {
    const [id, x, z, level, turn] = code.slice(i, i + 5).split('').map(Number);
    const kind = kinds[id];
    const part = { x, z, level, turn, kind };
    if (!recipes[system][kind] || (level && (system === 'Vanilla' || kind === 'Foundation')) || used.has(slot(part))) return null;
    used.add(slot(part));
    parts.push(part);
  }
  return { system, parts };
}

export function starter(system: System): Plan {
  const parts: Piece[] = [];
  for (let x = 3; x <= 4; x++) for (let z = 3; z <= 4; z++) {
    if (system !== 'Vanilla') parts.push({ x, z, level: 0, turn: 0, kind: system === 'BBP' ? 'Foundation' : 'Floor' });
    for (const turn of [x === 3 ? 3 : 1, z === 3 ? 0 : 2]) {
      const entrance = turn === 2 && x === 3;
      const kind = system === 'Vanilla' ? (entrance ? 'Gate' : 'Fence') : (entrance ? 'Door' : 'Wall');
      parts.push({ kind, x, z, turn, level: 0 });
    }
  }
  return { system, parts };
}
