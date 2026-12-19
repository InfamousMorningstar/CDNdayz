"use client";

import { useEffect, useState } from 'react';
import { CalendarDays, LockKeyhole, LogOut, Megaphone } from 'lucide-react';
import LoginForm from '@/components/admin/LoginForm';
import NewsEditor from '@/components/admin/NewsEditor';
import WipeEditor from '@/components/admin/WipeEditor';

export default function AdminPage() {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<'news' | 'wipe'>('news');

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only value, read after hydration
    setToken(sessionStorage.getItem('admin-token'));
  }, []);

  function login(value: string) {
    sessionStorage.setItem('admin-token', value);
    setToken(value);
  }

  function logout() {
    sessionStorage.removeItem('admin-token');
    setToken(null);
    setActiveTab('news');
  }

  return (
    <div className="v2-shell admin-design" data-page-design="admin">
      <header className="admin-masthead">
        <LockKeyhole size={24} aria-hidden="true" />
        <h1>CDN administration</h1>
        <p>Publish community announcements and maintain the wipe schedule.</p>
      </header>
      {token === undefined ? (
        <p role="status" className="v2-list-note">Checking session…</p>
      ) : token ? (
        <div className="admin-workspace">
          <nav aria-label="Administration tools" className="admin-tools">
            <button type="button" aria-pressed={activeTab === 'news'} onClick={() => setActiveTab('news')}><Megaphone size={18} aria-hidden="true" /> Announcements</button>
            <button type="button" aria-pressed={activeTab === 'wipe'} onClick={() => setActiveTab('wipe')}><CalendarDays size={18} aria-hidden="true" /> Wipe dates</button>
            <button type="button" onClick={logout}><LogOut size={18} aria-hidden="true" /> Sign out</button>
          </nav>
          <section aria-label={activeTab === 'news' ? 'Announcement editor' : 'Wipe date editor'}>
            {activeTab === 'news' ? <NewsEditor token={token} /> : <WipeEditor token={token} />}
          </section>
        </div>
      ) : (
        <div className="admin-auth">
          <LoginForm onLogin={login} />
        </div>
      )}
    </div>
  );
}
