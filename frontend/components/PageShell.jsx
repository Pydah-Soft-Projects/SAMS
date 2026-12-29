export default function PageShell({
  eyebrow,
  title,
  description,
  actions,
  headerActions,
  toolbar,
  children,
}) {
  const resolvedActions = actions || headerActions;
  return (
    <div className="page-shell admin-fade-in">
      {(title || description || resolvedActions || eyebrow) && (
        <header className="page-header">
          <div className="sams-page-header">
            <div className="sams-page-header__titles">
              {eyebrow && <span className="sams-page-header__eyebrow">{eyebrow}</span>}
              {title && <h2>{title}</h2>}
              {description && <p>{description}</p>}
            </div>
            {resolvedActions && <div className="sams-page-header__actions">{resolvedActions}</div>}
          </div>
        </header>
      )}
      {toolbar && <div className="page-toolbar">{toolbar}</div>}
      <div className="page-body">{children}</div>
    </div>
  );
}
