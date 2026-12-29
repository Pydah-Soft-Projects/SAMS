'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import PageShell from '@/components/PageShell';
import { api } from '@/lib/api/client';
import { resolvePhotoUrl } from '@/lib/photoUrl';

function todayIstInput() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatTimeIst(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return String(iso);
  }
}

export default function HrmsEmployeeAttendanceSummaryPage() {
  const [date, setDate] = useState(todayIstInput);
  const [departmentId, setDepartmentId] = useState('');
  const [subDepartmentId, setSubDepartmentId] = useState('');
  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState('all'); // all | qr_active | no_qr | punched | thumb

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedPhotoEmployee, setSelectedPhotoEmployee] = useState(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.hrms.reports.attendance({
        date,
        departmentId,
        subDepartmentId,
        search,
      });
      setReport(data);
    } catch (err) {
      setError(err.message || 'Failed to load HRMS attendance summary');
    } finally {
      setLoading(false);
    }
  }, [date, departmentId, subDepartmentId, search]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const allEmployees = report?.employees || [];

  const filteredEmployees = useMemo(() => {
    if (statusTab === 'qr_active') return allEmployees.filter((e) => e.hasActiveQrEntry);
    if (statusTab === 'no_qr') return allEmployees.filter((e) => !e.hasActiveQrEntry);
    if (statusTab === 'punched') return allEmployees.filter((e) => e.hasMarkedPunch);
    if (statusTab === 'thumb') return allEmployees.filter((e) => e.hasThumbLog);
    return allEmployees;
  }, [allEmployees, statusTab]);

  return (
    <PageShell
      title="HRMS Attendance Summary"
      description="Employee-level attendance punches, QR entry status, thumb IN/OUT logs, and taken photos."
      toolbar={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link href="/hrms/reports" className="btn btn-secondary btn-sm">
            Thresholds &amp; Summary
          </Link>
          <Link href="/hrms/reports/attendance" className="btn btn-primary btn-sm">
            Attendance Summary
          </Link>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {error && <div className="alert alert-error">{error}</div>}

        {/* Filters Toolbar */}
        <div className="card">
          <div className="hrms-filter-bar">
            <div className="form-group hrms-filter-bar__field">
              <label htmlFor="hrms-att-date">Date</label>
              <input
                id="hrms-att-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>

            <div className="form-group hrms-filter-bar__field">
              <label htmlFor="hrms-att-dept">Department</label>
              <select
                id="hrms-att-dept"
                value={departmentId}
                onChange={(e) => {
                  setDepartmentId(e.target.value);
                  setSubDepartmentId('');
                }}
              >
                <option value="">All Departments</option>
                {(report?.filters?.departments || []).map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group hrms-filter-bar__field">
              <label htmlFor="hrms-att-subdept">Sub-Department</label>
              <select
                id="hrms-att-subdept"
                value={subDepartmentId}
                onChange={(e) => setSubDepartmentId(e.target.value)}
              >
                <option value="">All Sub-Departments</option>
                {(report?.filters?.subDepartments || []).map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group hrms-filter-bar__field" style={{ flex: '2 1 220px' }}>
              <label htmlFor="hrms-att-search">Search Employee</label>
              <input
                id="hrms-att-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, Emp ID, Group, Sub-Dept..."
              />
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={loadReport}
              disabled={loading}
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        {/* Employee-Level QR Entry & Punch Status */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0 }}>Employee Attendance &amp; QR Entry Status</h3>
            <div className="sub-nav">
              <button
                type="button"
                className={`sub-nav-item ${statusTab === 'all' ? 'active' : ''}`}
                onClick={() => setStatusTab('all')}
              >
                All ({allEmployees.length})
              </button>
              <button
                type="button"
                className={`sub-nav-item ${statusTab === 'qr_active' ? 'active' : ''}`}
                onClick={() => setStatusTab('qr_active')}
              >
                Active QR Entry ({allEmployees.filter((e) => e.hasActiveQrEntry).length})
              </button>
              <button
                type="button"
                className={`sub-nav-item ${statusTab === 'no_qr' ? 'active' : ''}`}
                onClick={() => setStatusTab('no_qr')}
              >
                Without QR Entry ({allEmployees.filter((e) => !e.hasActiveQrEntry).length})
              </button>
              <button
                type="button"
                className={`sub-nav-item ${statusTab === 'punched' ? 'active' : ''}`}
                onClick={() => setStatusTab('punched')}
              >
                Marked Punches ({allEmployees.filter((e) => e.hasMarkedPunch).length})
              </button>
              <button
                type="button"
                className={`sub-nav-item ${statusTab === 'thumb' ? 'active' : ''}`}
                onClick={() => setStatusTab('thumb')}
              >
                Thumb Logs ({allEmployees.filter((e) => e.hasThumbLog).length})
              </button>
            </div>
          </div>

          {loading ? (
            <p className="text-muted" style={{ marginTop: '0.75rem' }}>Loading employees...</p>
          ) : filteredEmployees.length === 0 ? (
            <div className="empty-state" style={{ marginTop: '0.75rem' }}>
              <p>No employees match this filter.</p>
            </div>
          ) : (
            <div className="table-scroll" style={{ marginTop: '0.75rem' }}>
              <table className="reg-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Sub-Department</th>
                    <th>Designation / Group</th>
                    <th>QR Entry</th>
                    <th>Punch Status</th>
                    <th>Thumb IN / OUT</th>
                    <th>Entry Time</th>
                    <th>Shift / Auto-Out</th>
                    <th>Taken Photo</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEmployees.map((emp) => (
                    <tr key={emp._id}>
                      <td>
                        <div className="name-cell">{emp.displayName}</div>
                        <div className="sub-text">ID: {emp.employeeId}</div>
                      </td>
                      <td>
                        <div>{emp.subDepartmentName}</div>
                        <div className="sub-text">{emp.departmentName}</div>
                      </td>
                      <td>
                        <div>{emp.designationName}</div>
                        {emp.employeeGroupName && (
                          <div className="sub-text">Group: {emp.employeeGroupName}</div>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${emp.hasActiveQrEntry ? 'badge-success' : 'badge-danger'}`}>
                          {emp.hasActiveQrEntry ? 'Active QR Entry' : 'No QR Entry'}
                        </span>
                      </td>
                      <td>
                        {emp.hasMarkedPunch ? (
                          <span className={`badge ${emp.latestAction === 'check_in' ? 'badge-success' : 'badge-info'}`}>
                            {emp.latestAction === 'check_in' ? 'Checked In' : 'Checked Out'}
                          </span>
                        ) : (
                          <span className="badge badge-secondary">Not Marked</span>
                        )}
                      </td>
                      <td>
                        {emp.hasThumbLog ? (
                          <div>
                            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                              <span className="badge badge-success">
                                IN: {formatTimeIst(emp.thumbInTime)}
                              </span>
                              {emp.thumbOutTime && (
                                <span className="badge badge-warning">
                                  OUT: {formatTimeIst(emp.thumbOutTime)}
                                </span>
                              )}
                            </div>
                            {(emp.thumbStatus || emp.thumbShiftName) && (
                              <div className="sub-text">
                                {emp.thumbStatus ? `${emp.thumbStatus}` : ''}
                                {emp.thumbStatus && emp.thumbShiftName ? ' · ' : ''}
                                {emp.thumbShiftName || ''}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="badge badge-secondary">No Thumb</span>
                        )}
                      </td>
                      <td>{formatTimeIst(emp.entryTime)}</td>
                      <td>
                        <div>{emp.shiftName || '—'}</div>
                        {emp.autoOut && (
                          <div className="sub-text">
                            Auto-Out {emp.autoOutStatus === 'completed' ? 'Done' : 'At'}{' '}
                            {formatTimeIst(emp.autoOutAt)}
                          </div>
                        )}
                      </td>
                      <td>
                        {emp.photoPath ? (
                          <button
                            type="button"
                            onClick={() => setSelectedPhotoEmployee(emp)}
                            title="Click to view taken photo"
                            style={{
                              padding: 0,
                              border: 'none',
                              background: 'transparent',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.45rem',
                            }}
                          >
                            <img
                              src={resolvePhotoUrl(emp.photoPath)}
                              alt={emp.displayName}
                              style={{
                                width: 56,
                                height: 56,
                                objectFit: 'cover',
                                borderRadius: 8,
                                border: '1px solid var(--border-subtle)',
                              }}
                            />
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {selectedPhotoEmployee && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Attendance Taken Photo"
          onClick={() => setSelectedPhotoEmployee(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(15, 23, 42, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: 460,
              width: '100%',
              padding: '1.25rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <div>
                <h3 style={{ margin: 0 }}>{selectedPhotoEmployee.displayName}</h3>
                <div className="sub-text">
                  ID: {selectedPhotoEmployee.employeeId} · {selectedPhotoEmployee.subDepartmentName} (
                  {selectedPhotoEmployee.departmentName})
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelectedPhotoEmployee(null)}
              >
                Close
              </button>
            </div>

            <img
              src={resolvePhotoUrl(selectedPhotoEmployee.photoPath)}
              alt={selectedPhotoEmployee.displayName}
              style={{
                width: '100%',
                maxHeight: '60vh',
                objectFit: 'contain',
                borderRadius: 10,
                background: 'var(--bg-subtle, #0f172a)',
              }}
            />

            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.88rem' }}>
              <div>
                <span className="text-muted">Entry Time: </span>
                <strong>{formatTimeIst(selectedPhotoEmployee.entryTime)}</strong>
              </div>
              {selectedPhotoEmployee.distanceMeters != null && (
                <div>
                  <span className="text-muted">Geo Distance: </span>
                  <strong>{selectedPhotoEmployee.distanceMeters} m</strong>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
