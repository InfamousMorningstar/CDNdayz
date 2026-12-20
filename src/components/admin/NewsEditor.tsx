"use client";

import { useState, useEffect } from 'react';
import { AlertCircle, CheckCircle, Trash2, Info } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export type NewsItem = {
    id: string | number;
    type: 'alert' | 'event' | 'info' | 'update';
    message: string;
    date?: string;
    publishedAt?: string;
};

const MAX_MESSAGE_LENGTH = 200;

function formatDisplayDate(item: NewsItem): string | undefined {
    if (!item.publishedAt) {
        return item.date;
    }

    const parsedDate = new Date(item.publishedAt);
    if (Number.isNaN(parsedDate.getTime())) {
        return item.date;
    }

    return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short',
    }).format(parsedDate);
}

const EXAMPLE_MESSAGE: NewsItem = {
    id: 'example',
    type: 'info',
    message: 'Welcome to CDN DayZ. Check out our new server rules.',
    publishedAt: '2026-03-30T21:00:00.000Z',
};

export default function NewsEditor() {
    const [news, setNews] = useState<NewsItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [message, setMessage] = useState('');
    const [type, setType] = useState<'info' | 'alert' | 'event' | 'update'>('info');
    const [successMsg, setSuccessMsg] = useState('');
    const [errorMsg, setErrorMsg] = useState('');

    const fetchNews = async () => {
        try {
            // ?fresh skips the cache. Saving sends the whole list, so starting from an
            // old copy would wipe newer posts.
            const response = await fetch('/api/news-ticker?fresh=' + Date.now(), { cache: 'no-store' });
            if (!response.ok) throw new Error();
            const data = await response.json();
            setNews(Array.isArray(data) ? data : []);
        } catch {
            setLoadFailed(true);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- state is only set after the fetch
        fetchNews();
    }, []);

    const handleAddNews = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!message.trim()) {
            setErrorMsg('Message cannot be empty');
            return;
        }

        const now = new Date();
        const newItem: NewsItem = {
            id: now.getTime(),
            type,
            message: message.trim(),
            publishedAt: now.toISOString(),
        };

        const updatedNews = [...news, newItem];
        if (await saveNews(updatedNews)) {
            setMessage('');
            setType('info');
            setSuccessMsg('News item added successfully!');
            setTimeout(() => setSuccessMsg(''), 3000);
        }
    };

    const handleDeleteNews = async (id: string | number) => {
        const updatedNews = news.filter((item) => item.id !== id);
        await saveNews(updatedNews);
    };

    const saveNews = async (updatedNews: NewsItem[]) => {
        setIsSaving(true);
        setErrorMsg('');

        try {
            const response = await fetch('/api/news-ticker', {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(updatedNews),
            });

            const data = await response.json();

            if (!response.ok) {
                setErrorMsg(response.status === 401
                    ? 'Your session expired. Sign out, sign in again and save.'
                    : data.error || 'Failed to save news');
                return false;
            }

            setNews(updatedNews);
            return true;
        } catch {
            setErrorMsg('An error occurred while saving');
            return false;
        } finally {
            setIsSaving(false);
        }
    };

    const getTypeColor = (type: string) => {
        switch (type) {
            case 'alert': return 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/20';
            case 'event': return 'bg-purple-500/10 text-purple-800 dark:text-purple-300 border-purple-500/20';
            case 'update': return 'bg-green-500/10 text-green-800 dark:text-green-300 border-green-500/20';
            default: return 'bg-blue-500/10 text-blue-800 dark:text-blue-300 border-blue-500/20';
        }
    };

    if (isLoading) {
        return <div className="text-neutral-400">Loading...</div>;
    }

    // If we couldn't load it, don't show the form. Saving would wipe the real data.
    if (loadFailed) {
        return <p role="alert">Could not load the current announcements. Reload the page to try again.</p>;
    }

    return (
        <div className="space-y-8">
            {/* Example Section */}
            <div className="bg-white/70 dark:bg-neutral-900/50 border border-gray-200/60 dark:border-white/[0.07] rounded-3xl backdrop-blur-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_34px_-14px_rgba(0,0,0,0.24)] dark:shadow-[0_8px_30px_-12px_rgba(0,0,0,0.5)] p-6">
                <div className="flex items-center gap-2 mb-4">
                    <Info className="w-5 h-5 text-red-400" />
                    <h3 className="text-lg font-semibold">Example Format</h3>
                </div>
                <div className="bg-gray-50 dark:bg-neutral-800/40 border border-gray-200 dark:border-white/[0.05] rounded-2xl p-4">
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                            <div className="flex items-center gap-2 mb-2">
                                <span className={`px-2 py-1 rounded-full text-xs font-semibold border ${getTypeColor(EXAMPLE_MESSAGE.type)}`}>
                                    {EXAMPLE_MESSAGE.type}
                                </span>
                                {formatDisplayDate(EXAMPLE_MESSAGE) && (
                                    <span className="text-xs text-neutral-600 dark:text-neutral-400">{formatDisplayDate(EXAMPLE_MESSAGE)}</span>
                                )}
                            </div>
                            <p className="text-neutral-700 dark:text-neutral-300">{EXAMPLE_MESSAGE.message}</p>
                        </div>
                    </div>
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-3">
                    ✓ Message is clear and concise • ✓ Type matches the content • ✓ Time renders in each viewer&apos;s local timezone
                </p>
            </div>

            {/* Add News Form */}
            <div className="bg-white/70 dark:bg-neutral-900/50 border border-gray-200/60 dark:border-white/[0.07] rounded-3xl backdrop-blur-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_34px_-14px_rgba(0,0,0,0.24)] dark:shadow-[0_8px_30px_-12px_rgba(0,0,0,0.5)] p-6">
                <h3 className="text-xl font-semibold mb-4">Add News Item</h3>

                {successMsg && (
                    <div className="mb-4 p-3 bg-green-500/10 border border-green-500/20 rounded-2xl flex items-center gap-2 text-green-800 dark:text-green-400">
                        <CheckCircle className="w-4 h-4" />
                        {successMsg}
                    </div>
                )}

                {errorMsg && (
                    <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-2xl flex items-center gap-2 text-red-700 dark:text-red-400">
                        <AlertCircle className="w-4 h-4" />
                        {errorMsg}
                    </div>
                )}

                <form onSubmit={handleAddNews} className="space-y-4">
                    <div>
                        <div className="flex justify-between items-center mb-2">
                            <label htmlFor="news-message" className="block text-sm font-medium">Message</label>
                            <span className={`text-xs ${message.length > MAX_MESSAGE_LENGTH ? 'text-red-400' : 'text-neutral-600 dark:text-neutral-400'}`}>
                                {message.length}/{MAX_MESSAGE_LENGTH}
                            </span>
                        </div>
                        <textarea
                            id="news-message"
                            value={message}
                            onChange={(e) => {
                                if (e.target.value.length <= MAX_MESSAGE_LENGTH) {
                                    setMessage(e.target.value);
                                }
                            }}
                            placeholder="Enter news message... (max 200 characters)"
                            className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-neutral-800/60 border border-gray-200 dark:border-white/10 rounded-2xl text-neutral-900 dark:text-neutral-100 placeholder-neutral-500 backdrop-blur-sm transition-colors focus:outline-none focus:border-red-500/50 focus:ring-2 focus:ring-red-500/20 resize-none"
                            rows={3}
                        />
                    </div>

                    <div>
                        <label htmlFor="news-type" className="block text-sm font-medium mb-2">Type</label>
                        <select
                            id="news-type"
                            value={type}
                            onChange={(e) => setType(e.target.value as typeof type)}
                            className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-neutral-800/60 border border-gray-200 dark:border-white/10 rounded-2xl text-neutral-900 dark:text-neutral-100 backdrop-blur-sm transition-colors focus:outline-none focus:border-red-500/50 focus:ring-2 focus:ring-red-500/20"
                        >
                            <option value="info">ℹ️ Info</option>
                            <option value="alert">⚠️ Alert</option>
                            <option value="event">📅 Event</option>
                            <option value="update">📢 Update</option>
                        </select>
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-2">Note: New posts save in UTC and display in each viewer&apos;s local timezone</p>
                    </div>

                    <Button
                        type="submit"
                        disabled={isSaving || !message.trim()}
                        className="w-full"
                    >
                        {isSaving ? 'Saving...' : 'Add News Item'}
                    </Button>
                </form>
            </div>

            {/* News List */}
            <div className="space-y-3">
                <h3 className="text-xl font-semibold">Current Feed ({news.length} items)</h3>
                {news.length === 0 ? (
                    <p className="text-neutral-600 dark:text-neutral-400">No news items yet</p>
                ) : (
                    news.map((item) => (
                        <div
                            key={item.id}
                            className="bg-white/70 dark:bg-neutral-900/50 border border-gray-200/60 dark:border-white/[0.07] rounded-2xl backdrop-blur-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_-14px_rgba(0,0,0,0.2)] dark:shadow-[0_8px_30px_-12px_rgba(0,0,0,0.5)] p-4 flex items-start justify-between gap-4"
                        >
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-2">
                                    <span className={`px-2 py-1 rounded-full text-xs font-semibold border ${getTypeColor(item.type)}`}>
                                        {item.type}
                                    </span>
                                    {formatDisplayDate(item) && (
                                        <span className="text-xs text-neutral-600 dark:text-neutral-400">{formatDisplayDate(item)}</span>
                                    )}
                                </div>
                                <p className="text-neutral-900 dark:text-neutral-100 break-words">{item.message}</p>
                            </div>
                            <Button
                                onClick={() => handleDeleteNews(item.id)}
                                disabled={isSaving}
                                variant="icon"
                                className="flex-shrink-0"
                                aria-label={'Delete announcement: ' + item.message.slice(0, 60)}
                            >
                                <Trash2 className="w-4 h-4" />
                            </Button>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
