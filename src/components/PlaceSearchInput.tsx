import React, { useEffect, useId, useState } from 'react';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import { searchOsmPlaces, type ResolvedPlaceResult } from '../services/osmSearch';

export type { ResolvedPlaceResult };

interface PlaceSearchInputProps {
  label: string;
  placeholder: string;
  onSelect: (result: ResolvedPlaceResult) => void;
  autoFocus?: boolean;
  compact?: boolean;
}

export const PlaceSearchInput: React.FC<PlaceSearchInputProps> = ({
  label,
  placeholder,
  onSelect,
  autoFocus = false,
  compact = false,
}) => {
  const inputId = useId();
  const listId = useId();

  const [inputValue, setInputValue] = useState('');
  const [results, setResults] = useState<ResolvedPlaceResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const trimmed = inputValue.trim();
    if (!trimmed) {
      setResults([]);
      setIsLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsLoading(true);
      setError(null);

      searchOsmPlaces(trimmed, 6, controller.signal)
        .then((items) => {
          if (controller.signal.aborted) return;
          setResults(items);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setResults([]);
          setIsLoading(false);
          setError(err instanceof Error ? err.message : 'Search failed.');
        });
    }, 300);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [inputValue, retryCount]);

  const handleSelect = (item: ResolvedPlaceResult) => {
    onSelect(item);
    setInputValue('');
    setResults([]);
    setError(null);
  };

  const showDropdown = results.length > 0;

  return (
    <div className={`place-search ${compact ? 'place-search--compact' : ''}`}>
      <label htmlFor={inputId} className="place-search__label">
        {label}
      </label>
      <div className="place-search__input-wrap">
        <Search className="place-search__icon" size={16} aria-hidden="true" />
        <input
          id={inputId}
          type="search"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={listId}
          aria-autocomplete="list"
          autoFocus={autoFocus}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results.length > 0) {
              e.preventDefault();
              handleSelect(results[0]);
            }
          }}
          placeholder={placeholder}
          className="place-search__input"
        />
        {isLoading && (
          <Loader2 className="place-search__spinner spin" size={16} aria-hidden="true" />
        )}
        {inputValue && !isLoading && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Clear search"
            onClick={() => {
              setInputValue('');
              setResults([]);
              setError(null);
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {error && (
        <div className="inline-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="link-btn"
            onClick={() => setRetryCount((c) => c + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {showDropdown && (
        <ul id={listId} role="listbox" className="autocomplete-list">
          {results.map((item) => (
            <li key={item.placeId} role="option">
              <button
                type="button"
                className="autocomplete-item"
                onClick={() => handleSelect(item)}
              >
                <MapPin size={15} className="autocomplete-item__pin" aria-hidden="true" />
                <span className="autocomplete-item__text">
                  <span className="autocomplete-item__main">{item.name}</span>
                  <span className="autocomplete-item__sub">{item.address}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
