"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Hammer, ArrowUpRight, BookOpen, CalendarDays, ChevronDown, Compass, Crosshair,
  Map, Moon, Mountain, Package, RadioTower, RefreshCw, ScrollText, HeartHandshake,
  Sun, TentTree, Wrench,
} from 'lucide-react';
import { FiveM } from '@/components/layout/FiveM';
import { BootScreen } from '@/components/layout/BootScreen';
import { Wordmark } from '@/components/layout/Wordmark';
import { useTheme } from '@/components/layout/ThemeProvider';
import { DiscordLink } from '@/components/ui/DiscordLink';
import { DISCORD_INVITE_URL } from '@/lib/links';

const mainLinks = [
  { href: '/servers', label: 'Servers', icon: RadioTower },
  { href: '/events', label: 'Events', icon: CalendarDays },
  { href: '/wipe-info', label: 'Wipes', icon: RefreshCw },
  { href: '/rules', label: 'Rules', icon: ScrollText },
];

const resourceLinks = [
  { href: '/profile', label: 'Your season', icon: Mountain },
  { href: '/new-player', label: 'New player guide', icon: TentTree },
  { href: '/maps', label: 'Maps', icon: Map },
  { href: '/terje-wiki', label: 'Mod wiki', icon: BookOpen },
  { href: '/planner', label: 'Base planner', icon: Hammer },
  { href: '/features', label: 'Server mods', icon: Package },
  { href: '/dayz-error-codes', label: 'Error help', icon: Wrench },
  { href: '/pvp-scoreboard', label: 'PvP scoreboard', icon: Crosshair },
  { href: '/store', label: 'Support CDN', icon: HeartHandshake },
];

// Swipe up to close the menu. If the menu itself can scroll, let it scroll instead.
function trackSwipe(nav: HTMLElement, header: HTMLElement, close: () => void) {
  const scroll = nav.querySelector<HTMLElement>('.v2-menu-scroll')!;
  let start: Touch | undefined;
  let height = 0, lastY = 0, lastTime = 0, speed = 0, dy = 0;

  function begin(event: TouchEvent) {
    if (event.touches.length !== 1) return finish();
    if (scroll.contains(event.target as Node) && scroll.scrollHeight > scroll.clientHeight) return;
    start = event.touches[0];
    height = nav.offsetHeight;
    lastY = start.clientY;
    lastTime = event.timeStamp;
    speed = dy = 0;
  }

  function move(event: TouchEvent) {
    if (!start || !event.cancelable) return;
    const finger = event.touches[0];
    const distance = finger.clientY - start.clientY;
    if (!dy && Math.abs(distance) < 6) return;
    if (!dy && Math.abs(finger.clientX - start.clientX) > Math.abs(distance)) return finish();
    event.preventDefault();
    if (!dy) {
      nav.querySelector('[data-pressed]')?.removeAttribute('data-pressed');
      header.dataset.dragging = '';
    }
    const dt = Math.max(1, event.timeStamp - lastTime);
    speed = .6 * (finger.clientY - lastY) / dt + .4 * speed;
    lastY = finger.clientY;
    lastTime = event.timeStamp;
    dy = distance;
    const pull = dy < 0 ? Math.max(dy, -height) : 18 * dy / (dy + 90);
    header.style.setProperty('--pull', pull + 'px');
    header.style.setProperty('--dim', String(Math.min(1, 1 + pull / height)));
  }

  function finish(event?: TouchEvent) {
    if (start && event?.type === 'touchend' && dy < -12) {
      // Project the release briefly. A finger held still has no momentum.
      const momentum = event.timeStamp - lastTime < 85 ? Math.max(0, -speed) * 180 : 0;
      if (-dy + momentum > Math.min(height * .3, 144)) {
        nav.dataset.swiped = '';
        close();
      }
    }
    start = undefined;
    delete header.dataset.dragging;
    header.style.removeProperty('--pull');
    header.style.removeProperty('--dim');
  }

  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  nav.addEventListener('touchstart', begin, { ...options, passive: true });
  nav.addEventListener('touchmove', move, { ...options, passive: false });
  nav.addEventListener('touchend', finish, options);
  nav.addEventListener('touchcancel', finish, options);
  return () => {
    listeners.abort();
    finish();
  };
}

