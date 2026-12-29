'use client';

/**
 * Consistent form field wrapper with label, required indicator, hint, and error.
 */
export default function FormField({
  label,
  htmlFor,
  required = false,
  hint,
  error,
  span2 = false,
  className = '',
  children,
}) {
  return (
    <div className={`sams-form-field ${span2 ? 'sams-form-field--span-2' : ''} ${className}`.trim()}>
      {label && (
        <label className="sams-form-field__label" htmlFor={htmlFor}>
          <span>{label}</span>
          {required && <span className="sams-form-field__req" aria-hidden="true">*</span>}
        </label>
      )}
      {children}
      {error && <span className="sams-form-field__error">{error}</span>}
      {!error && hint && <span className="sams-form-field__hint">{hint}</span>}
    </div>
  );
}
