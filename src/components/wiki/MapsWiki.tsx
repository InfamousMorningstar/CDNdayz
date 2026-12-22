"use client";

import { useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Map as MapIcon, BookOpen, ArrowDown, ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';
import { DepthScene } from '@/components/motion/DepthScene';
import { MAPS, type MapId, type Quest } from '@/data/map-guides';
import { getGameAddress, servers } from '@/lib/servers';

type GuideProps = {
  quest: Quest;
  initiallyOpen: boolean;
  done: number[];
  toggleStep: (index: number) => void;
};

function sourceTitle(source: string, index: number) {
  const url = new URL(source);
  const site = url.hostname.replace(/^www\./, '');
  if (site === 'dayz.wiki.gg') return decodeURIComponent(url.pathname.slice(6)).replaceAll('_', ' ');
  if (site === 'youtube.com') return 'Video walkthrough ' + (index + 1);
  if (site === 'steamcommunity.com') return url.pathname.includes('changelog') ? 'Workshop change notes' : 'Steam Workshop';
  return site;
}

function QuestGuide({ quest, initiallyOpen, done, toggleStep }: GuideProps) {
  const [open, setOpen] = useState(initiallyOpen);

  return (
    <article className="atlas-guide" id={quest.slug}>
      <h3>
        <button
          type="button"
          className="atlas-guide-toggle"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={quest.slug + '-details'}
        >
          <span>
            <span className="atlas-guide-type">{quest.type} <span>{quest.difficulty}</span></span>
            <span className="atlas-guide-title">{quest.title}</span>
          </span>
          <ChevronDown size={20} aria-hidden="true" />
        </button>
      </h3>
      <div id={quest.slug + '-details'} className="atlas-guide-content" hidden={!open} inert={!open}>
        <p>{quest.summary}</p>
        <div className="atlas-guide-progress">
          <h4>Objectives</h4>
          <span aria-live="polite">{done.length} of {quest.objectives.length} complete</span>
          <progress aria-label="Objectives completed" value={done.length} max={quest.objectives.length} />
        </div>
        <ol className="atlas-checklist">
          {quest.objectives.map((raw, index) => {
            const step = typeof raw === 'string' ? { text: raw, verify: false } : raw;
            const isDone = done.includes(index);
            return (
              <li key={step.text}>
                <button type="button" onClick={() => toggleStep(index)} aria-pressed={isDone}>
                  <span className="atlas-checkmark" aria-hidden="true">{isDone ? <Check size={14} /> : index + 1}</span>
                  <span>
                    {step.text}
                    {step.verify && <small>Verify location in the linked sources</small>}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="atlas-guide-notes">
          {[
            { title: 'Mechanics', items: quest.mechanics },
            { title: 'Loot and rewards', items: quest.rewards },
            { title: 'Tips', items: quest.tips },
          ].map(({ title, items }) => (
            <section key={title}>
              <h4>{title}</h4>
              <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
            </section>
          ))}
          <section>
            <h4>Sources</h4>
            <ul>
              {quest.sources.map((source, index) => (
                <li key={source}>
                  <a href={source} target="_blank" rel="noopener noreferrer">
                    {sourceTitle(source, index)}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </article>
  );
}

export default function MapsWiki() {
  const [active, setActive] = useState<MapId>('hashima');
  const [progress, setProgress] = useState<Record<string, number[]>>({});
  const [interactive, setInteractive] = useState(false);
  const mapPanel = useRef<HTMLElement>(null);
  const viewer = useRef<HTMLDialogElement>(null);
  const map = MAPS.find(({ id }) => id === active) ?? MAPS[0];
  const serverMap = map.serverMap ?? map.name;
  const mapServers = servers.filter((server) => server.map === serverMap);
  const illustration = '/Images/maps/' + map.id + '.webp';

  const terrainUrl = 'https://dayz.xam.nu/' + (map.id === 'chernarus' ? 'current/' : map.id);

  function changeIllustration(direction: number) {
    const next = (MAPS.indexOf(map) + direction + MAPS.length) % MAPS.length;
    setActive(MAPS[next].id);
  }

  function toggleStep(slug: string, index: number) {
    setProgress((previous) => {
      const steps = previous[slug] ?? [];
      const next = steps.includes(index) ? steps.filter((step) => step !== index) : [...steps, index];
      return { ...previous, [slug]: next };
    });
  }

  return (
    <div className="atlas-page" data-page-design="maps" data-map={active}>
      <DepthScene className="atlas-hero">
        <div className="atlas-backplate" aria-hidden="true">
          <div className="atlas-scenery">
            <Image src={illustration} alt="" fill sizes="100vw" loading="eager" fetchPriority="high" />
          </div>
        </div>
        <div className="v2-shell atlas-hero-inner">
          <div className="atlas-intro">
            <h1>Maps</h1>
            <a className="atlas-jump" href="#map-walkthroughs">Explore {map.name} <ArrowDown size={16} aria-hidden="true" /></a>
          </div>
          <button
            className="atlas-expand"
            type="button"
            aria-label={'View ' + map.name + ' illustration'}
            aria-haspopup="dialog"
            onClick={() => viewer.current?.showModal()}
          >
            <Maximize2 size={18} aria-hidden="true" />
          </button>
        </div>
      </DepthScene>
      <div className="v2-shell atlas-selector" role="group" aria-label="Select a map">
        {MAPS.map((entry) => (
          <button key={entry.id} type="button" onClick={() => setActive(entry.id)} aria-pressed={active === entry.id} aria-controls="map-walkthroughs">
            <Image src={'/Images/maps/' + entry.id + '-thumb.webp'} alt="" fill sizes="(max-width: 1040px) 33vw, 160px" />
            <span>{entry.serverMap ?? entry.name}</span>
            {entry.id === active && <Check size={15} aria-hidden="true" />}
          </button>
        ))}
      </div>
      <dialog
        ref={viewer}
        className="atlas-viewer"
        aria-labelledby="atlas-viewer-title"
        onClick={(event) => { if (event.target === event.currentTarget) viewer.current?.close(); }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') changeIllustration(-1);
          if (event.key === 'ArrowRight') changeIllustration(1);
        }}
      >
        <div className="atlas-viewer-image">
          <Image src={illustration} alt={map.illustrationAlt} fill sizes="100vw" />
        </div>
        <div className="atlas-viewer-controls">
          <button type="button" aria-label="Previous map" onClick={() => changeIllustration(-1)}><ChevronLeft /></button>
          <span id="atlas-viewer-title" aria-live="polite">{map.name}</span>
          <button type="button" aria-label="Next map" onClick={() => changeIllustration(1)}><ChevronRight /></button>
          <button type="button" aria-label="Close illustration" onClick={() => viewer.current?.close()}><X /></button>
        </div>
      </dialog>

      <div className="v2-shell atlas-body" id="map-walkthroughs">
        <header className="atlas-map-heading" aria-live="polite">
          <div>
            <h2>{map.name}</h2>
            <p>{map.tagline}</p>
          </div>
          <div className="atlas-servers">
            <Link href={{ pathname: '/servers', query: { map: serverMap }, hash: 'server-directory' }}>
              {mapServers.length === 1 ? 'View server' : 'View servers'} <ArrowRight size={16} aria-hidden="true" />
            </Link>
            {mapServers.map((server) => (
              <div key={server.id}><span>{server.name}</span> <code>{getGameAddress(server)}</code></div>
            ))}
          </div>
        </header>
        <div className="atlas-mode tabs" role="group" aria-label="Map view">
          <button type="button" aria-pressed={!interactive} onClick={() => setInteractive(false)}><BookOpen size={16} /> Walkthroughs</button>
          <button type="button" aria-pressed={interactive} onClick={() => setInteractive(true)}><MapIcon size={16} /> Interactive map</button>
        </div>
        {interactive && (
          <section className="atlas-live" ref={mapPanel} aria-label={map.name + ' interactive map'}>
            <div className="atlas-live-bar">
              <select aria-label="Interactive terrain" value={map.id} onChange={e => setActive(e.target.value as MapId)}>
                {MAPS.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select>
              <a href={terrainUrl} target="_blank" rel="noopener noreferrer">Open in XAM <ArrowUpRight size={15} /></a>
              <button type="button" onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen();
                else if (mapPanel.current?.requestFullscreen) void mapPanel.current.requestFullscreen().catch(() => window.open(terrainUrl, '_blank', 'noopener'));
                else window.open(terrainUrl, '_blank', 'noopener');
              }} aria-label="Toggle full screen"><Maximize2 size={17} /></button>
            </div>
            <iframe key={map.id} src={terrainUrl} referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups allow-forms" title={map.name + ' map by XAM'} allowFullScreen />
            <p>Map by XAM. Use Filters to show points of interest. Custom CDN loot, traders and AI can differ.</p>
          </section>
        )}
        <div className="atlas-layout" hidden={interactive}>
          <div className="atlas-guides" aria-label={map.name + ' walkthroughs'}>
            {map.quests.map((quest, index) => (
              <QuestGuide
                key={quest.slug}
                quest={quest}
                initiallyOpen={index === 0}
                done={progress[quest.slug] ?? []}
                toggleStep={(step) => toggleStep(quest.slug, step)}
              />
            ))}
          </div>
          <aside className="atlas-references" aria-labelledby="map-references">
            <h3 id="map-references">Map references</h3>
            <ul>
              {map.references.map((source) => (
                <li key={source.href}>
                  <a href={source.href} target="_blank" rel="noopener noreferrer">
                    {source.label}
                    <ArrowUpRight size={17} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
            <p>
              These community guides use public map references. Loot, AI encounters and quest requirements can vary by server.
              CDN is independent of the map teams and Bohemia Interactive.
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}
