import { ArrowDown, ExternalLink, Package, ShieldAlert } from 'lucide-react';
import type { Metadata } from 'next';
import { DepthScene } from '@/components/motion/DepthScene';
import { StoreCatalogTabs } from '@/components/store/StoreCatalogTabs';
import { DiscordLink } from '@/components/ui/DiscordLink';
import { DISCORD_INVITE_URL, DISCORD_STORE_CHANNEL_URL, DISCORD_SUPPORT_CHANNEL_URL } from '@/lib/links';
import './store.css';

export const metadata: Metadata = {
  title: 'Donation Store', alternates: { canonical: '/store' },
  description: 'Support the server and get exclusive perks. All donations go directly to server upkeep and development.',
};

export default function StorePage() {
  return (
    <div className="store-page" data-page-design="store">
      <header className="store-hero">
        <div className="v2-shell store-hero-grid">
          <div className="store-hero-copy">
            <h1>Donation store.</h1>
            <p>Support CDN’s DayZ servers and explore in-game rewards for your next run.</p>
            <div className="store-actions">
              <a href="#store-catalog" className="store-button store-button-primary">Browse rewards <ArrowDown size={16} aria-hidden="true" /></a>
              <DiscordLink href={DISCORD_STORE_CHANNEL_URL} className="store-button store-button-secondary">Open a ticket <ExternalLink size={15} aria-hidden="true" /></DiscordLink>
            </div>
          </div>
          <DepthScene className="store-case-scene" aria-hidden="true">
            <div className="store-case-shadow" />
            <div className="store-case">
              <div className="store-case-face store-case-front">
                <span className="store-case-rail" />
                <span className="store-case-label"><Package size={24} strokeWidth={1.6} />CDN</span>
                <span className="store-case-rail" />
              </div>
              <div className="store-case-face store-case-top"><i /><i /><i /></div>
              <div className="store-case-face store-case-side"><i /><i /></div>
            </div>
          </DepthScene>
        </div>
      </header>

      <div className="v2-shell store-body">
        <div className="store-restriction">
          <ShieldAlert size={19} aria-hidden="true" />
          <p><strong>Standard servers only.</strong> Donation items and spawned gear are unavailable on Hardcore servers.</p>
        </div>

        <StoreCatalogTabs />

        <section className="store-checkout" aria-labelledby="store-donate-title">
          <div className="store-checkout-intro">
            <h2 id="store-donate-title">How to donate</h2>
            <p>Arrange your donation and rewards through a Discord ticket.</p>
            <DiscordLink href={DISCORD_STORE_CHANNEL_URL} className="store-button store-button-primary">Open a ticket on Discord <ExternalLink size={15} aria-hidden="true" /></DiscordLink>
          </div>
          <ol className="store-steps">
            <li><DiscordLink href={DISCORD_INVITE_URL}>Join the CDN Discord server</DiscordLink>.</li>
            <li>Open a ticket in the <DiscordLink href={DISCORD_STORE_CHANNEL_URL}>store channel</DiscordLink>.</li>
            <li>Tell the team which items you’d like and how you plan to pay.</li>
          </ol>
        </section>

        <div className="store-information">
          <section aria-labelledby="store-rules-title">
            <h2 id="store-rules-title">Donation policies</h2>
            <dl className="store-policy-list">
              <div>
                <dt>PvE server rules</dt>
                <dd>Player-to-player damage is disabled. Use reward equipment and vehicles against environmental threats and AI challenges.</dd>
              </div>
              <div>
                <dt>Wipe rollover</dt>
                <dd>Items last for a full wipe. Donations made in the last month before a wipe roll over automatically.</dd>
              </div>
              <div>
                <dt>One donation, multiple servers</dt>
                <dd>Open a ticket to extend your items to other eligible CDN servers you play on at no extra cost.</dd>
              </div>
              <div>
                <dt>Flexible support</dt>
                <dd>Smaller donations are welcome. Open a ticket in the <DiscordLink href={DISCORD_SUPPORT_CHANNEL_URL}>support channel</DiscordLink> to discuss available rewards.</dd>
              </div>
              <div>
                <dt>Where donations go</dt>
                <dd>All donations go directly to running and maintaining the servers and funding new mods.</dd>
              </div>
            </dl>
          </section>
          <section aria-labelledby="store-payment-title">
            <h2 id="store-payment-title">Payment methods</h2>
            <dl className="store-policy-list">
              <div className="store-payment">
                <dt>PayPal Friends &amp; Family <span>Preferred</span></dt>
                <dd><span className="store-payment-address">Joelmarq1559@icloud.com</span></dd>
              </div>
              <div>
                <dt>Cash App, Zelle, Venmo, and more</dt>
                <dd>Ask for payment details in the <DiscordLink href={DISCORD_SUPPORT_CHANNEL_URL}>support channel</DiscordLink>.</dd>
              </div>
              <div>
                <dt>Proof of payment</dt>
                <dd>Always open a ticket when you make a payment so the team can verify it. Include a screenshot of the transaction if you can.</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
