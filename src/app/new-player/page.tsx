import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowDown, ArrowLeft, ArrowRight, Backpack, Flag, Map, ShoppingBag } from 'lucide-react';
import { DepthScene } from '@/components/motion/DepthScene';
import './onboarding.css';

export const metadata: Metadata = {
  title: 'Survival Guide', alternates: { canonical: '/new-player' },
  description: 'Learn the basics of survival, trading, and base building on CDN DayZ PvE servers.',
};

const stages = [
  { href: '#getting-started', label: 'Survive your first spawn', icon: Backpack },
  { href: '#economy', label: 'Trade for supplies', icon: ShoppingBag },
  { href: '#base-building', label: 'Establish a base', icon: Flag },
];

export default function NewPlayerPage() {
  return (
    <div className="onboarding-page" data-page-design="onboarding">
      <div className="v2-shell">
        <header className="onboarding-hero">
          <div className="onboarding-intro">
            <h1>New player<br />{' '}guide</h1>
            <p>Get through your first hours on CDN DayZ, find a trader, and build your first base.</p>
            <a className="onboarding-start" href="#connect">How to join <ArrowDown size={17} aria-hidden="true" /></a>
          </div>
          <DepthScene className="onboarding-photo" aria-hidden="true">
            <div className="onboarding-photo-frame">
              <Image src="/Images/sakhal-guide-v2.webp" alt="" fill preload sizes="(max-width: 700px) 100vw, 60vw" />
            </div>
          </DepthScene>
        </header>

        <section id="connect" className="onboarding-connect" aria-labelledby="connect-title">
          <div>
            <h2 id="connect-title">Join a CDN server</h2>
            <p>Pick a server and press Copy. On your gaming PC, open the DayZ Launcher, choose Direct Connect and paste the address. Let the launcher set up any required DLC and mods before joining.</p>
          </div>
          <Link href="/servers" className="onboarding-action">Browse servers <ArrowRight size={17} aria-hidden="true" /></Link>
        </section>

        <div className="onboarding-journey">
          <nav className="onboarding-stage-index" aria-label="Survival milestones">
            <ol>
              {stages.map(({ href, label, icon: Icon }) => (
                <li key={href}><a href={href}><Icon size={17} aria-hidden="true" /> {label}</a></li>
              ))}
            </ol>
          </nav>

          <div className="onboarding-stages">
            <section id="getting-started" className="onboarding-stage">
              <span className="onboarding-stage-number" aria-hidden="true">1</span>
              <div>
                <h2>Survive your first spawn</h2>
                <p>Check your inventory as soon as you spawn to see your starting gear. Find a weapon and enough food and water to keep going. Military zones offer better loot with a higher risk from AI or rogue elements, even on PvE servers where they are enabled.</p>
                <aside className="onboarding-tip">
                  <Map size={21} aria-hidden="true" />
                  <div><h3>Find a safe zone</h3><p>Press <kbd>M</kbd> to open the map. Green circles mark safe zones, where players can neither deal nor take damage.</p></div>
                </aside>
              </div>
            </section>

            <section id="economy" className="onboarding-stage">
              <span className="onboarding-stage-number" aria-hidden="true">2</span>
              <div>
                <h2>Trade for supplies</h2>
                <div className="onboarding-economy">
                  <div>
                    <h3>Earning Rubles</h3>
                    <ul>
                      <li>Sell pelts and meat to the Hunter Trader.</li>
                      <li>Complete high-tier loot runs.</li>
                      <li>Participate in server events.</li>
                    </ul>
                  </div>
                  <div>
                    <h3>Spending Rubles</h3>
                    <ul>
                      <li>Buy vehicles from the Mechanic.</li>
                      <li>Purchase building supplies.</li>
                      <li>Acquire high-grade weaponry.</li>
                    </ul>
                  </div>
                </div>
              </div>
            </section>

            <section id="base-building" className="onboarding-stage">
              <span className="onboarding-stage-number" aria-hidden="true">3</span>
              <div>
                <h2>Establish a base</h2>
                <p>Once you have resources, build a territory flag. This protects your area from despawning and other survivors building nearby. Press <kbd>B</kbd> by default to open the custom building menu and access advanced structures.</p>
                <Link href="/rules/building" className="onboarding-text-link">Check construction rules <ArrowRight size={17} aria-hidden="true" /></Link>
              </div>
            </section>
          </div>
        </div>
        <Link href="/" className="onboarding-home onboarding-text-link"><ArrowLeft size={17} aria-hidden="true" /> Back to home</Link>
      </div>
    </div>
  );
}
