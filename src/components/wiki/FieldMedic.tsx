import { useState, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { medicineEntries } from '@/data/terje-medicine';

const clues = {
  'Bleeding': ['Scratches, cuts and bleeding', 'Gunshot and stab wounds'],
  'Coughing': ['Cold, flu and pneumonia', 'Chemical poisoning'],
  'Vomiting': ['Food poisoning', 'Chemical poisoning', 'Rabies', 'Zombie virus'],
  'Losing health': ['Sepsis', 'Food poisoning', 'Rabies', 'Zombie virus', 'Cold, flu and pneumonia', 'Internal organ injury', 'Hematomas (bruises)'],
  'Blurred vision': ['Concussion', 'Sleep and exhaustion'],
  'Yawning': ['Sleep and exhaustion'],
  'Panic or hallucinations': ['Mental state', 'Overdose', 'Psionic zones'],
  'Bruising': ['Hematomas (bruises)'],
  'Pain icon': ['Pain'],
  'Organ injury icon': ['Internal organ injury'],
  'Cold exposure': ['Cold, flu and pneumonia'],
  'Gas exposure': ['Chemical poisoning'],
  'Unsafe meal or water': ['Food poisoning'],
  'Infected attack': ['Zombie virus', 'Mental state'],
  'Animal bite': ['Rabies'],
  'Dirty wound': ['Sepsis', 'Dressings and surgical sutures'],
  'Shot or stabbed': ['Gunshot and stab wounds', 'Internal organ injury'],
  'Hit to the head': ['Concussion'],
  'Several medicines': ['Overdose'],
  'Psi zone': ['Psionic zones', 'Mental state'],
};
type Clue = keyof typeof clues;
// Explicit lists so reordering `clues` can't move a cause into the symptoms row.
const symptoms: Clue[] = ['Bleeding', 'Coughing', 'Vomiting', 'Losing health', 'Blurred vision', 'Yawning', 'Panic or hallucinations', 'Bruising', 'Pain icon', 'Organ injury icon'];
const causes = (Object.keys(clues) as Clue[]).filter(k => !symptoms.includes(k));
const regions: Record<string, Clue[]> = {
  Head: ['Blurred vision', 'Yawning', 'Panic or hallucinations', 'Pain icon'],
  Chest: ['Coughing', 'Bleeding', 'Organ injury icon', 'Pain icon'],
  Abdomen: ['Vomiting', 'Organ injury icon', 'Pain icon', 'Losing health'],
  Limbs: ['Bleeding', 'Bruising', 'Pain icon'],
};

export function FieldMedic({ highlight }: {highlight: (value: string) => ReactNode}) {
  const [selected, setSelected] = useState<Clue[]>([]);
  const [area, setArea] = useState('');
  const matches = medicineEntries.map(entry => ({
    ...entry, hits: selected.filter(clue => clues[clue].includes(entry.name)),
  })).filter(entry => entry.hits.length).sort((a, b) => b.hits.length - a.hits.length);
  function options(group: Clue[]) {
    return group.map(key => <button type="button" key={key} aria-pressed={selected.includes(key)}
      onClick={() => setSelected(old => old.includes(key) ? old.filter(k => k !== key) : [...old, key])}>{key}</button>);
  }
  return (
    <details className="medic">
      <summary>Terje symptom checker</summary>
      <div className="medic-body">
        <div className="medic-figure" role="group" aria-label="Filter signs by body area">
          <svg viewBox="0 0 132 230" aria-hidden="true">
            <circle cx="66" cy="112" r="62" fill="none" stroke="currentColor" strokeDasharray="2 5" />
            <path fill="currentColor" opacity=".32" d="M66 6q-17 0-14 19l6 12-1 7-22 8-8 36-11 41 5 14 7-14 12-36 6-18 3 22-6 20 3 45 4 48-7 9 17 1 3-55 3-34 3 34 3 55 17-1-7-9 4-48 3-45-6-20 3-22 6 18 12 36 7 14 5-14-11-41-8-36-22-8-1-7 6-12Q83 6 66 6Z" />
          </svg>
          {Object.keys(regions).map(key => <button type="button" key={key} aria-pressed={area === key}
            onClick={() => setArea(area === key ? '' : key)}>{key}</button>)}
        </div>
        <div>
          <p>For your DayZ character. Choose a body area to narrow the signs, or start with any clue.</p>
          <h3>What do you notice?</h3>
          <div className="medic-chips">{options(symptoms.filter(k => !area || regions[area].includes(k) || selected.includes(k)))}</div>
          <h3>What happened recently?</h3>
          <div className="medic-chips">{options(causes)}</div>
        </div>
      </div>
      <div className="medic-actions">
        <span role="status">{selected.length ? matches.length + ' possible matches' : 'Choose one or more clues'}</span>
        <button type="button" onClick={() => {setSelected([]); setArea('');}}><RotateCcw size={14} /> Reset</button>
      </div>
      {selected.length > 0 && <>
        <p className="medic-notice">Get clear of danger and control bleeding first. Compare the matching clues with your in-game icons before using items. Multiple conditions can overlap. Check item strength and overdose risk.</p>
        {matches.map(entry => <details key={entry.name} open={entry.hits.length === matches[0].hits.length && (matches.length < 3 || entry.hits.length > 1)}>
          <summary>{entry.name} <small>{entry.hits.join(' · ')}</small></summary>
          <p>{entry.signs}</p><p>{highlight(entry.response)}</p>
          {entry.detail && <p>{highlight(entry.detail)}</p>}
        </details>)}
      </>}
    </details>
  );
}
