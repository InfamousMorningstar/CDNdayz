'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, CalendarDays, Compass, ExternalLink, MapPin } from 'lucide-react';
import { OperationsCard } from '@/components/events/OperationsCard';
import { DepthScene } from '@/components/motion/DepthScene';
import { DiscordLink } from '@/components/ui/DiscordLink';
import type { Event } from '@/data/mock';
import { getComputedEventStatus } from '@/lib/event-status';
import { DISCORD_INVITE_URL } from '@/lib/links';

export function EventsPageClient({ events }: { events: Event[] }) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    tick();
    // Only needed to move events between upcoming/active/completed; the
    // per-second countdown ticks inside OperationsCard.
    const intervalId = window.setInterval(tick, 30_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const datedEvents = events.map((event) => ({
    ...event,
    computedStatus: nowMs === null ? event.status : getComputedEventStatus(event, nowMs),
  }));
  const currentEvents = datedEvents.filter((event) => event.startsAtUtc && Number.isFinite(Date.parse(event.startsAtUtc)) && event.computedStatus !== 'completed').sort((a, b) => Date.parse(a.startsAtUtc!) - Date.parse(b.startsAtUtc!));
  const featured = currentEvents.find((event) => event.computedStatus === 'active') ?? currentEvents[0];
  const laterEvents = currentEvents.filter((event) => event.id !== featured?.id);
  const pastEvents = datedEvents.filter((event) => event.computedStatus === 'completed');

  return (
    <div className="event-page" data-page-design="events">
      <header className="event-hero">
        <div className="v2-shell event-hero-inner">
          <div className="event-hero-copy">
            <p className="event-hero-label">CDN community events</p>
            <h1>Mission<br />briefings.</h1>
            <p>Find the next DayZ operation, read the briefing, and catch up on past deployments.</p>
            <nav className="event-hero-actions" aria-label="Event sections">
              <a href="#upcoming-operations" className="event-action">See upcoming operations <ArrowDown size={15} aria-hidden="true" /></a>
              {pastEvents.length > 0 && <a href="#event-archive">Browse archive</a>}
            </nav>
          </div>
          <DepthScene className="event-field-scene" aria-hidden="true">
            <div className="event-field-packet">
              <div className="event-field-underlay" />
              <div className="event-field-sheet">
                <div className="event-field-grid">
                  <Compass className="event-field-compass" strokeWidth={1.1} />
                  <i /><i /><i />
                </div>
                <div className="event-field-caption">
                  <span>{featured?.map ?? 'CDN'}</span>
                  <span>{featured?.computedStatus === 'active' ? 'In progress' : featured ? 'Next operation' : 'In planning'}</span>
                </div>
              </div>
            </div>
          </DepthScene>
        </div>
      </header>

      <div className="v2-shell event-itinerary">
        <section id="upcoming-operations" aria-labelledby="upcoming-operations-heading">
          <div className="event-section-title">
            <CalendarDays size={21} aria-hidden="true" />
            <h2 id="upcoming-operations-heading">{featured?.computedStatus === 'active' ? 'Current operations' : 'Upcoming operations'}</h2>
          </div>
          {featured ? (
            <OperationsCard activeEvent={featured} status={featured.computedStatus} />
          ) : (
            <div className="event-standby">
              <h3>The next operation is in planning</h3>
              <p>The mission brief, target zone, and deployment window will be posted here when they’re ready.</p>
              <DiscordLink href={DISCORD_INVITE_URL}>Get alerts on Discord <ExternalLink size={15} aria-hidden="true" /></DiscordLink>
            </div>
          )}
          {laterEvents.length > 0 && (
            <ol className="event-timeline">
              {laterEvents.map((event) => (
                <li key={event.id}>
                  <time dateTime={event.startsAtUtc}>{event.date === 'TBD' || event.date === 'TBA' ? 'Date to be announced' : event.date}</time>
                  <div><h3>{event.title}</h3><p>{event.description}</p></div>
                  <span><MapPin size={14} aria-hidden="true" />{event.map ?? 'Region pending'}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        {pastEvents.length > 0 && (
          <section id="event-archive" aria-labelledby="event-archive-heading">
            <div className="event-section-title">
              <h2 id="event-archive-heading">Event archive</h2>
              <span>{pastEvents.length} completed</span>
            </div>
            <ol className="event-timeline">
              {pastEvents.map((event) => (
                <li key={event.id}>
                  <time dateTime={event.startsAtUtc}>{event.date}</time>
                  <div><h3>{event.title}</h3><p>{event.description}</p></div>
                  <span><MapPin size={14} aria-hidden="true" />{event.map ?? 'Unknown region'}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}
