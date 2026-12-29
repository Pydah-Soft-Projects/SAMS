'use client';

/**
 * Standardized page header with optional eyebrow, title, subtitle, and right-aligned actions.
 */
export default function PageHeader({ eyebrow, title, subtitle, actions, className = '' }) {
  return (
    <div className={`sams-page-header ${className}`.trim()}>
      <div className="sams-page-header__titles">
        {eyebrow && <span className="sams-page-header__eyebrow">{eyebrow}</span>}
        {title && <h1 className="sams-page-header__title">{title}</h1>}
        {subtitle && <p className="sams-page-header__subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="sams-page-header__actions">{actions}</div>}
    </div>
  );
}
