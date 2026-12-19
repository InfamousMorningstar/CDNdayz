import type { Metadata } from 'next';
import Image from 'next/image';
import { ArrowDown, Hammer, PanelsTopLeft, Shield } from 'lucide-react';
import { DepthScene } from '@/components/motion/DepthScene';
import { ServerModsOverview } from '@/components/server/ServerModsOverview';
import { getBuildingServerNames } from '@/lib/servers';
import './catalog.css';

export const metadata: Metadata = {
  title: 'Features & Mods', alternates: { canonical: '/features' },
  description: 'Building systems and live launcher-verified mod details for every CDN DayZ server.',
};

const buildingSystems = [
  {
    id: 'expansion',
    name: 'Expansion Building',
    description: 'Modular base parts with snapping and territory management.',
    icon: PanelsTopLeft,
  },
  {
    id: 'bbp',
    name: 'Base Building Plus',
    description: 'Wood, metal, and concrete construction tiers with extra doors, windows, and decorative parts.',
    icon: Hammer,
  },
  {
    id: 'vanilla',
    name: 'Standard DayZ building',
    description: 'Default base building. These servers run without Expansion Building or Base Building Plus.',
    icon: Shield,
  },
] as const;

export default function FeaturesPage() {
  return (
    <div className="mod-catalog" data-page-design="mods">
      <div className="v2-shell">
        <header className="mod-catalog-hero">
          <div>
            <h1>Server mods</h1>
            <p>Check which building system your server uses and browse its mod list from the DayZSA Launcher.</p>
            <a className="mod-catalog-jump" href="#mod-inventory">
              Browse mod inventory <ArrowDown size={17} aria-hidden="true" />
            </a>
          </div>
          <DepthScene className="mod-catalog-scene">
            <div className="mod-catalog-photo">
              <Image src="/Images/3.jpg" alt="Survivors assembling a wooden base in a forest" fill sizes="(max-width: 700px) 100vw, 510px" />
            </div>
          </DepthScene>
        </header>

        <section className="mod-catalog-systems" aria-labelledby="build-system-heading">
          <h2 id="build-system-heading">Building systems</h2>
          <div className="mod-system-list">
            {buildingSystems.map(({ id, icon: Icon, name, description }) => (
              <article key={id} className="mod-system">
                <div className="mod-system-summary">
                  <span className="mod-system-icon"><Icon size={22} strokeWidth={1.75} aria-hidden="true" /></span>
                  <div>
                    <h3>{name}</h3>
                    <p>{description}</p>
                  </div>
                </div>
                <div className="mod-system-servers">
                  <p>Active servers</p>
                  <ul>
                    {getBuildingServerNames(id).map((server) => <li key={server}>{server}</li>)}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </section>

        <ServerModsOverview />
      </div>
    </div>
  );
}
