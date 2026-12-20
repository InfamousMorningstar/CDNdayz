"use client";

import { useEffect, useState } from 'react';
import { CalendarDays, LockKeyhole, LogOut, Megaphone } from 'lucide-react';
import LoginForm from '@/components/admin/LoginForm';
import NewsEditor from '@/components/admin/NewsEditor';
import WipeEditor from '@/components/admin/WipeEditor';

export default function AdminPage() {
  const [signedIn, setSignedIn] = useState<boolean>();
  const [signOutFailed, setSignOutFailed] = useState(false);
  const [activeTab, setActiveTab] = useState<'news' | 'wipe'>('news');

  useEffect(() => {
    fetch('/api/admin/auth', { cache: 'no-store' })
      .then(response => response.json())
      .then(data => setSignedIn(data.signedIn === true))
      .catch(() => setSignedIn(false));
  }, []);

  async function logout() {
    // Only the server can clear the cookie, so don't say signed out if it failed.
    const response = await fetch('/api/admin/auth', { method: 'DELETE' }).catch(() => null);
    setSignOutFailed(!response?.ok);
    if (!response?.ok) return;
    setSignedIn(false);
    setActiveTab('news');
  }

  return (
    <div className="v2-shell admin-design" data-page-design="admin">
      <header className="admin-masthead">
        <LockKeyhole size={24} aria-hidden="true" />
        <h1>CDN administration</h1>
        <p>Publish community announcements and maintain the wipe schedule.</p>
      </header>
      {signedIn === undefined ? (
        <p role="status" className="v2-list-note">Checking session…</p>
      ) : signedIn ? (
        <div className="admin-workspace">
          <nav aria-label="Administration tools" className="admin-tools">
            <button type="button" aria-pressed={activeTab === 'news'} onClick={() => setActiveTab('news')}><Megaphone size={18} aria-hidden="true" /> Announcements</button>
            <button type="button" aria-pressed={activeTab === 'wipe'} onClick={() => setActiveTab('wipe')}><CalendarDays size={18} aria-hidden="true" /> Wipe dates</button>
            <button type="button" onClick={logout}><LogOut size={18} aria-hidden="true" /> Sign out</button>
            {signOutFailed && <p role="alert">Could not sign out. Try again.</p>}
          </nav>
          <section aria-label={activeTab === 'news' ? 'Announcement editor' : 'Wipe date editor'}>
            {activeTab === 'news' ? <NewsEditor /> : <WipeEditor />}
          </section>
        </div>
      ) : (
        <div className="admin-auth">
          <LoginForm onLogin={() => setSignedIn(true)} />
        </div>
      )}
    </div>
  );
}
