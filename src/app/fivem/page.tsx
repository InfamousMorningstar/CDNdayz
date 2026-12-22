import type { Metadata } from 'next';
import { ArrowUpRight } from 'lucide-react';
import { DiscordLink } from '@/components/ui/DiscordLink';
import { DISCORD_INVITE_URL } from '@/lib/links';
import { Street } from './Street';
import './fivem.css';

export const metadata: Metadata = {
  title: 'FiveM, coming soon',
  description: 'CDN is building a GTA V server on FiveM. Join the Discord for updates.',
  alternates: { canonical: '/fivem' },
};

export default function FiveMPage() {
  return (
    <div className="five-story">
      <section className="five-scene" aria-labelledby="five-title">
        <div className="five-copy">
          <h1 id="five-title" className="sr-only">FiveM. Coming Soon</h1>
          <p>CDN is building a GTA V server.</p>
          <DiscordLink href={DISCORD_INVITE_URL} className="five-invite">
            Join the Discord <ArrowUpRight size={20} aria-hidden="true" />
          </DiscordLink>
        </div>
        <Street />
        <small>Not affiliated with Rockstar Games, Take-Two or Cfx.re.</small>
      </section>
    </div>
  );
}
