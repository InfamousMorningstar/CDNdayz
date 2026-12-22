"use client";

import { useRef, useState } from 'react';
import { Hammer, HeartPulse } from 'lucide-react';
import { DepthScene } from '@/components/motion/DepthScene';
import { TerjeWiki } from '@/components/wiki/TerjeWiki';
import { BoomlayWiki } from '@/components/wiki/BoomlayWiki';

const manuals = [
  { id: 'terje', label: 'Terje Medicine', icon: HeartPulse },
  { id: 'boomlay', label: 'BoomLay’s Things', icon: Hammer },
] as const;

type ManualId = (typeof manuals)[number]['id'];

export function WikiExperience() {
  const [active, setActive] = useState<ManualId>('terje');
  const content = useRef<HTMLElement>(null);
  const switcher = useRef<HTMLDivElement>(null);
  const manual = manuals.find(({ id }) => id === active) ?? manuals[0];
  const CoverIcon = manual.icon;

  function selectManual(id: ManualId) {
    if (id === active) return;
    setActive(id);
    if (content.current && switcher.current && content.current.getBoundingClientRect().top < switcher.current.getBoundingClientRect().bottom) {
      content.current.scrollIntoView({ block: 'start' });
    }
  }

  return (
    <div className="manual-page" data-page-design="wiki" data-manual={active}>
      <header className="manual-shell manual-hero">
        <h1>Mod wiki</h1>
        <DepthScene className="manual-book-scene" aria-hidden="true">
          <div className="manual-book">
            <div className="manual-book-pages" />
            <div className="manual-book-cover">
              <CoverIcon key={active} className="manual-book-mark" />
            </div>
          </div>
        </DepthScene>
      </header>

      <div ref={switcher} className="manual-switcher">
        <div className="manual-shell">
          <div role="group" className="tabs" aria-label="Select a mod manual">
            {manuals.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" aria-pressed={active === id} aria-controls="active-manual" onClick={() => selectManual(id)}>
                <Icon size={17} aria-hidden="true" />{label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="manual-shell manual-layout">
        <section ref={content} id="active-manual" className="manual-content" aria-labelledby="active-manual-heading">
          <h2 id="active-manual-heading">{manual.label}</h2>
          {active === 'terje' ? <TerjeWiki /> : <BoomlayWiki />}
        </section>
      </div>
    </div>
  );
}
