import type { Metadata } from 'next';
import { Big_Shoulders } from 'next/font/google';
import { Profile } from './Profile';
import './profile.css';

const tall = Big_Shoulders({ subsets: ['latin'], axes: ['opsz'], variable: '--tall', display: 'swap' });

export const metadata: Metadata = {
  title: 'Your season',
  description: 'Sign in with Steam and replay your CDN DayZ season, from your first log-in to your longest shot.',
  alternates: { canonical: '/profile' },
};

export default function ProfilePage() {
  return <div className={'trail-page ' + tall.variable}><Profile /></div>;
}
