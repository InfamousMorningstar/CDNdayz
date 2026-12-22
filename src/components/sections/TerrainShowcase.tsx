"use client";

import { useEffect, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Pause, Play } from 'lucide-react';

const terrains = [
  { map: 'Sakhal', description: 'Frozen volcanic coast', image: '/Images/sakhal-v2.webp' },
  { map: 'Chernarus', description: 'Coastal towns and inland military', image: '/Images/maps/chernarus.webp', focus: '60% 50%' },
  { map: 'Namalsk', description: 'Snowbound industrial frontier', image: '/Images/namalsk-v2.webp' },
  { map: 'Deer Isle', description: 'Wooded islands and buried secrets', image: '/Images/maps/deerisle.webp', focus: '62% 42%' },
  { map: 'Nasdara', description: 'Arid settlements and badlands', image: '/Images/nasdara-v2.webp' },
  { map: 'Livonia', description: 'Riverside forests and farmland', image: '/Images/maps/livonia.webp', focus: '60% 50%' },
  { map: 'Hashima', description: 'Hardcore harbor city', image: '/Images/maps/hashima.webp', focus: '57% 53%' },
  { map: 'Bitterroot', description: 'Montana backcountry', image: '/Images/maps/bitterroot.webp', focus: '74% 50%' },
  { map: 'Banov', description: 'Slovak hills and castle ruins', image: '/Images/maps/banov.webp', focus: '60% 50%' },
];

const SECONDS_PER_TILE = 10;
const DURATION = terrains.length * SECONDS_PER_TILE * 1000;
const wrap = (time: number) => ((time % DURATION) + DURATION) % DURATION;

