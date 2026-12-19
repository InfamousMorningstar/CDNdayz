import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { HeroLandscape } from '@/components/sections/HeroLandscape';
import { DiscordLink } from '@/components/ui/DiscordLink';
import { DISCORD_INVITE_URL } from '@/lib/links';

export function Hero() {
  return (
    <section className="v2-hero-wrap" aria-labelledby="home-title">
      <div className="v2-hero">
        <HeroLandscape />
        <div className="v2-hero-copy">
          <p className="v2-hero-kicker">A DayZ community</p>
          <h1 id="home-title">Survive<br />together.</h1>
          <p className="v2-hero-description">Explore modded worlds, find your server, and meet the people you’ll survive with.</p>
          <div className="v2-hero-actions">
            <Link href="/servers" className="v2-button v2-button-primary">Browse servers <ArrowRight size={18} aria-hidden="true" /></Link>
            <DiscordLink href={DISCORD_INVITE_URL} className="v2-button v2-button-glass">Join Discord <ArrowUpRight size={17} aria-hidden="true" /></DiscordLink>
          </div>
        </div>
      </div>
    </section>
  );
}
