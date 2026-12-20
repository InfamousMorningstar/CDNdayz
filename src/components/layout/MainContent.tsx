"use client";

import { useRef, type ReactNode } from 'react';

export function MainContent({ children }: { children: ReactNode }) {
  const pressed = useRef<Element | null>(null);

  function release() {
    pressed.current?.removeAttribute('data-pressed');
    pressed.current = null;
  }

  return (
    <main
      id="main-content"
      className="flex-1 relative z-10"
      onPointerDown={event => {
        // On phones :active can kick in after you've already let go.
        if (!event.isPrimary || event.pointerType !== 'touch') return;
        pressed.current = (event.target as Element).closest('a[href], button:enabled, summary');
        pressed.current?.setAttribute('data-pressed', '');
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onClick={event => {
        const filter = (event.target as Element).closest('button[aria-pressed="false"][aria-controls]');
        if (!filter || !matchMedia('(pointer: coarse) and (prefers-reduced-motion: no-preference)').matches) return;
        document.getElementById(filter.getAttribute('aria-controls')!)?.animate(
          [{ opacity: .72, transform: 'translateY(3px)' }, { opacity: 1, transform: 'none' }],
          { duration: 170, easing: 'ease-out' },
        );
      }}
    >
      {children}
    </main>
  );
}
