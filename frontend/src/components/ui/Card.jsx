import React from 'react';

export default function Card({
  as: Component = 'div',
  className = '',
  interactive = false,
  children,
  ...props
}) {
  return (
    <Component
      className={`bg-surface border border-border rounded-2xl shadow-xs ${
        interactive
          ? 'transition-[border-color,box-shadow] duration-200 hover:border-emerald-300 hover:shadow-md'
          : ''
      } ${className}`}
      {...props}
    >
      {children}
    </Component>
  );
}
