'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import PageShell from '@/components/PageShell';
import WriteAccess from '@/components/WriteAccess';
import { api } from '@/lib/api/client';
import { formatDate } from '@/lib/formatDate';
import { useAuth } from '@/components/AuthProvider';

function DepartmentFormModal({ initialData, onClose, onSaved }) {
  const isEdit = Boolean(initialData?._id);
  const [name, setName] = useState(initialData?.name || '');
  const [code, setCode] = useState(initialData?.code || '');
  const [headName, setHeadName] = useState(initialData?.headName || '');
  const [description, setDescription] = useState(initialData?.description || '');
  const [isActive, setIsActive] = useState(initialData?.isActive !== undefined ? initialData.isActive : true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Department name is required');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payload = {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        headName: headName.trim(),
        description: description.trim(),
        isActive,
      };
      const saved = isEdit
        ? await api.hrms.departments.update(initialData._id, payload)
        : await api.hrms.departments.create(payload);
      onSaved(saved, isEdit);
    } catch (err) {
      setError(err.message || 'Failed to save HRMS department');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="pass-modal-overlay reg-details-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? 'Edit HRMS Department' : 'Create HRMS Department'}
    >
      <div
        className="reg-details-modal"
        style={{ maxWidth: 540, width: '95vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="reg-details-modal__header no-print">
          <div className="reg-details-modal__title-wrap">
            <div>
              <h3 className="reg-details-modal__title">
                {isEdit ? 'Edit HRMS Department' : 'Create HRMS Department'}
              </h3>
              <p className="reg-details-modal__sub">
                Standalone HRMS department (separate from SAMS division departments)
              </p>
            </div>
          </div>
          <button
            type="button"
            className="reg-details-modal__close"
            onClick={onClose}
            aria-label="Close"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="reg-details-modal__body">
          <form onSubmit={handleSubmit}>
            {error && (
              <div className="alert alert-error" style={{ marginBottom: '1rem' }}>
                {error}
              </div>
            )}

            <div className="form-group">
              <label htmlFor="hrms-dept-name">
                Department Name <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <input
                id="hrms-dept-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Human Resources, Finance, Engineering"
                autoFocus
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div className="form-group">
                <label htmlFor="hrms-dept-code">Department Code</label>
                <input
                  id="hrms-dept-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. HR, FIN"
                />
              </div>

              <div className="form-group">
                <label htmlFor="hrms-dept-head">Department Head</label>
                <input
                  id="hrms-dept-head"
                  value={headName}
                  onChange={(e) => setHeadName(e.target.value)}
                  placeholder="Optional head / manager"
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="hrms-dept-desc">Description</label>
              <textarea
                id="hrms-dept-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional description of this HRMS department"
              />
            </div>

            <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                id="hrms-dept-active"
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                style={{ width: 'auto' }}
              />
              <label htmlFor="hrms-dept-active" style={{ margin: 0, cursor: 'pointer' }}>
                Active
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '1.25rem' }}>
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Department'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function HrmsDepartmentsContent() {
  const { can } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [modalState, setModalState] = useState({ open: false, data: null });

  const loadDepartments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (statusFilter === 'active') params.isActive = 'true';
      if (statusFilter === 'inactive') params.isActive = 'false';
      if (search.trim()) params.search = search.trim();
      const rows = await api.hrms.departments.list(params);
      setDepartments(rows || []);
    } catch (err) {
      setError(err.message || 'Failed to load HRMS departments');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    loadDepartments();
  }, [loadDepartments]);

  useEffect(() => {
    if (searchParams.get('create') === '1' && can('hrms_departments', 'write')) {
      setModalState({ open: true, data: null });
      router.replace('/hrms/departments');
    }
  }, [searchParams, can, router]);

  async function handleToggleActive(dept) {
    setError('');
    setSuccess('');
    try {
      await api.hrms.departments.update(dept._id, { isActive: !dept.isActive });
      setSuccess(`"${dept.name}" marked as ${!dept.isActive ? 'Active' : 'Inactive'}.`);
      loadDepartments();
    } catch (err) {
      setError(err.message || 'Failed to update status');
    }
  }

  async function handleDelete(dept) {
    if (!window.confirm(`Delete HRMS department "${dept.name}"? This cannot be undone.`)) return;
    setError('');
    setSuccess('');
    try {
      await api.hrms.departments.delete(dept._id);
      setSuccess(`HRMS department "${dept.name}" deleted.`);
      loadDepartments();
    } catch (err) {
      setError(err.message || 'Failed to delete HRMS department');
    }
  }

  return (
    <PageShell
      title="HRMS Departments"
      description="Create and manage HRMS departments independently of SAMS facility divisions"
      toolbar={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link href="/hrms/sub-departments" className="btn btn-secondary btn-sm">
            Sub Departments
          </Link>
          <WriteAccess module="hrms_departments">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setModalState({ open: true, data: null })}
            >
              + Create Department
            </button>
          </WriteAccess>
        </div>
      }
    >
      {error && (
        <div className="alert alert-error" style={{ marginBottom: '1rem' }}>
          {error}
        </div>
      )}
      {success && (
        <div className="alert alert-success" style={{ marginBottom: '1rem' }}>
          {success}
        </div>
      )}

      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by department name, code, or head..."
            style={{ flex: '1 1 240px' }}
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ width: 'auto', minWidth: '150px' }}
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading HRMS departments...</p>
        ) : departments.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-muted)' }}>
            <p style={{ marginBottom: '0.75rem' }}>No HRMS departments found.</p>
            <WriteAccess module="hrms_departments">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setModalState({ open: true, data: null })}
              >
                + Create First HRMS Department
              </button>
            </WriteAccess>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Code</th>
                  <th>Head</th>
                  <th>Sub Departments</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {departments.map((dept) => (
                  <tr key={dept._id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{dept.name}</div>
                      {dept.description && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {dept.description}
                        </div>
                      )}
                    </td>
                    <td>{dept.code || '—'}</td>
                    <td>{dept.headName || '—'}</td>
                    <td>
                      <Link
                        href={`/hrms/sub-departments?departmentId=${dept._id}`}
                        className="badge badge-neutral"
                        style={{ textDecoration: 'none' }}
                      >
                        {dept.subDepartmentCount || 0} sub-dept{dept.subDepartmentCount === 1 ? '' : 's'}
                      </Link>
                    </td>
                    <td>
                      <span className={`badge ${dept.isActive ? 'badge-success' : 'badge-danger'}`}>
                        {dept.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>{formatDate(dept.createdAt)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <WriteAccess module="hrms_departments">
                        <div style={{ display: 'inline-flex', gap: '6px' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setModalState({ open: true, data: dept })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleToggleActive(dept)}
                          >
                            {dept.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDelete(dept)}
                          >
                            Delete
                          </button>
                        </div>
                      </WriteAccess>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalState.open && (
        <DepartmentFormModal
          initialData={modalState.data}
          onClose={() => setModalState({ open: false, data: null })}
          onSaved={(saved, isEdit) => {
            setModalState({ open: false, data: null });
            setSuccess(`HRMS department "${saved.name}" ${isEdit ? 'updated' : 'created'}.`);
            loadDepartments();
          }}
        />
      )}
    </PageShell>
  );
}

export default function HrmsDepartmentsPage() {
  return (
    <Suspense fallback={<PageShell title="HRMS Departments"><p style={{ color: 'var(--text-muted)' }}>Loading...</p></PageShell>}>
      <HrmsDepartmentsContent />
    </Suspense>
  );
}
