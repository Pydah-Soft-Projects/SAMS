'use client';

/**
 * Responsive filter & action toolbar for listing and analytics pages.
 */
export default function FilterToolbar({ children, actions, className = '' }) {
  return (
    <div className={`sams-filter-bar ${className}`.trim()}>
      <div className="sams-filter-bar__fields">{children}</div>
      {actions && <div className="sams-filter-bar__actions">{actions}</div>}
    </div>
  );
}
