// Mock Data for CDN Website
// Replace these with API calls or CMS data later

export interface Event {
  id: string;
  title: string;
  map?: string;
  date: string;
  startsAtUtc?: string;
  duration?: string;
  description: string;
  status: 'upcoming' | 'active' | 'completed';
  rewards?: string;
  type: 'PvE' | 'PvP Zone' | 'Race' | 'Roleplay';
}

export const events: Event[] = [
  {
    id: 'takistan-desert-crown',
    title: 'Operation: Desert Crown',
    map: 'Takistan',
    date: 'TBD',
    duration: 'TBA',
    description: 'High Command has gone rogue in Takistan. Hunt and eliminate the admin target(s) before they escape the AO.',
    status: 'upcoming',
    rewards: 'Event rewards and permanent bragging rights for successful hunters.',
    type: 'PvP Zone',
  },
  {
    id: 'deer-isle-search-seizure',
    title: 'Search and Seizure',
    map: 'Deer Isle',
    date: '10 MAY 26 // 0100 UTC',
    startsAtUtc: '2026-05-09T19:00:00-06:00',
    duration: '3 hours',
    description: 'Deer Isle. Sweep, seize, extract with high-value loot.',
    status: 'completed',
    rewards: 'Rare loot, including Ant Miner, 5-time loot-saving armbands, safehouse keycards (10 uses), Donation Gear/Items, and much more. High-risk toxic zone operation.',
    type: 'PvE',
  },
  {
    id: 'noob-chernarus-rify-search-seizure',
    title: 'Search and Seizure',
    map: 'Noob Chernarus',
    date: '02 MAY 26 // 20:00 UTC',
    startsAtUtc: '2026-05-02T20:00:00Z',
    duration: '3 hours',
    description: 'Noob Chernarus. Sweep, seize, extract with high-value loot.',
    status: 'completed',
    rewards: 'Rare loot, including Ant Miner, 5-time loot-saving armbands, safehouse keycards (10 uses), Donation Gear/Items, and much more. High-risk toxic zone operation.',
    type: 'PvE',
  },
];
