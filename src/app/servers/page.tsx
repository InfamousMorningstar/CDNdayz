import './intelligence.css';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowDown, ArrowRight, Radio } from 'lucide-react';
import { ServerWorkspace } from '@/components/server/ServerWorkspace';
import { DepthScene } from '@/components/motion/DepthScene';
import { servers } from '@/lib/servers';

export const metadata: Metadata = {
  title: 'Servers', alternates: { canonical: '/servers' },
  description: 'Browse CDN DayZ servers, find your favorites, and copy a direct-connect address.',
};

export default function ServersPage() {
  return (
    <div className="v2-shell v2-server-page directory-design" data-page-design="servers">
      <header className="directory-masthead">
        <div className="directory-copy">
          <h1>Find your server.</h1>
          <p>Filter by play style, map and climate. See who’s online and join through DZSA or DayZ Launcher.</p>
          <div>
            <a href="#server-directory" className="v2-button v2-button-primary">Find a match <ArrowDown size={16} aria-hidden="true" /></a>
            <Link href="/new-player" className="v2-text-link">New player guide <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        </div>
        <DepthScene className="directory-scene">
          <div className="directory-frame">
            <Image src="/Images/namalsk-v2.webp" alt="" fill sizes="(max-width: 740px) 90vw, 575px" preload />
          </div>
          <div className="directory-plaque">
            <span><Radio size={16} aria-hidden="true" /> CDN Network</span>
            <strong>{servers.length} servers</strong>
          </div>
        </DepthScene>
      </header>
      <div id="server-directory">
        <ServerWorkspace />
      </div>
      <aside className="v2-server-note">
        <strong>Playing Hardcore?</strong>
        <span>Check the rules for territory PvP, raiding, and donation items.</span>
        <Link href="/rules" className="v2-text-link">Read the rules <ArrowRight size={16} aria-hidden="true" /></Link>
      </aside>
    </div>
  );
}
