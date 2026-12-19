"use client";

import { useState, useEffect } from 'react';
import { AlertCircle, CheckCircle, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export type WipeDates = {
    nextWipeWindow: string;
    windowEndsOn?: string;
    wipeCycleMonths: number;
    estimatedDaysUntilWipe: number;
    lastWipeDate: string;
    notes: string;
};

export default function WipeEditor() {
    const [isLoading, setIsLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [successMsg, setSuccessMsg] = useState('');
    const [errorMsg, setErrorMsg] = useState('');

    // Form fields
    const [windowEndsOn, setWindowEndsOn] = useState('');
    const [nextWipeWindow, setNextWipeWindow] = useState('');
    const [wipeCycleMonths, setWipeCycleMonths] = useState('4');
    const [estimatedDaysUntilWipe, setEstimatedDaysUntilWipe] = useState('120');
    const [lastWipeDate, setLastWipeDate] = useState('');
    const [notes, setNotes] = useState('');

    const fetchWipeDates = async () => {
        try {
            // ?fresh skips the CDN copy, so an admin always sees live values,
            // especially straight after saving.
            const response = await fetch('/api/wipe-dates?fresh=' + Date.now(), { cache: 'no-store' });
            if (!response.ok) throw new Error();
            const data = await response.json();
            setNextWipeWindow(data.nextWipeWindow);
            setWindowEndsOn(data.windowEndsOn || '');
            setWipeCycleMonths(data.wipeCycleMonths);
            setEstimatedDaysUntilWipe(data.estimatedDaysUntilWipe);
            setLastWipeDate(data.lastWipeDate);
            setNotes(data.notes);
        } catch {
            setLoadFailed(true);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- state is only set after the fetch
        fetchWipeDates();
    }, []);

    const handleSaveWipeDates = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!nextWipeWindow.trim()) {
            setErrorMsg('Next wipe window cannot be empty');
            return;
        }

        const updatedWipeDates: WipeDates = {
            nextWipeWindow: nextWipeWindow.trim(),
            windowEndsOn,
            wipeCycleMonths: parseInt(wipeCycleMonths) || 4,
            estimatedDaysUntilWipe: parseInt(estimatedDaysUntilWipe) || 0,
            lastWipeDate: lastWipeDate.trim(),
            notes: notes.trim(),
        };

        await saveWipeDates(updatedWipeDates);
    };

    const saveWipeDates = async (updatedWipeDates: WipeDates) => {
        setIsSaving(true);
        setErrorMsg('');

        try {
            const response = await fetch('/api/wipe-dates', {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(updatedWipeDates),
            });

            const data = await response.json();

            if (!response.ok) {
                setErrorMsg(response.status === 401
                    ? 'Your session expired. Sign out, sign in again and save.'
                    : data.error || 'Failed to save wipe dates');
                return;
            }

            setSuccessMsg('Saved. Visitors will see it within two minutes.');
            setTimeout(() => setSuccessMsg(''), 6000);
        } catch {
            setErrorMsg('An error occurred while saving');
        } finally {
            setIsSaving(false);
        }
    };

    if (isLoading) {
        return <div className="text-neutral-400">Loading...</div>;
    }

    // Never offer a form that could save over data we could not read.
    if (loadFailed) {
        return <p role="alert">Could not load the current wipe dates. Reload the page to try again.</p>;
    }

    return (
        <div className="space-y-8">
            {/* Info Section */}
            <div className="bg-white/70 dark:bg-neutral-900/50 border border-gray-200/60 dark:border-white/[0.07] rounded-3xl backdrop-blur-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_34px_-14px_rgba(0,0,0,0.24)] dark:shadow-[0_8px_30px_-12px_rgba(0,0,0,0.5)] p-6">
                <div className="flex items-center gap-2 mb-4">
                    <Calendar className="w-5 h-5 text-amber-400" />
                    <h3 className="text-lg font-semibold">Current Wipe Information</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-gray-50 dark:bg-neutral-800/40 p-4 rounded-2xl border border-gray-200 dark:border-white/[0.05]">
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 uppercase tracking-widest mb-1">Next Wipe Window</p>
                        <p className="text-sm font-semibold text-neutral-900 dark:text-white">{nextWipeWindow}</p>
                    </div>
                    <div className="bg-gray-50 dark:bg-neutral-800/40 p-4 rounded-2xl border border-gray-200 dark:border-white/[0.05]">
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 uppercase tracking-widest mb-1">Estimated Days</p>
                        <p className="text-sm font-semibold text-neutral-900 dark:text-white">{estimatedDaysUntilWipe} days</p>
                    </div>
                    <div className="bg-gray-50 dark:bg-neutral-800/40 p-4 rounded-2xl border border-gray-200 dark:border-white/[0.05]">
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 uppercase tracking-widest mb-1">Cycle Duration</p>
                        <p className="text-sm font-semibold text-neutral-900 dark:text-white">{wipeCycleMonths} months</p>
                    </div>
                    <div className="bg-gray-50 dark:bg-neutral-800/40 p-4 rounded-2xl border border-gray-200 dark:border-white/[0.05]">
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 uppercase tracking-widest mb-1">Last Wipe</p>
                        <p className="text-sm font-semibold text-neutral-900 dark:text-white">{lastWipeDate}</p>
                    </div>
                </div>
            </div>

            {/* Editor Form */}
            <div className="bg-white/70 dark:bg-neutral-900/50 border border-gray-200/60 dark:border-white/[0.07] rounded-3xl backdrop-blur-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_34px_-14px_rgba(0,0,0,0.24)] dark:shadow-[0_8px_30px_-12px_rgba(0,0,0,0.5)] p-6">
                <h3 className="text-lg font-semibold mb-6">Update Wipe Dates</h3>

                {successMsg && (
                    <div className="mb-6 p-4 bg-green-500/10 border border-green-500/20 rounded-2xl flex items-center gap-3 text-green-600">
                        <CheckCircle className="w-5 h-5 flex-shrink-0" />
                        <span>{successMsg}</span>
                    </div>
                )}

                {errorMsg && (
                    <div className="mb-6 p-4 bg-red-500/10 border border-red-500/20 rounded-2xl flex items-center gap-3 text-red-600">
                        <AlertCircle className="w-5 h-5 flex-shrink-0" />
                        <span>{errorMsg}</span>
                    </div>
                )}

                <form onSubmit={handleSaveWipeDates} className="space-y-4">
                    <div>
                        <label htmlFor="wipe-window" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">
                            Next Wipe Window<span className="text-red-500">*</span>
                        </label>
                        <input
                            id="wipe-window"
                            type="text"
                            placeholder="e.g., First weekend of March"
                            value={nextWipeWindow}
                            onChange={(e) => setNextWipeWindow(e.target.value)}
                            className="w-full px-4 py-2.5 bg-gray-50 dark:bg-neutral-800/60 border border-gray-200 dark:border-white/10 rounded-2xl text-neutral-900 dark:text-white placeholder-neutral-500 backdrop-blur-sm transition-colors focus:outline-none focus:border-red-500/50 focus:ring-2 focus:ring-red-500/20"
                        />
                    </div>

                    <label className="block">
                        Last day to display this window (UTC)
                        <input type="date" required value={windowEndsOn} onChange={e => setWindowEndsOn(e.target.value)} min={new Date().toISOString().slice(0,10)} className="block mt-2 rounded-lg p-3 bg-transparent border" />
                    </label>
                    <div>
                        <label htmlFor="wipe-cycle" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">
                            Wipe Cycle (months)
                        </label>
                        <input
                            id="wipe-cycle"
                            type="number"
                            min="1"
                            value={wipeCycleMonths}
                            onChange={(e) => setWipeCycleMonths(e.target.value)}
                            className="w-full px-4 py-2.5 bg-gray-50 dark:bg-neutral-800/60 border border-gray-200 dark:border-white/10 rounded-2xl text-neutral-900 dark:text-white placeholder-neutral-500 backdrop-blur-sm transition-colors focus:outline-none focus:border-red-500/50 focus:ring-2 focus:ring-red-500/20"
                        />
                    </div>

                    <div>
                        <label htmlFor="wipe-days" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">
                            Estimated Days Until Wipe
                        </label>
                        <input
                            id="wipe-days"
                            type="number"
                            min="0"
                            value={estimatedDaysUntilWipe}
                            onChange={(e) => setEstimatedDaysUntilWipe(e.target.value)}
                            className="w-full px-4 py-2.5 bg-gray-50 dark:bg-neutral-800/60 border border-gray-200 dark:border-white/10 rounded-2xl text-neutral-900 dark:text-white placeholder-neutral-500 backdrop-blur-sm transition-colors focus:outline-none focus:border-red-500/50 focus:ring-2 focus:ring-red-500/20"
                        />
                    </div>

                    <div>
                        <label htmlFor="wipe-last" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">
                            Last Wipe Date
                        </label>
                        <input
                            id="wipe-last"
                            type="date"
                            value={lastWipeDate}
                            onChange={(e) => setLastWipeDate(e.target.value)}
                            className="w-full px-4 py-2.5 bg-gray-50 dark:bg-neutral-800/60 border border-gray-200 dark:border-white/10 rounded-2xl text-neutral-900 dark:text-white placeholder-neutral-500 backdrop-blur-sm transition-colors focus:outline-none focus:border-red-500/50 focus:ring-2 focus:ring-red-500/20"
                        />
                    </div>

                    <div>
                        <label htmlFor="wipe-notes" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">
                            Notes
                        </label>
                        <input
                            id="wipe-notes"
                            type="text"
                            placeholder="e.g., Subject to Change"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            className="w-full px-4 py-2.5 bg-gray-50 dark:bg-neutral-800/60 border border-gray-200 dark:border-white/10 rounded-2xl text-neutral-900 dark:text-white placeholder-neutral-500 backdrop-blur-sm transition-colors focus:outline-none focus:border-red-500/50 focus:ring-2 focus:ring-red-500/20"
                        />
                    </div>

                    <Button
                        type="submit"
                        disabled={isSaving}
                        className="w-full"
                    >
                        {isSaving ? 'Saving...' : 'Save Wipe Dates'}
                    </Button>
                </form>
            </div>
        </div>
    );
}
