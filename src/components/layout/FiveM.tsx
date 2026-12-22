import { bends } from './bends';

export function FiveM() {
  return (
    <svg className="five-sign" viewBox="0 0 300 116" fill="none" stroke="currentColor"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g transform="rotate(-6 150 58)">
        {bends.map(d => <path key={d} d={d} />)}
      </g>
    </svg>
  );
}
