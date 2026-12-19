"use client";

import { useState } from 'react';
import Image from 'next/image';
import { Search, ShieldCheck } from 'lucide-react';
import { FieldMedic } from './FieldMedic';
import { medicineCategories, medicineEntries } from '@/data/terje-medicine';

const upstream = 'https://github.com/TerjeBruoygard/TerjeMods';
const sources = [
  { label: 'Official medicine guide', href: upstream + '/tree/master/WIKI/en/Medicine' },
  { label: 'Workshop change notes', href: 'https://steamcommunity.com/sharedfiles/filedetails/changelog/3649957536' },
  { label: 'Medicine items and source', href: upstream + '/tree/master/TerjeMedicine' },
  { label: 'Terje Skills guide', href: upstream + '/tree/master/WIKI/en/Skills' },
  { label: 'Server overrides', href: upstream + '/tree/master/WIKI/en/Modding' },
];

const treatmentFamilies = [
  { id: 'infection', label: 'Infection treatments', names: ['Tetracycline', 'Amibaktam', 'Amoxiclav', 'Imipenem', 'Flemoclav', 'Topoisomerase', 'Zivirol', 'Rabinoline', 'Rifampicin', 'Rabinucoline'] },
  { id: 'poison', label: 'Poison and gas treatments', names: ['Charcoal', 'Polysorb', 'Mesalazine', 'Metoclopramid', 'Heptral', 'Stomaproxidal', 'Rombiopental', 'Neirocetal', 'AntiChem Injector'] },
  { id: 'vaccine', label: 'Vaccines', names: ['Vaxicam', 'Zerivax', 'Rabivax'] },
  { id: 'blood', label: 'Bleeding and blood recovery', names: ['Vikasol', 'Erytromixelin', 'Irovit', 'Magnesium Sulfate', 'Erythropoetin'] },
  { id: 'symptom', label: 'Pain, injury and mental state', names: ['Viprosal', 'Capsicum', 'Finalgon', 'Noopept', 'Neirox', 'Codeine', 'Analgin', 'Novacaine', 'Propital', 'Morphine', 'Promidol', 'Painkiller tablets', 'Adepress', 'Venlafaxine', 'Metralindole', 'Actaparoxetine', 'Amitriptyline', 'Amfitalicyne'] },
  { id: 'supplies', label: 'Medical gear and revival', names: ['Hemostatic bandages', 'Surgical tools', 'Field kits', 'IFAKs', 'AFAKs', 'Alcoholic tincture', 'Disinfectant spray', 'Stethoscope', 'Adrenaline', 'Defibrillator'] },
] as const;

const familyByName = new Map<string, (typeof treatmentFamilies)[number]['id']>(
  treatmentFamilies.flatMap(({ id, names }) => names.map((name) => [name.toLowerCase(), id] as const)),
);
const namesPattern = Array.from(familyByName.keys())
  .sort((first, second) => second.length - first.length)
  .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');
const treatmentPattern = new RegExp(`\\b(${namesPattern})\\b`, 'gi');

function highlightTreatments(text: string) {
  return text.split(treatmentPattern).map((part, index) => {
    const family = familyByName.get(part.toLowerCase());
    return family ? <strong key={index} className="manual-medicine" data-family={family}>{part}</strong> : part;
  });
}

export function TerjeWiki() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const results = medicineEntries.filter((entry) => {
    if (category && entry.category !== category) return false;
    const text = [entry.name, entry.category, entry.signs, entry.response, entry.detail].join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  });

  return (
    <>
      <FieldMedic highlight={highlightTreatments} />
      <div className="manual-filter" role="search" aria-label="Terje Medicine lookup">
        <label className="manual-filter-search">
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Search Terje Medicine</span>
          <input type="search" placeholder="Search the guide" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <select aria-label="Filter Terje Medicine by category" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">All categories</option>
          {medicineCategories.map((name) => <option key={name}>{name}</option>)}
        </select>
        <span role="status">{results.length} {results.length === 1 ? 'entry' : 'entries'}</span>
      </div>
      <aside className="manual-note manual-note-tip">
        <ShieldCheck size={18} aria-hidden="true" />
        <p><strong>In-game triage.</strong> Control bleeding first. Item effects can vary by server.</p>
        <details className="manual-color-key">
          <summary>Color key</summary>
          <ul role="list">
            {treatmentFamilies.map(({ id, label }) => (
              <li className="manual-medicine" data-family={id} key={id}>{label}</li>
            ))}
          </ul>
        </details>
      </aside>
      {results.length ? (
        <div className="manual-entries">
          {results.map((entry) => (
            <article key={entry.name} className="manual-entry">
              <header>
                <span className="manual-entry-icon"><Image src={'/Images/terje-icons/' + entry.icon + '.png'} alt="" width={23} height={23} /></span>
                <div>
                  <h3>{entry.name}</h3>
                  <p>{entry.category}</p>
                </div>
              </header>
              <dl>
                <div><dt>What to look for</dt><dd>{highlightTreatments(entry.signs)}</dd></div>
                <div><dt>In-game response</dt><dd>{highlightTreatments(entry.response)}</dd></div>
                {entry.detail && <div><dt>Keep in mind</dt><dd>{highlightTreatments(entry.detail)}</dd></div>}
              </dl>
            </article>
          ))}
        </div>
      ) : (
        <p className="manual-empty">No matching entries. Try a condition, item name, or symptom.</p>
      )}
      <details className="manual-note manual-sources">
        <summary>Sources and server settings</summary>
        <ul>
          {sources.map(({ href, label }) => (
            <li key={href}><a href={href} target="_blank" rel="noopener noreferrer">{label}</a></li>
          ))}
        </ul>
        <p>Community guide for the DayZ mod originally created by Terje Bruoygard and maintained by the community.</p>
      </details>
    </>
  );
}
