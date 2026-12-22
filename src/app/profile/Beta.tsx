import { DiscordLink } from '@/components/ui/DiscordLink';
import { DISCORD_INVITE_URL } from '@/lib/links';

export function Beta() {
  return (
    <p className="trail-beta">
      <strong>Beta</strong> Still working on this one. If something looks off, <DiscordLink href={DISCORD_INVITE_URL}>tell us on Discord</DiscordLink>.
    </p>
  );
}
