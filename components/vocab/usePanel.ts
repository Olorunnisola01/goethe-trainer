'use client';

/* A small panel under a button (reading speed, background sounds): keeps it on
   the screen and closes it on a tap outside or the Escape key. */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const EDGE = 8;           // px kept free at the edges of the screen
const MIN_HEIGHT = 300;   // px; on a very low screen the page scrolls instead

export function usePanel(width: number) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ x: 0, w: width, maxH: 600 });   // offset and size that keep the panel on screen
  const boxRef = useRef<HTMLDivElement>(null);

  // Place the panel under the button, nudged left/right so it never leaves the screen.
  useLayoutEffect(() => {
    if (!open || !boxRef.current) return;
    const place = () => {
      const r = boxRef.current!.getBoundingClientRect();
      // the visible width: on phones innerWidth can be wider than the screen
      const vw = Math.min(window.innerWidth, document.documentElement.clientWidth || Infinity,
        window.visualViewport?.width ?? Infinity);
      const w = Math.min(width, vw - 2 * EDGE);
      let x = 0;
      if (r.left + w > vw - EDGE) x = vw - EDGE - (r.left + w);
      if (r.left + x < EDGE) x = EDGE - r.left;
      const ai = document.querySelector('.ai-fab')?.getBoundingClientRect();   // the round AI button; not shown on phones
      const floor = ai?.height ? ai.top : window.innerHeight;
      const maxH = Math.max(MIN_HEIGHT, floor - r.bottom - 6 - EDGE);
      setPos(p => p.x === x && p.w === w && p.maxH === maxH ? p : { x, w, maxH });
    };
    place();
    const button = new ResizeObserver(place);   // the button takes the name of the chosen sound, so its width changes
    button.observe(boxRef.current);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true });   // reading aloud scrolls to the current card
    return () => {
      button.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place);
    };
  }, [open, width]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return { open, setOpen, pos, boxRef };
}
