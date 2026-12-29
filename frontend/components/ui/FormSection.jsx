'use client';

/**
 * Logical grouping for form fields with adaptive multi-column grid.
 * @param {'1'|'2'|'3'} columns
 */
export default function FormSection({ title, description, columns = '2', className = '', children }) {
  const gridClass = columns === '1' ? 'sams-form-grid sams-form-grid--1' : columns === '3' ? 'sams-form-grid sams-form-grid--3' : 'sams-form-grid';
  return (
    <div className={`sams-form-section ${className}`.trim()}>
      {(title || description) && (
        <div className="sams-form-section__header">
          {title && <h3>{title}</h3>}
          {description && <p>{description}</p>}
        </div>
      )}
      <div className={gridClass}>{children}</div>
    </div>
  );
}
