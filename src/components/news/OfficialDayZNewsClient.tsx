"use client";

import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { DayZNewsItem } from '@/types/news';

const newsDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export function OfficialDayZNewsClient() {
  const [news, setNews] = useState<DayZNewsItem[] | null>(null);

  useEffect(() => {
    const request = new AbortController();
    fetch('/api/news', { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Official news unavailable');
        const articles: DayZNewsItem[] = await response.json();
        setNews(articles.slice(0, 3));
      })
      .catch(() => {
        if (!request.signal.aborted) setNews([]);
      });
    return () => request.abort();
  }, []);

  return (
    <div>
      {!news && <p role="status">Loading official news…</p>}
      {news?.length === 0 && <p>Official news is currently unavailable.</p>}
      {!!news?.length && (
        <ul className="v2-news-links">
          {news.map((item) => {
            const date = new Date(item.publishedAt);
            return (
              <li key={item.id}>
                <a href={item.url} target="_blank" rel="noopener noreferrer">
                  <span>
                    {!Number.isNaN(date.getTime()) && <time dateTime={item.publishedAt}>{newsDate.format(date)}</time>}
                    <span>{item.title}</span>
                  </span>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              </li>
            );
          })}
        </ul>
      )}
      <a href="https://dayz.com/news" className="v2-text-link" target="_blank" rel="noopener noreferrer">All official updates <ArrowUpRight size={15} aria-hidden="true" /></a>
    </div>
  );
}
