"use client";

import { useMemo, useState } from 'react';
import { AlertTriangle, SearchX } from 'lucide-react';
import { dayzErrorCodes } from '@/data/dayzErrorCodes';
import { dayzErrorReferences, type DayzErrorReference } from '@/data/dayzErrorReferences';
import { ErrorCodeFilters } from '@/components/error-codes/ErrorCodeFilters';
import { ErrorCodeCard } from '@/components/error-codes/ErrorCodeCard';
import { StatusBadge } from '@/components/error-codes/StatusBadge';
import { DepthScene } from '@/components/motion/DepthScene';

const ALL_CATEGORIES = 'All Categories';
const categories = [ALL_CATEGORIES, ...new Set(dayzErrorCodes.map((entry) => entry.category))];
const referencesById: Record<string, DayzErrorReference> = Object.fromEntries(
  dayzErrorReferences.map((reference) => [reference.id, reference])
);
const usedReferenceIds = Array.from(new Set(dayzErrorCodes.flatMap((entry) => entry.sourceIds))).sort();

export function DayzErrorCodesClient() {
  const [searchValue, setSearchValue] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(ALL_CATEGORIES);
  const { groupedEntries, count } = useMemo(() => {
    const query = searchValue.trim().toLowerCase();
    const filtered = dayzErrorCodes.filter((entry) => {
      const inCategory = selectedCategory === ALL_CATEGORIES || entry.category === selectedCategory;
      const matchesSearch = [entry.code, entry.title, entry.description]
        .some((field) => field.toLowerCase().includes(query));
      return inCategory && matchesSearch;
    });

    const grouped = new Map<string, typeof dayzErrorCodes>();
    for (const entry of filtered) {
      const categoryEntries = grouped.get(entry.category) ?? [];
      categoryEntries.push(entry);
      grouped.set(entry.category, categoryEntries);
    }

    return {
      count: filtered.length,
      groupedEntries: Array.from(grouped).sort(([a], [b]) => a.localeCompare(b)),
    };
  }, [searchValue, selectedCategory]);

  function resetFilters() {
    setSearchValue('');
    setSelectedCategory(ALL_CATEGORIES);
  }

  return (
    <>
      <header className="error-lookup">
        <DepthScene className="error-scene" aria-hidden="true">
          <div className="error-scene-object"><i /><i /><span>0x</span></div>
        </DepthScene>
        <div className="error-lookup-copy">
          <h1>DayZ error codes</h1>
          <p>Search warnings and error codes to find out what happened and how to fix it.</p>
        </div>
        <ErrorCodeFilters
          categories={categories}
          selectedCategory={selectedCategory}
          onCategoryChange={setSelectedCategory}
          searchValue={searchValue}
          onSearchChange={setSearchValue}
        />
      </header>

      <div className="error-workspace">
        <section id="error-results" className="error-results" aria-label="Error code results">
          <p className="error-results-total" role="status">{count} {count === 1 ? 'matching code' : 'matching codes'}</p>
          {groupedEntries.length === 0 ? (
            <div className="error-empty">
              <SearchX size={28} aria-hidden="true" />
              <h2>No matching error codes</h2>
              <p>Try a different code, title keyword, or reset your active category filter.</p>
              <button type="button" onClick={resetFilters}>Reset filters</button>
            </div>
          ) : groupedEntries.map(([category, entries]) => (
            <section key={category} className="error-category">
              <header>
                <h2>{category}</h2>
                <span>{entries.length} {entries.length === 1 ? 'entry' : 'entries'}</span>
              </header>
              {entries.map((item) => (
                <ErrorCodeCard
                  key={item.code}
                  item={item}
                  references={item.sourceIds
                    .map((sourceId) => referencesById[sourceId])
                    .filter((reference): reference is DayzErrorReference => Boolean(reference))}
                />
              ))}
            </section>
          ))}
        </section>

        <aside className="error-notes" aria-label="Troubleshooting and documentation notes">
          <section>
            <h2>Documentation disclaimer</h2>
            <p>This is not a complete list of every DayZ warning/error code. Finding and validating all codes is difficult, so this hub currently includes the most reliable entries I could verify so far. Official documentation does not publish an exact root-cause tree for every code path, so this page combines official code naming with support guidance and reproducible community evidence and will be expanded as more codes are discovered and confirmed.</p>
            <div className="error-status-key">
              <StatusBadge status="documented" />
              <StatusBadge status="partially_documented" />
              <StatusBadge status="inferred" />
            </div>
            <a href="#error-references">View references</a>
          </section>
          <section>
            <h2><AlertTriangle size={18} aria-hidden="true" /> Unknown code?</h2>
            <ul>
              <li>Verify game files through Steam and restart your PC.</li>
              <li>Move DayZ to an SSD if possible and close heavy background apps.</li>
              <li>Try joining a different server to identify whether the issue is server-specific.</li>
              <li>Recheck your mods and load order if you play on modded servers.</li>
              <li>Share the exact code and context with staff in Discord support for targeted help.</li>
            </ul>
          </section>
        </aside>
      </div>

      <section id="error-references" className="error-references">
        <h2>References</h2>
        <p>Source IDs shown in each code card map to the documents below.</p>
        <div className="error-reference-list">
          {usedReferenceIds.map((referenceId) => {
            const reference = referencesById[referenceId];
            if (!reference) return null;

            return (
              <article key={reference.id}>
                <div className="error-reference-meta">
                  <code>{reference.id}</code>
                  <span>{reference.type.replace('_', ' ')}</span>
                </div>
                <h3><a href={reference.url} target="_blank" rel="noreferrer">{reference.title}</a></h3>
                <p>{reference.note}</p>
                {reference.evidenceQuotes.map((quote) => <blockquote key={quote}>{quote}</blockquote>)}
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}
