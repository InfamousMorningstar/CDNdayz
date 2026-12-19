"use client";

import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';

type NewsItem = {
  id: string | number;
  message: string;
  date?: string;
  publishedAt?: string;
};

export function NewsTicker() {
  const [news, setNews] = useState<NewsItem[] | null>(null);
  const [index, setIndex] = useState(0);
  const current = news?.[index];
  const published = current?.publishedAt ? new Date(current.publishedAt) : null;
  const date = published && !Number.isNaN(published.getTime())
    ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(published)
    : current?.date;

  usePolling(async () => {
    try {
      const response = await fetch('/api/news-ticker');
      if (!response.ok) throw new Error('Announcements unavailable');
      const feed: NewsItem[] = await response.json();
      const items = feed.filter(item => !/^(test\s*)+$/i.test(item.message.trim()));
      setNews(items);
      setIndex((previous) => Math.min(previous, Math.max(0, items.length - 1)));
    } catch {
      setNews((previous) => previous ?? []);
    }
  }, 60_000);

  return (
    <div className="v2-news-panel">
      <h3>CDN announcements</h3>
      <div aria-live="polite">
        {current ? (
          <>
            {date && <p className="v2-news-date">{date}</p>}
            <p>{current.message}</p>
          </>
        ) : <p>{news ? 'No announcements available.' : 'Loading announcements…'}</p>}
      </div>
      {news && news.length > 1 && (
        <div className="v2-news-controls">
          <button type="button" className="v2-icon-button" aria-label="Previous announcement" onClick={() => setIndex((index + news.length - 1) % news.length)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <span>{index + 1} / {news.length}</span>
          <button type="button" className="v2-icon-button" aria-label="Next announcement" onClick={() => setIndex((index + 1) % news.length)}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
