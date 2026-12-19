import type { MetadataRoute } from 'next';

const BASE = 'https://www.cdndayz.com';

// Public pages only. Alias routes (/faq, /map, /status, /wipes) redirect and
// /admin is excluded.
const routes: Array<[path: string, changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'], priority: number]> = [
  ['/', 'daily', 1],
  ['/servers', 'hourly', 0.9],
  ['/wipe-info', 'weekly', 0.8],
  ['/maps', 'monthly', 0.8],
  ['/new-player', 'monthly', 0.7],
  ['/rules', 'monthly', 0.7],
  ['/rules/building', 'monthly', 0.6],
  ['/features', 'weekly', 0.6],
  ['/terje-wiki', 'monthly', 0.6],
  ['/planner', 'monthly', 0.6],
  ['/events', 'weekly', 0.5],
  ['/pvp-scoreboard', 'hourly', 0.5],
  ['/dayz-error-codes', 'monthly', 0.5],
  ['/store', 'monthly', 0.4],
  ['/legal/privacy', 'yearly', 0.1],
  ['/legal/terms', 'yearly', 0.1],
];

export default function sitemap(): MetadataRoute.Sitemap {
  return routes.map(([path, changeFrequency, priority]) => ({
    url: `${BASE}${path}`,
    changeFrequency,
    priority,
  }));
}
