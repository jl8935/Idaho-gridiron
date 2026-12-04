import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search, ChevronDown, X } from 'lucide-react';
import TeamLogo from './TeamLogo.jsx';

export default function TeamPicker({ teams = [], value, onChange, label, placeholder = 'Select an Idaho team...' }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef(null);
  const inputRef = useRef(null);

  const selectedTeam = useMemo(
    () => teams.find((t) => t.teamPath === value) || null,
    [teams, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter(
      (t) =>
        t.schoolName.toLowerCase().includes(q) ||
        t.schoolFormattedName.toLowerCase().includes(q) ||
        (t.className && t.className.toLowerCase().includes(q))
    );
  }, [teams, query]);

  useEffect(() => {
    function handleOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQuery('');
    }
  }, [open]);

  return (
    <div className="team-picker" ref={wrapperRef}>
      {label && <label className="picker-label">{label}</label>}
      <button
        type="button"
        className={`picker-trigger ${open ? 'is-open' : ''}`}
        onClick={() => setOpen((o) => !o)}
      >
        {selectedTeam ? (
          <span className="picker-selected">
            <TeamLogo
              src={selectedTeam.mascotUrl}
              name={selectedTeam.schoolName}
              acronym={selectedTeam.acronym}
              size={24}
            />
            <span className="picker-selected-name">{selectedTeam.schoolFormattedName}</span>
            {selectedTeam.className && (
              <span className={`class-badge class-${selectedTeam.className.toLowerCase()}`}>
                {selectedTeam.className}
              </span>
            )}
            <span className="picker-selected-rec">{selectedTeam.overall}</span>
          </span>
        ) : (
          <span className="picker-placeholder">{placeholder}</span>
        )}
        <ChevronDown size={16} className="picker-chevron" />
      </button>

      {open && (
        <div className="picker-dropdown">
          <div className="picker-search-wrap">
            <Search size={15} className="picker-search-icon" />
            <input
              ref={inputRef}
              type="text"
              className="picker-search-input"
              placeholder="Search school, city, or class (e.g. 6A)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="picker-clear-btn"
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <div className="picker-list">
            {filtered.length === 0 ? (
              <div className="picker-empty">No matching Idaho teams</div>
            ) : (
              filtered.map((t) => (
                <button
                  key={t.teamPath}
                  type="button"
                  className={`picker-option ${t.teamPath === value ? 'is-active' : ''}`}
                  onClick={() => {
                    onChange(t.teamPath);
                    setOpen(false);
                  }}
                >
                  <TeamLogo src={t.mascotUrl} name={t.schoolName} acronym={t.acronym} size={24} />
                  <span className="picker-option-main">
                    <span className="picker-option-name">{t.schoolFormattedName}</span>
                    <span className="picker-option-meta">
                      {t.className ? `${t.className} #${t.classRank}` : ''} · {t.overall} · Rtg {t.rating.toFixed(1)}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
