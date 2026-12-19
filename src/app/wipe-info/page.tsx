"use client";

import { useEffect, useState } from 'react';
import { ArrowUpRight, CalendarDays, PackageOpen, ShieldCheck } from 'lucide-react';
import { DepthScene } from '@/components/motion/DepthScene';
import { DiscordLink } from '@/components/ui/DiscordLink';
import { DISCORD_INVITE_URL, DISCORD_SUPPORT_CHANNEL_URL } from '@/lib/links';
import type { WipeDates } from '@/app/api/wipe-dates/route';

function formatLastWipe(value: string) {
  const date = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
  }).format(date);
}

export default function WipeInfoPage() {
  const [schedule, setSchedule] = useState<WipeDates | null | undefined>(undefined);

  useEffect(() => {
    const request = new AbortController();
    fetch('/api/wipe-dates', { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Wipe schedule unavailable');
        const result: WipeDates = await response.json();
        const valid = result.windowEndsOn && Date.parse(result.windowEndsOn + 'T23:59:59.999Z') >= Date.now();
        setSchedule(valid ? result : { ...result, nextWipeWindow: 'Awaiting announcement', notes: '' });
      })
      .catch(() => {
        if (!request.signal.aborted) setSchedule(null);
      });
    return () => request.abort();
  }, []);

  return (
    <div className="v2-shell calendar-design" data-page-design="wipes">
      <header className="calendar-masthead">
        <div>
          <h1>Wipe schedule.</h1>
          <p>See the next projected reset, check the last wipe, and find out what carries over.</p>
          <DiscordLink href={DISCORD_INVITE_URL} className="v2-text-link">Check Discord announcements <ArrowUpRight size={16} aria-hidden="true" /></DiscordLink>
        </div>
        <DepthScene className="calendar-scene">
          <div className="calendar-sheet">
            <CalendarDays size={24} aria-hidden="true" />
            <h2>Next projected wipe</h2>
            <div role="status">
              <p>{schedule?.nextWipeWindow ?? (schedule === undefined ? 'Loading schedule…' : 'Date unavailable')}</p>
              {schedule?.notes && <small>{schedule.notes}</small>}
            </div>
          </div>
        </DepthScene>
      </header>

      <section aria-label="The wipe cycle" className="calendar-timeline">
        <article>
          <h2>Last recorded wipe</h2>
          <p>{schedule ? formatLastWipe(schedule.lastWipeDate) : 'Date unavailable'}</p>
        </article>
        <article>
          <h2>Typical cycle</h2>
          <p>{schedule ? 'About every ' + schedule.wipeCycleMonths + ' months' : 'Cycle unavailable'}</p>
        </article>
        <article>
          <h2>Official notice</h2>
          <p>One week before the wipe, in Discord announcements.</p>
        </article>
      </section>

      <section className="calendar-reading" aria-label="Preparing for a wipe">
        <article>
          <PackageOpen size={26} aria-hidden="true" />
          <h2>What resets</h2>
          <p>A full wipe clears player bases, vehicles, stashed loot, and character data. Wipe dates can vary by server when major updates or mod changes require an early or delayed reset.</p>
        </article>
        <article>
          <ShieldCheck size={26} aria-hidden="true" />
          <h2>Donation protection</h2>
          <p>If you donated for gear, a base, or a vehicle in the 30 days before a scheduled wipe, open a Discord ticket once the new season starts. Staff can verify the date and restore eligible perks.</p>
          <p>The policy covers permanent store items such as clothing and vehicles. Used consumables may be ineligible.</p>
          <DiscordLink href={DISCORD_SUPPORT_CHANNEL_URL} className="v2-text-link">Get help on Discord <ArrowUpRight size={16} aria-hidden="true" /></DiscordLink>
        </article>
      </section>
    </div>
  );
}
