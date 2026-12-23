'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import PageShell from '@/components/PageShell';
import WriteAccess from '@/components/WriteAccess';
import { api } from '@/lib/api/client';
import { formatDate } from '@/lib/formatDate';
import { useAuth } from '@/components/AuthProvider';

function hasGeoTag(dept) {
  return (
    dept?.geoTag?.latitude !== null &&
    dept?.geoTag?.latitude !== undefined &&
    dept?.geoTag?.longitude !== null &&
    dept?.geoTag?.longitude !== undefined
  );
}

function DepartmentQrModal({ department, onClose }) {
  const [qrUrl, setQrUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!department?._id) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    api.hrms.departments
      .qr(department._id)
      .then((res) => {
        if (!cancelled) {
          if (res?.qrDataUrl) setQrUrl(res.qrDataUrl);
          else setError('QR Code could not be generated');
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Failed to load department QR code');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [department]);

  function handleDownload() {
    if (!qrUrl) return;
    const a = document.createElement('a');
    a.href = qrUrl;
    a.download = `HRMS_DEPT_QR_${(department.code || department.name || 'department').replace(/\s+/g, '_')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function handlePrint() {
    if (!qrUrl) return;
    const win = window.open('', '_blank', 'width=480,height=640');
    if (!win) return;
    const geoText = hasGeoTag(department)
      ? `${Number(department.geoTag.latitude).toFixed(6)}, ${Number(department.geoTag.longitude).toFixed(6)} (${department.geoTag.radius || 100}m)`
      : 'Not Geo-Tagged';
    win.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Department QR - ${department.name}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #fff; color: #0f172a; }
            .card { border: 2px solid #e2e8f0; border-radius: 16px; padding: 28px; text-align: center; max-width: 340px; width: 100%; }
            h2 { margin: 0 0 4px; font-size: 20px; }
            .code { color: #1a56ff; font-weight: 700; font-size: 13px; margin-bottom: 16px; }
            img { width: 240px; height: 240px; border: 1px solid #e2e8f0; border-radius: 12px; padding: 8px; }
            .meta { margin-top: 14px; font-size: 12px; color: #475569; line-height: 1.5; }
          </style>
        </head>
        <body>
          <div class="card">
            <h2>${department.name}</h2>
            <div class="code">${department.code || 'HRMS DEPARTMENT'}</div>
            <img src="${qrUrl}" alt="Department QR Code" />
            <div class="meta">
              <div><strong>Geo-Tag:</strong> ${geoText}</div>
              ${department.geoTag?.address ? `<div><strong>Location:</strong> ${department.geoTag.address}</div>` : ''}
            </div>
          </div>
          <script>window.onload = function() { window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  }

  return (
    <div
      className="pass-modal-overlay reg-details-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`QR Code for ${department.name}`}
    >
      <div
        className="reg-details-modal"
        style={{ maxWidth: 420, width: '95vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="reg-details-modal__header no-print">
          <div className="reg-details-modal__title-wrap">
            <div>
              <h3 className="reg-details-modal__title">{department.name}</h3>
              <p className="reg-details-modal__sub">
                {department.code ? `Code: ${department.code} · ` : ''}HRMS Department QR Code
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

        <div className="reg-details-modal__body" style={{ textAlign: 'center' }}>
          {loading ? (
            <p style={{ color: 'var(--text-muted)', padding: '2rem 0' }}>Generating QR code...</p>
          ) : error ? (
            <div className="alert alert-error">{error}</div>
          ) : (
            <>
              <div
                style={{
                  display: 'inline-block',
                  padding: '0.75rem',
                  background: '#fff',
                  border: '1px solid var(--border-color)',
                  borderRadius: '12px',
                  marginBottom: '1rem',
                }}
              >
                <img
                  src={qrUrl}
                  alt={`QR code for ${department.name}`}
                  style={{ width: 220, height: 220, display: 'block' }}
                />
              </div>

              <div
                style={{
                  textAlign: 'left',
                  padding: '0.75rem 0.9rem',
                  borderRadius: '10px',
                  background: 'var(--surface-secondary)',
                  border: '1px solid var(--border-color)',
                  fontSize: '0.82rem',
                  marginBottom: '1rem',
                }}
              >
                <div style={{ marginBottom: 4 }}>
                  <strong>Geo-Tag:</strong>{' '}
                  {hasGeoTag(department) ? (
                    <span>
                      {Number(department.geoTag.latitude).toFixed(6)},{' '}
                      {Number(department.geoTag.longitude).toFixed(6)} ({department.geoTag.radius || 100}m)
                    </span>
                  ) : (
                    <span style={{ color: 'var(--text-muted)' }}>Not tagged</span>
                  )}
                </div>
                {department.geoTag?.address && (
                  <div style={{ color: 'var(--text-secondary)' }}>
                    <strong>Location:</strong> {department.geoTag.address}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <button type="button" className="btn-primary btn-sm" onClick={handleDownload}>
                  Download PNG
                </button>
                <button type="button" className="btn-secondary btn-sm" onClick={handlePrint}>
                  Print QR
                </button>
                <button type="button" className="btn-secondary btn-sm" onClick={onClose}>
                  Close
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DepartmentFormModal({ initialData, onClose, onSaved }) {
  const isEdit = Boolean(initialData?._id);
  const [name, setName] = useState(initialData?.name || '');
  const [code, setCode] = useState(initialData?.code || '');
  const [headName, setHeadName] = useState(initialData?.headName || '');
  const [description, setDescription] = useState(initialData?.description || '');
  const [latitude, setLatitude] = useState(
    initialData?.geoTag?.latitude !== null && initialData?.geoTag?.latitude !== undefined
      ? String(initialData.geoTag.latitude)
      : ''
  );
  const [longitude, setLongitude] = useState(
    initialData?.geoTag?.longitude !== null && initialData?.geoTag?.longitude !== undefined
      ? String(initialData.geoTag.longitude)
      : ''
  );
  const [radius, setRadius] = useState(
    initialData?.geoTag?.radius !== null && initialData?.geoTag?.radius !== undefined
      ? String(initialData.geoTag.radius)
      : '100'
  );
  const [address, setAddress] = useState(initialData?.geoTag?.address || '');
  const [locating, setLocating] = useState(false);
  const [isActive, setIsActive] = useState(initialData?.isActive !== undefined ? initialData.isActive : true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function handleUseCurrentLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setLocating(false);
      },
      (err) => {
        setError(err?.message || 'Unable to retrieve current GPS location.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function handleClearGeoTag() {
    setLatitude('');
    setLongitude('');
    setRadius('100');
    setAddress('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Department name is required');
      return;
    }

    const hasLat = latitude.trim() !== '';
    const hasLng = longitude.trim() !== '';
    if (hasLat !== hasLng) {
      setError('Please enter both latitude and longitude for geo-tagging');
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
        geoTag: {
          latitude: hasLat ? Number(latitude) : null,
          longitude: hasLng ? Number(longitude) : null,
          radius: radius.trim() ? Number(radius) : 100,
          address: address.trim(),
        },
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
                Department Name <span style={{ color: 'var(--color-danger)' }}>*</span>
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
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional description of this HRMS department"
              />
            </div>

            <div
              style={{
                padding: '0.85rem',
                borderRadius: '10px',
                border: '1px solid var(--border-color)',
                background: 'var(--surface-secondary)',
                marginBottom: '1rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
                <strong style={{ fontSize: '0.85rem' }}>Geo-Tagging (Location)</strong>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={handleUseCurrentLocation}
                    disabled={locating}
                  >
                    {locating ? 'Locating...' : 'Use Current GPS'}
                  </button>
                  {(latitude || longitude || address) && (
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={handleClearGeoTag}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.6rem' }}>
                <div className="form-group" style={{ marginBottom: '0.5rem' }}>
                  <label htmlFor="hrms-dept-lat">Latitude</label>
                  <input
                    id="hrms-dept-lat"
                    type="number"
                    step="any"
                    value={latitude}
                    onChange={(e) => setLatitude(e.target.value)}
                    placeholder="e.g. 17.385044"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: '0.5rem' }}>
                  <label htmlFor="hrms-dept-lng">Longitude</label>
                  <input
                    id="hrms-dept-lng"
                    type="number"
                    step="any"
                    value={longitude}
                    onChange={(e) => setLongitude(e.target.value)}
                    placeholder="e.g. 78.486671"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: '0.5rem' }}>
                  <label htmlFor="hrms-dept-radius">Radius (m)</label>
                  <input
                    id="hrms-dept-radius"
                    type="number"
                    min={1}
                    max={100000}
                    value={radius}
                    onChange={(e) => setRadius(e.target.value)}
                    placeholder="100"
                  />
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="hrms-dept-address">Location / Address Label</label>
                <input
                  id="hrms-dept-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Optional site address or landmark"
                />
              </div>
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
              <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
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
  const [qrDept, setQrDept] = useState(null);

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
          <Link href="/hrms/sub-departments" className="btn-secondary btn-sm">
            Sub Departments
          </Link>
          <WriteAccess module="hrms_departments">
            <button
              type="button"
              className="btn-primary btn-sm"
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
          <div className="empty-state" style={{ padding: '2rem 1rem' }}>
            <p style={{ marginBottom: '0.75rem' }}>No HRMS departments found.</p>
            <WriteAccess module="hrms_departments">
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => setModalState({ open: true, data: null })}
              >
                + Create First HRMS Department
              </button>
            </WriteAccess>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="reg-table">
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Code</th>
                  <th>Head</th>
                  <th>Geo-Tag</th>
                  <th>Sub Departments</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {departments.map((dept) => (
                  <tr key={dept._id} className={!dept.isActive ? 'row-inactive' : undefined}>
                    <td>
                      <div className="name-cell">{dept.name}</div>
                      {dept.description && (
                        <div className="sub-text">{dept.description}</div>
                      )}
                    </td>
                    <td>{dept.code || '—'}</td>
                    <td>{dept.headName || '—'}</td>
                    <td>
                      {hasGeoTag(dept) ? (
                        <div>
                          <a
                            href={`https://www.google.com/maps?q=${dept.geoTag.latitude},${dept.geoTag.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="badge badge-info"
                            style={{ textDecoration: 'none' }}
                            title="Open in Google Maps"
                          >
                            {Number(dept.geoTag.latitude).toFixed(4)}, {Number(dept.geoTag.longitude).toFixed(4)} · {dept.geoTag.radius || 100}m
                          </a>
                          {dept.geoTag.address && (
                            <div className="sub-text">{dept.geoTag.address}</div>
                          )}
                        </div>
                      ) : (
                        <span className="badge badge-secondary">Not Tagged</span>
                      )}
                    </td>
                    <td>
                      <Link
                        href={`/hrms/sub-departments?departmentId=${dept._id}`}
                        className="badge badge-secondary"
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
                    <td className="actions-cell" style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => setQrDept(dept)}
                      >
                        QR Code
                      </button>
                      <WriteAccess module="hrms_departments">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => setModalState({ open: true, data: dept })}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => handleToggleActive(dept)}
                        >
                          {dept.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          className="btn-danger btn-sm"
                          onClick={() => handleDelete(dept)}
                        >
                          Delete
                        </button>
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

      {qrDept && (
        <DepartmentQrModal
          department={qrDept}
          onClose={() => setQrDept(null)}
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
