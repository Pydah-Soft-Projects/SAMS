'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import PageShell from '@/components/PageShell';
import WriteAccess from '@/components/WriteAccess';
import { api } from '@/lib/api/client';
import { formatDate } from '@/lib/formatDate';
import { useAuth } from '@/components/AuthProvider';

function DesignationFormModal({
  initialData,
  departments,
  subDepartments,
  defaultDepartmentId,
  defaultSubDepartmentId,
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(initialData?._id);

  const resolvedInitialSubId =
    initialData?.subDepartmentId?._id ||
    initialData?.subDepartmentId ||
    defaultSubDepartmentId ||
    '';

  const resolvedInitialDeptId = (() => {
    if (initialData?.departmentId?._id || initialData?.departmentId) {
      return initialData.departmentId._id || initialData.departmentId;
    }
    if (resolvedInitialSubId) {
      const matchedSub = subDepartments.find((s) => s._id === resolvedInitialSubId);
      if (matchedSub) return matchedSub.departmentId?._id || matchedSub.departmentId || '';
    }
    return defaultDepartmentId || departments[0]?._id || '';
  })();

  const [departmentId, setDepartmentId] = useState(resolvedInitialDeptId);
  const [subDepartmentId, setSubDepartmentId] = useState(resolvedInitialSubId);
  const [name, setName] = useState(initialData?.name || '');
  const [code, setCode] = useState(initialData?.code || '');
  const [requiredManpower, setRequiredManpower] = useState(
    initialData?.requiredManpower !== undefined ? String(initialData.requiredManpower) : '1'
  );
  const [description, setDescription] = useState(initialData?.description || '');
  const [isActive, setIsActive] = useState(initialData?.isActive !== undefined ? initialData.isActive : true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const filteredSubDepartments = useMemo(() => {
    if (!departmentId) return subDepartments;
    return subDepartments.filter((s) => (s.departmentId?._id || s.departmentId) === departmentId);
  }, [subDepartments, departmentId]);

  function handleDepartmentChange(nextDeptId) {
    setDepartmentId(nextDeptId);
    const firstMatching = subDepartments.find(
      (s) => (s.departmentId?._id || s.departmentId) === nextDeptId
    );
    setSubDepartmentId(firstMatching?._id || '');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!subDepartmentId) {
      setError('Please select a sub-department');
      return;
    }
    if (!name.trim()) {
      setError('Designation name is required');
      return;
    }
    const parsedCount = Number(requiredManpower);
    if (!Number.isFinite(parsedCount) || parsedCount < 0 || !Number.isInteger(parsedCount)) {
      setError('Manpower required count must be a non-negative whole number');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payload = {
        subDepartmentId,
        name: name.trim(),
        code: code.trim().toUpperCase(),
        requiredManpower: parsedCount,
        description: description.trim(),
        isActive,
      };
      const saved = isEdit
        ? await api.hrms.designations.update(initialData._id, payload)
        : await api.hrms.designations.create(payload);
      onSaved(saved, isEdit);
    } catch (err) {
      setError(err.message || 'Failed to save designation');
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
      aria-label={isEdit ? 'Edit Designation' : 'Create Designation'}
    >
      <div
        className="reg-details-modal"
        style={{ maxWidth: 560, width: '95vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="reg-details-modal__header no-print">
          <div className="reg-details-modal__title-wrap">
            <div>
              <h3 className="reg-details-modal__title">
                {isEdit ? 'Edit Designation' : 'Create Designation'}
              </h3>
              <p className="reg-details-modal__sub">
                Assign a designation and required manpower count to a sub-department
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

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div className="form-group">
                <label htmlFor="hrms-desig-dept">HRMS Department</label>
                <select
                  id="hrms-desig-dept"
                  value={departmentId}
                  onChange={(e) => handleDepartmentChange(e.target.value)}
                >
                  <option value="">All HRMS Departments</option>
                  {departments.map((dept) => (
                    <option key={dept._id} value={dept._id}>
                      {dept.name}{dept.code ? ` (${dept.code})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="hrms-desig-subdept">
                  Sub Department <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                {filteredSubDepartments.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: 6 }}>
                    No sub-departments found.{' '}
                    <Link href="/hrms/sub-departments?create=1">Create one first</Link>.
                  </p>
                ) : (
                  <select
                    id="hrms-desig-subdept"
                    value={subDepartmentId}
                    onChange={(e) => setSubDepartmentId(e.target.value)}
                  >
                    <option value="">Select Sub Department</option>
                    {filteredSubDepartments.map((sub) => (
                      <option key={sub._id} value={sub._id}>
                        {sub.name}{sub.code ? ` (${sub.code})` : ''}{!sub.isActive ? ' [Inactive]' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="hrms-desig-name">
                Designation Name <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <input
                id="hrms-desig-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Site Supervisor, HR Executive, Senior Engineer"
                autoFocus
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div className="form-group">
                <label htmlFor="hrms-desig-code">Designation Code</label>
                <input
                  id="hrms-desig-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. SUP, HRE"
                />
              </div>

              <div className="form-group">
                <label htmlFor="hrms-desig-manpower">
                  Manpower Required Count <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <input
                  id="hrms-desig-manpower"
                  type="number"
                  min={0}
                  step={1}
                  value={requiredManpower}
                  onChange={(e) => setRequiredManpower(e.target.value)}
                  placeholder="e.g. 5"
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="hrms-desig-desc">Description</label>
              <textarea
                id="hrms-desig-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional role responsibilities or notes"
              />
            </div>

            <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                id="hrms-desig-active"
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                style={{ width: 'auto' }}
              />
              <label htmlFor="hrms-desig-active" style={{ margin: 0, cursor: 'pointer' }}>
                Active
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '1.25rem' }}>
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving || filteredSubDepartments.length === 0}
              >
                {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Designation'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function HrmsDesignationsContent() {
  const { can } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();

  const urlDeptId = searchParams.get('departmentId') || '';
  const urlSubDeptId = searchParams.get('subDepartmentId') || '';

  const [departments, setDepartments] = useState([]);
  const [subDepartments, setSubDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);

  const [departmentFilter, setDepartmentFilter] = useState(urlDeptId);
  const [subDepartmentFilter, setSubDepartmentFilter] = useState(urlSubDeptId);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [modalState, setModalState] = useState({ open: false, data: null });

  useEffect(() => {
    setDepartmentFilter(urlDeptId);
    setSubDepartmentFilter(urlSubDeptId);
  }, [urlDeptId, urlSubDeptId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const desigParams = {};
      if (departmentFilter) desigParams.departmentId = departmentFilter;
      if (subDepartmentFilter) desigParams.subDepartmentId = subDepartmentFilter;
      if (statusFilter === 'active') desigParams.isActive = 'true';
      if (statusFilter === 'inactive') desigParams.isActive = 'false';
      if (search.trim()) desigParams.search = search.trim();

      const [deptRows, subRows, desigRows] = await Promise.all([
        api.hrms.departments.list(),
        api.hrms.subDepartments.list(),
        api.hrms.designations.list(desigParams),
      ]);
      setDepartments(deptRows || []);
      setSubDepartments(subRows || []);
      setDesignations(desigRows || []);
    } catch (err) {
      setError(err.message || 'Failed to load HRMS designations');
    } finally {
      setLoading(false);
    }
  }, [departmentFilter, subDepartmentFilter, statusFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (searchParams.get('create') === '1' && can('hrms_designations', 'write')) {
      setModalState({ open: true, data: null });
      const qs = new URLSearchParams();
      if (urlDeptId) qs.set('departmentId', urlDeptId);
      if (urlSubDeptId) qs.set('subDepartmentId', urlSubDeptId);
      const query = qs.toString();
      router.replace(query ? `/hrms/designations?${query}` : '/hrms/designations');
    }
  }, [searchParams, can, router, urlDeptId, urlSubDeptId]);

  const filterSubOptions = useMemo(() => {
    if (!departmentFilter) return subDepartments;
    return subDepartments.filter((s) => (s.departmentId?._id || s.departmentId) === departmentFilter);
  }, [subDepartments, departmentFilter]);

  const totalRequiredManpower = useMemo(
    () => designations.reduce((sum, d) => sum + (Number(d.requiredManpower) || 0), 0),
    [designations]
  );

  async function handleToggleActive(desig) {
    setError('');
    setSuccess('');
    try {
      await api.hrms.designations.update(desig._id, { isActive: !desig.isActive });
      setSuccess(`"${desig.name}" marked as ${!desig.isActive ? 'Active' : 'Inactive'}.`);
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to update status');
    }
  }

  async function handleDelete(desig) {
    if (!window.confirm(`Delete designation "${desig.name}"? This cannot be undone.`)) return;
    setError('');
    setSuccess('');
    try {
      await api.hrms.designations.delete(desig._id);
      setSuccess(`Designation "${desig.name}" deleted.`);
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to delete designation');
    }
  }

  return (
    <PageShell
      title="HRMS Designations & Manpower"
      description="Define sub-department-wise designations and required manpower headcount"
      toolbar={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link href="/hrms/sub-departments" className="btn btn-secondary btn-sm">
            Sub Departments
          </Link>
          <WriteAccess module="hrms_designations">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setModalState({ open: true, data: null })}
            >
              + Add Designation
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
            placeholder="Search by designation name or code..."
            style={{ flex: '1 1 200px' }}
          />
          <select
            value={departmentFilter}
            onChange={(e) => {
              setDepartmentFilter(e.target.value);
              setSubDepartmentFilter('');
            }}
            style={{ width: 'auto', minWidth: '180px' }}
          >
            <option value="">All HRMS Departments</option>
            {departments.map((dept) => (
              <option key={dept._id} value={dept._id}>
                {dept.name}{dept.code ? ` (${dept.code})` : ''}
              </option>
            ))}
          </select>
          <select
            value={subDepartmentFilter}
            onChange={(e) => setSubDepartmentFilter(e.target.value)}
            style={{ width: 'auto', minWidth: '190px' }}
          >
            <option value="">All Sub Departments</option>
            {filterSubOptions.map((sub) => (
              <option key={sub._id} value={sub._id}>
                {sub.name}{sub.code ? ` (${sub.code})` : ''}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ width: 'auto', minWidth: '140px' }}
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '1.5rem',
            flexWrap: 'wrap',
            marginTop: '0.85rem',
            paddingTop: '0.75rem',
            borderTop: '1px solid var(--border-color)',
            fontSize: '0.875rem',
          }}
        >
          <div>
            <span style={{ color: 'var(--text-muted)' }}>Designations: </span>
            <strong>{designations.length}</strong>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)' }}>Total Manpower Required: </span>
            <strong style={{ color: 'var(--primary)' }}>{totalRequiredManpower}</strong>
          </div>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading designations...</p>
        ) : designations.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-muted)' }}>
            <p style={{ marginBottom: '0.75rem' }}>No designations found for the selected filter.</p>
            <WriteAccess module="hrms_designations">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setModalState({ open: true, data: null })}
              >
                + Add First Designation
              </button>
            </WriteAccess>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Designation</th>
                  <th>Code</th>
                  <th>Sub Department</th>
                  <th>HRMS Department</th>
                  <th>Tagged / Required</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {designations.map((desig) => (
                  <tr key={desig._id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{desig.name}</div>
                      {desig.description && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {desig.description}
                        </div>
                      )}
                    </td>
                    <td>{desig.code || '—'}</td>
                    <td>
                      <span className="badge badge-neutral">
                        {desig.subDepartmentId?.name || '—'}
                        {desig.subDepartmentId?.code ? ` (${desig.subDepartmentId.code})` : ''}
                      </span>
                    </td>
                    <td>
                      {desig.departmentId?.name || '—'}
                      {desig.departmentId?.code ? ` (${desig.departmentId.code})` : ''}
                    </td>
                    <td>
                      <Link
                        href={`/hrms/employee-tagging?designationId=${desig._id}`}
                        className="badge badge-info"
                        style={{ fontWeight: 700, fontSize: '0.85rem', textDecoration: 'none' }}
                      >
                        {desig.taggedCount ?? 0} / {desig.requiredManpower ?? 0}
                      </Link>
                    </td>
                    <td>
                      <span className={`badge ${desig.isActive ? 'badge-success' : 'badge-danger'}`}>
                        {desig.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>{formatDate(desig.createdAt)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <WriteAccess module="hrms_designations">
                        <div style={{ display: 'inline-flex', gap: '6px' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setModalState({ open: true, data: desig })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleToggleActive(desig)}
                          >
                            {desig.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDelete(desig)}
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
        <DesignationFormModal
          initialData={modalState.data}
          departments={departments}
          subDepartments={subDepartments}
          defaultDepartmentId={departmentFilter}
          defaultSubDepartmentId={subDepartmentFilter}
          onClose={() => setModalState({ open: false, data: null })}
          onSaved={(saved, isEdit) => {
            setModalState({ open: false, data: null });
            setSuccess(`Designation "${saved.name}" ${isEdit ? 'updated' : 'created'}.`);
            loadData();
          }}
        />
      )}
    </PageShell>
  );
}

export default function HrmsDesignationsPage() {
  return (
    <Suspense fallback={<PageShell title="HRMS Designations & Manpower"><p style={{ color: 'var(--text-muted)' }}>Loading...</p></PageShell>}>
      <HrmsDesignationsContent />
    </Suspense>
  );
}
