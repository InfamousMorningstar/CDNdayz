'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronDown, ExternalLink, MapPin } from 'lucide-react';
import { DiscordLink } from '@/components/ui/DiscordLink';
import type { Event } from '@/data/mock';
import { DISCORD_INVITE_URL } from '@/lib/links';

const SCHEDULE_ZONES = [
  ['UTC', 'UTC'],
  ['Eastern', 'America/New_York'],
  ['Central', 'America/Chicago'],
  ['Mountain', 'America/Denver'],
  ['Pacific', 'America/Los_Angeles'],
];

const DESERT_CROWN_NOTES = [
  ['Primary objectives', ['Locate HVT Alpha', 'Confirm target identity', 'Eliminate hostile command element']],
  ['Secondary objectives', ['Recover classified assets', 'Secure operational documents', 'Prevent target extraction']],
  ['Known information', ['Regional command traffic has shifted across central Takistan.', 'Field reports indicate decoy movements near abandoned compounds.', 'Hostile leadership is mobile and aware of pursuit.']],
  ['Open questions', ['Exact target location', 'Escort strength and support elements', 'Preferred extraction route']],
  ['Operator notes', ['Mission parameters remain fluid.', 'The target zone will be revealed at H-Hour.', 'Radio discipline is mandatory.', 'No external intelligence support authorized.']],
] as const;

const GENERAL_NOTES = [
  ['Primary objectives', ['Locate the target zone', 'Confirm the mission package', 'Complete primary tasking']],
  ['Secondary objectives', ['Secure available intelligence', 'Maintain operational security', 'Extract with recovered assets']],
  ['Known information', ['The target area remains under observation. Further reporting is pending field confirmation.']],
  ['Open questions', ['Final area of operations', 'Opposition strength', 'Extraction timeline']],
  ['Operator notes', ['Watch for updated insertion details and maintain comms discipline until release.']],
] as const;

// Ticks on its own so only the four digits re-render every second, not the
// whole events page.
function Countdown({ startMs }: { startMs: number }) {
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);
  if (nowMs === null) return null;
  return (
    <div className="event-countdown" aria-label="Countdown to deployment">
      {formatCountdown(startMs - nowMs).map(([label, value]) => (
        <div key={label}><strong>{String(value).padStart(2, '0')}</strong><span>{label}</span></div>
      ))}
    </div>
  );
}

function formatCountdown(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return [
    ['Days', Math.floor(seconds / 86400)],
    ['Hours', Math.floor(seconds / 3600) % 24],
    ['Mins', Math.floor(seconds / 60) % 60],
    ['Secs', seconds % 60],
  ] as const;
}

export function OperationsCard({ activeEvent: event, status }: {
  activeEvent: Event;
  status: Event['status'];
}) {
  const startMs = event.startsAtUtc ? Date.parse(event.startsAtUtc) : NaN;
  const timeKnown = Number.isFinite(startMs);
  const isLive = status === 'active';
  const isDesertCrown = event.id === 'takistan-desert-crown';
  const notes = isDesertCrown ? DESERT_CROWN_NOTES : GENERAL_NOTES;
  const date = timeKnown ? new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(startMs) : null;
  const hasDuration = event.duration && !['TBA', 'TBD'].includes(event.duration);
  const summary = isDesertCrown
    ? 'High Command has gone rogue in Takistan. One or more admin targets have deployed into the area. Operators must track, identify, and eliminate them before they escape the region.'
    : event.description;

  return (
    <article className="event-operation">
      <div className="event-operation-main">
        <div className="event-operation-meta">
          <span className="event-status" data-active={isLive}>{isLive ? 'Operation active' : timeKnown ? 'Scheduled' : 'Date pending'}</span>
          <span><MapPin size={14} aria-hidden="true" />{event.map ?? 'Region pending'}</span>
          <span>{event.type}</span>
        </div>
        <h3>{event.title}</h3>
        <p className="event-operation-summary">{summary}</p>
        <div className="event-operation-links">
          <DiscordLink href={DISCORD_INVITE_URL}>Get event alerts <ExternalLink size={15} aria-hidden="true" /></DiscordLink>
          <Link href="/servers">Check live servers <ArrowRight size={15} aria-hidden="true" /></Link>
        </div>
      </div>
      <aside className="event-operation-dates" aria-label="Deployment window">
        <p className="event-date-label">Deployment window</p>
        <p className="event-date-heading">{isLive ? 'In progress' : date ?? 'To be announced'}</p>
        {timeKnown && !isLive && <Countdown startMs={startMs} />}
        {timeKnown ? (
          <details className="event-time-zones">
            <summary>View start times <ChevronDown size={15} aria-hidden="true" /></summary>
            <dl>
              {SCHEDULE_ZONES.map(([label, timeZone]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(startMs)}</dd>
                </div>
              ))}
            </dl>
          </details>
        ) : (
          <p className="event-date-note">The start time and target zone will be announced before deployment.</p>
        )}
        {hasDuration && <p className="event-date-note">Duration: {event.duration}</p>}
      </aside>

      <details className="event-brief">
        <summary>Full mission briefing <ChevronDown size={19} aria-hidden="true" /></summary>
        <div className="event-brief-sections">
          {notes.map(([heading, items]) => (
            <section key={heading}>
              <h4>{heading}</h4>
              <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
            </section>
          ))}
          {isDesertCrown && (
            <section>
              <h4>Target profile</h4>
              <p>HVT Alpha is hostile and at large. Threat level is high. The last sighting is classified.</p>
            </section>
          )}
          {event.rewards && <section><h4>Rewards</h4><p>{event.rewards}</p></section>}
        </div>
      </details>
    </article>
  );
}
