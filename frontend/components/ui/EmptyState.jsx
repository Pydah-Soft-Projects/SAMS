'use client';

export default function EmptyState({ icon, title = 'Nothing here yet', description, action }) {
  return (
    <div className="sams-state-box">
      {icon && <div className="sams-state-box__icon">{icon}</div>}
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}
