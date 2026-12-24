'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import PageShell from '@/components/PageShell';
import WriteAccess from '@/components/WriteAccess';
import { api } from '@/lib/api/client';
import { formatDate } from '@/lib/formatDate';
import { useAuth } from '@/components/AuthProvider';

function EmployeeSearchBox({ selectedEmployee, sources, onSelect, onClear }) {
  const [sourceId, setSourceId] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const search = query.trim();
    setResults([]);
    if (search.length < 2) {
      setError('');
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const params = { search };
        if (sourceId) params.sourceId = sourceId;
        const rows = await api.hrms.employeeTags.searchEmployees(params);
        if (!cancelled) setResults(rows || []);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Failed to search HRMS employees');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, sourceId]);

  if (selectedEmployee) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          padding: '0.7rem 0.9rem',
          borderRadius: '10px',
          background: 'var(--surface-secondary)',
          border: '1px solid var(--border-color)',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
            {selectedEmployee.displayName}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
            {[
              selectedEmployee.employeeId ? `ID: ${selectedEmployee.employeeId}` : '',
              selectedEmployee.hrmsDepartment || '',
              selectedEmployee.sourceName || '',
            ]
              .filter(Boolean)
              .join(' · ') || 'Active HRMS Employee'}
          </div>
        </div>
        <button type="button" className="btn-secondary btn-sm" onClick={onClear}>
          Change
        </button>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {sources.length > 0 && (
          <select
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
            style={{ width: 'auto', minWidth: 140 }}
            aria-label="Filter by HRMS API source"
          >
            <option value="">All Units</option>
            {sources.map((src) => (
              <option key={src._id} value={src._id}>
                {src.name}
              </option>
            ))}
          </select>
        )}
        <input
          id="hrms-tag-emp-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by employee name, emp no, or dept..."
          autoComplete="off"
          style={{ flex: '1 1 220px' }}
        />
      </div>
      {query.trim().length < 2 && (
        <p className="field-hint" style={{ marginTop: 6, marginBottom: 0 }}>
          Type at least 2 characters to search active untagged HRMS employees.
        </p>
      )}
      {loading && (
        <p className="field-hint" style={{ marginTop: 6, marginBottom: 0 }}>
          Searching HRMS employees...
        </p>
      )}
      {error && (
        <p className="error-msg" style={{ marginTop: 6, marginBottom: 0 }}>
          {error}
        </p>
      )}
      {!loading && !error && query.trim().length >= 2 && results.length === 0 && (
        <p className="field-hint" style={{ marginTop: 6, marginBottom: 0 }}>
          No untagged active HRMS employees matched.
        </p>
      )}
      {results.length > 0 && (
        <div
          role="listbox"
          aria-label="HRMS employees"
          style={{
            maxHeight: 220,
            overflowY: 'auto',
            marginTop: '0.5rem',
            padding: '4px',
            borderRadius: '10px',
            border: '1px solid var(--border-color)',
            background: 'var(--bg, #ffffff)',
            boxShadow: '0 6px 18px rgba(15, 23, 42, 0.08)',
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
          }}
        >
          {results.map((emp) => (
            <button
              key={`${emp.sourceId || ''}-${emp._id}`}
              type="button"
              role="option"
              aria-selected="false"
              onClick={() => {
                onSelect(emp);
                setQuery('');
                setResults([]);
              }}
              style={{
                width: '100%',
                flexShrink: 0,
                whiteSpace: 'normal',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                padding: '0.55rem 0.75rem',
                borderRadius: '8px',
                border: 'none',
                background: 'transparent',
                textAlign: 'left',
                cursor: 'pointer',
                transition: 'background-color 0.15s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--surface-secondary, #f1f5f9)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: '0.86rem',
                    color: 'var(--text-primary, #0f172a)',
                    lineHeight: 1.3,
                  }}
                >
                  {emp.displayName}
                </div>
                {(emp.employeeId || emp.hrmsDepartment) && (
                  <div
                    style={{
                      fontSize: '0.76rem',
                      color: 'var(--text-muted, #64748b)',
                      marginTop: 2,
                      lineHeight: 1.3,
                    }}
                  >
                    {[emp.employeeId ? `ID: ${emp.employeeId}` : '', emp.hrmsDepartment || '']
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
              </div>
              {emp.sourceName && (
                <span
                  className="badge badge-secondary"
                  style={{ flexShrink: 0, fontSize: '0.72rem' }}
                >
                  {emp.sourceName}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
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

function designationHasSubDepartment(desig, subDeptId) {
  if (!subDeptId) return true;
  const list = Array.isArray(desig?.subDepartmentIds) && desig.subDepartmentIds.length > 0
    ? desig.subDepartmentIds
    : desig?.subDepartmentId
      ? [desig.subDepartmentId]
      : [];
  return list.some((s) => String(s?._id || s) === String(subDeptId));
}

function TagEmployeeModal({
  initialData,
  departments,
  subDepartments,
  designations,
  sources,
  defaultDepartmentId,
  defaultSubDepartmentId,
  defaultDesignationId,
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(initialData?._id);

  const initialDesigId =
    initialData?.designationId?._id ||
    initialData?.designationId ||
    defaultDesignationId ||
    '';

  const initialSubId = (() => {
    if (initialData?.subDepartmentId?._id || initialData?.subDepartmentId) {
      return initialData.subDepartmentId._id || initialData.subDepartmentId;
    }
    if (initialDesigId) {
      const d = designations.find((x) => x._id === initialDesigId);
      if (d) {
        const firstSub = d.subDepartmentIds?.[0] || d.subDepartmentId;
        return firstSub?._id || firstSub || '';
      }
    }
    return defaultSubDepartmentId || '';
  })();

  const initialDeptId = (() => {
    if (initialData?.departmentId?._id || initialData?.departmentId) {
      return initialData.departmentId._id || initialData.departmentId;
    }
    if (initialSubId) {
      const s = subDepartments.find((x) => x._id === initialSubId);
      if (s) {
        const firstDept = s.departmentIds?.[0] || s.departmentId;
        return firstDept?._id || firstDept || '';
      }
    }
    return defaultDepartmentId || '';
  })();

  const [departmentId, setDepartmentId] = useState(initialDeptId);
  const [subDepartmentId, setSubDepartmentId] = useState(initialSubId);
  const [designationId, setDesignationId] = useState(initialDesigId);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [notes, setNotes] = useState(initialData?.notes || '');
  const [isActive, setIsActive] = useState(initialData?.isActive !== undefined ? initialData.isActive : true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const filteredSubs = useMemo(() => {
    if (!departmentId) return subDepartments;
    return subDepartments.filter((s) => subDeptHasDepartment(s, departmentId));
  }, [subDepartments, departmentId]);

  const filteredDesignations = useMemo(() => {
    if (subDepartmentId) {
      return designations.filter((d) => designationHasSubDepartment(d, subDepartmentId));
    }
    if (departmentId) {
      return designations.filter((d) => (d.departmentId?._id || d.departmentId) === departmentId);
    }
    return designations;
  }, [designations, departmentId, subDepartmentId]);

  const selectedDesigObj = useMemo(
    () => designations.find((d) => d._id === designationId) || null,
    [designations, designationId]
  );

  function handleDeptChange(nextDeptId) {
    setDepartmentId(nextDeptId);
    const matchingSubs = nextDeptId
      ? subDepartments.filter((s) => subDeptHasDepartment(s, nextDeptId))
      : subDepartments;
    const nextSubId = matchingSubs[0]?._id || '';
    setSubDepartmentId(nextSubId);
    const matchingDesigs = nextSubId
      ? designations.filter((d) => designationHasSubDepartment(d, nextSubId))
      : [];
    setDesignationId(matchingDesigs[0]?._id || '');
  }

  function handleSubChange(nextSubId) {
    setSubDepartmentId(nextSubId);
    const matchingDesigs = nextSubId
      ? designations.filter((d) => designationHasSubDepartment(d, nextSubId))
      : filteredDesignations;
    setDesignationId(matchingDesigs[0]?._id || '');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!designationId) {
      setError('Please select a designation');
      return;
    }
    if (!isEdit && !selectedEmployee?._id) {
      setError('Please search and select an HRMS employee');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const saved = isEdit
        ? await api.hrms.employeeTags.update(initialData._id, {
            designationId,
            ...(subDepartmentId ? { subDepartmentId } : {}),
            notes: notes.trim(),
            isActive,
          })
        : await api.hrms.employeeTags.create({
            designationId,
            ...(subDepartmentId ? { subDepartmentId } : {}),
            hrmsEmployeeId: selectedEmployee._id,
            sourceId: selectedEmployee.sourceId || undefined,
            notes: notes.trim(),
            isActive,
          });
      onSaved(saved, isEdit);
    } catch (err) {
      setError(err.message || 'Failed to save employee tag');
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
      aria-label={isEdit ? 'Reassign Employee Designation' : 'Tag Employee to Designation'}
    >
      <div
        className="reg-details-modal"
        style={{ maxWidth: 620, width: '95vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="reg-details-modal__header no-print">
          <div className="reg-details-modal__title-wrap">
            <div>
              <h3 className="reg-details-modal__title">
                {isEdit ? 'Reassign Employee Designation' : 'Tag Employee to Designation'}
              </h3>
              <p className="reg-details-modal__sub">
                Link an active HRMS employee to a sub-department designation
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
              <label htmlFor="hrms-tag-emp-search">
                HRMS Employee {!isEdit && <span style={{ color: 'var(--color-danger)' }}>*</span>}
              </label>
              {isEdit ? (
                <div
                  style={{
                    padding: '0.7rem 0.9rem',
                    borderRadius: '10px',
                    background: 'var(--surface-secondary)',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                    {initialData.displayName}
                  </div>
                  {(initialData.employeeId || initialData.email) && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
                      {[
                        initialData.employeeId ? `ID: ${initialData.employeeId}` : '',
                        initialData.email || '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </div>
              ) : (
                <EmployeeSearchBox
                  selectedEmployee={selectedEmployee}
                  sources={sources}
                  onSelect={setSelectedEmployee}
                  onClear={() => setSelectedEmployee(null)}
                />
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div className="form-group">
                <label htmlFor="hrms-tag-dept">HRMS Department</label>
                <select
                  id="hrms-tag-dept"
                  value={departmentId}
                  onChange={(e) => handleDeptChange(e.target.value)}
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
                <label htmlFor="hrms-tag-subdept">Sub Department</label>
                <select
                  id="hrms-tag-subdept"
                  value={subDepartmentId}
                  onChange={(e) => handleSubChange(e.target.value)}
                >
                  <option value="">All Sub Departments</option>
                  {filteredSubs.map((sub) => (
                    <option key={sub._id} value={sub._id}>
                      {sub.name}{sub.code ? ` (${sub.code})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="hrms-tag-desig">
                Designation <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              {filteredDesignations.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                  No designations available for this selection.{' '}
                  <Link href="/hrms/designations?create=1">Create a designation first</Link>.
                </p>
              ) : (
                <select
                  id="hrms-tag-desig"
                  value={designationId}
                  onChange={(e) => setDesignationId(e.target.value)}
                >
                  <option value="">Select Designation</option>
                  {filteredDesignations.map((desig) => (
                    <option key={desig._id} value={desig._id}>
                      {desig.name}
                      {desig.code ? ` (${desig.code})` : ''} — {desig.subDepartmentId?.name || 'Sub-Dept'} (
                      {desig.taggedCount ?? 0}/{desig.requiredManpower ?? 0} filled)
                    </option>
                  ))}
                </select>
              )}
              {selectedDesigObj && (
                <p className="field-hint" style={{ marginTop: 6 }}>
                  Manpower status for <strong>{selectedDesigObj.name}</strong>:{' '}
                  <strong>
                    {selectedDesigObj.taggedCount ?? 0} / {selectedDesigObj.requiredManpower ?? 0}
                  </strong>{' '}
                  tagged.
                </p>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="hrms-tag-notes">Notes</label>
              <textarea
                id="hrms-tag-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional tagging remarks"
              />
            </div>

            <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                id="hrms-tag-active"
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                style={{ width: 'auto' }}
              />
              <label htmlFor="hrms-tag-active" style={{ margin: 0, cursor: 'pointer' }}>
                Active
              </label>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '8px',
                marginTop: '1.25rem',
                paddingTop: '1rem',
                borderTop: '1px solid var(--border-color)',
              }}
            >
              <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn-primary"
                disabled={saving || filteredDesignations.length === 0}
              >
                {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Tag Employee'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function HrmsEmployeeTaggingContent() {
  const { can } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();

  const urlDeptId = searchParams.get('departmentId') || '';
  const urlSubDeptId = searchParams.get('subDepartmentId') || '';
  const urlDesigId = searchParams.get('designationId') || '';

  const [departments, setDepartments] = useState([]);
  const [subDepartments, setSubDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [sources, setSources] = useState([]);
  const [tags, setTags] = useState([]);

  const [departmentFilter, setDepartmentFilter] = useState(urlDeptId);
  const [subDepartmentFilter, setSubDepartmentFilter] = useState(urlSubDeptId);
  const [designationFilter, setDesignationFilter] = useState(urlDesigId);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [modalState, setModalState] = useState({ open: false, data: null });

  useEffect(() => {
    setDepartmentFilter(urlDeptId);
    setSubDepartmentFilter(urlSubDeptId);
    setDesignationFilter(urlDesigId);
  }, [urlDeptId, urlSubDeptId, urlDesigId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const tagParams = {};
      if (departmentFilter) tagParams.departmentId = departmentFilter;
      if (subDepartmentFilter) tagParams.subDepartmentId = subDepartmentFilter;
      if (designationFilter) tagParams.designationId = designationFilter;
      if (statusFilter === 'active') tagParams.isActive = 'true';
      if (statusFilter === 'inactive') tagParams.isActive = 'false';
      if (search.trim()) tagParams.search = search.trim();

      const [deptRows, subRows, desigRows, tagRows, sourceRows] = await Promise.all([
        api.hrms.departments.list(),
        api.hrms.subDepartments.list(),
        api.hrms.designations.list(),
        api.hrms.employeeTags.list(tagParams),
        api.hrms.settings.listSources().catch(() => []),
      ]);
      setDepartments(deptRows || []);
      setSubDepartments(subRows || []);
      setDesignations(desigRows || []);
      setTags(tagRows || []);
      setSources((sourceRows || []).filter((s) => s.isActive));
    } catch (err) {
      setError(err.message || 'Failed to load employee tags');
    } finally {
      setLoading(false);
    }
  }, [departmentFilter, subDepartmentFilter, designationFilter, statusFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (searchParams.get('create') === '1' && can('hrms_employee_tagging', 'write')) {
      setModalState({ open: true, data: null });
      const qs = new URLSearchParams();
      if (urlDeptId) qs.set('departmentId', urlDeptId);
      if (urlSubDeptId) qs.set('subDepartmentId', urlSubDeptId);
      if (urlDesigId) qs.set('designationId', urlDesigId);
      const query = qs.toString();
      router.replace(query ? `/hrms/employee-tagging?${query}` : '/hrms/employee-tagging');
    }
  }, [searchParams, can, router, urlDeptId, urlSubDeptId, urlDesigId]);

  const filterSubOptions = useMemo(() => {
    if (!departmentFilter) return subDepartments;
    return subDepartments.filter((s) => subDeptHasDepartment(s, departmentFilter));
  }, [subDepartments, departmentFilter]);

  const filterDesigOptions = useMemo(() => {
    if (subDepartmentFilter) {
      return designations.filter((d) => designationHasSubDepartment(d, subDepartmentFilter));
    }
    if (departmentFilter) {
      return designations.filter((d) => (d.departmentId?._id || d.departmentId) === departmentFilter);
    }
    return designations;
  }, [designations, departmentFilter, subDepartmentFilter]);

  const selectedDesigSummary = useMemo(
    () => (designationFilter ? designations.find((d) => d._id === designationFilter) : null),
    [designations, designationFilter]
  );

  async function handleToggleActive(tag) {
    setError('');
    setSuccess('');
    try {
      await api.hrms.employeeTags.update(tag._id, { isActive: !tag.isActive });
      setSuccess(`Tag for "${tag.displayName}" marked as ${!tag.isActive ? 'Active' : 'Inactive'}.`);
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to update status');
    }
  }

  async function handleDelete(tag) {
    if (!window.confirm(`Untag "${tag.displayName}" from "${tag.designationId?.name || 'designation'}"?`)) return;
    setError('');
    setSuccess('');
    try {
      await api.hrms.employeeTags.delete(tag._id);
      setSuccess(`"${tag.displayName}" untagged.`);
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to untag employee');
    }
  }

  return (
    <PageShell
      title="Employee Tagging to Designations"
      description="Tag active HRMS employees to sub-department designations and track manpower fulfillment"
      toolbar={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link href="/hrms/designations" className="btn-secondary btn-sm">
            Designations
          </Link>
          <WriteAccess module="hrms_employee_tagging">
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => setModalState({ open: true, data: null })}
            >
              + Tag Employee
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
            placeholder="Search by employee name, emp no, or email..."
            style={{ flex: '1 1 210px' }}
          />
          <select
            value={departmentFilter}
            onChange={(e) => {
              setDepartmentFilter(e.target.value);
              setSubDepartmentFilter('');
              setDesignationFilter('');
            }}
            style={{ width: 'auto', minWidth: '170px' }}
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
            onChange={(e) => {
              setSubDepartmentFilter(e.target.value);
              setDesignationFilter('');
            }}
            style={{ width: 'auto', minWidth: '175px' }}
          >
            <option value="">All Sub Departments</option>
            {filterSubOptions.map((sub) => (
              <option key={sub._id} value={sub._id}>
                {sub.name}{sub.code ? ` (${sub.code})` : ''}
              </option>
            ))}
          </select>
          <select
            value={designationFilter}
            onChange={(e) => setDesignationFilter(e.target.value)}
            style={{ width: 'auto', minWidth: '175px' }}
          >
            <option value="">All Designations</option>
            {filterDesigOptions.map((desig) => (
              <option key={desig._id} value={desig._id}>
                {desig.name}{desig.code ? ` (${desig.code})` : ''}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ width: 'auto', minWidth: '135px' }}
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
            <span style={{ color: 'var(--text-muted)' }}>Tagged Employees: </span>
            <strong>{tags.length}</strong>
          </div>
          {selectedDesigSummary && (
            <div>
              <span style={{ color: 'var(--text-muted)' }}>{selectedDesigSummary.name} Manpower: </span>
              <strong style={{ color: 'var(--color-primary)' }}>
                {selectedDesigSummary.taggedCount ?? 0} / {selectedDesigSummary.requiredManpower ?? 0}
              </strong>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading tagged employees...</p>
        ) : tags.length === 0 ? (
          <div className="empty-state" style={{ padding: '2rem 1rem' }}>
            <p style={{ marginBottom: '0.75rem' }}>No employees tagged for the selected filter.</p>
            <WriteAccess module="hrms_employee_tagging">
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => setModalState({ open: true, data: null })}
              >
                + Tag First Employee
              </button>
            </WriteAccess>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="reg-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Emp No</th>
                  <th>Designation</th>
                  <th>Sub Department</th>
                  <th>HRMS Department</th>
                  <th>Employee Group</th>
                  <th>Status</th>
                  <th>Tagged On</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {tags.map((tag) => (
                  <tr key={tag._id} className={!tag.isActive ? 'row-inactive' : undefined}>
                    <td>
                      <div className="name-cell">
                        {tag.displayName}
                        {tag.sourceName && (
                          <span className="badge badge-secondary" style={{ marginLeft: 6, fontSize: '0.7rem' }}>
                            {tag.sourceName}
                          </span>
                        )}
                      </div>
                      {tag.email && (
                        <div className="sub-text">{tag.email}</div>
                      )}
                      {tag.notes && (
                        <div className="sub-text">
                          Note: {tag.notes}
                        </div>
                      )}
                    </td>
                    <td>{tag.employeeId || '—'}</td>
                    <td>
                      <span className="badge badge-info">
                        {tag.designationId?.name || '—'}
                        {tag.designationId?.code ? ` (${tag.designationId.code})` : ''}
                      </span>
                    </td>
                    <td>
                      <span className="badge badge-secondary">
                        {tag.subDepartmentId?.name || '—'}
                      </span>
                    </td>
                    <td>{tag.departmentId?.name || '—'}</td>
                    <td>
                      {tag.employeeGroupName ? (
                        <span className="badge badge-info">
                          {tag.employeeGroupName}
                          {tag.employeeGroupCode ? ` (${tag.employeeGroupCode})` : ''}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <span className={`badge ${tag.isActive ? 'badge-success' : 'badge-danger'}`}>
                        {tag.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>{formatDate(tag.createdAt)}</td>
                    <td className="actions-cell" style={{ textAlign: 'right' }}>
                      <WriteAccess module="hrms_employee_tagging">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => setModalState({ open: true, data: tag })}
                        >
                          Reassign
                        </button>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => handleToggleActive(tag)}
                        >
                          {tag.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          className="btn-danger btn-sm"
                          onClick={() => handleDelete(tag)}
                        >
                          Untag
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
        <TagEmployeeModal
          initialData={modalState.data}
          departments={departments}
          subDepartments={subDepartments}
          designations={designations}
          sources={sources}
          defaultDepartmentId={departmentFilter}
          defaultSubDepartmentId={subDepartmentFilter}
          defaultDesignationId={designationFilter}
          onClose={() => setModalState({ open: false, data: null })}
          onSaved={(saved, isEdit) => {
            setModalState({ open: false, data: null });
            setSuccess(
              isEdit
                ? `Updated designation tag for "${saved.displayName}".`
                : `Tagged "${saved.displayName}" to "${saved.designationId?.name || 'designation'}".`
            );
            loadData();
          }}
        />
      )}
    </PageShell>
  );
}

export default function HrmsEmployeeTaggingPage() {
  return (
    <Suspense
      fallback={
        <PageShell title="Employee Tagging to Designations">
          <p style={{ color: 'var(--text-muted)' }}>Loading...</p>
        </PageShell>
      }
    >
      <HrmsEmployeeTaggingContent />
    </Suspense>
  );
}
