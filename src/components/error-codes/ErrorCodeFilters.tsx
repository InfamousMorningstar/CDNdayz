"use client";

import { Search, X } from 'lucide-react';

type ErrorCodeFiltersProps = {
  categories: string[];
  selectedCategory: string;
  onCategoryChange: (category: string) => void;
  searchValue: string;
  onSearchChange: (value: string) => void;
};

export function ErrorCodeFilters({
  categories,
  selectedCategory,
  onCategoryChange,
  searchValue,
  onSearchChange
}: ErrorCodeFiltersProps) {
  return (
    <div className="error-filters">
      <div className="error-search" role="search" aria-label="DayZ warning and error lookup">
        <Search className="error-search-icon" size={20} aria-hidden="true" />
        <input
          type="search"
          value={searchValue}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search codes or problems"
          aria-label="Search DayZ error codes"
        />
        {searchValue ? (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            className="error-search-clear"
            aria-label="Clear search"
          >
            <X size={16} />
          </button>
        ) : null}
      </div>

      <div className="error-categories" role="group" aria-label="Filter by error category">
        {categories.map((category) => {
          const isActive = category === selectedCategory;

          return (
            <button
              key={category}
              type="button"
              onClick={() => onCategoryChange(category)}
              aria-controls="error-results"
              aria-pressed={isActive}
            >
              {category}
            </button>
          );
        })}
      </div>
    </div>
  );
}
