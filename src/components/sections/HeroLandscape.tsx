"use client";

import { useRef, type PointerEvent } from 'react';
import Image from 'next/image';

export function HeroLandscape() {
  const landscape = useRef<HTMLDivElement>(null);

  function move(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || !landscape.current ||
        !window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    landscape.current.style.setProperty('--scene-x', (x * 5) + 'deg');
    landscape.current.style.setProperty('--scene-y', (-y * 4) + 'deg');
  }

  function reset() {
    landscape.current?.style.removeProperty('--scene-x');
    landscape.current?.style.removeProperty('--scene-y');
  }

  return (
    <div className="v2-hero-stage" aria-hidden="true" onPointerMove={move} onPointerLeave={reset}>
      <div ref={landscape} className="v2-hero-scene">
        <Image
          src="/Images/frontier-v2.webp"
          alt=""
          fill
          preload
          sizes="(max-width: 760px) 100vw, (max-width: 1392px) 96vw, 1344px"
          unoptimized
          className="v2-hero-image"
        />
      </div>
    </div>
  );
}
