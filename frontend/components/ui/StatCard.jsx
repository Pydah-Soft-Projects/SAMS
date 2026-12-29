'use client';

import Link from 'next/link';

/**
 * Enterprise KPI Stat Card with semantic tone, icon, value, and optional footer/link.
 * @param {'primary'|'success'|'warning'|'danger'|'info'|'exit'|'neutral'} tone
 */
export default function StatCard({
  label,
  value,
  icon,
  tone = 'primary',
  footer,
  href,
  onClick,
  className = '',
}) {
  const interactive = Boolean(href || onClick);
  const content = (
    <div
      className={`sams-stat-card ${interactive ? 'sams-stat-card--interactive' : ''} ${className}`.trim()}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <div className="sams-stat-card__top">
        <span className="sams-stat-card__label">{label}</span>
        {icon && (
          <span className={`sams-stat-card__icon sams-stat-card__icon--${tone}`}>
            {icon}
          </span>
        )}
      </div>
      <div className="sams-stat-card__value">{value}</div>
      {footer && <div className="sams-stat-card__footer">{footer}</div>}
    </div>
  );

  if (href) {
    return (
      <Link href={href} style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}>
        {content}
      </Link>
    );
  }
  return content;
}
