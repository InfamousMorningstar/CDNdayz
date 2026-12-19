import { Metadata } from 'next';
import { RulesClient } from '@/components/rules/RulesClient';
import { BookOpen } from 'lucide-react';
import { DepthScene } from '@/components/motion/DepthScene';
import './handbook.css';

export const metadata: Metadata = {
  title: 'Rules & FAQ', alternates: { canonical: '/rules' },
  description: 'Community guidelines, Discord rules, building regulations, and frequently asked questions for CDN DayZ.',
};

export default function RulesPage() {
  return (
    <div className="handbook-page" data-page-design="rules">
      <div className="v2-shell">
        <header className="handbook-cover">
          <div>
            <h1>Rules and FAQ</h1>
            <p>Check the community rules, Hardcore exceptions, and base-building requirements before you play.</p>
          </div>
          <DepthScene className="handbook-scene" aria-hidden="true">
            <div className="handbook-book">
              <i /><i /><span><BookOpen size={32} strokeWidth={1.3} /></span>
            </div>
          </DepthScene>
        </header>
        <RulesClient />
      </div>
    </div>
  );
}
