import { Metadata } from 'next'
import MapsWiki from '@/components/wiki/MapsWiki'
import './atlas.css'

export const metadata: Metadata = {
  title: 'DayZ Map Guides', alternates: { canonical: '/maps' },
  description: 'Explore interactive maps, routes, survival tips, bunkers and quests for Chernarus, Livonia, Sakhal, Namalsk, Bitterroot, Banov, Nasdara, Hashima Islands and Deer Isle.',
}

export default function MapsPage() {
  return <MapsWiki />
}
