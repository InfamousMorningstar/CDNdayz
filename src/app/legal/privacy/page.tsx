import { Fingerprint } from 'lucide-react';
import { DISCORD_INVITE_URL } from '@/lib/links';
import { DiscordLink } from '@/components/ui/DiscordLink';

export const metadata = {
  title: 'Privacy Policy', alternates: { canonical: '/legal/privacy' },
  description: 'Privacy policy for the CDN DayZ community website.',
};

export default function PrivacyPage() {
  return (
    <div className="v2-shell legal-design legal-privacy" data-page-design="privacy">
      <header className="legal-heading">
        <Fingerprint size={29} strokeWidth={1.5} aria-hidden="true" />
        <div><h1>Privacy policy</h1><p>How CDN DayZ handles your information and which preferences your browser keeps.</p></div>
      </header>
      <div className="legal-layout">
        <nav aria-label="On this page" className="legal-index">
          <p>On this page</p>
          <a href="#collection">Data collection</a>
            <a href="#storage">Cookies and local storage</a>
            <a href="#third-party">Third-party links</a>
            <a href="#children">Children’s privacy</a>
            <a href="#contact">Updates and contact</a>
        </nav>
        <article className="legal-paper">
          <div className="prose dark:prose-invert max-w-none">
              
              <section id="collection">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">1. Data Collection</h2>
                <p className="text-gray-600 dark:text-neutral-300 leading-relaxed mt-4">
                  You can browse servers, read guides and use the planning tools without an account.
                </p>
                <ul className="list-disc pl-6 space-y-2 text-gray-700 dark:text-neutral-400 mt-4">
                  <li>
                    <strong>Server Queries:</strong> We use public APIs (like Gamedig) to fetch server status (player count, uptime). This does not log or track individual player IPs or session data.
                  </li>
                  <li>
                    <strong>PvP scoreboard</strong> uses game server logs, including player names, game identifiers, combat events and connection times, to show rankings and activity. Game identifiers are replaced with a short code before anything is published. To have your scoreboard data removed, open a ticket on our Discord.
                  </li>
                  <li>
                    <strong>Steam updates</strong> come from Steam’s public news feed.
                  </li>
                  <li>
                    <strong>Discord Integration:</strong> Links to Discord redirect you to their platform. We do not store or access your Discord account data.
                  </li>
                </ul>
              </section>

              <div className="h-px bg-white/5 my-8" />

              <section id="storage">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">2. Cookies & Local Storage</h2>
                <p className="text-gray-600 dark:text-neutral-300 leading-relaxed mt-4">
                  This website uses minimal browser storage for essential functionality:
                </p>
                <ul className="list-disc pl-6 space-y-2 text-gray-700 dark:text-neutral-400 mt-4">
                  <li>
                    <strong>Browser storage</strong> keeps your theme preferences, favorite servers and saved base plan on this device. When staff sign in to the admin editor, one necessary cookie keeps them signed in for up to an hour. Visitors do not receive it.
                  </li>
                  <li>
                    <strong>Analytics:</strong> We use Vercel Analytics. The optional XAM map is served by a third party and may include its own ads and cookies.
                  </li>
                </ul>
              </section>

              <div className="h-px bg-white/5 my-8" />

              <section id="third-party">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">3. Third-Party Links</h2>
                <p className="text-gray-600 dark:text-neutral-300 leading-relaxed mt-4">
                  Opening an interactive map loads XAM inside the page and sends your browser request to that service. This site also links to other websites (Discord, Steam, Bohemia Interactive). Please note that we are not responsible for the privacy practices of these external sites.
                </p>
                <p className="text-gray-600 dark:text-neutral-300 leading-relaxed mt-2">
                  We encourage users to be aware when they leave our site and to read the privacy statements of any other site that collects personally identifiable information.
                </p>
              </section>

              <div className="h-px bg-white/5 my-8" />

              <section id="children">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">4. Children&apos;s Privacy</h2>
                <p className="text-gray-600 dark:text-neutral-300 leading-relaxed mt-4">
                  This service is not directed to children under the age of 13. We do not knowingly collect personal information from children. If you believe we have inadvertently collected such information, please contact us immediately for removal.
                </p>
              </section>

              <div className="h-px bg-white/5 my-8" />

              <section id="contact">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">5. Updates & Contact</h2>
                <p className="text-gray-600 dark:text-neutral-300 leading-relaxed mt-4">
                  This policy is effective as of 2026 and may be updated periodically. Your continued use of the website constitutes acceptance of any changes.
                </p>
                <p className="text-gray-600 dark:text-neutral-300 leading-relaxed mt-4">
                  For questions regarding this policy or the website&apos;s data practices, please contact <a href="https://portfolio.ahmxd.net" target="_blank" rel="noopener noreferrer" className="text-red-700 hover:text-red-900 dark:text-red-400 dark:hover:text-red-300 underline">Morningstar.0</a> or the CDN Administration on <DiscordLink href={DISCORD_INVITE_URL} className="text-red-700 hover:text-red-900 dark:text-red-400 dark:hover:text-red-300 underline">Discord</DiscordLink>.
                </p>
              </section>

            </div>
        </article>
      </div>
    </div>
  );
}
