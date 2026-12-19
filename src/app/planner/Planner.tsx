'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Box, Grid2X2, RotateCw, Undo2, Share2, Save } from 'lucide-react';
import { getBuildingServerNames } from '@/lib/servers';
import { size, levels, systems, edge, slot, recipes, bill, encode, decode, starter, sources, type Plan, type Kind, type Piece, type System } from '@/lib/blueprint';

const Model = dynamic(() => import('./Model'), {ssr:false, loading: () => <p>Preparing 3D view…</p>});
const directions = ['North', 'East', 'South', 'West'];
const storageKey = 'cdn:plan:1';
const initial = starter('BBP');

export default function Planner() {
  const [plan, setPlan] = useState<Plan>(initial);
  const [history, setHistory] = useState<Plan[]>([]);
  const [tool, setTool] = useState<Kind>('Wall');
  const [turn, setTurn] = useState(0);
  const [level, setLevel] = useState(0);
  const [model, setModel] = useState(false);
  const [moving, setMoving] = useState<Piece | null>(null);
  const [mode, setMode] = useState<'place'|'move'|'remove'>('place');
  const [notice, setNotice] = useState('');
  const [link, setLink] = useState('');
  const { parts, system } = plan;
  const total = bill(plan);
  const grid = new Map(parts.map(p => [slot(p), p]));
  const available = (Object.keys(recipes[system]) as Kind[]).filter(k => !level || k !== 'Foundation');
  const servers = getBuildingServerNames(system.toLowerCase() as 'bbp'|'expansion'|'vanilla');

  function resetTools(next: Plan) {
    setPlan(next); setTool(next.system === 'Vanilla' ? 'Fence' : 'Wall');
    setLevel(0); setTurn(0); setMoving(null); setMode('place'); setModel(false); setLink('');
  }
  function commit(next: Plan) {
    setHistory(old => [...old.slice(-49),plan]);
    setPlan(next); setNotice(''); setLink('');
    if (location.hash) window.history.replaceState(null,'',location.pathname);
  }
  useEffect(() => {
    // Also listen for hashchange so pasting a second share link into the
    // same tab loads it.
    function loadShared() {
      if (!location.hash.startsWith('#plan=')) return;
      const shared = decode(location.hash.slice(6));
      if (shared) { resetTools(shared); setNotice('Shared plan loaded. Save to keep it on this browser.'); }
      else setNotice('Invalid plan link. Showing the starter layout.');
    }
    loadShared();
    window.addEventListener('hashchange', loadShared);
    return () => window.removeEventListener('hashchange', loadShared);
  }, []);
  function changeSystem(system: System) {
    if (plan.system === system) return;
    const next = starter(system);
    commit(next); resetTools(next); setNotice('Starter layout loaded. Undo restores your previous plan.');
  }
  function editCell(x:number,z:number) {
    const candidate = {kind:tool, turn, x,z,level};
    const found = grid.get(slot(candidate));
    if (mode !== 'place' && !moving) {
      const here = parts.filter(p => p.level === level && p.x === x && p.z === z);
      const target = found ?? here.at(-1);
      if (!target) { setNotice('Choose an occupied square or select the matching edge.'); return; }
      if (mode === 'move') {
        setMoving(target); setTurn(target.turn); setTool(target.kind); setNotice('Choose a destination. Rotate first to change direction.'); return;
      }
      commit({system, parts:parts.filter(p=>p!==target)});
      return;
    }
    const rest = parts.filter(p => p!==found && p!==moving);
    commit({system, parts:[...rest, candidate]});
    setMoving(null); setMode('place');
  }
  function save() {
    try {localStorage.setItem(storageKey,encode(plan)); setNotice('Saved to this browser.');}
    catch {setNotice('Storage unavailable. Share a link to keep the plan.');}
  }
  function load() {
    try {
      const next = decode(localStorage.getItem(storageKey) || '');
      if (!next) {setNotice('No saved layout in this browser.'); return;}
      commit(next); resetTools(next); setNotice('Loaded saved layout.');
    } catch {setNotice('Browser storage unavailable.');}
  }
  async function share() {
    const url = location.origin + '/planner#plan=' + encode(plan);
    try {await navigator.clipboard.writeText(url); setNotice('Plan link copied.');}
    catch {setLink(url); setNotice('Copy the link below.');}
  }
  function undo() {
    const previous = history.at(-1);
    if (!previous) return;
    setHistory(history.slice(0,-1)); setNotice(''); setLink(''); setMoving(null); setMode('place');
    if (previous.system !== system) resetTools(previous);
    else setPlan(previous);
  }
  return (
    <div className="v2-shell workshop">
      <header>
        <div><h1>Base planner</h1><p>Sketch a layout, inspect it in 3D and pack for the build.</p></div>
        <div className="bench-tools">
          <button onClick={save}><Save size={15}/> Save</button><button onClick={load}>Load</button>
          <button onClick={share}><Share2 size={15}/> Share</button>
        </div>
      </header>
      <div className="workbench">
        <aside>
          <h2>Building system</h2>
          <div className="bench-tools">{systems.map(s=><button key={s} aria-pressed={s===system} onClick={()=>changeSystem(s)}>{s}</button>)}</div>
          <p>{servers.join(' · ')}</p>
          {!model && <>
            <h2>Pieces</h2>
            <div className="bench-tools">{available.map(k=><button key={k} aria-pressed={tool===k && mode==='place'} onClick={()=>{setTool(k); setMode('place'); setMoving(null); setNotice('');}}>{k}</button>)}</div>
            <h2>Edit layout</h2>
            <div className="bench-tools">
              <button onClick={()=>setTurn((turn+1)%4)}><RotateCw size={15}/> {directions[turn]}</button>
              {(['move','remove'] as const).map(m=><button key={m} aria-pressed={mode===m} onClick={()=>{setMode(mode === m ? 'place' : m);setMoving(null);setNotice('');}}>{m==='move'?'Move':'Erase'}</button>)}
              <button onClick={undo} disabled={!history.length}><Undo2 size={15}/> Undo</button>
              <button onClick={()=>{commit({system,parts:[]});setMode('place');setMoving(null);}}>Clear all</button>
            </div>
            <p>{mode === 'place' ? edge(tool) ? 'Tap a square to build on its ' + directions[turn].toLowerCase() + ' edge. Rotate to pick another edge.' : 'Tap a square to place a piece. Placing another in its slot replaces it.' : 'Select a square. The chosen piece and edge take priority over other pieces.'}</p>
          </>}
        </aside>
        <section className="bench-editor">
          <div className="bench-tools">
            <button aria-pressed={!model} onClick={()=>setModel(false)}><Grid2X2 size={16}/> Plan</button>
            <button aria-pressed={model} onClick={()=>setModel(true)}><Box size={16}/> 3D</button>
            {!model && system!=='Vanilla' && <select aria-label="Floor level" value={level} onChange={e=>{setLevel(+e.target.value);if(tool==='Foundation')setTool('Floor');setMoving(null);setMode('place');setNotice('');}}>
              {Array.from({length:levels},(_,i)=><option key={i} value={i}>{i ? 'Level '+(i+1) : 'Ground'}</option>)}
            </select>}
          </div>
          <div className="bench-stage">
            {model ? <Model parts={parts}/> : <div className="bench-grid">
              {Array.from({length:size*size},(_,i)=>{
                const x=i%size,z=Math.floor(i/size);
                const items = parts.filter(p=>p.x===x&&p.z===z&&p.level===level);
                const label = String.fromCharCode(65+x)+(z+1)+' '+items.map(p=>p.kind+' '+directions[p.turn]).join(', ');
                return <button key={i} aria-label={label} title={label} onClick={()=>editCell(x,z)} data-moving={items.includes(moving!)}>
                  {items.map(p=><span key={slot(p)} className={'part '+p.kind} style={{transform:'rotate('+p.turn*90+'deg)'}} />)}
                  {edge(tool) && <span className="part ghost" style={{transform:'rotate('+turn*90+'deg)'}}/>}
                </button>;
              })}
            </div>}
          </div>
          <p role="status">{notice || (model ? 'Drag to orbit. Scroll or pinch to zoom.' : 'North is up. Gold marks doors and gates.')}</p>
          {link && <input readOnly value={link} aria-label="Plan link" onFocus={e=>e.target.select()} />}
        </section>
        <aside className="bench-bill">
          <h2>Materials</h2>
          <p>{parts.length} pieces across all levels</p>
          <dl>{Object.entries(total).map(([item,n])=><div key={item}><dt>{item}</dt><dd>{n}</dd></div>)}</dl>
          <h2>Parts list</h2>
          {Object.keys(recipes[system]).map(k=>{const n=parts.filter(p=>p.kind===k).length;return n ? <p key={k}>{n} × {k}</p> : null;})}
          <p className="bench-foot">Wood estimates exclude kits, tools and workbenches. {system==='BBP'?'Large T1 pieces with plank frames and wood infill.':system==='Expansion'?'Includes one code lock per door.':'Gates include wire.'} Recipes can vary by server. Check support, placement and exclusion zones in game.</p>
          <a href={sources[system]} target="_blank" rel="noreferrer">Recipe source ↗</a>
          <Link href="/rules/building">Building rules →</Link>
        </aside>
      </div>
    </div>
  );
}
