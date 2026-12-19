import type { Metadata } from 'next';
import { ScoreboardClient } from './ScoreboardClient';

export const metadata: Metadata = {
  title: 'PvP Scoreboard',
  description: 'Live kills, longest shots and the PvP leaderboard across the CDN DayZ servers.',
  alternates: { canonical: '/pvp-scoreboard' },
};

export default function PvPScoreboardPage() {
  return <ScoreboardClient />;
}
