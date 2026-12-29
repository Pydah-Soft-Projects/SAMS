'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import PageShell from '@/components/PageShell';
import WriteAccess from '@/components/WriteAccess';
import { api } from '@/lib/api/client';
import { formatDate } from '@/lib/formatDate';
import { useAuth } from '@/components/AuthProvider';

function getDesignationSubMappings(desig) {
  if (!desig) return [];
  if (Array.isArray(desig.subDepartmentMappings) && desig.subDepartmentMappings.length > 0) {
    return desig.subDepartmentMappings
      .filter((m) => m?.subDepartmentId)
      .map((m) => ({
        id: String(m.subDepartmentId._id || m.subDepartmentId),
        subDept: typeof m.subDepartmentId === 'object' ? m.subDepartmentId : null,
        requiredManpower: Number(m.requiredManpower) || 0,
      }));
  }
  const list = Array.isArray(desig.subDepartmentIds) && desig.subDepartmentIds.length > 0
    ? desig.subDepartmentIds
    : desig.subDepartmentId
      ? [desig.subDepartmentId]
      : [];
  return list.filter(Boolean).map((item, idx) => ({
    id: String(item._id || item),
    subDept: typeof item === 'object' ? item : null,
    requiredManpower: idx === 0 ? Number(desig.requiredManpower) || 0 : 0,
  }));
}

function subDeptHasDepartment(sub, deptId) {
  if (!deptId) return true;
  const list = Array.isArray(sub?.departmentIds) && sub.departmentIds.length > 0
    ? sub.departmentIds
    : sub?.departmentId
      ? [sub.departmentId]
      : [];
  return list.some((d) => String(d?._id || d) === String(deptId));
}

