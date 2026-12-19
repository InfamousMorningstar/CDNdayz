import type { Metadata } from 'next';
import { WipeInfoClient } from './WipeInfoClient';

export const metadata: Metadata = {
  title: 'Wipe Schedule',
  description: 'Next wipe window, last wipe date and what carries over on the CDN DayZ servers.',
  alternates: { canonical: '/wipe-info' },
};

export default function WipeInfoPage() {
  return <WipeInfoClient />;
}
