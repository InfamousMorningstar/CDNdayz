import { ArrowDown, ExternalLink, HeartHandshake, Package } from 'lucide-react';
import type { Metadata } from 'next';
import { DepthScene } from '@/components/motion/DepthScene';
import { DiscordLink } from '@/components/ui/DiscordLink';
import { DISCORD_INVITE_URL, DISCORD_SUPPORT_CHANNEL_URL } from '@/lib/links';
import './store.css';

export const metadata: Metadata = {
  title: 'Support CDN', alternates: { canonical: '/store' },
  description: 'Make a voluntary donation to help cover the cost of running the CDN DayZ servers.',
};

export default function StorePage() {
  return (
    <div className="store-page" data-page-design="store">
      <header className="store-hero">
        <div className="v2-shell store-hero-grid">
          <div className="store-hero-copy">
            <h1>Support CDN.</h1>
            <p>Our servers are free to play. If you enjoy them, a voluntary donation helps keep them running.</p>
            <div className="store-actions">
              <a href="#store-donate-title" className="store-button store-button-primary">How to donate <ArrowDown size={16} aria-hidden="true" /></a>
              <DiscordLink href={DISCORD_SUPPORT_CHANNEL_URL} className="store-button store-button-secondary">Ask a question <ExternalLink size={15} aria-hidden="true" /></DiscordLink>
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
          <HeartHandshake size={19} aria-hidden="true" />
          <p><strong>A donation is a gift, not a purchase.</strong> You never need to donate to play, and nothing is sold here.</p>
        </div>

        <section className="store-checkout" aria-labelledby="store-donate-title">
          <div className="store-checkout-intro">
            <h2 id="store-donate-title">How to donate</h2>
            <p>Give any amount you like. Questions are welcome in a Discord ticket.</p>
            <DiscordLink href={DISCORD_SUPPORT_CHANNEL_URL} className="store-button store-button-primary">Open a ticket on Discord <ExternalLink size={15} aria-hidden="true" /></DiscordLink>
          </div>
          <ol className="store-steps">
            <li>Choose one of the <a href="#store-payment-title">ways to donate</a> below.</li>
            <li>Send any amount you are comfortable with.</li>
            <li>If something went wrong, open a ticket on the <DiscordLink href={DISCORD_INVITE_URL}>CDN Discord server</DiscordLink>.</li>
          </ol>
        </section>

        <div className="store-information">
          <section aria-labelledby="store-rules-title">
            <h2 id="store-rules-title">About donations</h2>
            <dl className="store-policy-list">
              <div>
                <dt>What they support</dt>
                <dd>Donations help cover the cost of running and maintaining the servers, including mods.</dd>
              </div>
              <div>
                <dt>In-game thank-yous</dt>
                <dd>Staff may offer you in-game gifts as a thank-you, and you are welcome to say what you would like. Gifts have no cash value, can be lost in a wipe and are not available on Hardcore servers. If you donated in the month before a wipe, you can have your gifts back after it. Just open a ticket.</dd>
              </div>
              <div>
                <dt>Sent one by mistake?</dt>
                <dd>Donations are generally non-refundable, but tell us soon in the <DiscordLink href={DISCORD_SUPPORT_CHANNEL_URL}>support channel</DiscordLink> and we will try to help.</dd>
              </div>
              <div>
                <dt>Same rules for everyone</dt>
                <dd>Donating does not change how the server rules apply to you.</dd>
              </div>
            </dl>
          </section>
          <section aria-labelledby="store-payment-title">
            <h2 id="store-payment-title">Ways to donate</h2>
            <dl className="store-policy-list">
              <div className="store-payment">
                <dt>PayPal Friends &amp; Family <span>Preferred</span></dt>
                <dd><span className="store-payment-address">Joelmarq1559@icloud.com</span></dd>
              </div>
              <div>
                <dt>Cash App, Zelle, Venmo, and more</dt>
                <dd>Ask for details in the <DiscordLink href={DISCORD_SUPPORT_CHANNEL_URL}>support channel</DiscordLink>.</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
