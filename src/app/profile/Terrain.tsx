'use client';

import { useEffect, useRef } from 'react';
import type { Land } from './hills';

export function Terrain({ land }: { land: Land }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const node = canvas.current!;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let gone = false;
    let stop: (() => void) | undefined;

    async function start() {
      stop?.();
      stop = undefined;
      try {
        const { draw } = await import('./hills');
        if (gone) return;
        stop = draw(node, node.closest<HTMLElement>('.trail')!, land, motion.matches);
        node.dataset.ready = '';
      } catch {
        // No WebGL. The sky behind it still looks fine.
      }
    }

    start();
    motion.addEventListener('change', start);
    return () => {
      gone = true;
      motion.removeEventListener('change', start);
      stop?.();
    };
  }, [land]);

  return <div className="trail-ground" aria-hidden="true"><div className="trail-view"><canvas ref={canvas} /></div></div>;
}
