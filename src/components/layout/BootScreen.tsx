"use client";

import { useEffect, useRef } from 'react';
import './boot.css';

/** Long enough for a good swing, even when every image is already cached. */
const SWAY = 1.54;
const SETTLE = 0.95;

// Runs while the page is parsed, so the first paint is already this screen and
// it can be skipped, or time out, before the app has started. Once per visit.
// Client-side navigation does not run inline scripts, so returning home never
// replays it. "docking" is the compass travelling up to its place in the header.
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

/** Resolves once the image can be painted, or has failed. */
function settled(image: HTMLImageElement) {
  if (image.complete) return image.decode().catch(() => {});
  return new Promise<void>(resolve => {
    image.addEventListener('load', () => image.decode().then(resolve, () => resolve()), { once: true });
    image.addEventListener('error', () => resolve(), { once: true });
  });
}

/** Where the marker is `t` seconds in, as a percentage of the scale either side
    of the centre. It is worked out from the start each time, so the motion is
    the same at any frame rate. Its speed never jumps, when an image arrives or
    when the centre finally catches it at `dock`. */
function needle(t: number, dock: number, arrivals: number[], total: number) {
  const swaying = Math.min(t, dock);
  const caught = t - swaying;
  const w = 2 * Math.PI / 1.9;

  // Wide swings to begin with. Each image that arrives pulls them in a little.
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

  // A damped spring takes over at exactly that position and speed.
  const u = Math.min(1, caught / SETTLE);
  const taper = (1 - u) ** 2 * (1 + 2 * u);
  const phase = 6 * caught;
  return taper * Math.exp(-4 * caught) * (x * Math.cos(phase) + (4 * x + speed) / 6 * Math.sin(phase));
}

/** The header's compass hunts for its bearing at the centre of the screen while
    the homepage images load, then travels up to its place. */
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
      // Below-the-fold images are lazy. Fetch them all now, while the screen is
      // up, and count an image used twice only once.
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
        <p className="boot-name" aria-hidden="true">CDN DayZ</p>
        <p ref={count} className="boot-count" aria-hidden="true" />
        {/* The inline script listens for the click, so this works before React does. */}
        <button type="button" className="boot-skip">Skip</button>
      </div>
    </>
  );
}
