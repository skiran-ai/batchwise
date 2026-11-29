import React, { useEffect, useRef, useState } from 'react';

const VARIANT_CLASSES = {
  up: 'scroll-reveal-up',
  left: 'scroll-reveal-left',
  right: 'scroll-reveal-right',
  scale: 'scroll-reveal-scale',
};

/**
 * Reveals children smoothly when scrolled into the viewport.
 * Honors prefers-reduced-motion and ensures off-screen jumped elements remain readable.
 */
export default function ScrollReveal({
  as = 'div',
  children,
  className = '',
  variant = 'up',
  delay = 0,
  threshold = 0.08,
  id,
  ...rest
}) {
  const Tag = as;
  const containerRef = useRef(null);
  const [isVisible, setIsVisible] = useState(() => {
    if (typeof window === 'undefined') return true;
    if (!('IntersectionObserver' in window)) return true;
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  });

  useEffect(() => {
    if (isVisible) return undefined;
    const node = containerRef.current;
    if (!node || !('IntersectionObserver' in window)) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight * 0.96) {
            setIsVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      {
        threshold,
        rootMargin: '0px 0px -32px 0px',
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [isVisible, threshold]);

  const variantClass = VARIANT_CLASSES[variant] || VARIANT_CLASSES.up;

  return (
    <Tag
      ref={containerRef}
      id={id}
      style={delay > 0 ? { transitionDelay: `${delay}ms` } : undefined}
      className={`scroll-reveal ${variantClass} ${isVisible ? 'is-visible' : ''} ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
}
