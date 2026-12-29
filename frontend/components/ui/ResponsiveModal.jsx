'use client';

import { useEffect } from 'react';

/**
 * Viewport-safe responsive modal with sticky header/footer and Escape-to-close.
 * @param {'md'|'lg'|'xl'} size
 */
export default function ResponsiveModal({
  open,
  onClose,
  title,
  size = 'md',
  footer,
  children,
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const sizeClass = size === 'lg' ? 'sams-modal--lg' : size === 'xl' ? 'sams-modal--xl' : '';

  return (
    <div className="sams-modal-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className={`sams-modal ${sizeClass}`.trim()} onClick={(e) => e.stopPropagation()}>
        <div className="sams-modal__head">
          <h3>{title}</h3>
          <button
            type="button"
            className="sams-modal__close"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>
        <div className="sams-modal__body">{children}</div>
        {footer && <div className="sams-modal__footer">{footer}</div>}
      </div>
    </div>
  );
}
