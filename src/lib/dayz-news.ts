import type { DayZNewsItem } from '@/types/news';

const STEAM_APP_ID = '221100';

export async function getOfficialDayZNews(): Promise<DayZNewsItem[]> {
  try {
    const url = `https://api.steampowered.com/ISteamNews/GetNewsForApp/v0002/?appid=${STEAM_APP_ID}&count=5&maxlength=300&format=json`;
    const res = await fetch(url, { next: { revalidate: 1800 }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`Failed to fetch news: ${res.status} ${res.statusText}`);

    const data = await res.json();
    const items: { gid: string; title: string; url: string; date: number }[] = data?.appnews?.newsitems ?? [];
    return items.filter(item => {
      try {
        return typeof item?.url === 'string' && new URL(item.url).protocol === 'https:';
      } catch {
        return false;
      }
    }).slice(0, 3).map(item => ({
      id: item.gid,
      title: item.title,
      url: item.url,
      publishedAt: new Date(item.date * 1000).toISOString(),
    }));
  } catch (error) {
    console.error('Error loading official news:', error);
    return [];
  }
}
