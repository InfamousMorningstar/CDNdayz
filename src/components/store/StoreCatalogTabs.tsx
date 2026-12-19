'use client';

import { useState } from 'react';
import { Car, ExternalLink, Hammer, Package, Shield, Shirt, Sparkles, type LucideIcon } from 'lucide-react';
import { DiscordLink } from '@/components/ui/DiscordLink';
import {
  DISCORD_CUSTOM_BASES_CHANNEL_URL,
  DISCORD_DAYZ_CLOTHING_CHANNEL_URL,
  DISCORD_DAYZ_VEHICLES_CHANNEL_URL,
  DISCORD_ITEMS_CHANNEL_URL,
  DISCORD_SCIFI_BASE_ITEMS_CHANNEL_URL,
  DISCORD_SCIFI_GEAR_CHANNEL_URL,
} from '@/lib/links';

type StoreCategory = {
  id: string;
  title: string;
  description: string;
  channelUrl: string;
  icon: LucideIcon;
};

const STORE_CATEGORIES: StoreCategory[] = [
  {
    id: 'dayz-clothing',
    title: 'DayZ Clothing',
    description: 'Survivor outfits and apparel bundles for standard DayZ loadouts.',
    channelUrl: DISCORD_DAYZ_CLOTHING_CHANNEL_URL,
    icon: Shirt,
  },
  {
    id: 'dayz-vehicles',
    title: 'DayZ Vehicles',
    description: 'Transport for faster travel, convoy setups, and supply runs.',
    channelUrl: DISCORD_DAYZ_VEHICLES_CHANNEL_URL,
    icon: Car,
  },
  {
    id: 'items',
    title: 'Items',
    description: 'Survival equipment and supply packages tailored to your playstyle.',
    channelUrl: DISCORD_ITEMS_CHANNEL_URL,
    icon: Package,
  },
  {
    id: 'custom-bases',
    title: 'Custom Bases',
    description: 'Purpose-built compounds and defended locations created around your plans.',
    channelUrl: DISCORD_CUSTOM_BASES_CHANNEL_URL,
    icon: Hammer,
  },
  {
    id: 'scifi-gear',
    title: 'Sci-Fi Gear',
    description: 'Futuristic gear sets for sci-fi servers and character builds.',
    channelUrl: DISCORD_SCIFI_GEAR_CHANNEL_URL,
    icon: Sparkles,
  },
  {
    id: 'scifi-base-items',
    title: 'Sci-Fi Base Items',
    description: 'Futuristic structures, props, and specialty base pieces for themed builds.',
    channelUrl: DISCORD_SCIFI_BASE_ITEMS_CHANNEL_URL,
    icon: Shield,
  },
];

export function StoreCatalogTabs() {
  const [active, setActive] = useState(STORE_CATEGORIES[0]);
  const Icon = active.icon;

  return (
    <section id="store-catalog" className="store-catalog" aria-labelledby="store-catalog-title">
      <h2 id="store-catalog-title">Reward catalog</h2>
      <div className="store-category-list" role="group" aria-label="Reward category">
        {STORE_CATEGORIES.map((category) => (
          <button
            key={category.id}
            type="button"
            aria-pressed={active.id === category.id}
            aria-controls="store-category-details"
            onClick={() => setActive(category)}
          >
            <category.icon size={17} strokeWidth={1.65} aria-hidden="true" />
            {category.title}
          </button>
        ))}
      </div>

      <article id="store-category-details" className="store-catalog-display" data-category={active.id} aria-labelledby="store-current-title">
        <div className="store-category-art" aria-hidden="true">
          <div className="store-category-symbol"><Icon strokeWidth={1.3} /></div>
        </div>
        <div className="store-category-copy">
          <h3 id="store-current-title">{active.title}</h3>
          <p>{active.description}</p>
          <DiscordLink href={active.channelUrl} className="store-button store-button-secondary">Open category in Discord <ExternalLink size={15} aria-hidden="true" /></DiscordLink>
        </div>
      </article>
    </section>
  );
}
