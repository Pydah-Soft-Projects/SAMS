'use client';

/**
 * Adaptive CSS Grid wrapper.
 * @param {'2'|'3'|'4'|'auto'|'split-2-1'|'split-3-2'} cols
 */
export default function ResponsiveGrid({ cols = 'auto', className = '', children }) {
  return (
    <div className={`sams-grid sams-grid--${cols} ${className}`.trim()}>
      {children}
    </div>
  );
}
