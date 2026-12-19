"use client";

import { useEffect, useRef, type ComponentPropsWithoutRef, type PointerEvent } from 'react';

const motionQuery = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';

export function DepthScene({ children, className, ...props }: ComponentPropsWithoutRef<'div'>) {
  const scene = useRef<HTMLDivElement>(null);
  const frame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function move(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || !matchMedia(motionQuery).matches) return;
    const { clientX, clientY } = event;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const element = scene.current;
      if (!element) return;
      const bounds = element.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      element.style.setProperty('--depth-x', ((clientX - bounds.left) / bounds.width - 0.5) * 9 + 'deg');
      element.style.setProperty('--depth-y', (0.5 - (clientY - bounds.top) / bounds.height) * 7 + 'deg');
    });
  }

  function reset() {
    cancelAnimationFrame(frame.current);
    scene.current?.style.removeProperty('--depth-x');
    scene.current?.style.removeProperty('--depth-y');
  }

  return (
    <div {...props} ref={scene} className={className} onPointerMove={move} onPointerLeave={reset} onPointerCancel={reset}>
      {children}
    </div>
  );
}
