'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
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

export default function HrmsAttendanceReportsPage() {
  const [date, setDate] = useState(todayIstInput);
  const [departmentId, setDepartmentId] = useState('');
  const [subDepartmentId, setSubDepartmentId] = useState('');
  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState('all'); // all | qr_active | no_qr | punched

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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
      setError(err.message || 'Failed to load HRMS attendance reports');
    } finally {
      setLoading(false);
    }
  }, [date, departmentId, subDepartmentId, search]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const totals = report?.totals || {
    configuredThreshold: 0,
    taggedCount: 0,
    markedPunchesCount: 0,
    withActiveQrEntryCount: 0,
    withoutQrEntryCount: 0,
    thumbLogsCount: 0,
  };

  const subDepartmentSummary = report?.subDepartmentSummary || [];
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
      title="HRMS Attendance Reports"
      description="Sub-department configured thresholds, today's active punches, and active QR entry status."
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {error && <div className="alert alert-error">{error}</div>}

        {/* Filters Toolbar */}
        <div className="card">
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div className="form-group" style={{ marginBottom: 0, minWidth: 160 }}>
              <label htmlFor="hrms-rep-date">Date</label>
              <input
                id="hrms-rep-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0, minWidth: 180 }}>
              <label htmlFor="hrms-rep-dept">Department</label>
              <select
                id="hrms-rep-dept"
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

            <div className="form-group" style={{ marginBottom: 0, minWidth: 190 }}>
              <label htmlFor="hrms-rep-subdept">Sub-Department</label>
              <select
                id="hrms-rep-subdept"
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

            <div className="form-group" style={{ marginBottom: 0, flex: '1 1 220px' }}>
              <label htmlFor="hrms-rep-search">Search Employee</label>
              <input
                id="hrms-rep-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, Emp ID, Group, Sub-Dept..."
              />
            </div>

            <button
              type="button"
              className="btn-secondary"
              onClick={loadReport}
              disabled={loading}
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        {/* Summary KPI Cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
            gap: '1rem',
          }}
        >
          <div className="card stat-card">
            <div className="stat-value">{totals.configuredThreshold}</div>
            <div className="stat-label">Configured Threshold</div>
          </div>
          <div className="card stat-card">
            <div className="stat-value">{totals.taggedCount}</div>
            <div className="stat-label">Tagged Employees</div>
          </div>
          <div className="card stat-card">
            <div className="stat-value">{totals.markedPunchesCount}</div>
            <div className="stat-label">Marked Punches Today</div>
          </div>
          <div className="card stat-card">
            <div className="stat-value">{totals.withActiveQrEntryCount}</div>
            <div className="stat-label">With Active QR Entry</div>
          </div>
          <div className="card stat-card">
            <div className="stat-value">{totals.withoutQrEntryCount}</div>
            <div className="stat-label">Without QR Entry</div>
          </div>
          <div className="card stat-card">
            <div className="stat-value">{totals.thumbLogsCount || 0}</div>
            <div className="stat-label">Thumb Logs Today</div>
          </div>
        </div>

        {/* Sub-Department Threshold Summary Table */}
        <div className="card">
          <h3>Sub-Department Threshold &amp; Attendance Summary</h3>
          {loading ? (
            <p className="text-muted" style={{ marginTop: '0.75rem' }}>Loading summary...</p>
          ) : subDepartmentSummary.length === 0 ? (
            <div className="empty-state" style={{ marginTop: '0.75rem' }}>
              <p>No active sub-departments found.</p>
            </div>
          ) : (
            <div className="table-scroll" style={{ marginTop: '0.75rem' }}>
              <table className="reg-table">
                <thead>
                  <tr>
                    <th>Sub-Department</th>
                    <th>Department(s)</th>
                    <th>Configured Threshold</th>
                    <th>Tagged</th>
                    <th>Marked Punches</th>
                    <th>Thumb Logs</th>
                    <th>Active QR Entry</th>
                    <th>No QR Entry</th>
                    <th>Threshold Status</th>
                  </tr>
                </thead>
                <tbody>
                  {subDepartmentSummary.map((sub) => {
                    const met =
                      sub.configuredThreshold > 0 &&
                      sub.withActiveQrEntryCount >= sub.configuredThreshold;
                    const gap = sub.configuredThreshold - sub.withActiveQrEntryCount;
                    return (
                      <tr key={sub._id}>
                        <td className="name-cell">
                          {sub.name}
                          {sub.code ? <div className="sub-text">{sub.code}</div> : null}
                        </td>
                        <td>{sub.departmentName}</td>
                        <td><strong>{sub.configuredThreshold}</strong></td>
                        <td>{sub.taggedCount}</td>
                        <td>{sub.markedPunchesCount}</td>
                        <td>
                          <span className="badge badge-info">{sub.thumbLogsCount || 0}</span>
                        </td>
                        <td>
                          <span className="badge badge-success">{sub.withActiveQrEntryCount}</span>
                        </td>
                        <td>
                          <span className="badge badge-warning">{sub.withoutQrEntryCount}</span>
                        </td>
                        <td>
                          {sub.configuredThreshold === 0 ? (
                            <span className="badge badge-secondary">No Threshold</span>
                          ) : met ? (
                            <span className="badge badge-success">Met</span>
                          ) : (
                            <span className="badge badge-danger">Short by {gap}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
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
                    <th>Photo</th>
                    <th>Employee</th>
                    <th>Sub-Department</th>
                    <th>Designation / Group</th>
                    <th>QR Entry</th>
                    <th>Punch Status</th>
                    <th>Thumb IN / OUT</th>
                    <th>Entry Time</th>
                    <th>Shift / Auto-Out</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEmployees.map((emp) => (
                    <tr key={emp._id}>
                      <td>
                        {emp.photoPath ? (
                          <img
                            src={resolvePhotoUrl(emp.photoPath)}
                            alt={emp.displayName}
                            style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 8 }}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}