export function Navbar() {
  const pathname = usePathname();
  const { theme, toggle } = useTheme();
  const [openMenu, setOpenMenu] = useState<{ kind: 'resources' | 'mobile'; path: string } | null>(null);
  const menu = openMenu?.path === pathname ? openMenu.kind : null;
  const mobileOpen = menu === 'mobile';
  const headerRef = useRef<HTMLElement>(null);
  const panel = useRef<HTMLElement>(null);
  const resourcesButton = useRef<HTMLButtonElement>(null);
  const mobileButton = useRef<HTMLButtonElement>(null);
  const touchToggle = useRef(false);
  const logoTap = useRef({ last: 0, count: 0 });

  useEffect(() => {
    const header = headerRef.current!;
    const nav = panel.current!;
    // The compass sits on the bottom edge of the menu, so it needs to know how tall it is.
    const observer = new ResizeObserver(() => {
      header.style.setProperty('--menu-height', nav.offsetHeight + 'px');
    });
    observer.observe(nav);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!menu) return;

    function closeOutside(event: PointerEvent) {
      if (!headerRef.current?.contains(event.target as Node)) setOpenMenu(null);
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpenMenu(null);
      (menu === 'mobile' ? mobileButton : resourcesButton).current?.focus();
    }

    // Close the menu if you tab out of it.
    function closeOnFocusOut(event: FocusEvent) {
      const next = event.target as Node | null;
      if (next && !headerRef.current?.contains(next)) setOpenMenu(null);
    }

    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('focusin', closeOnFocusOut);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('focusin', closeOnFocusOut);
    };
  }, [menu]);

  useEffect(() => {
    if (!mobileOpen) return;
    const breakpoint = matchMedia('(max-width: 920px)');
    const close = () => setOpenMenu(null);
    breakpoint.addEventListener('change', close);
    window.addEventListener('popstate', close);
    const detach = trackSwipe(panel.current!, headerRef.current!, close);
    return () => {
      breakpoint.removeEventListener('change', close);
      window.removeEventListener('popstate', close);
      detach();
    };
  }, [mobileOpen]);

  function toggleMobile() {
    setOpenMenu(current => current?.kind === 'mobile' && current.path === pathname ? null : { kind: 'mobile', path: pathname });
  }

  // Build the links once. Opening the menu shouldn't redo them or preload 12 pages.
  const links = useMemo(() => {
    function render(items: typeof mainLinks, mobile = false) {
      return items.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          prefetch={mobile ? false : undefined}
          aria-current={pathname === href || pathname.startsWith(href + '/') ? 'page' : undefined}
          onClick={() => setOpenMenu(null)}
        >
          <Icon size={17} aria-hidden="true" /> {label}
        </Link>
      ));
    }
    const fivem = (mobile = false) => (
      <Link href="/fivem" className="five-link" aria-label="FiveM, coming soon" prefetch={mobile ? false : undefined}
        aria-current={pathname === '/fivem' ? 'page' : undefined} onClick={() => setOpenMenu(null)}>
        <FiveM />{mobile && <small>Coming soon</small>}
      </Link>
    );
    return {
      fivem: fivem(), mobileFivem: fivem(true),
      main: render(mainLinks), resources: render(resourceLinks),
      mobileMain: render(mainLinks, true), mobileResources: render(resourceLinks, true),
    };
  }, [pathname]);

  function clickBrand() {
    setOpenMenu(null);
    const now = Date.now();
    const count = now - logoTap.current.last < 1300 ? logoTap.current.count + 1 : 1;
    logoTap.current = { last: now, count: count === 5 ? 0 : count };
    if (count === 5) window.dispatchEvent(new Event('cdn:easter-logo-streak'));
  }

  return (
    <header ref={headerRef} className="v2-header" data-menu={mobileOpen || undefined}>
      <div className="v2-shell v2-header-inner">
        <Link className="v2-brand" href="/" onClick={clickBrand} aria-label="CDN DayZ home" aria-current={pathname === '/' ? 'page' : undefined}>
          <Image src="/Logo/Logo.png" alt="" width={38} height={38} />
          <span className="v2-brand-name"><Wordmark /></span>
        </Link>
        <nav aria-label="Main navigation" className="v2-nav">
          {links.main}
          <div className="v2-resource-menu">
            <button
              ref={resourcesButton}
              type="button"
              aria-expanded={menu === 'resources'}
              aria-controls="site-resources"
              onClick={() => setOpenMenu(menu === 'resources' ? null : { kind: 'resources', path: pathname })}
            >
              <Compass size={17} aria-hidden="true" />
              Resources
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            <div id="site-resources" className="v2-dropdown" hidden={menu !== 'resources'} inert={menu !== 'resources'}>
              {links.resources}
            </div>
          </div>
          {links.fivem}
        </nav>
        <span className="v2-compass" aria-hidden="true"><span className="v2-compass-ticks" /></span>
        <div className="v2-header-actions">
          <button className="v2-icon-button" type="button" onClick={toggle} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
            {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
          </button>
          <DiscordLink href={DISCORD_INVITE_URL} className="v2-button v2-button-small v2-header-discord">
            Discord <ArrowUpRight size={14} aria-hidden="true" />
          </DiscordLink>
          <button
            ref={mobileButton}
            className="v2-icon-button v2-menu-toggle"
            type="button"
            aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
            onPointerDown={event => {
              if (!event.isPrimary) return;
              touchToggle.current = event.pointerType === 'touch';
              if (touchToggle.current) toggleMobile();
            }}
            onClick={event => {
              // Touch already opened it on the way down, so this is for mouse and keyboard.
              if (!touchToggle.current || !event.detail) toggleMobile();
            }}
          >
            <span aria-hidden="true"><i /><i /><i /></span>
          </button>
        </div>
      </div>
      {pathname === '/' && <BootScreen />}
      <div className="v2-menu-shade" aria-hidden="true" onClick={() => setOpenMenu(null)} />
      <div className="v2-menu-window">
        <nav
          ref={panel}
          id="mobile-navigation"
          aria-label="Mobile navigation"
          className="v2-mobile-nav"
          inert={!mobileOpen}
          onPointerDown={event => (event.target as Element).closest('a')?.setAttribute('data-pressed', '')}
          onPointerUp={event => event.currentTarget.querySelector('[data-pressed]')?.removeAttribute('data-pressed')}
          onPointerCancel={event => event.currentTarget.querySelector('[data-pressed]')?.removeAttribute('data-pressed')}
          onTransitionEnd={event => {
            if (event.target !== event.currentTarget) return;
            delete event.currentTarget.dataset.swiped;
            if (!mobileOpen) event.currentTarget.querySelector('.v2-menu-scroll')?.scrollTo(0, 0);
          }}
        >
          <div className="v2-menu-links">
            <div className="v2-menu-scroll">
              <div className="v2-shell">
                <div className="v2-menu-main">{links.mobileMain}{links.mobileFivem}</div>
                <div className="v2-menu-resources">
                  {links.mobileResources}
                  <DiscordLink className="v2-menu-discord" href={DISCORD_INVITE_URL} onClick={() => setOpenMenu(null)}>
                    Join Discord <ArrowUpRight size={18} aria-hidden="true" />
                  </DiscordLink>
                </div>
              </div>
            </div>
          </div>
        </nav>
      </div>
    </header>
  );
}