function SubDeptManpowerPicker({
  subDepartments,
  departments,
  departmentFilter,
  onDepartmentFilterChange,
  selectedMap,
  onToggle,
  onChangeManpower,
  maxHeight = 200,
}) {
  const visibleSubDepartments = useMemo(() => {
    if (!departmentFilter) return subDepartments;
    return subDepartments.filter((s) => subDeptHasDepartment(s, departmentFilter));
  }, [subDepartments, departmentFilter]);

  const totalManpower = useMemo(
    () =>
      Object.values(selectedMap).reduce((sum, val) => {
        const n = Number(val);
        return sum + (Number.isFinite(n) && n >= 0 ? n : 0);
      }, 0),
    [selectedMap]
  );

  return (
    <div className="form-group">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
        <label style={{ margin: 0 }}>Map to Sub Departments &amp; Manpower</label>
        {departments.length > 0 && (
          <select
            aria-label="Filter sub-departments by HRMS department"
            value={departmentFilter}
            onChange={(e) => onDepartmentFilterChange(e.target.value)}
            style={{ width: 'auto', minWidth: 180, padding: '0.3rem 0.6rem', fontSize: '0.8rem' }}
          >
            <option value="">All HRMS Departments</option>
            {departments.map((dept) => (
              <option key={dept._id} value={dept._id}>
                {dept.name}{dept.code ? ` (${dept.code})` : ''}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className="field-hint" style={{ marginTop: 0, marginBottom: '0.5rem' }}>
        Select one or more sub-departments and enter the manpower required for each (optional).
      </p>
      {visibleSubDepartments.length === 0 ? (
        <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: 4 }}>
          No sub-departments found for this filter. You can save now and map later.
        </p>
      ) : (
        <div className="checkbox-group" style={{ maxHeight, overflowY: 'auto' }}>
          {visibleSubDepartments.map((sub) => {
            const isChecked = Object.prototype.hasOwnProperty.call(selectedMap, sub._id);
            return (
              <div
                key={sub._id}
                className="checkbox-option"
                style={{ justifyContent: 'space-between', gap: '0.75rem' }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, margin: 0, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggle(sub._id)}
                  />
                  <span>
                    {sub.name}
                    {sub.code ? ` (${sub.code})` : ''}
                    {!sub.isActive ? ' [Inactive]' : ''}
                  </span>
                </label>
                {isChecked && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                      Manpower:
                    </span>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      aria-label={`Manpower required for ${sub.name}`}
                      value={selectedMap[sub._id]}
                      onChange={(e) => onChangeManpower(sub._id, e.target.value)}
                      style={{ width: 76, padding: '0.28rem 0.45rem', fontSize: '0.82rem', textAlign: 'right' }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {Object.keys(selectedMap).length > 0 && (
        <p className="field-hint" style={{ marginTop: 6 }}>
          Selected: <strong>{Object.keys(selectedMap).length}</strong> sub-department(s) · Total Manpower:{' '}
          <strong style={{ color: 'var(--color-primary)' }}>{totalManpower}</strong>
        </p>
      )}
    </div>
  );
}

function buildPayloadMappings(selectedMap) {
  const entries = [];
  for (const [subDepartmentId, rawVal] of Object.entries(selectedMap)) {
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
      return { error: 'Manpower required must be a non-negative whole number for every selected sub-department' };
    }
    entries.push({ subDepartmentId, requiredManpower: parsed });
  }
  return { entries };
}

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

  const initialSelectedMap = (() => {
    const map = {};
    if (isEdit) {
      for (const m of getDesignationSubMappings(initialData)) {
        map[m.id] = String(m.requiredManpower);
      }
    } else if (defaultSubDepartmentId && defaultSubDepartmentId !== '__unmapped__') {
      map[defaultSubDepartmentId] = '1';
    }
    return map;
  })();

  const [departmentFilter, setDepartmentFilter] = useState(
    defaultDepartmentId || initialData?.departmentId?._id || initialData?.departmentId || ''
  );
  const [selectedMap, setSelectedMap] = useState(initialSelectedMap);
  const [directManpower, setDirectManpower] = useState(
    initialData?.requiredManpower !== undefined ? String(initialData.requiredManpower) : '1'
  );
  const [name, setName] = useState(initialData?.name || '');
  const [code, setCode] = useState(initialData?.code || '');
  const [description, setDescription] = useState(initialData?.description || '');
  const [isActive, setIsActive] = useState(initialData?.isActive !== undefined ? initialData.isActive : true);
  const [shiftLimits, setShiftLimits] = useState(() =>
    Array.isArray(initialData?.shiftLimits)
      ? initialData.shiftLimits.map((l) => ({
          shiftName: l.shiftName || '',
          maxManpower: String(l.maxManpower ?? 1),
        }))
      : []
  );
  const [availableShifts, setAvailableShifts] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.shifts
      .list()
      .then((rows) => setAvailableShifts(Array.isArray(rows) ? rows : []))
      .catch(() => {});
  }, []);

  function addShiftLimitRow() {
    setShiftLimits((prev) => [...prev, { shiftName: '', maxManpower: '1' }]);
  }

  function updateShiftLimitRow(idx, field, val) {
    setShiftLimits((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row))
    );
  }

  function removeShiftLimitRow(idx) {
    setShiftLimits((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleToggleSub(id) {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (Object.prototype.hasOwnProperty.call(next, id)) {
        delete next[id];
      } else {
        next[id] = '1';
      }
      return next;
    });
  }

  function handleChangeManpower(id, value) {
    setSelectedMap((prev) => ({ ...prev, [id]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Designation name is required');
      return;
    }

    const { entries, error: mappingErr } = buildPayloadMappings(selectedMap);
    if (mappingErr) {
      setError(mappingErr);
      return;
    }

    const cleanedShiftLimits = [];
    for (const row of shiftLimits) {
      const sName = String(row.shiftName || '').trim();
      if (!sName) continue;
      const maxVal = Number(row.maxManpower);
      if (!Number.isInteger(maxVal) || maxVal < 0) {
        setError('Shift max manpower must be a non-negative whole number');
        return;
      }
      cleanedShiftLimits.push({ shiftName: sName, maxManpower: maxVal });
    }

    setSaving(true);
    setError('');
    try {
      const payload = {
        ...(departmentFilter ? { departmentId: departmentFilter } : {}),
        subDepartmentMappings: entries,
        ...(entries.length === 0 ? { requiredManpower: Number(directManpower) || 0 } : {}),
        shiftLimits: cleanedShiftLimits,
        name: name.trim(),
        code: code.trim().toUpperCase(),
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
        style={{ maxWidth: 600, width: '95vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="reg-details-modal__header no-print">
          <div className="reg-details-modal__title-wrap">
            <div>
              <h3 className="reg-details-modal__title">
                {isEdit ? 'Edit Designation' : 'Create Designation'}
              </h3>
              <p className="reg-details-modal__sub">
                Create an individual designation and set manpower per mapped sub-department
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

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
              <div className="form-group">
                <label htmlFor="hrms-desig-name">
                  Designation Name <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <input
                  id="hrms-desig-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Site Supervisor, HR Executive"
                  autoFocus
                />
              </div>

              <div className="form-group">
                <label htmlFor="hrms-desig-code">Code</label>
                <input
                  id="hrms-desig-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. SUP, HRE"
                />
              </div>
            </div>

            <SubDeptManpowerPicker
              subDepartments={subDepartments}
              departments={departments}
              departmentFilter={departmentFilter}
              onDepartmentFilterChange={setDepartmentFilter}
              selectedMap={selectedMap}
              onToggle={handleToggleSub}
              onChangeManpower={handleChangeManpower}
              maxHeight={185}
            />

            {Object.keys(selectedMap).length === 0 && (
              <div className="form-group">
                <label htmlFor="hrms-desig-direct-manpower">
                  Manpower Required (Direct Department Mapping)
                </label>
                <input
                  id="hrms-desig-direct-manpower"
                  type="number"
                  min={0}
                  step={1}
                  value={directManpower}
                  onChange={(e) => setDirectManpower(e.target.value)}
                  placeholder="0"
                />
                <p className="field-hint">
                  Used when the selected department has no sub-departments.
                </p>
              </div>
            )}

            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', gap: '0.5rem' }}>
                <label style={{ margin: 0 }}>Shift-Wise Designation Limitations</label>
                <button type="button" className="btn-secondary btn-sm" onClick={addShiftLimitRow}>
                  + Add Shift Limit
                </button>
              </div>
              <p className="field-hint" style={{ marginTop: 0, marginBottom: '0.5rem' }}>
                Limit how many employees with this designation can check in per shift in a sub-department/department (employees tagged to this designation can work at any mapped sub-department).
              </p>
              {shiftLimits.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {shiftLimits.map((row, idx) => (
                    <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 110px auto', gap: '0.5rem', alignItems: 'center' }}>
                      <div>
                        <input
                          list="hrms-desig-shift-options"
                          value={row.shiftName}
                          onChange={(e) => updateShiftLimitRow(idx, 'shiftName', e.target.value)}
                          placeholder="Shift name (e.g. Morning Shift)"
                        />
                      </div>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={row.maxManpower}
                        onChange={(e) => updateShiftLimitRow(idx, 'maxManpower', e.target.value)}
                        placeholder="Max"
                        aria-label="Max manpower for shift"
                      />
                      <button
                        type="button"
                        className="btn-danger btn-sm"
                        onClick={() => removeShiftLimitRow(idx)}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  <datalist id="hrms-desig-shift-options">
                    {availableShifts.map((s) => (
                      <option key={s._id || s.name} value={s.name} />
                    ))}
                  </datalist>
                </div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="hrms-desig-desc">Description</label>
              <textarea
                id="hrms-desig-desc"
                rows={2}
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
              <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Designation'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function MapSubDepartmentsModal({ designation, departments, subDepartments, onClose, onSaved }) {
  const initialSelectedMap = (() => {
    const map = {};
    for (const m of getDesignationSubMappings(designation)) {
      map[m.id] = String(m.requiredManpower);
    }
    return map;
  })();

  const [selectedMap, setSelectedMap] = useState(initialSelectedMap);
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function handleToggleSub(id) {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (Object.prototype.hasOwnProperty.call(next, id)) {
        delete next[id];
      } else {
        next[id] = '1';
      }
      return next;
    });
  }

  function handleChangeManpower(id, value) {
    setSelectedMap((prev) => ({ ...prev, [id]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const { entries, error: mappingErr } = buildPayloadMappings(selectedMap);
    if (mappingErr) {
      setError(mappingErr);
      return;
    }

    setSaving(true);
    setError('');
    try {
      const saved = await api.hrms.designations.update(designation._id, {
        subDepartmentMappings: entries,
      });
      onSaved(saved);
    } catch (err) {
      setError(err.message || 'Failed to update sub-department mapping');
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
      aria-label="Map Designation to Sub Departments"
    >
      <div
        className="reg-details-modal"
        style={{ maxWidth: 540, width: '95vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="reg-details-modal__header no-print">
          <div className="reg-details-modal__title-wrap">
            <div>
              <h3 className="reg-details-modal__title">Map to Sub Departments</h3>
              <p className="reg-details-modal__sub">
                Select sub-departments and manpower needed for <strong>{designation.name}</strong>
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

            <SubDeptManpowerPicker
              subDepartments={subDepartments}
              departments={departments}
              departmentFilter={departmentFilter}
              onDepartmentFilterChange={setDepartmentFilter}
              selectedMap={selectedMap}
              onToggle={handleToggleSub}
              onChangeManpower={handleChangeManpower}
              maxHeight={260}
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '1.25rem' }}>
              <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving || subDepartments.length === 0}>
                {saving ? 'Saving...' : 'Save Mapping'}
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
  const [mapModalDesig, setMapModalDesig] = useState(null);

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
      if (subDepartmentFilter === '__unmapped__') {
        desigParams.unmapped = 'true';
      } else if (subDepartmentFilter) {
        desigParams.subDepartmentId = subDepartmentFilter;
      }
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
    return subDepartments.filter((s) => subDeptHasDepartment(s, departmentFilter));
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
      description="Create individual designations and map them to one or more sub-departments"
      toolbar={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link href="/hrms/sub-departments" className="btn-secondary btn-sm">
            Sub Departments
          </Link>
          <WriteAccess module="hrms_designations">
            <button
              type="button"
              className="btn-primary btn-sm"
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
            <option value="__unmapped__">Unmapped Only</option>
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
            <strong style={{ color: 'var(--color-primary)' }}>{totalRequiredManpower}</strong>
          </div>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading designations...</p>
        ) : designations.length === 0 ? (
          <div className="empty-state" style={{ padding: '2rem 1rem' }}>
            <p style={{ marginBottom: '0.75rem' }}>No designations found for the selected filter.</p>
            <WriteAccess module="hrms_designations">
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => setModalState({ open: true, data: null })}
              >
                + Add First Designation
              </button>
            </WriteAccess>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="reg-table">
              <thead>
                <tr>
                  <th>Designation</th>
                  <th>Code</th>
                  <th>Mapped Sub Departments</th>
                  <th>HRMS Department</th>
                  <th>Tagged / Required</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {designations.map((desig) => {
                  const mappedSubs = getDesignationSubMappings(desig);
                  return (
                    <tr key={desig._id} className={!desig.isActive ? 'row-inactive' : undefined}>
                      <td>
                        <div className="name-cell">{desig.name}</div>
                        {desig.description && (
                          <div className="sub-text">{desig.description}</div>
                        )}
                      </td>
                      <td>{desig.code || '—'}</td>
                      <td>
                        {mappedSubs.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                            {mappedSubs.map((m) => (
                              <span key={m.id} className="badge badge-info">
                                {m.subDept?.name || '—'} · {m.requiredManpower}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="badge badge-secondary">Unmapped</span>
                        )}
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
                      <td className="actions-cell" style={{ textAlign: 'right' }}>
                        <WriteAccess module="hrms_designations">
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => setMapModalDesig(desig)}
                          >
                            Map Sub Depts
                          </button>
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => setModalState({ open: true, data: desig })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => handleToggleActive(desig)}
                          >
                            {desig.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            className="btn-danger btn-sm"
                            onClick={() => handleDelete(desig)}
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

      {mapModalDesig && (
        <MapSubDepartmentsModal
          designation={mapModalDesig}
          departments={departments}
          subDepartments={subDepartments}
          onClose={() => setMapModalDesig(null)}
          onSaved={(saved) => {
            setMapModalDesig(null);
            const count = getDesignationSubMappings(saved).length;
            setSuccess(
              `Updated sub-department mapping for "${saved.name}" (${count} sub-department${count === 1 ? '' : 's'} mapped, total manpower: ${saved.requiredManpower ?? 0}).`
            );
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
