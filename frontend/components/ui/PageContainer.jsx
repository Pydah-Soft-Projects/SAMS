'use client';

/**
 * Adaptive page content container with consistent max-width and spacing.
 * @param {'default'|'narrow'|'wide'|'full'} variant
 */
export default function PageContainer({ variant = 'default', className = '', children }) {
  const variantClass = variant !== 'default' ? `sams-container--${variant}` : '';
  return (
    <div className={`sams-container ${variantClass} ${className}`.trim()}>
      {children}
    </div>
  );
}
