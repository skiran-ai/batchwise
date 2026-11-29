import { useState, useEffect, useRef } from 'react';

/**
 * Tracks page scroll direction to hide sticky headers on downward scroll
 * and reveal them cleanly on upward scroll or near top of page.
 */
export function useScrollDirection({
  hideAfter = 72,
  showTop = 36,
  deltaThreshold = 10,
  resetKey = '',
} = {}) {
  const [isHidden, setIsHidden] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  const lastYRef = useRef(0);
  const downAccumRef = useRef(0);
  const upAccumRef = useRef(0);
  const rafRef = useRef(null);
  const lastResetRef = useRef(resetKey);

  useEffect(() => {
    const syncScroll = () => {
      rafRef.current = null;
      const currentY = Math.max(0, window.scrollY || window.pageYOffset || 0);
      const scrolled = currentY > 12;
      setIsScrolled((prev) => (prev === scrolled ? prev : scrolled));

      const delta = currentY - lastYRef.current;
      lastYRef.current = currentY;

      if (currentY <= showTop) {
        downAccumRef.current = 0;
        upAccumRef.current = 0;
        setIsHidden((prev) => (prev ? false : prev));
        return;
      }

      if (delta > 0) {
        upAccumRef.current = 0;
        downAccumRef.current += delta;
        if (currentY > hideAfter && downAccumRef.current >= deltaThreshold) {
          setIsHidden((prev) => (prev ? prev : true));
        }
      } else if (delta < 0) {
        downAccumRef.current = 0;
        upAccumRef.current += -delta;
        if (upAccumRef.current >= deltaThreshold) {
          setIsHidden((prev) => (prev ? false : prev));
        }
      }
    };

    const scheduleSync = () => {
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(syncScroll);
      }
    };

    if (lastResetRef.current !== resetKey) {
      lastResetRef.current = resetKey;
      lastYRef.current = Math.max(0, window.scrollY || 0);
      downAccumRef.current = 0;
      upAccumRef.current = 0;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const currentY = Math.max(0, window.scrollY || 0);
        setIsHidden(false);
        setIsScrolled(currentY > 12);
      });
    } else {
      lastYRef.current = Math.max(0, window.scrollY || 0);
      scheduleSync();
    }

    window.addEventListener('scroll', scheduleSync, { passive: true });
    return () => {
      window.removeEventListener('scroll', scheduleSync);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [hideAfter, showTop, deltaThreshold, resetKey]);

  return { isHidden, isScrolled };
}

/** Shared sticky auto-hide header classes across Landing, Legal, and Workspace shells. */
export function getAutoHideHeaderClass(
  isHidden,
  isScrolled,
  restStyle = 'bg-surface/85 border-border/80'
) {
  return `sticky top-0 z-40 backdrop-blur-xl border-b transition-[transform,opacity,background-color,box-shadow,border-color] duration-300 ease-[var(--ease)] ${
    isHidden
      ? '-translate-y-full opacity-0 pointer-events-none focus-within:translate-y-0 focus-within:opacity-100 focus-within:pointer-events-auto'
      : 'translate-y-0 opacity-100'
  } ${isScrolled ? 'bg-surface/95 border-border shadow-sm' : restStyle}`;
}

export default useScrollDirection;
