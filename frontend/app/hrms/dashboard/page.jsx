'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import PageShell from '@/components/PageShell';
import AdminIcon from '@/components/admin/AdminIcons';
import AnimatedCounter from '@/components/admin/AnimatedCounter';
import WriteAccess from '@/components/WriteAccess';
import { api } from '@/lib/api/client';
import { formatDate } from '@/lib/formatDate';
import { useAuth } from '@/components/AuthProvider';

const EMPTY_DATA = {
  summary: {
    totalDepartments: 0,
    activeDepartments: 0,
    inactiveDepartments: 0,
    totalSubDepartments: 0,
    activeSubDepartments: 0,
    inactiveSubDepartments: 0,
    totalDesignations: 0,
    activeDesignations: 0,
    inactiveDesignations: 0,
    totalRequiredManpower: 0,
    activeRequiredManpower: 0,
    totalTaggedEmployees: 0,
    activeTaggedEmployees: 0,
  },
  departmentBreakdown: [],
  recentDepartments: [],
  recentSubDepartments: [],
  recentDesignations: [],
};

function MetricCard({ icon, iconColor, label, value, subtext, loading }) {
  return (
    <div className="admin-metric-card admin-hover-lift admin-fade-in" style={{ padding: '1.35rem' }}>
      <div className="admin-metric-card__head" style={{ marginBottom: '0.85rem' }}>
        <span className={`admin-metric-card__icon admin-metric-card__icon--${iconColor}`}>
          <AdminIcon name={icon} className="admin-icon" />
        </span>
        {subtext && (
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {subtext}
          </span>
        )}
      </div>
      <div
        className="admin-metric-card__label"
        style={{ fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}
      >
        {label}
      </div>
      <div className="admin-metric-card__value" style={{ fontSize: '2.2rem', fontWeight: 700 }}>
        {loading ? (
          <span className="admin-skeleton__line admin-skeleton__line--lg" style={{ display: 'inline-block', width: '56px' }} />
        ) : (
          <AnimatedCounter value={value} />
        )}
      </div>
    </div>
  );
}

export default function HrmsDashboardPage() {
  const { can } = useAuth();
  const [data, setData] = useState(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.hrms.dashboard();
      setData(res || EMPTY_DATA);
    } catch (err) {
      setError(err.message || 'Failed to load HRMS dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const {
    summary,
    departmentBreakdown,
    recentDepartments,
    recentSubDepartments,
    recentDesignations = [],
  } = data;
  const maxSubCount = Math.max(...departmentBreakdown.map((d) => d.subDepartmentCount || 0), 1);

  return (
    <PageShell
      title="HRMS Access Dashboard"
      description="Manage standalone HRMS departments, sub-departments, designations, and manpower requirements"
      toolbar={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <WriteAccess module="hrms_departments">
            <Link href="/hrms/departments?create=1" className="btn-primary btn-sm">
              + New Department
            </Link>
          </WriteAccess>
          <WriteAccess module="hrms_sub_departments">
            <Link href="/hrms/sub-departments?create=1" className="btn-secondary btn-sm">
              + New Sub Department
            </Link>
          </WriteAccess>
          <WriteAccess module="hrms_designations">
            <Link href="/hrms/designations?create=1" className="btn-secondary btn-sm">
              + New Designation
            </Link>
          </WriteAccess>
          <WriteAccess module="hrms_employee_tagging">
            <Link href="/hrms/employee-tagging?create=1" className="btn-secondary btn-sm">
              + Tag Employee
            </Link>
          </WriteAccess>
        </div>
      }
    >
      {error && (
        <div className="alert alert-error" style={{ marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <MetricCard
          icon="organization"
          iconColor="primary"
          label="HRMS Departments"
          value={summary.totalDepartments}
          subtext={`${summary.inactiveDepartments} inactive`}
          loading={loading}
        />
        <MetricCard
          icon="approvals"
          iconColor="success"
          label="Active Departments"
          value={summary.activeDepartments}
          subtext="Available for assignment"
          loading={loading}
        />
        <MetricCard
          icon="roles"
          iconColor="info"
          label="HRMS Sub Departments"
          value={summary.totalSubDepartments}
          subtext={`${summary.inactiveSubDepartments} inactive`}
          loading={loading}
        />
        <MetricCard
          icon="labours"
          iconColor="warning"
          label="HRMS Designations"
          value={summary.totalDesignations}
          subtext={`${summary.activeDesignations} active`}
          loading={loading}
        />
        <MetricCard
          icon="approvals"
          iconColor="primary"
          label="Manpower Required"
          value={summary.activeRequiredManpower}
          subtext={`${summary.totalRequiredManpower} total planned`}
          loading={loading}
        />
        <MetricCard
          icon="roles"
          iconColor="success"
          label="Tagged Employees"
          value={summary.activeTaggedEmployees}
          subtext={`${summary.totalTaggedEmployees} total tagged`}
          loading={loading}
        />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
          gap: '1.25rem',
          marginBottom: '1.5rem',
        }}
      >
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <div>
              <h3 className="section-title" style={{ marginBottom: 2 }}>Sub-Departments by HRMS Department</h3>
              <p className="section-desc" style={{ margin: 0 }}>Hierarchy breakdown across HRMS units</p>
            </div>
            {can('hrms_departments', 'read') && (
              <Link href="/hrms/departments" className="btn-secondary btn-sm">
                View All
              </Link>
            )}
          </div>

          {loading ? (
            <p style={{ color: 'var(--text-muted)' }}>Loading...</p>
          ) : departmentBreakdown.length === 0 ? (
            <div style={{ padding: '1.5rem 0', textAlign: 'center', color: 'var(--text-muted)' }}>
              No HRMS departments created yet.{' '}
              <WriteAccess module="hrms_departments">
                <Link href="/hrms/departments?create=1">Create your first HRMS department</Link>
              </WriteAccess>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {departmentBreakdown.map((dept) => (
                <div key={dept._id} style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.875rem' }}>
                    <Link
                      href={`/hrms/sub-departments?departmentId=${dept._id}`}
                      style={{ fontWeight: 600, color: 'var(--text-primary)', textDecoration: 'none' }}
                    >
                      {dept.name}
                      {dept.code ? ` (${dept.code})` : ''}
                    </Link>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                      {dept.subDepartmentCount} sub-dept{dept.subDepartmentCount === 1 ? '' : 's'} ·{' '}
                      {dept.designationCount || 0} desig · {dept.requiredManpower || 0} manpower
                    </span>
                  </div>
                  <div
                    style={{
                      width: '100%',
                      height: '8px',
                      backgroundColor: 'var(--surface-sunken, rgba(148,163,184,0.18))',
                      borderRadius: '4px',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.max((dept.subDepartmentCount / maxSubCount) * 100, dept.subDepartmentCount > 0 ? 6 : 0)}%`,
                        height: '100%',
                        backgroundColor: dept.isActive ? 'var(--color-primary)' : 'var(--text-muted)',
                        borderRadius: '4px',
                        transition: 'width 0.3s ease',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <div>
              <h3 className="section-title" style={{ marginBottom: 2 }}>Recent HRMS Departments</h3>
              <p className="section-desc" style={{ margin: 0 }}>Latest standalone HRMS departments</p>
            </div>
            {can('hrms_departments', 'read') && (
              <Link href="/hrms/departments" className="btn-secondary btn-sm">
                Manage
              </Link>
            )}
          </div>

          {loading ? (
            <p style={{ color: 'var(--text-muted)' }}>Loading...</p>
          ) : recentDepartments.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1.5rem 0' }}>
              No HRMS departments yet.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {recentDepartments.map((dept) => (
                <div
                  key={dept._id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.65rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                      {dept.name}
                      {dept.code && (
                        <span className="badge badge-secondary" style={{ marginLeft: 8, fontSize: '0.72rem' }}>
                          {dept.code}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {dept.headName ? `Head: ${dept.headName} · ` : ''}
                      Created {formatDate(dept.createdAt)}
                    </div>
                  </div>
                  <span className={`badge ${dept.isActive ? 'badge-success' : 'badge-danger'}`}>
                    {dept.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <div>
            <h3 className="section-title" style={{ marginBottom: 2 }}>Recent Sub Departments</h3>
            <p className="section-desc" style={{ margin: 0 }}>Latest sub-departments linked to HRMS departments</p>
          </div>
          {can('hrms_sub_departments', 'read') && (
            <Link href="/hrms/sub-departments" className="btn-secondary btn-sm">
              Manage Sub Departments
            </Link>
          )}
        </div>

        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading...</p>
        ) : recentSubDepartments.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1.5rem 0' }}>
            No HRMS sub-departments created yet.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="reg-table">
              <thead>
                <tr>
                  <th>Sub Department</th>
                  <th>Code</th>
                  <th>Tagged Departments</th>
                  <th>Head</th>
                  <th>Status</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {recentSubDepartments.map((sub) => {
                  const taggedDepts =
                    Array.isArray(sub.departmentIds) && sub.departmentIds.length > 0
                      ? sub.departmentIds
                      : sub.departmentId
                        ? [sub.departmentId]
                        : [];
                  return (
                    <tr key={sub._id} className={!sub.isActive ? 'row-inactive' : undefined}>
                      <td className="name-cell">{sub.name}</td>
                      <td>{sub.code || '—'}</td>
                      <td>
                        {taggedDepts.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                            {taggedDepts.map((d) => (
                              <span key={d._id || d} className="badge badge-info">
                                {d.name || '—'}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="badge badge-secondary">Untagged</span>
                        )}
                      </td>
                      <td>{sub.headName || '—'}</td>
                      <td>
                        <span className={`badge ${sub.isActive ? 'badge-success' : 'badge-danger'}`}>
                          {sub.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td>{formatDate(sub.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card" style={{ marginTop: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <div>
            <h3 className="section-title" style={{ marginBottom: 2 }}>Recent Designations &amp; Manpower</h3>
            <p className="section-desc" style={{ margin: 0 }}>Sub-department-wise designations and required headcount</p>
          </div>
          {can('hrms_designations', 'read') && (
            <Link href="/hrms/designations" className="btn-secondary btn-sm">
              Manage Designations
            </Link>
          )}
        </div>

        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading...</p>
        ) : recentDesignations.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1.5rem 0' }}>
            No designations added yet.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="reg-table">
              <thead>
                <tr>
                  <th>Designation</th>
                  <th>Mapped Sub Departments</th>
                  <th>HRMS Department</th>
                  <th>Manpower Required</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {recentDesignations.map((desig) => {
                  const mappedSubs =
                    Array.isArray(desig.subDepartmentMappings) && desig.subDepartmentMappings.length > 0
                      ? desig.subDepartmentMappings
                          .filter((m) => m?.subDepartmentId)
                          .map((m) => ({
                            id: m.subDepartmentId._id || m.subDepartmentId,
                            name: m.subDepartmentId?.name || '—',
                            requiredManpower: m.requiredManpower ?? 0,
                          }))
                      : (Array.isArray(desig.subDepartmentIds) && desig.subDepartmentIds.length > 0
                          ? desig.subDepartmentIds
                          : desig.subDepartmentId
                            ? [desig.subDepartmentId]
                            : []
                        ).map((s, idx) => ({
                          id: s._id || s,
                          name: s.name || '—',
                          requiredManpower: idx === 0 ? desig.requiredManpower ?? 0 : 0,
                        }));
                  return (
                    <tr key={desig._id} className={!desig.isActive ? 'row-inactive' : undefined}>
                      <td className="name-cell">
                        {desig.name}
                        {desig.code ? ` (${desig.code})` : ''}
                      </td>
                      <td>
                        {mappedSubs.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                            {mappedSubs.map((s) => (
                              <span key={s.id} className="badge badge-info">
                                {s.name} · {s.requiredManpower}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="badge badge-secondary">Unmapped</span>
                        )}
                      </td>
                      <td>{desig.departmentId?.name || '—'}</td>
                      <td>
                        <span className="badge badge-info" style={{ fontWeight: 700 }}>
                          {desig.requiredManpower ?? 0}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${desig.isActive ? 'badge-success' : 'badge-danger'}`}>
                          {desig.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PageShell>
  );
}
