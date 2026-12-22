import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, BookOpen, CalendarDays, Compass, Map, Puzzle, Wrench } from 'lucide-react';
import { Hero } from '@/components/sections/Hero';
import { TerrainShowcase } from '@/components/sections/TerrainShowcase';
import { ServerList } from '@/components/server/ServerList';
import { NewsTicker } from '@/components/news/NewsTicker';
import { OfficialDayZNewsClient } from '@/components/news/OfficialDayZNewsClient';
import { DiscordLink } from '@/components/ui/DiscordLink';
import { DISCORD_INVITE_URL } from '@/lib/links';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

const resources = [
  { title: 'New player guide', text: 'Get set up, make your first trade, and find a place to build.', href: '/new-player', icon: Compass },
  { title: 'Maps', text: 'Open interactive maps and follow quest guides.', href: '/maps', icon: Map },
  { title: 'Server mods', text: 'Find launcher-verified mods and building systems.', href: '/features', icon: Puzzle },
  { title: 'Wipe schedule', text: 'See the next wipe window and what happens to your gear.', href: '/wipe-info', icon: CalendarDays },
  { title: 'Rules and FAQ', text: 'Check the rules for PvE, PvP, and building.', href: '/rules', icon: BookOpen },
  { title: 'Connection help', text: 'Look up DayZ error codes and find a fix.', href: '/dayz-error-codes', icon: Wrench },
];

export default function Home() {
  return (
    <div className="v2-home" data-page-design="home">
      <Hero />
      <section className="v2-shell v2-section" aria-labelledby="home-servers-title">
        <div className="v2-section-heading">
          <div>
            <h2 id="home-servers-title">Find your server.</h2>
            <p>Check who’s online and copy an address to join.</p>
          </div>
          <Link href="/servers" className="v2-button v2-button-secondary">View all servers <ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
        <ServerList preview />
      </section>

      <section className="v2-shell home-season" aria-labelledby="home-season-title">
        <Image src="/Images/season-v2.webp" alt="" fill loading="eager" sizes="(max-width: 1240px) 100vw, 1180px" />
        <div>
          <h2 id="home-season-title">Your season, mapped. <small>Beta</small></h2>
          <p>Every day you play raises a hill. Every death leaves a mark. Sign in with Steam and walk back through it.</p>
          <Link href="/profile" className="v2-button">See your season <ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
      </section>

      <TerrainShowcase />

      <section className="v2-resource-band v2-section" aria-labelledby="home-resources-title">
        <div className="v2-shell">
          <div className="v2-section-heading">
            <div>
              <h2 id="home-resources-title">Get ready to play.</h2>
              <p>Everything you need before your next spawn.</p>
            </div>
          </div>
          <div className="v2-resource-grid">
            {resources.map(({ title, text, href, icon: Icon }) => (
              <Link key={href} href={href} className="v2-resource-tile">
                <Icon size={23} strokeWidth={1.8} aria-hidden="true" />
                <div><h3>{title}</h3><p>{text}</p></div>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="v2-shell v2-section v2-community" aria-labelledby="home-community-title">
        <div className="v2-section-heading">
          <div>
            <h2 id="home-community-title">Around the community.</h2>
            <p>Announcements, events, and official DayZ news.</p>
          </div>
          <Link href="/events" className="v2-button v2-button-secondary">Community events <ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
        <div className="v2-community-grid">
          <NewsTicker />
          <div className="v2-news-panel">
            <h3>Official DayZ news</h3>
            <OfficialDayZNewsClient />
          </div>
        </div>
        <DiscordLink href={DISCORD_INVITE_URL} className="v2-text-link">Join the conversation on Discord <ArrowUpRight size={16} aria-hidden="true" /></DiscordLink>
      </section>
    </div>
  );
}
