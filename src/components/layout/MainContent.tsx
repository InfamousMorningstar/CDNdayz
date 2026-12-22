"use client";

import { useEffect, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.22, .8, .28, 1)';

/** The page we're about to open, if the click is one we should animate. */
function nextPage(event: globalThis.MouseEvent) {
  const link = (event.target as Element).closest('a');
  if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  if ((link.target && link.target !== '_self') || link.hasAttribute('download')) return null;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin || url.pathname === location.pathname || /^\/(api|_next)\/|\.\w+$/.test(url.pathname)) return null;
  return url.pathname + url.search + url.hash;
}

export function MainContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const main = useRef<HTMLElement>(null);
  const pressed = useRef<Element | null>(null);
  const shown = useRef(pathname);
  const leaving = useRef<Animation[]>([]);

  // Page switches. The old page eases out while the next one loads. The header never moves.
  useEffect(() => {
    let timer = 0;
    function leave(event: globalThis.MouseEvent) {
      const href = nextPage(event);
      if (!href || still()) return;
      // Stops the normal jump. Click handlers on the link still run.
      event.preventDefault();
      if (leaving.current.length) return router.push(href);
      router.prefetch(href);
      leaving.current = [main.current!, document.querySelector('.v2-footer')!].map(part => part.animate(
        [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px)' }],
        { duration: 200, easing: 'cubic-bezier(.4, 0, .7, .4)', fill: 'forwards' },
      ));
      window.setTimeout(() => router.push(href), 190);
      // If the page never shows up, bring this one back.
      timer = window.setTimeout(() => {
        leaving.current.forEach(animation => animation.cancel());
        leaving.current = [];
      }, 8000);
    }
    document.addEventListener('click', leave, true);
    return () => {
      document.removeEventListener('click', leave, true);
      window.clearTimeout(timer);
    };
  }, [router, pathname]);

  useLayoutEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    leaving.current.forEach(animation => animation.cancel());
    leaving.current = [];
    const arriving = [main.current!, document.querySelector('.v2-footer')!].map(part => part.animate(
      still() ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }],
      { duration: still() ? 160 : 520, easing: EASE, fill: 'backwards' },
    ));
    // Big pages take a moment to draw. Wait for a quick frame, or half the fade is gone before you see it.
    arriving.forEach(animation => animation.pause());
    const play = () => {
      window.clearTimeout(fallback);
      arriving.forEach(animation => animation.play());
    };
    // Frames stop in a background tab, so don't leave the page invisible.
    const fallback = window.setTimeout(play, 600);
    let frame = 0;
    let last = performance.now();
    let quick = 0;
    function settle(now: number) {
      quick = now - last < 25 ? quick + 1 : 0;
      last = now;
      if (arriving[0].playState !== 'paused') return;
      if (quick === 3) play();
      else frame = requestAnimationFrame(settle);
    }
    frame = requestAnimationFrame(settle);
    return () => {
      window.clearTimeout(fallback);
      cancelAnimationFrame(frame);
    };
  }, [pathname]);

  function release() {
    pressed.current?.removeAttribute('data-pressed');
    pressed.current = null;
  }

  // Tabs inside a page. The highlight slides over and the new content eases in.
  function switchTab(event: MouseEvent) {
    const tab = (event.target as Element).closest('button[aria-pressed="false"]');
    if (!tab || still()) return;
    const old = tab.parentElement!.querySelector(':scope > button[aria-pressed="true"]');
    if (old && tab.closest('.tabs')) {
      const from = old.getBoundingClientRect(), to = tab.getBoundingClientRect();
      tab.animate([{
        transformOrigin: '0 0',
        transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.width / to.width}, ${from.height / to.height})`,
      }, { transformOrigin: '0 0', transform: 'none' }], { duration: 380, easing: EASE, pseudoElement: '::before' });
    }
    const id = tab.getAttribute('aria-controls');
    if (id) document.getElementById(id)?.animate(
      [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE },
    );
  }

  return (
    <main
      ref={main}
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
      onClick={switchTab}
    >
      {children}
    </main>
  );
}
