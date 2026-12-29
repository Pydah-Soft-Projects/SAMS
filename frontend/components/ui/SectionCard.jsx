'use client';

/**
 * Standardized surface card with optional header, actions, flush body, and footer.
 */
export default function SectionCard({
  title,
  subtitle,
  actions,
  footer,
  flush = false,
  overflowVisible = false,
  className = '',
  children,
}) {
  return (
    <section
      className={`sams-card ${overflowVisible ? 'sams-card--overflow-visible' : ''} ${className}`.trim()}
    >
      {(title || subtitle || actions) && (
        <div className="sams-card__head">
          <div className="sams-card__titles">
            {title && <h2 className="sams-card__title">{title}</h2>}
            {subtitle && <p className="sams-card__subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="sams-card__actions">{actions}</div>}
        </div>
      )}
      <div className={`sams-card__body ${flush ? 'sams-card__body--flush' : ''}`.trim()}>
        {children}
      </div>
      {footer && <div className="sams-card__footer">{footer}</div>}
    </section>
  );
}
