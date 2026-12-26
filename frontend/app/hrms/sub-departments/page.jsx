'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import PageShell from '@/components/PageShell';
import WriteAccess from '@/components/WriteAccess';
import GeoTagFieldSection from '@/components/GeoTagFieldSection';
import SearchableSelect from '@/components/SearchableSelect';
import { api } from '@/lib/api/client';
import { formatDate } from '@/lib/formatDate';
import { useAuth } from '@/components/AuthProvider';

function getSubDeptDepartments(sub) {
  if (!sub) return [];
  const list = Array.isArray(sub.departmentIds) && sub.departmentIds.length > 0
    ? sub.departmentIds
    : sub.departmentId
      ? [sub.departmentId]
      : [];
  return list.filter(Boolean);
}

function hasGeoTag(sub) {
  return (
    sub?.geoTag?.latitude !== null &&
    sub?.geoTag?.latitude !== undefined &&
    sub?.geoTag?.longitude !== null &&
    sub?.geoTag?.longitude !== undefined
  );
}

function SubDepartmentQrModal({ subDepartment, onClose }) {
  const [qrUrl, setQrUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!subDepartment?._id) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    api.hrms.subDepartments
      .qr(subDepartment._id)
      .then((res) => {
        if (!cancelled) {
          if (res?.qrDataUrl) setQrUrl(res.qrDataUrl);
          else setError('QR Code could not be generated');
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Failed to load sub-department QR code');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subDepartment]);

  function handleDownload() {
    if (!qrUrl) return;
    const a = document.createElement('a');
    a.href = qrUrl;
    a.download = `HRMS_SUB_DEPT_QR_${(subDepartment.code || subDepartment.name || 'sub_department').replace(/\s+/g, '_')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function handlePrint() {
    if (!qrUrl) return;
    const win = window.open('', '_blank', 'width=480,height=640');
    if (!win) return;
    const geoText = hasGeoTag(subDepartment)
      ? `${Number(subDepartment.geoTag.latitude).toFixed(6)}, ${Number(subDepartment.geoTag.longitude).toFixed(6)} (${subDepartment.geoTag.radius || 100}m)`
      : 'Not Geo-Tagged';
    const taggedDepts = getSubDeptDepartments(subDepartment)
      .map((d) => d.name || '')
      .filter(Boolean)
      .join(', ');
    win.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Sub-Department QR - ${subDepartment.name}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #fff; color: #0f172a; }
            .card { border: 2px solid #e2e8f0; border-radius: 16px; padding: 28px; text-align: center; max-width: 340px; width: 100%; }
            h2 { margin: 0 0 4px; font-size: 20px; }
            .code { color: #059669; font-weight: 700; font-size: 13px; margin-bottom: 16px; }
            img { width: 240px; height: 240px; border: 1px solid #e2e8f0; border-radius: 12px; padding: 8px; }
            .meta { margin-top: 14px; font-size: 12px; color: #475569; line-height: 1.5; }
          </style>
        </head>
        <body>
          <div class="card">
            <h2>${subDepartment.name}</h2>
            <div class="code">${subDepartment.code || 'HRMS SUB-DEPARTMENT'}</div>
            <img src="${qrUrl}" alt="Sub-Department QR Code" />
            <div class="meta">
              ${taggedDepts ? `<div><strong>Departments:</strong> ${taggedDepts}</div>` : ''}
              <div><strong>Geo-Tag:</strong> ${geoText}</div>
              ${subDepartment.geoTag?.address ? `<div><strong>Location:</strong> ${subDepartment.geoTag.address}</div>` : ''}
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
      aria-label={`QR Code for ${subDepartment.name}`}
    >
      <div
        className="reg-details-modal"
        style={{ maxWidth: 420, width: '95vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="reg-details-modal__header no-print">
          <div className="reg-details-modal__title-wrap">
            <div>
              <h3 className="reg-details-modal__title">{subDepartment.name}</h3>
              <p className="reg-details-modal__sub">
                {subDepartment.code ? `Code: ${subDepartment.code} Â· ` : ''}HRMS Sub-Department QR Code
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
                  alt={`QR code for ${subDepartment.name}`}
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
                  {hasGeoTag(subDepartment) ? (
                    <span>
                      {Number(subDepartment.geoTag.latitude).toFixed(6)},{' '}
                      {Number(subDepartment.geoTag.longitude).toFixed(6)} ({subDepartment.geoTag.radius || 100}m)
                    </span>
                  ) : (
                    <span style={{ color: 'var(--text-muted)' }}>Not tagged</span>
                  )}
                </div>
                {subDepartment.geoTag?.address && (
                  <div style={{ color: 'var(--text-secondary)' }}>
                    <strong>Location:</strong> {subDepartment.geoTag.address}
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

function SubDepartmentFormModal({ initialData, departments, designations = [], defaultDepartmentId, onClose, onSaved }) {
  const isEdit = Boolean(initialData?._id);
  const initialDeptIds = (() => {
    if (isEdit) {
      return getSubDeptDepartments(initialData).map((d) => String(d._id || d));
    }
    return defaultDepartmentId && defaultDepartmentId !== '__untagged__' ? [defaultDepartmentId] : [];
  })();

  const [departmentIds, setDepartmentIds] = useState(initialDeptIds);
  const [name, setName] = useState(initialData?.name || '');
  const [code, setCode] = useState(initialData?.code || '');
  const [headDesignationId, setHeadDesignationId] = useState(
    initialData?.headDesignationId?._id || initialData?.headDesignationId || ''
  );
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
  const [isActive, setIsActive] = useState(initialData?.isActive !== undefined ? initialData.isActive : true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function toggleDepartment(id) {
    setDepartmentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Sub-department name is required');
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
        departmentIds,
        name: name.trim(),
        code: code.trim().toUpperCase(),
        headDesignationId: headDesignationId || null,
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
        ? await api.hrms.subDepartments.update(initialData._id, payload)
        : await api.hrms.subDepartments.create(payload);
      onSaved(saved, isEdit);
    } catch (err) {
      setError(err.message || 'Failed to save HRMS sub-department');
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
      aria-label={isEdit ? 'Edit HRMS Sub Department' : 'Create HRMS Sub Department'}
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
                {isEdit ? 'Edit Sub Department' : 'Create Sub Department'}
              </h3>
              <p className="reg-details-modal__sub">
                Create an individual sub-department and optionally tag it to HRMS departments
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
              <label htmlFor="hrms-sub-name">
                Sub Department Name <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              <input
                id="hrms-sub-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Talent Acquisition, Payroll Operations"
                autoFocus
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div className="form-group">
                <label htmlFor="hrms-sub-code">Sub Department Code</label>
                <input
                  id="hrms-sub-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. TA, PAY"
                />
              </div>

              <div className="form-group">
                <label>Sub Department Lead (Designation)</label>
                <SearchableSelect
                  options={designations.map((desig) => ({
                    value: desig._id,
                    label: `${desig.name}${desig.code ? ` (${desig.code})` : ''} · ${desig.requiredManpower ?? 0} req / ${desig.taggedCount ?? 0} tagged`,
                  }))}
                  value={headDesignationId}
                  onChange={(val) => {
                    setHeadDesignationId(val);
                    const matched = designations.find((d) => String(d._id) === String(val));
                    setHeadName(matched ? matched.name : '');
                  }}
                  placeholder="Select Lead Designation"
                  emptyValue=""
                />
              </div>
            </div>

            <div className="form-group">
              <label>Tag to HRMS Departments</label>
              <p className="field-hint" style={{ marginTop: 0, marginBottom: '0.5rem' }}>
                Optional: select one or more HRMS departments to tag this sub-department to (you can also tag later).
              </p>
              {departments.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                  No HRMS departments yet. You can create this sub-department now and tag it later.
                </p>
              ) : (
                <div className="checkbox-group" style={{ maxHeight: 170, overflowY: 'auto' }}>
                  {departments.map((dept) => (
                    <label key={dept._id} className="checkbox-option">
                      <input
                        type="checkbox"
                        checked={departmentIds.includes(dept._id)}
                        onChange={() => toggleDepartment(dept._id)}
                      />
                      <span>
                        {dept.name}
                        {dept.code ? ` (${dept.code})` : ''}
                        {!dept.isActive ? ' [Inactive]' : ''}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="hrms-sub-desc">Description</label>
              <textarea
                id="hrms-sub-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional description"
              />
            </div>

            <GeoTagFieldSection
              idPrefix="hrms-sub"
              latitude={latitude}
              longitude={longitude}
              radius={radius}
              address={address}
              onLatitudeChange={setLatitude}
              onLongitudeChange={setLongitude}
              onRadiusChange={setRadius}
              onAddressChange={setAddress}
              onError={setError}
            />

            <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                id="hrms-sub-active"
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                style={{ width: 'auto' }}
              />
              <label htmlFor="hrms-sub-active" style={{ margin: 0, cursor: 'pointer' }}>
                Active
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '1.25rem' }}>
              <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Sub Department'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function TagDepartmentsModal({ subDepartment, departments, onClose, onSaved }) {
  const initialIds = getSubDeptDepartments(subDepartment).map((d) => String(d._id || d));
  const [selectedIds, setSelectedIds] = useState(initialIds);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function toggleDepartment(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const saved = await api.hrms.subDepartments.update(subDepartment._id, {
        departmentIds: selectedIds,
      });
      onSaved(saved);
    } catch (err) {
      setError(err.message || 'Failed to update department tags');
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
      aria-label="Tag Sub Department to Departments"
    >
      <div
        className="reg-details-modal"
        style={{ maxWidth: 480, width: '95vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="reg-details-modal__header no-print">
          <div className="reg-details-modal__title-wrap">
            <div>
              <h3 className="reg-details-modal__title">Tag to HRMS Departments</h3>
              <p className="reg-details-modal__sub">
                Select departments for <strong>{subDepartment.name}</strong>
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

            {departments.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                No HRMS departments yet.{' '}
                <Link href="/hrms/departments?create=1" onClick={onClose}>
                  Create an HRMS department first
                </Link>.
              </p>
            ) : (
              <div className="checkbox-group" style={{ maxHeight: 240, overflowY: 'auto' }}>
                {departments.map((dept) => (
                  <label key={dept._id} className="checkbox-option">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(dept._id)}
                      onChange={() => toggleDepartment(dept._id)}
                    />
                    <span>
                      {dept.name}
                      {dept.code ? ` (${dept.code})` : ''}
                      {!dept.isActive ? ' [Inactive]' : ''}
                    </span>
                  </label>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '1.25rem' }}>
              <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving || departments.length === 0}>
                {saving ? 'Saving...' : 'Save Tags'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function HrmsSubDepartmentsContent() {
  const { can } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();
  const urlDeptId = searchParams.get('departmentId') || '';

  const [departments, setDepartments] = useState([]);
  const [subDepartments, setSubDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [departmentFilter, setDepartmentFilter] = useState(urlDeptId);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [modalState, setModalState] = useState({ open: false, data: null });
  const [tagModalSub, setTagModalSub] = useState(null);
  const [qrSubDept, setQrSubDept] = useState(null);

  useEffect(() => {
    setDepartmentFilter(urlDeptId);
  }, [urlDeptId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const subParams = {};
      if (departmentFilter === '__untagged__') {
        subParams.untagged = 'true';
      } else if (departmentFilter) {
        subParams.departmentId = departmentFilter;
      }
      if (statusFilter === 'active') subParams.isActive = 'true';
      if (statusFilter === 'inactive') subParams.isActive = 'false';
      if (search.trim()) subParams.search = search.trim();

      const [deptRows, subRows, desigRows] = await Promise.all([
        api.hrms.departments.list(),
        api.hrms.subDepartments.list(subParams),
        api.hrms.designations.list({ isActive: 'true' }),
      ]);
      setDepartments(deptRows || []);
      setSubDepartments(subRows || []);
      setDesignations(desigRows || []);
    } catch (err) {
      setError(err.message || 'Failed to load HRMS sub-departments');
    } finally {
      setLoading(false);
    }
  }, [departmentFilter, statusFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (searchParams.get('create') === '1' && can('hrms_sub_departments', 'write')) {
      setModalState({ open: true, data: null });
      router.replace(urlDeptId ? `/hrms/sub-departments?departmentId=${urlDeptId}` : '/hrms/sub-departments');
    }
  }, [searchParams, can, router, urlDeptId]);

  async function handleToggleActive(sub) {
    setError('');
    setSuccess('');
    try {
      await api.hrms.subDepartments.update(sub._id, { isActive: !sub.isActive });
      setSuccess(`"${sub.name}" marked as ${!sub.isActive ? 'Active' : 'Inactive'}.`);
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to update status');
    }
  }

  async function handleDelete(sub) {
    if (!window.confirm(`Delete HRMS sub-department "${sub.name}"? This cannot be undone.`)) return;
    setError('');
    setSuccess('');
    try {
      await api.hrms.subDepartments.delete(sub._id);
      setSuccess(`Sub-department "${sub.name}" deleted.`);
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to delete sub-department');
    }
  }

  return (
    <PageShell
      title="HRMS Sub Departments"
      description="Create individual sub-departments and tag them to one or more HRMS departments"
      toolbar={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link href="/hrms/departments" className="btn-secondary btn-sm">
            HRMS Departments
          </Link>
          <WriteAccess module="hrms_sub_departments">
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => setModalState({ open: true, data: null })}
            >
              + Create Sub Department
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
            placeholder="Search by sub-department name, code, or lead..."
            style={{ flex: '1 1 220px' }}
          />
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            style={{ width: 'auto', minWidth: '200px' }}
          >
            <option value="">All HRMS Departments</option>
            <option value="__untagged__">Untagged Only</option>
            {departments.map((dept) => (
              <option key={dept._id} value={dept._id}>
                {dept.name}{dept.code ? ` (${dept.code})` : ''}
              </option>
            ))}
          </select>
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
          <p style={{ color: 'var(--text-muted)' }}>Loading HRMS sub-departments...</p>
        ) : subDepartments.length === 0 ? (
          <div className="empty-state" style={{ padding: '2rem 1rem' }}>
            <p style={{ marginBottom: '0.75rem' }}>No HRMS sub-departments found.</p>
            <WriteAccess module="hrms_sub_departments">
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => setModalState({ open: true, data: null })}
              >
                + Create First Sub Department
              </button>
            </WriteAccess>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="reg-table">
              <thead>
                <tr>
                  <th>Sub Department</th>
                  <th>Code</th>
                  <th>Tagged Departments</th>
                  <th>Lead</th>
                  <th>Geo-Tag</th>
                  <th>Designations</th>
                  <th>Manpower Required</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {subDepartments.map((sub) => {
                  const taggedDepts = getSubDeptDepartments(sub);
                  return (
                    <tr key={sub._id} className={!sub.isActive ? 'row-inactive' : undefined}>
                      <td>
                        <div className="name-cell">{sub.name}</div>
                        {sub.description && (
                          <div className="sub-text">{sub.description}</div>
                        )}
                      </td>
                      <td>{sub.code || 'â€”'}</td>
                      <td>
                        {taggedDepts.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                            {taggedDepts.map((dept) => (
                              <span key={dept._id || dept} className="badge badge-info">
                                {dept.name || 'â€”'}
                                {dept.code ? ` (${dept.code})` : ''}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="badge badge-secondary">Untagged</span>
                        )}
                      </td>
                      <td>
                        {sub.headDesignationId?.name || sub.headName ? (
                          <div>
                            <span className="badge badge-info">
                              {sub.headDesignationId?.name || sub.headName}
                              {sub.headDesignationId?.code ? ` (${sub.headDesignationId.code})` : ''}
                            </span>
                            {sub.headDesignationId?.requiredManpower !== undefined && (
                              <div className="sub-text">
                                {sub.headDesignationId.requiredManpower} req
                              </div>
                            )}
                          </div>
                        ) : Array.isArray(sub.mappedHeadDesignations) && sub.mappedHeadDesignations.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                            {sub.mappedHeadDesignations.slice(0, 3).map((d) => (
                              <span key={d._id} className="badge badge-secondary">
                                {d.name} ({d.requiredManpower})
                              </span>
                            ))}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        {hasGeoTag(sub) ? (
                          <div>
                            <a
                              href={`https://www.google.com/maps?q=${sub.geoTag.latitude},${sub.geoTag.longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="badge badge-info"
                              style={{ textDecoration: 'none' }}
                              title="Open in Google Maps"
                            >
                              {Number(sub.geoTag.latitude).toFixed(4)}, {Number(sub.geoTag.longitude).toFixed(4)} Â· {sub.geoTag.radius || 100}m
                            </a>
                            {sub.geoTag.address && (
                              <div className="sub-text">{sub.geoTag.address}</div>
                            )}
                          </div>
                        ) : (
                          <span className="badge badge-secondary">Not Tagged</span>
                        )}
                      </td>
                      <td>
                        <Link
                          href={`/hrms/designations?subDepartmentId=${sub._id}`}
                          className="badge badge-secondary"
                          style={{ textDecoration: 'none' }}
                        >
                          {sub.designationCount || 0} designation{sub.designationCount === 1 ? '' : 's'}
                        </Link>
                      </td>
                      <td>
                        <span className="badge badge-info" style={{ fontWeight: 700 }}>
                          {sub.totalRequiredManpower || 0}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${sub.isActive ? 'badge-success' : 'badge-danger'}`}>
                          {sub.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td>{formatDate(sub.createdAt)}</td>
                      <td className="actions-cell" style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => setQrSubDept(sub)}
                        >
                          QR Code
                        </button>
                        <WriteAccess module="hrms_sub_departments">
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => setTagModalSub(sub)}
                          >
                            Tag Depts
                          </button>
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => setModalState({ open: true, data: sub })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => handleToggleActive(sub)}
                          >
                            {sub.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            className="btn-danger btn-sm"
                            onClick={() => handleDelete(sub)}
                          >
                            Delete
                          </button>
                        </WriteAccess>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalState.open && (
        <SubDepartmentFormModal
          initialData={modalState.data}
          departments={departments}
          designations={designations}
          defaultDepartmentId={departmentFilter}
          onClose={() => setModalState({ open: false, data: null })}
          onSaved={(saved, isEdit) => {
            setModalState({ open: false, data: null });
            setSuccess(`Sub-department "${saved.name}" ${isEdit ? 'updated' : 'created'}.`);
            loadData();
          }}
        />
      )}

      {tagModalSub && (
        <TagDepartmentsModal
          subDepartment={tagModalSub}
          departments={departments}
          onClose={() => setTagModalSub(null)}
          onSaved={(saved) => {
            setTagModalSub(null);
            const count = getSubDeptDepartments(saved).length;
            setSuccess(
              `Updated department tags for "${saved.name}" (${count} department${count === 1 ? '' : 's'} tagged).`
            );
            loadData();
          }}
        />
      )}

      {qrSubDept && (
        <SubDepartmentQrModal
          subDepartment={qrSubDept}
          onClose={() => setQrSubDept(null)}
        />
      )}
    </PageShell>
  );
}

export default function HrmsSubDepartmentsPage() {
  return (
    <Suspense fallback={<PageShell title="HRMS Sub Departments"><p style={{ color: 'var(--text-muted)' }}>Loading...</p></PageShell>}>
      <HrmsSubDepartmentsContent />
    </Suspense>
  );
}
