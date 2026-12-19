"use client";

import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';

const glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%&*+';
const motionAllowed = '(prefers-reduced-motion: no-preference)';

export function ScrambleText({ label }: { label: string }) {
  const wrapper = useRef<HTMLSpanElement>(null);
  const output = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = wrapper.current;
    const visual = output.current;
    const host = element?.closest('a, button');
    if (!element || !visual || !host) return;

    let interval: ReturnType<typeof setInterval> | undefined;
    const motion = matchMedia(motionAllowed);

    const stop = () => {
      clearInterval(interval);
      visual.textContent = label;
      delete element.dataset.scrambling;
    };

    const start = () => {
      if (!motion.matches) return;
      stop();
      element.dataset.scrambling = '';
      const letters = Array.from(label);
      const began = performance.now();
      const duration = Math.min(620, Math.max(300, letters.length * 43));
      const tick = () => {
        const progress = (performance.now() - began) / duration;
        if (progress >= 1) {
          stop();
          return;
        }
        const reveal = Math.floor(progress * letters.length);
        visual.textContent = letters.map((letter, index) => {
          if (index < reveal || !/[a-z0-9]/i.test(letter)) return letter;
          return glyphs[Math.floor(Math.random() * glyphs.length)];
        }).join('');
      };
      tick();
      interval = setInterval(tick, 29);
    };

    function onEnter(event: Event) {
      if ((event as PointerEvent).pointerType === 'mouse') start();
    }

    const onFocus = () => {
      if (host.matches(':focus-visible')) start();
    };

    host.addEventListener('pointerenter', onEnter);
    host.addEventListener('pointerleave', stop);
    host.addEventListener('focus', onFocus);
    host.addEventListener('blur', stop);
    motion.addEventListener('change', stop);
    return () => {
      stop();
      host.removeEventListener('pointerenter', onEnter);
      host.removeEventListener('pointerleave', stop);
      host.removeEventListener('focus', onFocus);
      host.removeEventListener('blur', stop);
      motion.removeEventListener('change', stop);
    };
  }, [label]);

  return (
    <span ref={wrapper} className="nav-scramble">
      <span className="sr-only">{label}</span>
      <span className="nav-scramble-measure" aria-hidden="true">{label}</span>
      <span ref={output} className="nav-scramble-visual" aria-hidden="true">{label}</span>
    </span>
  );
}

export function ScrambleLink({ href, label, icon: Icon, onClick, ariaCurrent }: {
  href: string;
  label: string;
  icon?: LucideIcon;
  onClick?: () => void;
  ariaCurrent?: 'page';
}) {
  return (
    <Link href={href} aria-current={ariaCurrent} onClick={onClick}>
      {Icon && <Icon size={17} aria-hidden="true" />}
      <ScrambleText label={label} />
    </Link>
  );
}
