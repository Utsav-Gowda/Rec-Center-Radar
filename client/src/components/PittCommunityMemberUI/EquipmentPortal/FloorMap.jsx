import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import StatusBadge from './StatusBadge.jsx';
import { apiUrl, publicAssetUrl } from '../../../api.js';

// US2: show a selected machine outlined on its floor's plan.
// Positions are fractions of the floor-plan image (0 to 1), so outlines scale with the map.
const ZOOM_LEVELS = [1, 2, 3];

const floorLabel = (floor) => floor.name || `Floor ${floor.floorNumber}`;
const inUnitRange = (value) => Number.isFinite(value) && value >= 0 && value <= 1;
const hasPosition = (item) => ['x', 'y'].every((axis) => inUnitRange(item.mapPosition?.[axis]));
const hasFootprint = (item) =>
  ['width', 'height'].every((side) => inUnitRange(item.mapSize?.[side]) && item.mapSize[side] > 0);
const percent = (value) => `${value * 100}%`;

function Callout({ item }) {
  const { x, y } = item.mapPosition;
  return (
    <span className="map-callout" aria-hidden="true" style={{ left: percent(x), top: percent(y) }}>
      <span className="sr-only">{item.name}</span>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="6" />
        <path d="M12 1v6m0 10v6M1 12h6m10 0h6" />
      </svg>
    </span>
  );
}

function FloorCanvas({ floor, items, selectedId, onSelect, zoom }) {
  const [imageFailed, setImageFailed] = useState(false);
  const [ratio, setRatio] = useState(floor.floorPlanUrl?.endsWith('floor-4.svg') ? 1510 / 740 : 1.6);
  const scrollRef = useRef(null);
  const previousZoom = useRef(zoom);
  const showImage = floor.floorPlanUrl && !imageFailed;
  const selected = items.find((item) => item._id === selectedId);

  // When zoomed in, scroll so the selected machine sits in the middle of the view.
  useLayoutEffect(() => {
    const before = previousZoom.current;
    previousZoom.current = zoom;
    const view = scrollRef.current;
    if (!view || !selected) return;
    const left = Math.max(0, selected.mapPosition.x * view.scrollWidth - view.clientWidth / 2);
    const top = Math.max(0, selected.mapPosition.y * view.scrollHeight - view.clientHeight / 2);
    view.scrollLeft = left;
    view.scrollTop = top;
    const drawing = view.firstElementChild;
    if (before !== zoom && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      drawing.style.transformOrigin =
        percent(selected.mapPosition.x) + ' ' + percent(selected.mapPosition.y);
      drawing.animate?.([{ transform: 'scale(' + before / zoom + ')' }, { transform: 'scale(1)' }], {
        duration: 220,
        easing: 'cubic-bezier(.45,0,.25,1)',
      });
    }
  }, [selected?._id, selected?.mapPosition?.x, selected?.mapPosition?.y, zoom, ratio]);

  return (
    <>
      {!showImage ? (
        <p className="map-note">
          No floor plan image is available. This coordinate preview shows stored positions, not the actual
          floor layout.
        </p>
      ) : null}
      <div className="map-scroll" ref={scrollRef}>
        <div
          className={`floor-map${selected ? ' has-selection' : ''}`}
          style={{ aspectRatio: ratio, width: percent(zoom) }}
          role="group"
          aria-label={`Equipment positions on ${floorLabel(floor)}`}
        >
          {showImage ? (
            <img
              src={publicAssetUrl(floor.floorPlanUrl)}
              alt={`Floor plan for ${floorLabel(floor)}`}
              onError={() => setImageFailed(true)}
              onLoad={(event) => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                if (naturalWidth && naturalHeight) setRatio(naturalWidth / naturalHeight);
              }}
            />
          ) : null}
          {items.map((item, index) => {
            const outlined = hasFootprint(item);
            const position = { left: percent(item.mapPosition.x), top: percent(item.mapPosition.y) };
            const name = item.name + ', ' + (item.room?.name || 'room not assigned');
            const label = outlined ? item.mapLabel : String(index + 1);
            const accessibleName =
              label &&
              !(' ' + name.toLowerCase().replaceAll(',', ' ') + ' ').includes(
                ' ' + label.toLowerCase() + ' ',
              )
                ? label + ', ' + name
                : name;
            const size = outlined
              ? { width: percent(item.mapSize.width), height: percent(item.mapSize.height) }
              : {};
            return (
              <button
                key={item._id}
                type="button"
                className={outlined ? 'map-machine' : 'map-marker'}
                style={{ ...position, ...size }}
                aria-label={accessibleName}
                aria-pressed={selectedId === item._id}
                onClick={() => onSelect(item._id)}
              >
                {outlined ? (
                  <span className="map-machine-label">{item.mapLabel || item.name}</span>
                ) : (
                  index + 1
                )}
              </button>
            );
          })}
          {selected ? <Callout item={selected} /> : null}
        </div>
      </div>
    </>
  );
}

