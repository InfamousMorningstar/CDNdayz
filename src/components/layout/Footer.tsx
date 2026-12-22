import Link from 'next/link';
import Image from 'next/image';
import { ArrowUpRight } from 'lucide-react';
import { FooterCredit } from '@/components/layout/FooterCredit';
import { FooterTicTacToe } from '@/components/layout/FooterTicTacToe';
import { DiscordLink } from '@/components/ui/DiscordLink';
import { DISCORD_INVITE_URL } from '@/lib/links';

export function Footer() {
  return (
    <footer aria-label="Site footer" className="v2-footer">
      <div className="v2-shell">
        <div className="v2-footer-main">
          <div>
            <Link href="/" className="v2-brand">
              <Image src="/Logo/Logo.png" alt="" width={33} height={33} /> CDN DayZ
            </Link>
            <p>Community-run DayZ servers.</p>
          </div>
          <div>
            <h2>Play</h2>
            <Link href="/servers">Servers</Link>
            <Link href="/new-player">Getting started</Link>
            <Link href="/wipe-info">Wipe schedule</Link>
            <Link href="/planner">Base planner</Link>
            <Link href="/fivem">FiveM</Link>
          </div>
          <div>
            <h2>Community</h2>
            <Link href="/events">Events</Link>
            <Link href="/rules">Rules and FAQ</Link>
            <Link href="/profile">Your season</Link>
            <DiscordLink href={DISCORD_INVITE_URL}>Discord <ArrowUpRight size={13} aria-hidden="true" /></DiscordLink>
          </div>
          <div>
            <h2>Help</h2>
            <Link href="/dayz-error-codes">Error help</Link>
            <Link href="/legal/privacy">Privacy</Link>
            <Link href="/legal/terms">Terms</Link>
          </div>
        </div>
        <div className="v2-footer-legal">
          <p>© 2026–2027 CDN Network. DayZ® and the Bohemia Interactive® names and logos are trademarks of their respective owners. CDN DayZ is an independent community.</p>
          <details className="v2-footer-game">
            <summary>Tic-tac-toe</summary>
            <FooterTicTacToe />
          </details>
          <FooterCredit />
        </div>
      </div>
    </footer>
  );
}
