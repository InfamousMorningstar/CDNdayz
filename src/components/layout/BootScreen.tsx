"use client";

import { useEffect, useRef } from 'react';
import { Wordmark } from './Wordmark';
import './boot.css';

/** Seconds. Long enough for one good swing even if everything is cached. */
const SWAY = 1.54;
const SETTLE = 0.95;

// Runs before React so the screen is there straight away, and so you can skip it or
// it can time out even if React is slow. Only once per visit.
// "docking" is when the compass moves up into the header.
const START = `(function(){
  const root = document.documentElement;
  try {
    if (sessionStorage.getItem('cdn-boot')) return;
    sessionStorage.setItem('cdn-boot', '1');
  } catch { return }

  const all = new AbortController(), on = { signal: all.signal, capture: true };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const limit = setTimeout(dock, still ? 5650 : 4200), hard = setTimeout(end, 6000);
  root.dataset.boot = 'loading';

  function end() {
    all.abort();
    clearTimeout(limit);
    clearTimeout(hard);
    delete root.dataset.boot;
    delete root.dataset.dockAt;
  }
  function skip() {
    if (root.dataset.boot === 'skipped') return;
    root.dataset.boot = 'skipped';
    setTimeout(end, 160);
  }
  function dock() {
    if (root.dataset.boot !== 'loading') return;
    clearTimeout(limit);
    const el = document.querySelector(still ? '.boot' : '.v2-compass');
    if (!el) return end();
    el.addEventListener('transitionend', e => {
      if (e.target === el && !e.pseudoElement && e.propertyName === (still ? 'opacity' : 'translate')) end();
    }, on);
    root.dataset.dockAt = performance.now();
    root.dataset.boot = 'docking';
  }
  window.addEventListener('wheel', e => {
    if (root.dataset.boot === 'loading') e.preventDefault();
  }, { ...on, passive: false });
  window.addEventListener('keydown', skip, on);
  window.addEventListener('click', skip, on);
  window.addEventListener('cdn-boot-ready', dock, on);
})()`;

/** Done when the image is ready to show, or broken. Either way we stop waiting. */
function settled(image: HTMLImageElement) {
  if (image.complete) return image.decode().catch(() => {});
  return new Promise<void>(resolve => {
    image.addEventListener('load', () => image.decode().then(resolve, () => resolve()), { once: true });
    image.addEventListener('error', () => resolve(), { once: true });
  });
}

/** Where the arrow is after `t` seconds, in % left or right of the middle.
    Worked out from scratch every frame so it looks the same at 60 or 240 fps. */
function needle(t: number, dock: number, arrivals: number[], total: number) {
  const swaying = Math.min(t, dock);
  const caught = t - swaying;
  const w = 2 * Math.PI / 1.9;

  // Starts with big swings, and every image that loads makes them a bit smaller.
  let reach = 0;
  let reachSpeed = 0;
  function pull(amount: number, age: number, rate: number) {
    const fade = Math.exp(-rate * age);
    reach += amount * (1 - (1 + rate * age) * fade);
    reachSpeed += amount * rate ** 2 * age * fade;
  }
  pull(34, swaying, 9);
  for (const at of arrivals) if (at <= swaying) pull(-12 / total, swaying - at, 4);

  const x = reach * Math.sin(w * swaying);
  const speed = reachSpeed * Math.sin(w * swaying) + reach * w * Math.cos(w * swaying);

  // Now a spring pulls it to the middle, starting at the same spot and speed so there's no jump.
  const u = Math.min(1, caught / SETTLE);
  const taper = (1 - u) ** 2 * (1 + 2 * u);
  const phase = 6 * caught;
  return taper * Math.exp(-4 * caught) * (x * Math.cos(phase) + (4 * x + speed) / 6 * Math.sin(phase));
}

/** Loading screen. The compass from the header swings around in the middle while
    the homepage images load, then goes back up to the header. */
export function BootScreen() {
  const count = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.boot !== 'loading') return;

    const compass = document.querySelector<HTMLElement>('.v2-compass');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let stopped = false;

    function start() {
      // Load everything now so nothing pops in later. Same image twice counts once.
      const images = new Map<string, Promise<void>[]>();
      for (const image of document.images) {
        image.loading = 'eager';
        const group = images.get(image.src) ?? [];
        group.push(settled(image));
        images.set(image.src, group);
      }

      const began = performance.now();
      const arrivals: number[] = [];

      function draw() {
        if (stopped || !root.dataset.boot || root.dataset.boot === 'skipped') return;
        const t = (performance.now() - began) / 1000;
        if (root.dataset.boot === 'loading' && arrivals.length === images.size && t >= SWAY) {
          window.dispatchEvent(new Event('cdn-boot-ready'));
        }
        const dock = root.dataset.dockAt ? (Number(root.dataset.dockAt) - began) / 1000 : Infinity;
        compass?.style.setProperty('--sway', `${needle(t, dock, arrivals, images.size).toFixed(3)}%`);
        if (t < dock + SETTLE) frame = requestAnimationFrame(draw);
      }

      for (const group of images.values()) {
        void Promise.all(group).then(() => {
          if (stopped || root.dataset.boot !== 'loading') return;
          arrivals.push((performance.now() - began) / 1000);
          if (still && count.current) count.current.textContent = `${arrivals.length} of ${images.size} images`;
          if (still && arrivals.length === images.size) window.dispatchEvent(new Event('cdn-boot-ready'));
        });
      }
      if (!still) frame = requestAnimationFrame(draw);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      document.removeEventListener('DOMContentLoaded', start);
    };
  }, []);

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: START }} />
      <div className="boot">
        <p className="sr-only" role="status">Loading CDN DayZ. Press any key to skip.</p>
        <p className="boot-name" aria-hidden="true"><Wordmark /></p>
        <p ref={count} className="boot-count" aria-hidden="true" />
        {/* No onClick, the script above handles it. */}
        <button type="button" className="boot-skip">Skip</button>
      </div>
    </>
  );
}
