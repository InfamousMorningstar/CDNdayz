"use client";

import { Activity, Component, useEffect, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { ChartNoAxesCombined, List } from 'lucide-react';
import { ServerList } from '@/components/server/ServerList';

const ServerIntelligence = dynamic(
  () => import('@/components/intelligence/ServerIntelligence').then((module) => module.ServerIntelligence),
  { loading: () => <p role="status" className="v2-list-note">Loading population analytics…</p> },
);

class AnalyticsBoundary extends Component<{ children: ReactNode }, { unavailable: boolean }> {
  state = { unavailable: false };

  static getDerivedStateFromError() {
    return { unavailable: true };
  }

  render() {
    if (this.state.unavailable) {
      return (
        <div className="v2-list-note">
          <p role="alert">Population analytics couldn’t load. The server directory is still available.</p>
          <button type="button" className="v2-text-link" onClick={() => window.location.reload()}>Reload page</button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function ServerWorkspace() {
  const [analytics, setView] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only value, read after hydration
    setView(new URLSearchParams(window.location.search).get('view') === 'analytics');
  }, []);
  function setAnalytics(active: boolean) {
    setView(active);
    const url = new URL(window.location.href);
    if (active) url.searchParams.set('view', 'analytics');
    else url.searchParams.delete('view');
    window.history.replaceState(window.history.state, '', url);
  }

  return (
    <>
      <nav aria-label="Server views" className="v2-server-views tabs">
        <button type="button" onClick={() => setAnalytics(false)} aria-pressed={!analytics} aria-controls="server-view">
          <List size={17} aria-hidden="true" /> Directory
        </button>
        <button type="button" onClick={() => setAnalytics(true)} aria-pressed={analytics} aria-controls="server-view">
          <ChartNoAxesCombined size={17} aria-hidden="true" /> Analytics
        </button>
      </nav>
      <div id="server-view">
      <Activity mode={analytics ? 'hidden' : 'visible'}>
        <ServerList />
      </Activity>
      {analytics && <AnalyticsBoundary><ServerIntelligence /></AnalyticsBoundary>}
      </div>
    </>
  );
}