/** The maps are on the page twice. Slide one full set over, then loop. */
export function TerrainShowcase() {
  const rail = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const roll = useRef<Animation | null>(null);
  const held = useRef({ paused: false, hover: false, focus: false, drag: false, visible: false });
  const frame = useRef(0);
  const drag = useRef({ x: 0, lastX: 0, lastAt: 0, time: 0, speed: 0, moved: false });
  const [paused, setPaused] = useState(false);

  /** Speed up and slow down gently instead of just stopping. */
  function settle() {
    cancelAnimationFrame(frame.current);
    const animation = roll.current;
    if (!animation) return;
    const { visible, ...holds } = held.current;
    if (!visible) {
      animation.pause();
      return;
    }
    const target = Object.values(holds).some(Boolean) ? 0 : 1;
    if (target && animation.playState !== 'running') {
      animation.playbackRate = 0;
      animation.play();
    }
    const step = () => {
      const rate = animation.playbackRate + (target - animation.playbackRate) * 0.12;
      if (Math.abs(target - rate) < 0.02) {
        animation.playbackRate = target;
        if (!target) animation.pause();
        return;
      }
      animation.playbackRate = rate;
      frame.current = requestAnimationFrame(step);
    };
    step();
  }

  useEffect(() => {
    const strip = rail.current;
    const tiles = track.current;
    if (!strip || !tiles) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');

    function start() {
      cancelAnimationFrame(frame.current);
      roll.current?.cancel();
      roll.current = reduced.matches ? null : tiles!.animate(
        [{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(-50%, 0, 0)' }],
        { duration: DURATION, iterations: Infinity },
      );
      roll.current?.pause();
      settle();
    }

    const observer = new IntersectionObserver(([entry]) => {
      held.current.visible = entry.isIntersecting;
      if (entry.isIntersecting) strip.dataset.seen = '';
      settle();
    }, { threshold: 0.15 });

    // Lazy images only start loading once a map slides in, so it would show up empty.
    const nearby = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      for (const image of tiles.querySelectorAll('img')) image.loading = 'eager';
      nearby.disconnect();
    }, { rootMargin: '800px' });

    start();
    observer.observe(strip);
    nearby.observe(strip);
    reduced.addEventListener('change', start);
    return () => {
      observer.disconnect();
      nearby.disconnect();
      reduced.removeEventListener('change', start);
      cancelAnimationFrame(frame.current);
      roll.current?.cancel();
    };
  }, []);

  function hold(key: 'hover' | 'focus' | 'drag', value: boolean) {
    held.current[key] = value;
    settle();
  }

  /** Move by this many pixels. Dragging right is positive. */
  function shift(from: number, pixels: number) {
    const animation = roll.current;
    const width = (track.current?.offsetWidth ?? 0) / 2;
    if (animation && width) animation.currentTime = wrap(from - pixels / width * DURATION);
  }

  function pointerDown(event: PointerEvent) {
    if (!roll.current || event.button !== 0) return;
    cancelAnimationFrame(frame.current);
    drag.current = { x: event.clientX, lastX: event.clientX, lastAt: event.timeStamp, speed: 0, moved: false,
      time: Number(roll.current.currentTime ?? 0) };
    held.current.drag = true;
    roll.current.pause();
  }

  function pointerMove(event: PointerEvent) {
    const d = drag.current;
    if (!held.current.drag) return;
    const distance = event.clientX - d.x;
    if (!d.moved && Math.abs(distance) < 7) return;
    if (!d.moved) {
      d.moved = true;
      rail.current?.setPointerCapture(event.pointerId);
    }
    const elapsed = event.timeStamp - d.lastAt;
    if (elapsed > 0) d.speed = 0.7 * ((event.clientX - d.lastX) / elapsed) + 0.3 * d.speed;
    d.lastX = event.clientX;
    d.lastAt = event.timeStamp;
    shift(d.time, distance);
  }

  function pointerEnd(event: PointerEvent) {
    if (!held.current.drag) return;
    // Let a flick glide for a bit, then go back to the normal speed.
    let speed = event.timeStamp - drag.current.lastAt < 80 ? drag.current.speed : 0;
    let last = performance.now();
    const coast = (now: number) => {
      const elapsed = Math.min(40, now - last);
      last = now;
      speed *= Math.exp(-elapsed / 260);
      if (Math.abs(speed) < 0.03) {
        hold('drag', false);
        return;
      }
      shift(Number(roll.current?.currentTime ?? 0), speed * elapsed);
      frame.current = requestAnimationFrame(coast);
    };
    frame.current = requestAnimationFrame(coast);
  }

  function keepDragFromOpening(event: MouseEvent) {
    if (!drag.current.moved) return;
    event.preventDefault();
    event.stopPropagation();
    drag.current.moved = false;
  }

  function reveal(event: FocusEvent<HTMLElement>) {
    if (!event.target.matches(':focus-visible')) return;
    hold('focus', true);
    const tile = event.target.closest<HTMLElement>('.terrain-tile');
    const strip = rail.current;
    if (tile && strip) shift(0, strip.clientWidth * 0.12 - tile.offsetLeft);
  }

  const tiles = (copy: boolean) => terrains.map(({ map, description, image, focus }) => (
    <li key={(copy ? 'copy-' : '') + map} aria-hidden={copy || undefined}>
      <Link href={{ pathname: '/servers', query: { map }, hash: 'server-directory' }} className="terrain-tile" tabIndex={copy ? -1 : undefined} draggable={false}>
        <Image src={image} alt="" fill sizes="(max-width: 700px) 560px, 720px" draggable={false} style={{ objectPosition: focus }} />
        <div><h3>{map}</h3><p>{description}</p></div>
        <ArrowUpRight size={20} aria-hidden="true" />
      </Link>
    </li>
  ));

  return (
    <section className="terrain-showcase" aria-labelledby="terrain-title">
      <div className="v2-shell v2-section-heading">
        <div>
          <h2 id="terrain-title">Pick your terrain.</h2>
          <p>Nine worlds to survive on CDN DayZ.</p>
        </div>
        <div className="terrain-actions">
          <Link href="/maps" className="v2-text-link">Explore maps <ArrowRight size={17} aria-hidden="true" /></Link>
          <button type="button" className="v2-icon-button terrain-pause" aria-label={paused ? 'Resume moving maps' : 'Pause moving maps'} onClick={() => {
            held.current.paused = !paused;
            setPaused(!paused);
            settle();
          }}>
            {paused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}
          </button>
        </div>
      </div>
      <div
        ref={rail}
        className="terrain-rail"
        onPointerEnter={event => { if (event.pointerType === 'mouse') hold('hover', true); }}
        onPointerLeave={event => { if (event.pointerType === 'mouse') hold('hover', false); }}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerEnd}
        onPointerCancel={pointerEnd}
        onClickCapture={keepDragFromOpening}
        onFocus={reveal}
        onBlur={() => hold('focus', false)}
      >
        <div ref={track} className="terrain-track">
          <ul>{tiles(false)}</ul>
          <ul className="terrain-copy">{tiles(true)}</ul>
        </div>
      </div>
    </section>
  );
}