export default function FloorMap({ refreshKey = 0, focusEquipment = null, known = {} }) {
  const [catalog, setCatalog] = useState({ floors: [], equipment: [] });
  const [state, setState] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const [floorId, setFloorId] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [zoom, setZoom] = useState(1);
  const sectionRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setState('loading');
    async function read(url) {
      const response = await fetch(apiUrl(url), { signal: controller.signal });
      if (!response.ok) throw new Error('Could not load map.');
      const payload = await response.json();
      if (!Array.isArray(payload.data)) throw new Error('Invalid map response.');
      return payload.data;
    }
    Promise.all([read('/api/floors'), read('/api/equipment')])
      .then(([floors, equipment]) => {
        if (!active) return;
        setCatalog({ floors, equipment });
        setState('ready');
      })
      .catch((error) => {
        if (active && error.name !== 'AbortError') setState('error');
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [refreshKey, attempt]);

  // Selecting a search result (or saving a new machine) opens that machine's floor and outlines it.
  useEffect(() => {
    if (!focusEquipment?._id) return;
    if (focusEquipment.floor?._id) setFloorId(focusEquipment.floor._id);
    setSelectedId(focusEquipment._id);
    if (focusEquipment.scrollToMap) {
      setZoom(2);
      sectionRef.current?.focus({ preventScroll: true });
      sectionRef.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    }
  }, [focusEquipment]);

  const floor = catalog.floors.find((item) => item._id === floorId) || catalog.floors[0];
  const latest = new Map(catalog.equipment.map((item) => [item._id, item]));
  for (const item of Object.values(known)) latest.set(item._id, item);
  const machines = [...latest.values()];
  const items = machines.filter((item) => item.floor?._id === floor?._id && hasPosition(item));
  const selected = items.find((item) => item._id === selectedId);
  const unplaced = !selected && selectedId ? machines.find((item) => item._id === selectedId) : null;
  const zoomIndex = ZOOM_LEVELS.indexOf(zoom);

  return (
    <section className="map-panel" tabIndex={-1} aria-labelledby="floor-map-heading" ref={sectionRef}>
      <header className="floor-sign">
        {floor && <b aria-hidden="true">{floor.floorNumber}</b>}
        <div>
          <h2 id="floor-map-heading">Floor map</h2>
          {floor && <strong>{floorLabel(floor).replace(/^Floor \d+\s*[-–]\s*/i, '')}</strong>}
        </div>
      </header>
      {state === 'loading' ? <p role="status">Loading equipment map…</p> : null}
      {state === 'error' ? <p role="alert">Could not load the map. Try Refresh map again.</p> : null}
      {state === 'ready' && !floor ? <p>No floors are configured yet.</p> : null}
      {state === 'ready' && floor ? (
        <>
          <div className="map-controls">
            <label htmlFor="map-floor">Map floor</label>
            <select
              id="map-floor"
              value={floor._id}
              onChange={(event) => {
                setFloorId(event.target.value);
                setSelectedId('');
              }}
            >
              {catalog.floors.map((item) => (
                <option key={item._id} value={item._id}>
                  {floorLabel(item)}
                </option>
              ))}
            </select>
          </div>
          {unplaced ? (
            <p role="status" className="map-selection">
              {unplaced.name} does not have a saved map position yet.
            </p>
          ) : null}
          {items.length === 0 ? <p>No equipment with a saved position on this floor.</p> : null}
          <div className="map-zoom" role="group" aria-label="Map zoom">
            <button
              type="button"
              onClick={() => setZoom(ZOOM_LEVELS[zoomIndex - 1])}
              disabled={zoomIndex === 0}
            >
              Zoom out
            </button>
            <span>{zoom * 100}%</span>
            <button
              type="button"
              onClick={() => setZoom(ZOOM_LEVELS[zoomIndex + 1])}
              disabled={zoomIndex === ZOOM_LEVELS.length - 1}
            >
              Zoom in
            </button>
          </div>
          <FloorCanvas
            key={`${floor._id}:${floor.floorPlanUrl}`}
            floor={floor}
            items={items}
            selectedId={selectedId}
            onSelect={setSelectedId}
            zoom={zoom}
          />
          {selected && (
            <div role="status" className="map-selection">
              <strong>{selected.name}</strong>
              <span>
                {selected.category}, {floorLabel(floor)}, {selected.room?.name || 'Room not assigned'}
              </span>
              {selected.status && <StatusBadge status={selected.status} />}
            </div>
          )}
          {items.length > 0 ? (
            <details className="map-legend-details">
              <summary>All equipment on this floor ({items.length})</summary>
              <ol className="map-legend" aria-label="Map equipment">
                {items.map((item) => (
                  <li key={item._id}>
                    <button
                      type="button"
                      aria-pressed={selectedId === item._id}
                      onClick={() => setSelectedId(item._id)}
                    >
                      {item.name}
                    </button>
                  </li>
                ))}
              </ol>
            </details>
          ) : null}
        </>
      ) : null}
      <button type="button" onClick={() => setAttempt((v) => v + 1)} disabled={state === 'loading'}>
        Refresh map
      </button>
    </section>
  );
}
