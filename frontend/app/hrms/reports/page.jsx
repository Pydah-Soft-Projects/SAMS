'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import PageShell from '@/components/PageShell';
import { api } from '@/lib/api/client';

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

export default function HrmsThresholdsReportsPage() {
  const [date, setDate] = useState(todayIstInput);
  const [departmentId, setDepartmentId] = useState('');
  const [subDepartmentId, setSubDepartmentId] = useState('');
  const [search, setSearch] = useState('');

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
      setError(err.message || 'Failed to load HRMS thresholds report');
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

  return (
    <PageShell
      title="HRMS Thresholds & Summary"
      description="Sub-department configured manpower thresholds, actual attendance punches, and active QR entry status."
      toolbar={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link href="/hrms/reports" className="btn btn-primary btn-sm">
            Thresholds &amp; Summary
          </Link>
          <Link href="/hrms/reports/attendance" className="btn btn-secondary btn-sm">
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
              <label htmlFor="hrms-rep-date">Date</label>
              <input
                id="hrms-rep-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>

            <div className="form-group hrms-filter-bar__field">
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

            <div className="form-group hrms-filter-bar__field">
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

            <div className="form-group hrms-filter-bar__field" style={{ flex: '2 1 220px' }}>
              <label htmlFor="hrms-rep-search">Search Sub-Department / Employee</label>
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
              className="btn btn-secondary"
              onClick={loadReport}
              disabled={loading}
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        {/* Summary KPI Cards */}
        <div className="hrms-kpi-grid">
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0 }}>Sub-Department Threshold &amp; Attendance Summary</h3>
            <Link href="/hrms/reports/attendance" className="btn btn-secondary btn-sm">
              View Employee Attendance →
            </Link>
          </div>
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
      </div>
    </PageShell>
  );
}
