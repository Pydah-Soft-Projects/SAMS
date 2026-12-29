'use client';

export default function LoadingState({ message = 'Loading…' }) {
  return (
    <div className="sams-state-box">
      <div className="sams-spinner" aria-label="Loading" />
      <p>{message}</p>
    </div>
  );
}
