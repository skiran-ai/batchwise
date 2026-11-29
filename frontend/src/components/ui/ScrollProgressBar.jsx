import React, { useEffect, useRef } from 'react';

/**
 * Hardware-accelerated top reading/scroll progress indicator.
 * Uses direct DOM scaleX updates via requestAnimationFrame to avoid parent re-renders.
 */
export default function ScrollProgressBar({ className = '' }) {
  const barRef = useRef(null);

  useEffect(() => {
    let rafId = null;

    const updateProgress = () => {
      rafId = null;
      const el = barRef.current;
      if (!el) return;

      const docEl = document.documentElement;
      const maxScroll = Math.max(0, docEl.scrollHeight - window.innerHeight);
      const scrollY = Math.max(0, window.scrollY || window.pageYOffset || 0);

      if (maxScroll <= 24 || scrollY <= 6) {
        el.style.opacity = '0';
        el.style.transform = 'scaleX(0)';
        return;
      }

      const ratio = Math.min(1, Math.max(0, scrollY / maxScroll));
      el.style.opacity = '1';
      el.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };

    const scheduleUpdate = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    scheduleUpdate();
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });

    return () => {
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className={`fixed top-0 left-0 right-0 h-[3px] z-50 pointer-events-none ${className}`}
    >
      <div
        ref={barRef}
        style={{ transform: 'scaleX(0)', opacity: 0 }}
        className="h-full w-full origin-left bg-gradient-to-r from-brand via-emerald-400 to-accent transition-opacity duration-200 will-change-transform"
      />
    </div>
  );
}
