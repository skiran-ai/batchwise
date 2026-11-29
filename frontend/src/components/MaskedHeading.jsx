import React from 'react';

/**
 * MaskedHeading Component (React Bits Inspired)
 * Displays vibrant, saturated botanical & emerald gradients
 * cutting through bold near-black typography.
 */
export default function MaskedHeading({
  children,
  className = '',
  as: Component = 'span',
  variant = 'emerald', // 'emerald', 'teal', 'botanical'
}) {
  const gradientVariants = {
    emerald: 'from-emerald-600 via-teal-500 to-emerald-700',
    teal: 'from-teal-600 via-emerald-500 to-cyan-600',
    botanical: 'from-emerald-700 via-green-600 to-teal-700',
  };

  const selectedGradient = gradientVariants[variant] || gradientVariants.emerald;

  return (
    <Component
      className={`font-black tracking-tight bg-gradient-to-r ${selectedGradient} bg-clip-text text-transparent animate-mesh inline-block ${className}`}
      style={{
        backgroundSize: '200% 200%',
      }}
    >
      {children}
    </Component>
  );
}
