import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import FilterPanel from './FilterPanel.jsx';
import StatusBadge from './StatusBadge.jsx';
import { apiUrl } from '../../../api.js';

const STATUS_OPTIONS = ['Operational', 'Under Maintenance', 'Out of Order'];
const NO_FILTERS = { floor: '', room: '', category: '', status: '' };

function floorLabel(floor) {
  return floor?.name || (floor?.floorNumber != null ? `Floor ${floor.floorNumber}` : 'Not assigned');
}

// One place builds the request URL so the search fetch and the background poll
// always send the same search term and filters.
function buildUrl(searchTerm, filters) {
  const parts = [];
  if (searchTerm) parts.push(`q=${encodeURIComponent(searchTerm)}`);
  for (const key of ['floor', 'room', 'category', 'status']) {
    if (filters[key]) parts.push(`${key}=${encodeURIComponent(filters[key])}`);
  }
  return parts.length ? `/api/equipment?${parts.join('&')}` : '/api/equipment';
}

// Uses the local Vite proxy or the public API origin supplied to a hosted build.
// onShowOnMap (optional, US2) opens the selected machine on its floor map.
export default function EquipmentList({ refreshKey = 0, onShowOnMap = null, children }) {
  const [query, setQuery] = useState('');
  const [mapFirst, setMapFirst] = useState(false);
  function search(value) {
    setMapFirst(false);
    setQuery(value);
  }
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState(NO_FILTERS);
  // Every machine seen so far, keyed by id. Filter choices come from this set, so
  // applying a filter never makes the other choices disappear.
  const [known, setKnown] = useState({});
  const [result, setResult] = useState({ key: null, items: [], error: false });
  const searchTerm = query.trim();
  const url = buildUrl(searchTerm, filters);
  const loading = result.key !== url;
  const { items, error } = result;
  const activeFilters = Object.values(filters).some(Boolean);

  const options = useMemo(() => {
    const floors = new Map();
    const rooms = new Map();
    const categories = new Set();
    for (const e of Object.values(known)) {
      if (e.floor?._id) floors.set(e.floor._id, { ...e.floor, label: floorLabel(e.floor) });
      if (e.floor?._id && e.room?._id && e.room.name) {
        rooms.set(e.room._id, { id: e.room._id, name: e.room.name, floorId: e.floor._id });
      }
      if (e.category) categories.add(e.category);
    }
    return {
      floors: [...floors.values()].sort((a, b) => (a.floorNumber ?? 0) - (b.floorNumber ?? 0)),
      rooms: [...rooms.values()].sort((a, b) => a.name.localeCompare(b.name)),
      categories: [...categories].sort(),
    };
  }, [known]);
  const visibleRooms = filters.floor
    ? options.rooms.filter((r) => r.floorId === filters.floor)
    : options.rooms;

  function remember(list) {
    setKnown((prev) => {
      const next = { ...prev };
      for (const e of list) next[e._id] = e;
      return next;
    });
  }

  const listRef = useRef(null);
  const previousRows = useRef(null);
  const previousStatuses = useRef(new Map());
  function recordFilterLayout() {
    setMapFirst(false);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rows = listRef.current?.children || [];
    previousRows.current = new Map(Array.from(rows, (row) => [row.dataset.id, row.offsetTop]));
  }

  useLayoutEffect(() => {
    if (loading || !listRef.current) return;
    const layout = previousRows.current;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const rows = Array.from(listRef.current.children);
    if (!reduced)
      rows.forEach((row, index) => {
        if (!row.animate) return;
        const before = layout?.get(row.dataset.id);
        if (layout && index < 8) {
          const offset = before == null ? 4 : Math.max(-24, Math.min(24, before - row.offsetTop));
          row.animate(
            [
              { transform: 'translateY(' + offset + 'px)', opacity: 0.92 },
              { transform: 'translateY(0)', opacity: 1 },
            ],
            { duration: 150, delay: Math.min(index, 4) * 32, easing: 'cubic-bezier(.23,1,.32,1)' },
          );
        }
        const old = previousStatuses.current.get(row.dataset.id);
        if (old && old !== row.dataset.status)
          row
            .querySelector('.badge')
            ?.animate([{ transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 160 });
      });
    previousStatuses.current = new Map(rows.map((row) => [row.dataset.id, row.dataset.status]));
    previousRows.current = null;
  }, [items, loading]);

  function setFilter(name, value) {
    recordFilterLayout();
    setFilters((prev) => {
      const incompatible =
        name === 'floor' &&
        value &&
        prev.room &&
        !options.rooms.some((room) => room.id === prev.room && room.floorId === value);
      const next = { ...prev, [name]: value };
      if (incompatible) next.room = '';
      return next;
    });
  }

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    // Keep typing responsive while avoiding a request for every keystroke.
    const timer = setTimeout(
      async () => {
        try {
          const response = await fetch(apiUrl(url), { signal: controller.signal });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const payload = await response.json();
          if (!Array.isArray(payload.data)) throw new Error('Invalid equipment response');
          if (active) {
            remember(payload.data);
            setResult({ key: url, items: payload.data, error: false });
          }
        } catch (err) {
          if (active && err.name !== 'AbortError') {
            setResult({ key: url, items: [], error: true });
          }
        }
      },
      searchTerm ? 200 : 0,
    );

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, searchTerm, attempt, refreshKey]);

  // Propagate staff status updates to connected clients within 5 seconds.
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const intervalId = setInterval(async () => {
      if (document.hidden) return;
      const request = ++sequence;
      try {
        const response = await fetch(apiUrl(url));
        if (!response.ok) return;
        const payload = await response.json();
        if (active && request === sequence && Array.isArray(payload.data)) {
          remember(payload.data);
          setResult((prev) => (prev.key === url ? { key: url, items: payload.data, error: false } : prev));
        }
      } catch {
        // Keep current visible list on transient background poll failure.
      }
    }, 4000);

    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [url, attempt, refreshKey]);

  function retry() {
    setMapFirst(false);
    setResult({ key: null, items: [], error: false });
    setAttempt((value) => value + 1);
  }

  return (
    <section className="directory" aria-labelledby="equipment-search-heading">
      <h2 id="equipment-search-heading">Find equipment</h2>
      <form role="search" className="equipment-search" onSubmit={(event) => event.preventDefault()}>
        <label className="sr-only" htmlFor="equipment-query">
          Search equipment
        </label>
        <p className="sr-only" id="equipment-search-help">
          Search by name, workout type, or muscle group. Try Squat Rack, Strength Training, or Biceps.
        </p>
        <div className="search-controls">
          <input
            id="equipment-query"
            type="search"
            placeholder="Name, workout type, or muscle group"
            aria-describedby="equipment-search-help"
            maxLength={100}
            value={query}
            onChange={(event) => search(event.target.value)}
          />
          <button
            type="button"
            onClick={() => search('')}
            disabled={!query}
            aria-label="Clear search"
            title="Clear search"
          >
            <span className="action-label">Clear search</span>
            <span className="action-icon" aria-hidden="true">
              ×
            </span>
          </button>
          <button
            type="button"
            onClick={retry}
            disabled={loading}
            aria-label="Refresh equipment"
            title="Refresh equipment"
          >
            <span className="action-label">Refresh equipment</span>
            <span className="action-icon" aria-hidden="true">
              ↻
            </span>
          </button>
        </div>
      </form>

      <FilterPanel count={Object.values(filters).filter(Boolean).length}>
        <fieldset className="equipment-filters">
          <legend>Filter equipment</legend>
          <div className="filter-field">
            <label htmlFor="filter-floor">Floor</label>
            <select
              id="filter-floor"
              value={filters.floor}
              onChange={(e) => setFilter('floor', e.target.value)}
            >
              <option value="">All floors</option>
              {options.floors.map((f) => (
                <option key={f._id} value={f._id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="filter-room">Room</label>
            <select
              id="filter-room"
              value={filters.room}
              onChange={(e) => setFilter('room', e.target.value)}
            >
              <option value="">All rooms</option>
              {visibleRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="filter-category">Category</label>
            <select
              id="filter-category"
              value={filters.category}
              onChange={(e) => setFilter('category', e.target.value)}
            >
              <option value="">All categories</option>
              {options.categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="filter-status">Operational condition</label>
            <select
              id="filter-status"
              value={filters.status}
              onChange={(e) => setFilter('status', e.target.value)}
            >
              <option value="">Any condition</option>
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </fieldset>
      </FilterPanel>

      {activeFilters ? (
        <ul className="active-filters" aria-label="Active filters">
          {[
            ['floor', 'Floor', options.floors.find((f) => f._id === filters.floor)?.label],
            ['room', 'Room', options.rooms.find((r) => r.id === filters.room)?.name],
            ['category', 'Category', filters.category],
            ['status', 'Condition', filters.status],
          ]
            .filter(([name]) => filters[name])
            .map(([name, label, text]) => (
              <li key={name}>
                <button
                  type="button"
                  className="filter-chip"
                  aria-label={`Remove filter ${label}: ${text}`}
                  onClick={() => setFilter(name, '')}
                >
                  {label}: {text} ×
                </button>
              </li>
            ))}
          <li>
            <button
              type="button"
              onClick={() => {
                recordFilterLayout();
                setFilters(NO_FILTERS);
              }}
            >
              Clear All
            </button>
          </li>
        </ul>
      ) : null}

      <div className="directory-work" data-map-first={mapFirst}>
        <div className="result-pane">
          <p className="status-disclaimer">
            <strong>Note:</strong> Equipment status reflects mechanical working order verified by gym staff,
            not real-time availability or occupancy.
          </p>

          <p role="status" aria-live="polite" aria-atomic="true" className="search-summary">
            {loading
              ? 'Searching equipment…'
              : error
                ? ''
                : items.length === 0
                  ? searchTerm
                    ? `No equipment matches “${searchTerm}”. Check your spelling or try different search terms.`
                    : activeFilters
                      ? 'No equipment matches the selected filters. Remove a filter or choose Clear All.'
                      : 'No equipment available yet.'
                  : `${items.length} equipment ${items.length === 1 ? 'item' : 'items'}${searchTerm ? ` matching “${searchTerm}”` : ''}${activeFilters ? ' with the selected filters' : ''}.`}
          </p>
          {!loading && error ? (
            <p role="alert" className="message">
              Could not load equipment. Please try again.{' '}
              <button type="button" onClick={retry}>
                Retry search
              </button>
            </p>
          ) : null}
          {!loading && !error && items.length > 0 ? (
            <ul ref={listRef} className="equipment-grid" aria-label="Equipment results">
              {items.map((e) => {
                const showVerification = e.status === 'Under Maintenance' || e.status === 'Out of Order';
                const verifiedTime =
                  e.lastVerifiedAt && !Number.isNaN(Date.parse(e.lastVerifiedAt))
                    ? new Date(e.lastVerifiedAt).toLocaleString()
                    : null;

                return (
                  <li key={e._id} data-id={e._id} data-status={e.status} className="equipment-card">
                    <h3>{e.name}</h3>
                    <p className="meta">
                      {e.category}
                      {e.workoutType && e.workoutType !== e.category ? ', ' + e.workoutType : ''}
                    </p>
                    <p className="meta">
                      <strong>Floor:</strong> {floorLabel(e.floor)}
                    </p>
                    {e.room?.name && <p className="meta room">{e.room.name}</p>}
                    <StatusBadge status={e.status} />
                    {showVerification ? (
                      <div className="status-details">
                        <p className="meta">
                          <strong>Last verified by staff:</strong>{' '}
                          {verifiedTime || 'Verification time unavailable'}
                        </p>
                        {e.statusNote ? (
                          <p className="meta">
                            <strong>Staff note:</strong> {e.statusNote}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                    {onShowOnMap && e.floor?._id ? (
                      <button
                        type="button"
                        className="map-link"
                        aria-label={`Show on map: ${e.name}`}
                        onClick={() => { setMapFirst(true); onShowOnMap(e); }}
                      >
                        Show on map
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
        {typeof children === 'function' ? children(known) : children}
      </div>
    </section>
  );
}
