import React, { useEffect, useRef, useState } from 'react';

export default function FilterPanel({ children, count }) {
  const media = '(max-width: 47.99rem)';
  const [mobile, setMobile] = useState(() => window.matchMedia?.(media).matches ?? false);
  const sheet = useRef(null);
  const drag = useRef(null);
  useEffect(() => {
    const query = window.matchMedia?.(media);
    if (!query) return;
    const resize = () => setMobile(query.matches);
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, []);
  if (!mobile) return children;

  function finish(event) {
    if (drag.current === null) return;
    const distance = event.clientY - drag.current;
    drag.current = null;
    sheet.current.style.removeProperty('transform');
    if (event.type === 'pointerup' && distance > 65) sheet.current.close();
  }

  return (
    <>
      <button type="button" className="filters-trigger" onClick={() => sheet.current.showModal()}>
        Filters{count ? ' (' + count + ')' : ''}
      </button>
      <dialog
        className="filter-sheet"
        ref={sheet}
        aria-label="Filter equipment"
        onClick={(e) => {
          if (e.target === sheet.current && e.clientY < sheet.current.getBoundingClientRect().top)
            sheet.current.close();
        }}
      >
        <div
          className="sheet-grip"
          aria-hidden="true"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = e.clientY;
          }}
          onPointerMove={(e) => {
            if (drag.current !== null)
              sheet.current.style.transform = 'translateY(' + Math.max(0, e.clientY - drag.current) + 'px)';
          }}
          onPointerUp={finish}
          onPointerCancel={finish}
        >
          <i />
        </div>
        {children}
        <button type="button" className="primary" onClick={() => sheet.current.close()}>
          Show results
        </button>
      </dialog>
    </>
  );
}
