'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageShell from '@/components/PageShell';
import CameraCapture from '@/components/CameraCapture';
import WriteAccess from '@/components/WriteAccess';
import { useAuth } from '@/components/AuthProvider';
import { api } from '@/lib/api/client';
import { resolvePhotoUrl } from '@/lib/photoUrl';

export default function HrmsEmployeeRegisterPage() {
  const { can } = useAuth();
  const canWrite = can('hrms_employee_register', 'write') || can('hrms_employee_tagging', 'write');

  const [employees, setEmployees] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [summary, setSummary] = useState({ total: 0, registered: 0, unregistered: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Left-side filters
  const [divisionFilter, setDivisionFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Right-side selection & FRS state
  const [selectedId, setSelectedId] = useState('');
  const [rightMode, setRightMode] = useState('register'); // 'register' | 'validate' | 'identify'
  const [cameraKey, setCameraKey] = useState(0);
  const [capturedBlob, setCapturedBlob] = useState(null);
  const [saving, setSaving] = useState(false);
  const [validating, setValidating] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const [validationResult, setValidationResult] = useState(null);
  const [identifyResult, setIdentifyResult] = useState(null);
  const rightPanelRef = useRef(null);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.hrms.employeeRegister.listEmployees({
        division: divisionFilter,
        department: departmentFilter,
        status: statusFilter,
        search: search.trim(),
      });
      setEmployees(data?.employees || []);
      setDivisions(data?.divisions || []);
      setDepartments(data?.departments || []);
      setSummary(data?.summary || { total: 0, registered: 0, unregistered: 0 });
    } catch (err) {
      setError(err.message || 'Failed to load HRMS employees');
    } finally {
      setLoading(false);
    }
  }, [divisionFilter, departmentFilter, statusFilter, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadEmployees();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadEmployees]);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e._id === selectedId) || null,
    [employees, selectedId]
  );

  function handleSelectEmployee(emp) {
    setSelectedId(emp._id);
    setRightMode(emp.isRegistered ? 'validate' : 'register');
    setCapturedBlob(null);
    setDuplicateWarning(null);
    setValidationResult(null);
    setIdentifyResult(null);
    setError('');
    setSuccess('');
    setCameraKey((k) => k + 1);
    if (typeof window !== 'undefined' && window.innerWidth <= 960) {
      setTimeout(() => {
        rightPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  }

  function handleSwitchMode(mode) {
    setRightMode(mode);
    setCapturedBlob(null);
    setDuplicateWarning(null);
    setValidationResult(null);
    setIdentifyResult(null);
    setError('');
    setSuccess('');
    setCameraKey((k) => k + 1);
    if (typeof window !== 'undefined' && window.innerWidth <= 960) {
      setTimeout(() => {
        rightPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  }

  async function handleSaveRegistration(force = false) {
    if (!selectedEmployee || !capturedBlob) return;
    setSaving(true);
    setError('');
    setSuccess('');
    setDuplicateWarning(null);
    try {
      const res = await api.hrms.employeeRegister.uploadPhoto(selectedEmployee._id, capturedBlob, {
        sourceId: selectedEmployee.sourceId || '',
        force,
      });
      setSuccess(
        `FRS photo registered for ${selectedEmployee.displayName} (${selectedEmployee.employeeId || selectedEmployee._id}).`
      );
      setCapturedBlob(null);
      setCameraKey((k) => k + 1);
      await loadEmployees();
      if (res?.photoUrl) {
        setRightMode('validate');
      }
    } catch (err) {
      if (err.status === 409 && err.data?.duplicates?.length) {
        setDuplicateWarning(err.data.duplicates);
      } else {
        setError(err.message || 'Failed to register employee FRS photo');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleValidateFace(blobOverride = null) {
    const blob = blobOverride || capturedBlob;
    if (!selectedEmployee || !blob) return;
    setValidating(true);
    setError('');
    setValidationResult(null);
    try {
      const res = await api.hrms.employeeRegister.validateFace(selectedEmployee._id, blob);
      setValidationResult(res);
    } catch (err) {
      setError(err.message || 'Face validation failed');
    } finally {
      setValidating(false);
    }
  }

  async function handleIdentifyFace(blobOverride = null) {
    const blob = blobOverride || capturedBlob;
    if (!blob) return;
    setValidating(true);
    setError('');
    setIdentifyResult(null);
    try {
      const res = await api.hrms.employeeRegister.identifyFace(blob);
      setIdentifyResult(res);
    } catch (err) {
      setError(err.message || 'Face identification failed');
    } finally {
      setValidating(false);
    }
  }

  async function handleDeleteRegistration() {
    if (!selectedEmployee) return;
    if (
      !window.confirm(
        `Remove FRS photo registration for ${selectedEmployee.displayName} (${selectedEmployee.employeeId || selectedEmployee._id})?`
      )
    ) {
      return;
    }
    setError('');
    setSuccess('');
    try {
      await api.hrms.employeeRegister.deleteRegistration(selectedEmployee._id);
      setSuccess(`Removed FRS registration for ${selectedEmployee.displayName}.`);
      setValidationResult(null);
      setCapturedBlob(null);
      setRightMode('register');
      setCameraKey((k) => k + 1);
      await loadEmployees();
    } catch (err) {
      setError(err.message || 'Failed to remove registration');
    }
  }

  return (
    <PageShell
      title="HRMS Employee Register"
      description="View HRMS employees by division and department, capture photo for FRS registration, and validate face recognition"
      toolbar={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="badge badge-neutral">Total: {summary.total}</span>
          <span className="badge badge-success">FRS Registered: {summary.registered}</span>
          <span className="badge badge-warning">Pending: {summary.unregistered}</span>
          <button
            type="button"
            className={`btn btn-sm ${rightMode === 'identify' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => handleSwitchMode('identify')}
          >
            Identify by Face (FRS)
          </button>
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

      <div className="hrms-register-grid">
        {/* ─── LEFT: Division / Department Filters & Employee List ─── */}
        <div className="card">
          <h3 className="section-title" style={{ marginBottom: '0.25rem' }}>
            HRMS Employees
          </h3>
          <p className="section-desc" style={{ marginBottom: '1rem' }}>
            Filter by division or department and select an employee to capture or validate FRS.
          </p>

          <div className="hrms-register-filters">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label htmlFor="hrms-reg-div">Division</label>
              <select
                id="hrms-reg-div"
                value={divisionFilter}
                onChange={(e) => setDivisionFilter(e.target.value)}
                aria-label="Filter by Division"
              >
                <option value="">All Divisions</option>
                {divisions.map((div) => (
                  <option key={div} value={div}>
                    {div}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label htmlFor="hrms-reg-dept">Department</label>
              <select
                id="hrms-reg-dept"
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                aria-label="Filter by Department"
              >
                <option value="">All Departments</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label htmlFor="hrms-reg-status">FRS Status</label>
              <select
                id="hrms-reg-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by FRS Status"
              >
                <option value="all">All Status</option>
                <option value="registered">FRS Registered</option>
                <option value="unregistered">Not Registered</option>
              </select>
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: '1rem' }}>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by employee number or name..."
              aria-label="Search employees"
            />
          </div>

          {loading ? (
            <p className="text-muted" style={{ padding: '1rem 0' }}>Loading HRMS employees...</p>
          ) : employees.length === 0 ? (
            <div className="empty-state" style={{ padding: '1.5rem 1rem' }}>
              <p style={{ margin: 0 }}>No HRMS employees match the selected filters.</p>
            </div>
          ) : (
            <div className="table-scroll hrms-table-scroll">
              <table className="reg-table" style={{ minWidth: '520px' }}>
                <thead>
                  <tr>
                    <th>Emp No.</th>
                    <th>Name</th>
                    <th>Division</th>
                    <th>Department</th>
                    <th>FRS</th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((emp) => {
                    const isSelected = emp._id === selectedId;
                    return (
                      <tr
                        key={`${emp.sourceId}-${emp._id}`}
                        onClick={() => handleSelectEmployee(emp)}
                        style={{
                          cursor: 'pointer',
                          background: isSelected ? 'var(--color-primary-tint, rgba(26, 86, 255, 0.08))' : undefined,
                        }}
                      >
                        <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {emp.employeeId || '—'}
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                            {emp.photoUrl && (
                              <img
                                src={resolvePhotoUrl(emp.photoUrl)}
                                alt=""
                                style={{
                                  width: 30,
                                  height: 30,
                                  borderRadius: '50%',
                                  objectFit: 'cover',
                                  flexShrink: 0,
                                  border: '1px solid var(--border-color)',
                                }}
                              />
                            )}
                            <span style={{ fontWeight: isSelected ? 600 : 500 }}>{emp.displayName}</span>
                          </div>
                        </td>
                        <td>{emp.division || '—'}</td>
                        <td>{emp.department || '—'}</td>
                        <td>
                          {emp.isRegistered ? (
                            <span className="badge badge-success">Registered</span>
                          ) : (
                            <span className="badge badge-secondary">Pending</span>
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

        {/* ─── RIGHT: Photo Capture & FRS Validation ─── */}
        <div className="card" ref={rightPanelRef}>
          {rightMode === 'identify' ? (
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                  marginBottom: '0.75rem',
                }}
              >
                <div>
                  <h3 className="section-title" style={{ marginBottom: 0 }}>
                    Identify Employee by Face (FRS)
                  </h3>
                  <p className="section-desc" style={{ marginBottom: 0 }}>
                    Capture a photo to validate and identify any registered HRMS employee.
                  </p>
                </div>
                {selectedEmployee && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleSwitchMode(selectedEmployee.isRegistered ? 'validate' : 'register')}
                  >
                    Back to Employee
                  </button>
                )}
              </div>

              <CameraCapture
                key={`identify-${cameraKey}`}
                label="Capture & Identify Face"
                processing={validating}
                processingLabel="Validating FRS..."
                onCapture={(blob) => {
                  setCapturedBlob(blob);
                  handleIdentifyFace(blob);
                }}
              />

              {identifyResult && (
                <div
                  className={`alert ${identifyResult.matched ? 'alert-success' : 'alert-error'}`}
                  style={{ marginTop: '1rem' }}
                >
                  {identifyResult.matched && identifyResult.employee ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                      {identifyResult.employee.photoUrl && (
                        <img
                          src={resolvePhotoUrl(identifyResult.employee.photoUrl)}
                          alt=""
                          style={{ width: 52, height: 52, borderRadius: '8px', objectFit: 'cover' }}
                        />
                      )}
                      <div style={{ flex: 1 }}>
                        <p style={{ margin: 0, fontWeight: 700 }}>
                          Face Matched: {identifyResult.employee.displayName} (
                          {Math.round((identifyResult.similarity || 0) * 100)}%)
                        </p>
                        <p style={{ margin: '0.2rem 0 0', fontSize: '0.88rem' }}>
                          Emp No: {identifyResult.employee.employeeId || '—'} · Division:{' '}
                          {identifyResult.employee.division || '—'} · Dept:{' '}
                          {identifyResult.employee.department || '—'}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setSelectedId(identifyResult.employee.hrmsEmployeeId);
                          handleSwitchMode('validate');
                        }}
                      >
                        Select
                      </button>
                    </div>
                  ) : (
                    <span>
                      No matching registered HRMS employee found (best score:{' '}
                      {Math.round((identifyResult.similarity || 0) * 100)}%).
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : !selectedEmployee ? (
            <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              <p style={{ fontWeight: 600, marginBottom: '0.35rem' }}>No Employee Selected</p>
              <p style={{ fontSize: '0.9rem', margin: 0 }}>
                Select an employee from the list on the left to view their Employee Number, Division, and
                Department, capture their photo, and validate FRS.
              </p>
            </div>
          ) : (
            <div>
              {/* Selected Employee Details */}
              <div className="hrms-emp-summary-box">
                <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'center' }}>
                  {selectedEmployee.photoUrl ? (
                    <img
                      src={resolvePhotoUrl(selectedEmployee.photoUrl)}
                      alt={selectedEmployee.displayName}
                      style={{
                        width: 60,
                        height: 60,
                        borderRadius: '8px',
                        objectFit: 'cover',
                        border: '1px solid var(--border-subtle)',
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 60,
                        height: 60,
                        borderRadius: '8px',
                        background: 'var(--bg-subtle, rgba(148,163,184,0.15))',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.75rem',
                        color: 'var(--text-muted)',
                      }}
                    >
                      No Photo
                    </div>
                  )}
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                      {selectedEmployee.displayName}
                    </div>
                    <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      <strong>Emp No:</strong> {selectedEmployee.employeeId || '—'}
                    </div>
                    <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                      <strong>Division:</strong> {selectedEmployee.division || '—'} ·{' '}
                      <strong>Department:</strong> {selectedEmployee.department || '—'}
                    </div>
                  </div>
                </div>
                <span
                  className={`badge ${selectedEmployee.isRegistered ? 'badge-success' : 'badge-neutral'}`}
                >
                  {selectedEmployee.isRegistered ? 'FRS Registered' : 'Not Registered'}
                </span>
              </div>

              {/* Mode Tabs: Register Photo vs Validate FRS */}
              <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
                {canWrite && (
                  <button
                    type="button"
                    className={`btn btn-sm ${rightMode === 'register' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => handleSwitchMode('register')}
                  >
                    {selectedEmployee.isRegistered ? 'Update Photo (FRS)' : 'Capture Photo (FRS)'}
                  </button>
                )}
                {selectedEmployee.isRegistered && (
                  <button
                    type="button"
                    className={`btn btn-sm ${rightMode === 'validate' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => handleSwitchMode('validate')}
                  >
                    Validate Face Recognition
                  </button>
                )}
                {canWrite && selectedEmployee.isRegistered && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    style={{ marginLeft: 'auto' }}
                    onClick={handleDeleteRegistration}
                  >
                    Remove FRS
                  </button>
                )}
              </div>

              {rightMode === 'register' ? (
                <WriteAccess modules={['hrms_employee_register', 'hrms_employee_tagging']}>
                  <div>
                    <CameraCapture
                      key={`reg-${selectedEmployee._id}-${cameraKey}`}
                      label="Capture Employee Photo"
                      processing={saving}
                      processingLabel="Extracting FRS..."
                      onCapture={(blob) => {
                        setCapturedBlob(blob);
                        setDuplicateWarning(null);
                      }}
                    />

                    <div style={{ marginTop: '0.75rem' }}>
                      <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.35rem' }}>
                        Or upload photo file
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            setCapturedBlob(file);
                            setDuplicateWarning(null);
                          }
                        }}
                      />
                    </div>

                    {duplicateWarning && (
                      <div className="alert alert-error" style={{ marginTop: '0.9rem' }}>
                        <p style={{ margin: '0 0 0.5rem', fontWeight: 700 }}>
                          Duplicate Face Detected
                        </p>
                        {duplicateWarning.map((d, idx) => (
                          <div key={idx} style={{ fontSize: '0.88rem', marginBottom: '0.35rem' }}>
                            Matches <strong>{d.displayName}</strong>
                            {d.employeeId ? ` (${d.employeeId})` : ''}
                            {d.department ? ` · ${d.department}` : ''} — Score:{' '}
                            {Math.round((d.matchScore || 0) * 100)}%
                          </div>
                        ))}
                        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem' }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={saving}
                            onClick={() => handleSaveRegistration(true)}
                          >
                            Save Anyway
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setDuplicateWarning(null);
                              setCapturedBlob(null);
                              setCameraKey((k) => k + 1);
                            }}
                          >
                            Retake
                          </button>
                        </div>
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!capturedBlob || saving}
                        onClick={() => handleSaveRegistration(false)}
                      >
                        {saving ? 'Saving & Indexing FRS...' : 'Save Photo & Register FRS'}
                      </button>
                    </div>
                  </div>
                </WriteAccess>
              ) : (
                <div>
                  <p className="section-desc" style={{ marginBottom: '0.75rem' }}>
                    Capture a live photo to verify face recognition against{' '}
                    <strong>{selectedEmployee.displayName}</strong> ({selectedEmployee.employeeId || '—'}).
                  </p>

                  <CameraCapture
                    key={`val-${selectedEmployee._id}-${cameraKey}`}
                    label="Capture & Validate Face"
                    processing={validating}
                    processingLabel="Validating FRS..."
                    onCapture={(blob) => {
                      setCapturedBlob(blob);
                      handleValidateFace(blob);
                    }}
                  />

                  {validationResult && (
                    <div
                      className={`alert ${validationResult.matched ? 'alert-success' : 'alert-error'}`}
                      style={{ marginTop: '1rem' }}
                    >
                      <strong>
                        {validationResult.matched ? 'Face Verified (Matched)' : 'Face Not Matched'}
                      </strong>{' '}
                      — Confidence: {Math.round((validationResult.similarity || 0) * 100)}% (Threshold:{' '}
                      {Math.round((validationResult.threshold || 0.42) * 100)}%)
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}
