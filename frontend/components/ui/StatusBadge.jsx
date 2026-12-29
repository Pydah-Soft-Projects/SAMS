'use client';

/**
 * Semantic status pill badge.
 * @param {'success'|'warning'|'danger'|'info'|'entry'|'exit'|'neutral'} variant
 */
export default function StatusBadge({ variant = 'neutral', dot = true, children, className = '' }) {
  return (
    <span className={`sams-badge sams-badge--${variant} ${className}`.trim()}>
      {dot && <span className="sams-badge__dot" aria-hidden="true" />}
      <span>{children}</span>
    </span>
  );
}
