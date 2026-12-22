import { FileCheck } from 'lucide-react';
import { Info } from 'lucide-react';
import { DISCORD_INVITE_URL } from '@/lib/links';
import { DiscordLink } from '@/components/ui/DiscordLink';

export const metadata = {
  title: 'Terms of Service', alternates: { canonical: '/legal/terms' },
  description: 'Terms of service and legal information for the CDN DayZ community website.',
};

export default function TermsPage() {
  return (
    <div className="v2-shell legal-design legal-terms" data-page-design="terms">
      <header className="legal-heading">
        <FileCheck size={29} strokeWidth={1.5} aria-hidden="true" />
        <div><h1>Terms of service</h1><p>The terms for using the CDN DayZ community website and its linked services.</p></div>
      </header>
      <div className="legal-layout">
        <nav aria-label="On this page" className="legal-index">
          <p>On this page</p>
          <a href="#ownership">Project and ownership</a>
            <a href="#liability">Liability disclaimer</a>
            <a href="#services">Third-party services</a>
            <a href="#contact">Contact</a>
        </nav>
        <article className="legal-paper">
          <div className="prose dark:prose-invert max-w-none">
              
              <section id="ownership">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Info className="text-red-500" />
                  1. Project Nature & Ownership
                </h2>
                <p className="text-gray-600 dark:text-neutral-300 leading-relaxed">
                  The <strong>CDN DayZ Portal</strong> is an independent, community-driven project designed and maintained for the CDN DayZ community.
                </p>
                <ul className="list-disc pl-6 space-y-2 text-gray-700 dark:text-neutral-400 mt-4">
                  <li>
                    <strong>Design & Code:</strong> The underlying code, design architecture, and frontend implementation are maintained for CDN DayZ operations and community use.
                  </li>
                  <li>
                    <strong>Server Content:</strong> All game-related data, server rules, lore, and community guidelines are provided and owned by the <strong>CDN DayZ Administration</strong>.
                  </li>
                  <li>
                    <strong>Authorization:</strong> This project has been authorized by the CDN DayZ server owner for public use by the community.
                  </li>
                </ul>
              </section>

              <div className="h-px bg-white/5 my-8" />

              <section id="liability">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">2. Liability Disclaimer</h2>
                <p className="text-gray-600 dark:text-neutral-300 leading-relaxed mt-4">
                  This website is provided &quot;as is&quot; without any warranties. The CDN web team is not responsible for:
                </p>
                <ul className="list-disc pl-6 space-y-2 text-gray-700 dark:text-neutral-400 mt-4">
                  <li>Temporary downtimes or interruptions in server status reporting.</li>
                  <li>Any inaccuracies in the data fetched from third-party APIs (Steam, Discord, Gamedig).</li>
                  <li>In-game issues, bans, or disputes, which should be directed to the CDN DayZ moderation team via Discord.</li>
                </ul>
              </section>

              <div className="h-px bg-white/5 my-8" />

              <section id="services">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">3. Third-Party Services</h2>
                <p className="text-gray-600 dark:text-neutral-300 leading-relaxed mt-4">
                  This website integrates with external services to provide functionality:
                </p>
                <ul className="list-disc pl-6 space-y-2 text-gray-700 dark:text-neutral-400 mt-4">
                  <li><strong>Steam API:</strong> Used to fetch official game news and updates.</li>
                  <li><strong>Steam sign-in:</strong> Optional, and only used to show you your own season. CDN DayZ is not affiliated with Valve.</li>
                  <li><strong>Season replays:</strong> Built from game server logs, so they can miss things. They are for fun and don&apos;t affect bans, support or in-game items.</li>
                  <li><strong>Gamedig:</strong> Used to query live server status and player counts.</li>
                  <li><strong>Discord:</strong> Used for community communication and support tickets.</li>
                </ul>
                <p className="text-gray-700 dark:text-neutral-400 mt-4">
                  Usage of these services is subject to their respective Terms of Service.
                </p>
              </section>

              <div className="h-px bg-white/5 my-8" />

              <section id="contact">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">4. Contact</h2>
                <div className="bg-gray-50 dark:bg-neutral-950/50 p-6 rounded-lg border border-gray-200 dark:border-neutral-800 mt-4">
                  <p className="text-gray-600 dark:text-neutral-300 mb-4">
                    <strong>For Website Issues:</strong> If you encounter bugs or technical errors on this site, please contact <a href="https://portfolio.ahmxd.net" target="_blank" rel="noopener noreferrer" className="text-red-700 hover:text-red-900 dark:text-red-400 dark:hover:text-red-300 underline">Morningstar.0</a>.
                  </p>
                  <p className="text-gray-600 dark:text-neutral-300">
                    <strong>For Server Issues:</strong> If you have issues with in-game griefing, bans, or donations, please open a ticket in the official <DiscordLink href={DISCORD_INVITE_URL} className="text-red-700 hover:text-red-900 dark:text-red-400 dark:hover:text-red-300 underline">CDN Discord</DiscordLink>.
                  </p>
                </div>
              </section>

            </div>
        </article>
      </div>
    </div>
  );
}
