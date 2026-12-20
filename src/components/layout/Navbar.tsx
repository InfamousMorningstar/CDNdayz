"use client";

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Hammer, ArrowUpRight, BookOpen, CalendarDays, ChevronDown, Compass, Crosshair,
  Map, Menu, Moon, Package, RadioTower, RefreshCw, ScrollText, HeartHandshake,
  Sun, TentTree, Wrench, X,
} from 'lucide-react';
import { BootScreen } from '@/components/layout/BootScreen';
import { useTheme } from '@/components/layout/ThemeProvider';
import { DiscordLink } from '@/components/ui/DiscordLink';
import { DISCORD_INVITE_URL } from '@/lib/links';

const mainLinks = [
  { href: '/servers', label: 'Servers', icon: RadioTower },
  { href: '/events', label: 'Events', icon: CalendarDays },
  { href: '/rules', label: 'Rules', icon: ScrollText },
];

const resourceLinks = [
  { href: '/new-player', label: 'New player guide', icon: TentTree },
  { href: '/maps', label: 'Maps', icon: Map },
  { href: '/terje-wiki', label: 'Mod wiki', icon: BookOpen },
  { href: '/planner', label: 'Base planner', icon: Hammer },
  { href: '/features', label: 'Server mods', icon: Package },
  { href: '/wipe-info', label: 'Wipe schedule', icon: RefreshCw },
  { href: '/dayz-error-codes', label: 'Error help', icon: Wrench },
  { href: '/pvp-scoreboard', label: 'PvP scoreboard', icon: Crosshair },
  { href: '/store', label: 'Support CDN', icon: HeartHandshake },
];

export function Navbar() {
  const pathname = usePathname();
  const { theme, toggle } = useTheme();
  const [openMenu, setOpenMenu] = useState<{ kind: 'resources' | 'mobile'; path: string } | null>(null);
  const menu = openMenu?.path === pathname ? openMenu.kind : null;
  const headerRef = useRef<HTMLElement>(null);
  const resourcesButton = useRef<HTMLButtonElement>(null);
  const mobileButton = useRef<HTMLButtonElement>(null);
  const logoTap = useRef({ last: 0, count: 0 });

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

    // Keyboard users tabbing out of the header should not leave a menu open.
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

  function navLink({ href, label, icon: Icon }: (typeof mainLinks)[number]) {
    const active = pathname === href || pathname.startsWith(href + '/');
    return (
      <Link key={href} href={href} aria-current={active ? 'page' : undefined} onClick={() => setOpenMenu(null)}>
        <Icon size={17} aria-hidden="true" /> {label}
      </Link>
    );
  }

  function clickBrand() {
    setOpenMenu(null);
    const now = Date.now();
    const count = now - logoTap.current.last < 1300 ? logoTap.current.count + 1 : 1;
    logoTap.current = { last: now, count: count === 5 ? 0 : count };
    if (count === 5) window.dispatchEvent(new Event('cdn:easter-logo-streak'));
  }

  return (
    <header ref={headerRef} className="v2-header">
      <div className="v2-shell v2-header-inner">
        <Link className="v2-brand" href="/" onClick={clickBrand} aria-label="CDN DayZ home">
          <Image src="/Logo/Logo.png" alt="" width={38} height={38} />
          <span className="v2-brand-name">CDN DayZ</span>
        </Link>
        <nav aria-label="Main navigation" className="v2-nav">
          {mainLinks.map(navLink)}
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
            <div id="site-resources" className="v2-dropdown" hidden={menu !== 'resources'}>
              {resourceLinks.map(navLink)}
            </div>
          </div>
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
            aria-label={menu === 'mobile' ? 'Close navigation' : 'Open navigation'}
            aria-expanded={menu === 'mobile'}
            aria-controls="mobile-navigation"
            onClick={() => setOpenMenu(menu === 'mobile' ? null : { kind: 'mobile', path: pathname })}
          >
            {menu === 'mobile' ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </div>
      </div>
      {pathname === '/' && <BootScreen />}
      <nav id="mobile-navigation" aria-label="Mobile navigation" className="v2-mobile-nav" hidden={menu !== 'mobile'}>
        <div className="v2-shell">
          {mainLinks.map(navLink)}
          {resourceLinks.map(navLink)}
          <DiscordLink href={DISCORD_INVITE_URL} onClick={() => setOpenMenu(null)}>Join Discord <ArrowUpRight size={16} aria-hidden="true" /></DiscordLink>
        </div>
      </nav>
    </header>
  );
}
