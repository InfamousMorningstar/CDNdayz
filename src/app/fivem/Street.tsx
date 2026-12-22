'use client';

import Image from 'next/image';
import { ChevronDown, Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const narrow = '(max-aspect-ratio: 7/10)';

function Plate({ name }: { name: 'hill' | 'glass' }) {
  const file = '/Images/fivem/' + name;
  const ext = name === 'hill' ? '.avif' : '.webp';
  return (
    <picture className={'five-' + name}>
      <source media={narrow} srcSet={file + '-sm' + ext} />
      <Image alt="" src={file + ext} fill unoptimized loading="eager" fetchPriority="high" />
    </picture>
  );
}

export function Street() {
  const art = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const host = art.current!;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const crop = matchMedia(narrow);
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData: boolean } }).connection;
    let cancel = () => {};
    let saveData = connection?.saveData;

    function networkChanged() {
      if (saveData === connection?.saveData) return;
      saveData = connection?.saveData;
      start();
    }

    function start() {
      cancel();
      if (motion.matches || saveData) return;

      const controller = new AbortController();
      const { signal } = controller;
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(loadScene);
      });

      async function loadScene() {
        const images = [...host.querySelectorAll('img')];
        await Promise.allSettled(images.map(img => img.decode()));
        if (signal.aborted) return;
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
        if (!gl) return;
        canvas.addEventListener('webglcontextlost', () => controller.abort(), { signal });
        try {
          const { paint } = await import('./scene');
          if (signal.aborted) gl.getExtension('WEBGL_lose_context')?.loseContext();
          else await paint(host, gl, signal, crop.matches);
        } catch {
          controller.abort();
        }
      }
      cancel = () => {
        cancelAnimationFrame(frame);
        controller.abort();
      };
    }

    start();
    crop.addEventListener('change', start);
    motion.addEventListener('change', start);
    connection?.addEventListener('change', networkChanged);
    return () => {
      cancel();
      crop.removeEventListener('change', start);
      motion.removeEventListener('change', start);
      connection?.removeEventListener('change', networkChanged);
    };
  }, []);

  function skip() {
    const scene = art.current!.parentElement!;
    const story = scene.parentElement!;
    const top = story.getBoundingClientRect().top + window.scrollY;
    const end = story.offsetHeight - scene.offsetHeight;
    window.scrollTo({ top: top + (window.scrollY - top > end * .8 ? 0 : end), behavior: 'smooth' });
  }

  return (
    <>
      <div className="five-art" ref={art} aria-hidden="true" data-paused={paused || undefined}>
        <Plate name="hill" />
        <Plate name="glass" />
      </div>
      <button className="five-skip" onClick={skip} aria-label="Move between street views">
        <ChevronDown size={22} aria-hidden="true" />
      </button>
      <button className="five-pause" onClick={() => setPaused(!paused)}
        aria-label={paused ? 'Play scene' : 'Pause scene'}>
        {paused ? <Play size={16} /> : <Pause size={16} />}
      </button>
    </>
  );
}
