'use client';

/**
 * Standardized responsive data table wrapper with optional loading/empty states.
 */
export default function DataTable({
  columns = [],
  rows = [],
  keyField = '_id',
  renderRow,
  emptyTitle = 'No records found',
  emptyDescription = 'Try adjusting your filters or create a new record.',
  emptyAction,
  loading = false,
  className = '',
  minWidth,
}) {
  if (loading) {
    return (
      <div className="sams-state-box">
        <div className="sams-spinner" aria-label="Loading" />
        <p>Loading records…</p>
      </div>
    );
  }

  if (!rows || rows.length === 0) {
    return (
      <div className="sams-state-box">
        <h3>{emptyTitle}</h3>
        <p>{emptyDescription}</p>
        {emptyAction}
      </div>
    );
  }

  return (
    <div className={`sams-table-wrap ${className}`.trim()}>
      <table className="sams-table" style={minWidth ? { minWidth } : undefined}>
        <thead>
          <tr>
            {columns.map((col, idx) => (
              <th
                key={col.key || idx}
                style={col.align ? { textAlign: col.align } : undefined}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) =>
            renderRow ? (
              renderRow(row, idx)
            ) : (
              <tr key={row[keyField] ?? idx}>
                {columns.map((col, cIdx) => (
                  <td
                    key={col.key || cIdx}
                    style={col.align ? { textAlign: col.align } : undefined}
                  >
                    {col.render ? col.render(row, idx) : row[col.key]}
                  </td>
                ))}
              </tr>
            )
          )}
        </tbody>
      </table>
    </div>
  );
}
