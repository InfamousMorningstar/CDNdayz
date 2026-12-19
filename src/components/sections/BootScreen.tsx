"use client";

import { useEffect, useRef } from 'react';
import './boot.css';

const TITLE = 'CDN DayZ';
const GLYPHS = '%#$@&/<>0173XZKVN';
const MIN_MS = 1200;
const MAX_MS = 6000;

// Runs while the page is parsed, so the first paint is already the boot screen.
// Once per visit, and it opens by itself if the app never starts. Client-side
// navigation does not run inline scripts, so returning home never replays it.
const START = `(function(){var d=document.documentElement;try{if(sessionStorage.getItem('cdn-boot'))return;sessionStorage.setItem('cdn-boot','1')}catch(e){return}d.dataset.boot='';setTimeout(function(){delete d.dataset.boot},9000)})()`;

/** "/_next/image?url=%2FImages%2Fmaps%2Fsakhal.webp&w=750" becomes "sakhal". */
function assetName(src: string) {
  const path = decodeURIComponent(src).split('url=').pop()!.split('&')[0];
  return path.split('/').pop()!.split('.')[0].replace(/-v\d+$/, '').toLowerCase();
}

function loaded(image: HTMLImageElement) {
  if (image.complete) return image.decode().catch(() => {});
  return new Promise<void>(resolve => {
    image.addEventListener('load', () => image.decode().then(resolve, () => resolve()), { once: true });
    image.addEventListener('error', () => resolve(), { once: true });
  });
}

export function BootScreen() {
  const screen = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLParagraphElement>(null);
  const file = useRef<HTMLSpanElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const overlay = screen.current;
    if (!overlay || !('boot' in root.dataset)) return;

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Below-the-fold images are lazy. Fetch them all now, while the screen is
    // up, and count an image used twice only once.
    const images: HTMLImageElement[] = [];
    for (const image of document.images) {
      image.loading = 'eager';
      if (!images.some(other => other.src === image.src)) images.push(image);
    }
    const began = performance.now();
    let done = 0;
    let shown = 0;
    let frame = 0;
    let leaving: ReturnType<typeof setTimeout> | undefined;
    let closed = false;

    function close() {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(frame);
      clearTimeout(limit);
      write(title.current, TITLE);
      overlay!.dataset.leaving = '';
      leaving = setTimeout(() => { delete root.dataset.boot; }, still ? 200 : 620);
    }

    function write(element: HTMLElement | null, text: string) {
      if (!element) return;
      element.textContent = text;
      // The coloured glitch layers are drawn from this attribute.
      if (element === title.current) element.dataset.text = text;
    }

    function draw(now: number) {
      const elapsed = now - began;
      const progress = images.length ? done / images.length : 1;
      shown += (progress - shown) * 0.14;
      if (progress - shown < 0.004) shown = progress;
      bar.current?.style.setProperty('transform', `scaleX(${shown})`);
      write(count.current, `${String(done).padStart(2, '0')}/${String(images.length).padStart(2, '0')}`);
      if (!still) {
        const settled = Math.floor(Math.min(1, elapsed / 800) * TITLE.length);
        write(title.current, [...TITLE].map((letter, i) =>
          i < settled || letter === ' ' ? letter : GLYPHS[Math.floor(elapsed / 55 + i * 5) % GLYPHS.length]).join(''));
      }
      if (shown === 1 && elapsed >= MIN_MS) close();
      else frame = requestAnimationFrame(draw);
    }

    for (const image of images) {
      void loaded(image).then(() => {
        done++;
        write(file.current, assetName(image.src));
      });
    }
    const limit = setTimeout(close, MAX_MS);
    frame = requestAnimationFrame(draw);
    window.addEventListener('keydown', close);
    overlay.addEventListener('pointerdown', close);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(limit);
      clearTimeout(leaving);
      window.removeEventListener('keydown', close);
      overlay.removeEventListener('pointerdown', close);
      if (closed) delete root.dataset.boot;
    };
  }, []);

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: START }} />
      <div ref={screen} className="boot">
        <p className="sr-only" role="status">Loading CDN DayZ. Press any key to skip.</p>
        <div className="boot-inner" aria-hidden="true">
          <p className="boot-command"><span>$</span> ./survive --together</p>
          <p ref={title} className="boot-title" data-text={TITLE}>{TITLE}</p>
          <div className="boot-bar"><span ref={bar} /></div>
          <p className="boot-log"><span>loading <span ref={file}>world</span></span><span ref={count}>00/00</span></p>
        </div>
      </div>
    </>
  );
}
