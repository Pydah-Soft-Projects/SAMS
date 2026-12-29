'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import PageShell from '@/components/PageShell';
import CameraCapture from '@/components/CameraCapture';
import SubDepartmentQrScanner from '@/components/SubDepartmentQrScanner';
import { api } from '@/lib/api/client';
import { useAuth } from '@/components/AuthProvider';
import { resolvePhotoUrl } from '@/lib/photoUrl';
import { SectionCard, StatusBadge, LoadingState, EmptyState, ResponsiveModal } from '@/components/ui';

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function formatTimeIst(iso, { timeOnly = false } = {}) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat(
      'en-IN',
      timeOnly
        ? { timeZone: 'Asia/Kolkata', timeStyle: 'short' }
        : { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }
    ).format(new Date(iso));
  } catch {
    return String(iso);
  }
}

function getInitials(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');
}

export default function HrmsMarkAttendancePage() {
  const { user } = useAuth();
  const [context, setContext] = useState(null);
  const [selectedTagId, setSelectedTagId] = useState('');
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Mobile collapsible shift details & popups
  const [shiftExpanded, setShiftExpanded] = useState(false);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [successModal, setSuccessModal] = useState(null);

  // GPS state
  const [gps, setGps] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');

  // QR & Photo & submit state
  const [qrVerifiedData, setQrVerifiedData] = useState(null);
  const [qrRawPayload, setQrRawPayload] = useState('');
  const [photoBlob, setPhotoBlob] = useState(null);
  const [frsValidating, setFrsValidating] = useState(false);
  const [frsResult, setFrsResult] = useState(null);
  const [action, setAction] = useState('check_in');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadContext = useCallback(async (tagId = '') => {
    setLoading(true);
    setError('');
    try {
      const [ctx, hist] = await Promise.all([
        api.hrms.markAttendance.context(tagId ? { tagId } : {}),
        api.hrms.markAttendance.history(tagId ? { tagId } : {}),
      ]);
      setContext(ctx);
      setHistory(Array.isArray(hist) ? hist : []);

      const latestToday = ctx?.todayLogs?.[0];
      setAction(latestToday?.action === 'check_in' ? 'check_out' : 'check_in');
    } catch (err) {
      setError(err.message || 'Failed to load attendance context');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Geolocation is not supported by this browser.');
      return;
    }
    setGpsLoading(true);
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
        setGpsLoading(false);
      },
      (err) => {
        setGpsError(
          err?.code === 1
            ? 'Location permission denied. Please allow GPS access to mark attendance.'
            : err?.message || 'Unable to determine your GPS location.'
        );
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }, []);

  useEffect(() => {
    loadContext(selectedTagId);
  }, [loadContext, selectedTagId]);

  useEffect(() => {
    fetchLocation();
  }, [fetchLocation]);

  const employeeTag = context?.employeeTag || null;
  const geoTarget = context?.geoTarget || null;
  const employeeGroup = context?.employeeGroup || null;
  const biometricPunches = useMemo(
    () => (Array.isArray(context?.biometricPunches) ? context.biometricPunches : []),
    [context]
  );
  const autoCalculatedShift = context?.autoCalculatedShift || null;
  const todayLogs = useMemo(
    () => (Array.isArray(context?.todayLogs) ? context.todayLogs : []),
    [context]
  );
  const initialAutoOutLog = useMemo(
    () => todayLogs.find((l) => l.autoOut) || null,
    [todayLogs]
  );

  const filteredEmployees = useMemo(() => {
    const list = Array.isArray(context?.taggedEmployees) ? context.taggedEmployees : [];
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((emp) => {
      const hay = [
        emp.displayName,
        emp.employeeId,
        emp.hrmsEmployeeId,
        emp.departmentId?.name,
        emp.employeeGroupName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [context?.taggedEmployees, employeeSearch]);

  const distanceMeters = useMemo(() => {
    if (!gps || !geoTarget) return null;
    return haversineMeters(
      gps.latitude,
      gps.longitude,
      geoTarget.latitude,
      geoTarget.longitude
    );
  }, [gps, geoTarget]);

  const isWithinGeoFence =
    distanceMeters !== null && geoTarget ? distanceMeters <= geoTarget.radius : false;

  const handlePhotoCapture = useCallback(
    async (blob) => {
      setPhotoBlob(blob);
      setFrsResult(null);
      if (!blob || !employeeTag?.hrmsEmployeeId) return;

      if (!context?.frsRegistration?.registered) {
        setFrsResult({
          status: 'unregistered',
          message: 'No HRMS FRS photo registered for this employee yet.',
        });
        return;
      }

      setFrsValidating(true);
      try {
        const res = await api.hrms.employeeRegister.validateFace(employeeTag.hrmsEmployeeId, blob);
        setFrsResult({
          status: res.matched ? 'matched' : 'mismatch',
          similarity: res.similarity,
          threshold: res.threshold,
          message: res.matched
            ? `HRMS FRS Matched (${Math.round((res.similarity || 0) * 100)}%)`
            : `HRMS FRS Not Matched (${Math.round((res.similarity || 0) * 100)}% — Threshold ${Math.round((res.threshold || 0.42) * 100)}%)`,
        });
      } catch (err) {
        setFrsResult({
          status: 'error',
          message: err.message || 'Failed to validate face against HRMS FRS.',
        });
      } finally {
        setFrsValidating(false);
      }
    },
    [employeeTag?.hrmsEmployeeId, context?.frsRegistration?.registered]
  );

  const requiresQrStep = action === 'check_in';
  const qrReady =
    !requiresQrStep ||
    Boolean(qrVerifiedData?.subDepartmentId || qrVerifiedData?.departmentId);

  const canSubmit = Boolean(
    !submitting &&
      !frsValidating &&
      frsResult?.status !== 'mismatch' &&
      qrReady &&
      photoBlob &&
      gps &&
      geoTarget &&
      isWithinGeoFence
  );

  const workflowStatus = useMemo(() => {
    if (!employeeTag) return { label: 'Select Employee', tone: 'neutral' };
    if (!geoTarget || gpsError) return { label: 'Geo-Fence Issue', tone: 'danger' };
    if (gpsLoading || !gps) return { label: 'Checking GPS…', tone: 'warning' };
    if (!isWithinGeoFence) return { label: 'Outside Geo-Fence', tone: 'danger' };
    if (!qrReady) return { label: 'Awaiting QR Scan', tone: 'warning' };
    if (!photoBlob) return { label: 'Awaiting Live Photo', tone: 'warning' };
    if (frsValidating) return { label: 'Validating Face…', tone: 'warning' };
    if (frsResult?.status === 'mismatch') return { label: 'Face Mismatch', tone: 'danger' };
    return { label: 'Ready to Mark', tone: 'success' };
  }, [
    employeeTag,
    geoTarget,
    gpsError,
    gpsLoading,
    gps,
    isWithinGeoFence,
    qrReady,
    photoBlob,
    frsValidating,
    frsResult?.status,
  ]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!employeeTag) {
      setError('Please select a tagged HRMS employee.');
      return;
    }
    if (requiresQrStep && !qrReady) {
      setError('Please scan your assigned Department / Sub-Department QR code first.');
      return;
    }
    if (!geoTarget) {
      setError('No geo-location is tagged to this department or sub-department.');
      return;
    }
    if (!gps) {
      setError('GPS location is required. Please enable location access and retry.');
      return;
    }
    if (!isWithinGeoFence) {
      setError(
        `You are outside the "${geoTarget.name}" geo-fence (${distanceMeters}m away; allowed ${geoTarget.radius}m).`
      );
      return;
    }
    if (!photoBlob) {
      setError('A live photo is mandatory to mark attendance.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('photo', photoBlob, `attendance-${Date.now()}.jpg`);
      formData.append('latitude', String(gps.latitude));
      formData.append('longitude', String(gps.longitude));
      if (gps.accuracy !== null && gps.accuracy !== undefined) {
        formData.append('accuracy', String(gps.accuracy));
      }
      formData.append('action', action);
      if (qrVerifiedData?.subDepartmentId) {
        formData.append('scannedSubDepartmentId', qrVerifiedData.subDepartmentId);
      }
      if (qrVerifiedData?.departmentId) {
        formData.append('scannedDepartmentId', qrVerifiedData.departmentId);
      }
      if (qrRawPayload) {
        formData.append('qrPayload', qrRawPayload);
      }
      formData.append('humanLivenessVerified', 'true');
      if (notes.trim()) formData.append('notes', notes.trim());
      if (!context?.isHrmsTaggedUser && employeeTag?._id) {
        formData.append('tagId', employeeTag._id);
      }

      const res = await api.hrms.markAttendance.submit(formData);
      const autoOutNote = res.autoOut
        ? ` Auto-Out scheduled for ${formatTimeIst(res.autoOutAt, { timeOnly: true })}.`
        : '';
      const msg = `${action === 'check_in' ? 'Check-In' : 'Check-Out'} marked successfully (${res.distanceMeters}m from ${res.targetName}).${autoOutNote}`;
      setSuccessMsg(msg);
      setSuccessModal({
        action,
        employeeName: employeeTag.displayName,
        employeeId: employeeTag.employeeId || employeeTag.hrmsEmployeeId,
        distanceMeters: res.distanceMeters,
        targetName: res.targetName,
        autoOut: res.autoOut,
        autoOutAt: res.autoOutAt,
        markedAt: new Date().toISOString(),
      });
      setPhotoBlob(null);
      setFrsResult(null);
      setQrVerifiedData(null);
      setQrRawPayload('');
      setNotes('');
      await loadContext(selectedTagId);
    } catch (err) {
      setError(err.message || 'Failed to mark attendance');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageShell
      eyebrow="HRMS Biometric & Geo Verification"
      title="Employee Attendance Verification"
      description="Verify department geo-fence, scan sub-department QR, complete live human face verification, and mark attendance."
      actions={
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <StatusBadge variant={workflowStatus.tone}>{workflowStatus.label}</StatusBadge>
          <Link href="/hrms/reports/attendance" className="btn-secondary btn-sm">
            Attendance Summary
          </Link>
        </div>
      }
    >
      <div className="att-page">
        {error && <div className="alert alert-error">{error}</div>}
        {successMsg && <div className="alert alert-success">{successMsg}</div>}

        {/* Full-Width Employee Selection Card */}
        {!loading && !context?.isHrmsTaggedUser && Array.isArray(context?.taggedEmployees) && (
          <div className="att-selector-card">
            <div className="att-selector-row">
              <div className="att-selector-field">
                <label htmlFor="mark-att-emp-search">Search Employee</label>
                <input
                  id="mark-att-emp-search"
                  type="text"
                  value={employeeSearch}
                  onChange={(e) => setEmployeeSearch(e.target.value)}
                  placeholder="Name, HRMS ID, dept, group…"
                />
              </div>

              <div className="att-selector-field">
                <label htmlFor="mark-att-emp-select">
                  Select HRMS Employee ({filteredEmployees.length})
                </label>
                <select
                  id="mark-att-emp-select"
                  value={selectedTagId}
                  onChange={(e) => {
                    setSelectedTagId(e.target.value);
                    setQrVerifiedData(null);
                    setQrRawPayload('');
                    setPhotoBlob(null);
                    setFrsResult(null);
                  }}
                >
                  <option value="">-- Choose an employee --</option>
                  {filteredEmployees.map((emp) => (
                    <option key={emp._id} value={emp._id}>
                      {emp.displayName} {emp.employeeId ? `(${emp.employeeId})` : ''} —{' '}
                      {emp.departmentId?.name || 'No Dept'}
                      {emp.employeeGroupName ? ` · Group: ${emp.employeeGroupName}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {selectedTagId && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => {
                    setSelectedTagId('');
                    setEmployeeSearch('');
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {loading ? (
          <LoadingState message="Loading attendance verification context…" />
        ) : !employeeTag ? (
          <EmptyState
            title={
              user?.isHrmsTaggedUser
                ? 'Employee Record Unavailable'
                : 'Select an HRMS Employee'
            }
            description={
              user?.isHrmsTaggedUser
                ? 'Your tagged employee record could not be loaded.'
                : 'Choose a tagged HRMS employee above to view shift, geo-fence, and start verification.'
            }
          />
        ) : (
          <div className="att-main-grid">
            {/* LEFT COLUMN (40%): Employee Info, Group & Shift, Geo-Location */}
            <div className="att-left-col">
              {/* 1. Employee Information Card */}
              <SectionCard
                title="Employee Information"
                actions={
                  <StatusBadge variant={context?.frsRegistration?.registered ? 'success' : 'warning'}>
                    {context?.frsRegistration?.registered ? 'FRS Registered' : 'FRS Not Registered'}
                  </StatusBadge>
                }
              >
                <div className="att-emp-header">
                  <div className="att-emp-avatar">
                    {context?.frsRegistration?.photoUrl ? (
                      <img
                        src={resolvePhotoUrl(context.frsRegistration.photoUrl)}
                        alt={employeeTag.displayName}
                      />
                    ) : (
                      <span>{getInitials(employeeTag.displayName)}</span>
                    )}
                  </div>
                  <div className="att-emp-identity">
                    <h3>{employeeTag.displayName}</h3>
                    <p>
                      HRMS ID: <strong>{employeeTag.employeeId || employeeTag.hrmsEmployeeId}</strong>
                    </p>
                  </div>
                </div>

                <div className="att-kv-grid">
                  <div className="att-kv-item">
                    <span className="att-kv-label">Department</span>
                    <span className="att-kv-value">{employeeTag.departmentId?.name || '—'}</span>
                  </div>
                  <div className="att-kv-item">
                    <span className="att-kv-label">Sub-Department</span>
                    <span className="att-kv-value">{employeeTag.subDepartmentId?.name || '—'}</span>
                  </div>
                  <div className="att-kv-item att-kv-item--full">
                    <span className="att-kv-label">Designation</span>
                    <span className="att-kv-value">{employeeTag.designationId?.name || '—'}</span>
                  </div>
                </div>
              </SectionCard>

              {/* 2. Employee Group & Shift Card (Collapsible on Mobile) */}
              <SectionCard
                title="Employee Group & Shift"
                actions={
                  <button
                    type="button"
                    className="att-collapse-btn"
                    onClick={() => setShiftExpanded((v) => !v)}
                    aria-expanded={shiftExpanded}
                  >
                    {shiftExpanded ? 'Hide Details' : 'Show Details'}
                  </button>
                }
              >
                <div className="att-kv-grid">
                  <div className="att-kv-item">
                    <span className="att-kv-label">Employee Group</span>
                    <div style={{ marginTop: '0.15rem' }}>
                      {employeeGroup?.name ? (
                        <StatusBadge variant="info">
                          {employeeGroup.name}
                          {employeeGroup.code ? ` (${employeeGroup.code})` : ''}
                        </StatusBadge>
                      ) : (
                        <StatusBadge variant="neutral">Not Assigned</StatusBadge>
                      )}
                    </div>
                  </div>

                  <div className="att-kv-item">
                    <span className="att-kv-label">Auto-Calculated Shift</span>
                    <span className="att-kv-value">
                      {autoCalculatedShift ? autoCalculatedShift.name : 'Default 8h Window'}
                    </span>
                  </div>
                </div>

                <div className={shiftExpanded ? '' : 'att-shift-body--collapsed'}>
                  {autoCalculatedShift ? (
                    <div className="att-kv-grid" style={{ marginTop: '0.75rem' }}>
                      <div className="att-kv-item">
                        <span className="att-kv-label">Shift Window</span>
                        <span className="att-kv-value">
                          {autoCalculatedShift.startTime || '—'} – {autoCalculatedShift.endTime || '—'}
                        </span>
                      </div>
                      <div className="att-kv-item">
                        <span className="att-kv-label">Calculated Hours</span>
                        <span className="att-kv-value">
                          {autoCalculatedShift.calculatedHours ?? autoCalculatedShift.durationHours} hrs
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="sams-form-field__hint" style={{ marginTop: '0.65rem' }}>
                      No shift schedule returned for today; default 8h Auto-Out window applies.
                    </p>
                  )}

                  <div className="att-shift-banner">
                    {initialAutoOutLog ? (
                      <>
                        <span>
                          <strong>Initial Scan Auto-Out:</strong>{' '}
                          {formatTimeIst(initialAutoOutLog.autoOutAt, { timeOnly: true })}
                        </span>
                        <StatusBadge
                          variant={initialAutoOutLog.autoOutStatus === 'completed' ? 'success' : 'warning'}
                        >
                          {initialAutoOutLog.autoOutStatus === 'completed'
                            ? 'Auto-Out Completed'
                            : 'Auto-Out Scheduled'}
                        </StatusBadge>
                      </>
                    ) : (
                      <span>
                        Initial scan marks <strong>Entry</strong>. Checkout is automated
                        {autoCalculatedShift?.autoOutAt
                          ? ` at ${formatTimeIst(autoCalculatedShift.autoOutAt, { timeOnly: true })}`
                          : ''}
                        .
                      </span>
                    )}
                  </div>
                </div>
              </SectionCard>

              {/* 3. Geo-Location Verification Card */}
              <SectionCard
                title="Geo-Location Verification"
                actions={
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={fetchLocation}
                    disabled={gpsLoading}
                  >
                    {gpsLoading ? 'Locating…' : 'Refresh GPS'}
                  </button>
                }
              >
                {!geoTarget ? (
                  <div className="alert alert-error">
                    No geo-location is tagged to{' '}
                    {employeeTag.subDepartmentId?.name || employeeTag.departmentId?.name || 'this department'}.
                    Ask an administrator to add a geo-tag in HRMS Departments / Sub-Departments.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    <div className="att-kv-grid">
                      <div className="att-kv-item">
                        <span className="att-kv-label">
                          Target ({geoTarget.source === 'sub_department' ? 'Sub-Dept' : 'Department'})
                        </span>
                        <span className="att-kv-value">
                          {geoTarget.name}
                          {geoTarget.address ? ` · ${geoTarget.address}` : ''}
                        </span>
                      </div>
                      <div className="att-kv-item">
                        <span className="att-kv-label">Allowed Radius</span>
                        <span className="att-kv-value">{geoTarget.radius} m</span>
                      </div>
                    </div>

                    {gpsError ? (
                      <div className="alert alert-error">{gpsError}</div>
                    ) : gps ? (
                      <div className="att-kv-grid">
                        <div className="att-kv-item">
                          <span className="att-kv-label">Current Coordinates</span>
                          <span className="att-kv-value" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>
                            {gps.latitude.toFixed(6)}, {gps.longitude.toFixed(6)}
                            {gps.accuracy ? ` (±${gps.accuracy}m)` : ''}
                          </span>
                        </div>
                        <div className="att-kv-item">
                          <span className="att-kv-label">Distance &amp; Status</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.15rem' }}>
                            <strong>{distanceMeters} m</strong>
                            <StatusBadge variant={isWithinGeoFence ? 'success' : 'danger'}>
                              {isWithinGeoFence ? 'Within Geo-Fence' : 'Outside Geo-Fence'}
                            </StatusBadge>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <StatusBadge variant="warning">Checking location…</StatusBadge>
                    )}
                  </div>
                )}
              </SectionCard>
            </div>

            {/* RIGHT COLUMN (60%): Attendance Verification Workspace + Biometric Punches */}
            <div className="att-right-col">
              {/* Mobile-only compact status & details bar (keeps screen scroll-free) */}
              <div className="att-mobile-status-bar">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '0.82rem', color: 'var(--text-primary)' }}>
                    {employeeTag.displayName}
                  </strong>
                  <StatusBadge variant={geoTarget && isWithinGeoFence ? 'success' : gpsLoading ? 'warning' : 'danger'}>
                    {gpsLoading
                      ? 'GPS…'
                      : isWithinGeoFence
                      ? `In Fence (${distanceMeters}m)`
                      : geoTarget
                      ? `Outside (${distanceMeters ?? '?'}m)`
                      : 'No Geo-Tag'}
                  </StatusBadge>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={fetchLocation}
                    disabled={gpsLoading}
                    style={{ padding: '0.28rem 0.55rem', fontSize: '0.72rem' }}
                  >
                    GPS
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-sm att-mobile-only-btn"
                    onClick={() => setDetailsModalOpen(true)}
                    style={{ padding: '0.28rem 0.55rem', fontSize: '0.72rem' }}
                  >
                    Details
                  </button>
                </div>
              </div>

              <form className="att-workspace" onSubmit={handleSubmit}>
                <div className="att-workspace__head">
                  <h2 className="att-workspace__title">Attendance Verification Workspace</h2>
                  <StatusBadge variant={workflowStatus.tone}>{workflowStatus.label}</StatusBadge>
                </div>

                {/* Progress Stepper */}
                <div className="att-stepper">
                  <div className={`att-step ${qrReady ? 'att-step--done' : 'att-step--active'}`}>
                    <span className="att-step__num">
                      <span>{qrReady ? '✓' : '1'}</span>
                    </span>
                    <span>
                      {employeeTag.subDepartmentId?._id ? 'Sub-Dept QR' : 'Department QR'}
                    </span>
                  </div>

                  <div
                    className={`att-step ${
                      photoBlob && frsResult?.status !== 'mismatch'
                        ? 'att-step--done'
                        : qrReady
                        ? 'att-step--active'
                        : ''
                    }`}
                  >
                    <span className="att-step__num">
                      <span>{photoBlob ? '✓' : '2'}</span>
                    </span>
                    <span>Live Human Photo</span>
                  </div>

                  <div className={`att-step ${canSubmit ? 'att-step--active' : ''}`}>
                    <span className="att-step__num">
                      <span>3</span>
                    </span>
                    <span>Attendance Action</span>
                  </div>
                </div>

                {/* Stages 1 & 2: Vertical on Desktop, Side-by-Side on Mobile */}
                <div className="att-stages-grid">
                  {/* Stage 1: Sub-Department QR Verification */}
                  <div className="att-stage">
                    <div className="att-stage__head">
                      <div>
                        <span className="att-stage__eyebrow">Stage 1</span>
                        <h3 className="att-stage__title">
                          {employeeTag.subDepartmentId?._id
                            ? 'Sub-Dept QR'
                            : 'Department QR'}
                        </h3>
                        <p className="att-stage__desc">
                          Scan the QR code for{' '}
                          <strong>
                            {employeeTag.subDepartmentId?.name ||
                              employeeTag.departmentId?.name ||
                              'your Department'}
                          </strong>
                          . Stage 2 opens automatically once verified.
                        </p>
                      </div>
                      <StatusBadge variant={qrReady ? 'success' : 'warning'}>
                        {qrReady ? 'Verified' : 'Pending'}
                      </StatusBadge>
                    </div>

                    <SubDepartmentQrScanner
                      expectedSubDepartmentId={employeeTag.subDepartmentId?._id || ''}
                      expectedSubDepartmentName={employeeTag.subDepartmentId?.name || ''}
                      expectedDepartmentId={employeeTag.departmentId?._id || ''}
                      expectedDepartmentName={employeeTag.departmentId?.name || ''}
                      allowedSubDepartments={context?.allowedSubDepartments || []}
                      allowedDepartments={context?.allowedDepartments || []}
                      verifiedData={qrVerifiedData}
                      autoStart={requiresQrStep && !qrVerifiedData}
                      onVerified={(parsed, raw) => {
                        setQrVerifiedData(parsed);
                        setQrRawPayload(raw);
                      }}
                      onReset={() => {
                        setQrVerifiedData(null);
                        setQrRawPayload('');
                        setPhotoBlob(null);
                        setFrsResult(null);
                      }}
                    />
                  </div>

                  {/* Stage 2: Live Human Photo Verification */}
                  <div className="att-stage">
                    <div className="att-stage__head">
                      <div>
                        <span className="att-stage__eyebrow">Stage 2</span>
                        <h3 className="att-stage__title">Live Human Photo</h3>
                        <p className="att-stage__desc">
                          {qrReady
                            ? 'Physical human face & liveness check is active (screens/photos are blocked).'
                            : 'Complete Stage 1 (QR scan) to activate the live camera.'}
                        </p>
                      </div>
                      <StatusBadge
                        variant={
                          frsResult?.status === 'matched'
                            ? 'success'
                            : frsResult?.status === 'mismatch'
                            ? 'danger'
                            : photoBlob
                            ? 'info'
                            : 'neutral'
                        }
                      >
                        {frsValidating
                          ? 'Validating…'
                          : frsResult?.status === 'matched'
                          ? 'Matched'
                          : frsResult?.status === 'mismatch'
                          ? 'Mismatch'
                          : photoBlob
                          ? 'Captured'
                          : 'Waiting'}
                      </StatusBadge>
                    </div>

                    {qrReady ? (
                      <div className="att-camera-box">
                        <CameraCapture
                          onCapture={handlePhotoCapture}
                          label="Capture Live Photo"
                          autoStart={true}
                          defaultFacingMode="user"
                          requireHumanLiveness={true}
                        />

                        {frsValidating && (
                          <div className="alert alert-info" style={{ marginTop: '0.5rem', fontSize: '0.78rem', padding: '0.45rem 0.65rem' }}>
                            Validating face against HRMS FRS…
                          </div>
                        )}

                        {!frsValidating && frsResult && (
                          <div
                            className={`alert ${
                              frsResult.status === 'matched'
                                ? 'alert-success'
                                : frsResult.status === 'unregistered'
                                ? 'alert-warning'
                                : 'alert-error'
                            }`}
                            style={{ marginTop: '0.5rem', fontSize: '0.78rem', padding: '0.45rem 0.65rem' }}
                          >
                            <strong>
                              {frsResult.status === 'matched'
                                ? 'FRS Matched: '
                                : frsResult.status === 'unregistered'
                                ? 'Unregistered: '
                                : 'Mismatch: '}
                            </strong>
                            {frsResult.message}
                          </div>
                        )}
                      </div>
                    ) : (
                      <EmptyState
                        title="Scan QR First"
                        description="Complete Stage 1 QR scan to open the camera."
                      />
                    )}
                  </div>
                </div>

                {/* Stage 3: Attendance Action */}
                <div className="att-stage att-stage--action">
                  <div className="att-stage__head">
                    <div>
                      <span className="att-stage__eyebrow">Stage 3</span>
                      <h3 className="att-stage__title">Attendance Action</h3>
                      <p className="att-stage__desc">
                        Confirm your punch action and submit once all verification checks pass.
                      </p>
                    </div>
                    <div className="att-checklist">
                      <StatusBadge variant={isWithinGeoFence ? 'success' : 'danger'}>
                        Geo-Fence
                      </StatusBadge>
                      <StatusBadge variant={qrReady ? 'success' : 'warning'}>QR</StatusBadge>
                      <StatusBadge variant={photoBlob ? 'success' : 'warning'}>Live Photo</StatusBadge>
                    </div>
                  </div>

                  <div className="att-action-grid">
                    <div className="sams-form-field">
                      <label className="sams-form-field__label" htmlFor="mark-att-action">
                        Attendance Action
                      </label>
                      <select
                        id="mark-att-action"
                        value={action}
                        onChange={(e) => setAction(e.target.value)}
                      >
                        <option value="check_in">Check In (Initial Scan — Auto-Out)</option>
                        <option value="check_out">Check Out</option>
                      </select>
                    </div>

                    <div className="sams-form-field">
                      <label className="sams-form-field__label" htmlFor="mark-att-notes">
                        Notes (Optional)
                      </label>
                      <input
                        id="mark-att-notes"
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Optional remark"
                      />
                    </div>
                  </div>

                  <div className="att-submit-bar">
                    <button
                      type="submit"
                      className="btn-primary att-submit-btn"
                      disabled={!canSubmit}
                    >
                      {submitting
                        ? 'Marking Attendance…'
                        : action === 'check_in'
                        ? 'Mark Check-In (Auto-Out)'
                        : 'Mark Check-Out'}
                    </button>
                  </div>
                </div>
              </form>

              {/* Biometric IN & OUTs (Today) */}
              <div className="att-biometric-desktop">
                <SectionCard
                  title="Biometric IN & OUTs (Today)"
                actions={
                  <div style={{ display: 'flex', gap: '0.75rem', fontSize: '0.82rem', flexWrap: 'wrap' }}>
                    <span>
                      <span className="sams-form-field__hint">First IN: </span>
                      <strong>{formatTimeIst(context?.firstIn, { timeOnly: true })}</strong>
                    </span>
                    <span>
                      <span className="sams-form-field__hint">Last OUT: </span>
                      <strong>{formatTimeIst(context?.lastOut, { timeOnly: true })}</strong>
                    </span>
                  </div>
                }
                flush={biometricPunches.length > 0}
              >
                {biometricPunches.length === 0 ? (
                  context?.biometricNotice ? (
                    <p className="sams-form-field__hint" style={{ color: 'var(--color-warning-hover)', margin: 0 }}>
                      {context.biometricNotice}
                    </p>
                  ) : (
                    <p className="sams-form-field__hint" style={{ margin: 0 }}>
                      No biometric punches recorded in HRMS for today yet.
                    </p>
                  )
                ) : (
                  <div className="sams-table-wrap" style={{ border: 'none', borderRadius: 0, boxShadow: 'none' }}>
                    <table className="sams-table">
                      <thead>
                        <tr>
                          <th>Direction</th>
                          <th>Time (IST)</th>
                          <th>Device / Source</th>
                        </tr>
                      </thead>
                      <tbody>
                        {biometricPunches.map((punch, idx) => (
                          <tr key={punch._id || idx}>
                            <td>
                              <StatusBadge variant={String(punch.type).includes('IN') ? 'success' : 'warning'}>
                                {punch.type}
                              </StatusBadge>
                            </td>
                            <td>{formatTimeIst(punch.timestamp, { timeOnly: true })}</td>
                            <td>{punch.deviceName || punch.subType || 'Biometric'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </SectionCard>
              </div>
            </div>
          </div>
        )}

        {/* Recent Attendance Marks */}
        {history.length > 0 && (
          <div className="att-history-desktop">
          <SectionCard title="Recent Attendance Marks" subtitle={`${history.length} recent record(s)`} flush>
            <div className="sams-table-wrap" style={{ border: 'none', borderRadius: 0, boxShadow: 'none' }}>
              <table className="sams-table">
                <thead>
                  <tr>
                    <th>Photo</th>
                    <th>Action</th>
                    <th>Time (IST)</th>
                    <th>Employee Group &amp; Shift</th>
                    <th>Auto-Out</th>
                    <th>Geo-Fence</th>
                    <th>Distance</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((item) => (
                    <tr key={item._id}>
                      <td>
                        {item.photoPath ? (
                          <img
                            src={resolvePhotoUrl(item.photoPath)}
                            alt={item.displayName}
                            style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 8 }}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <StatusBadge variant={item.action === 'check_in' ? 'success' : 'info'}>
                          {item.action === 'check_in' ? 'Check In' : 'Check Out'}
                        </StatusBadge>
                      </td>
                      <td>{formatTimeIst(item.markedAt)}</td>
                      <td>
                        <div>{item.employeeGroupName || '—'}</div>
                        {item.shift?.name && (
                          <div className="sams-form-field__hint">
                            {item.shift.name}
                            {item.shift.startTime ? ` (${item.shift.startTime}–${item.shift.endTime})` : ''}
                          </div>
                        )}
                      </td>
                      <td>
                        {item.autoOut ? (
                          <StatusBadge variant={item.autoOutStatus === 'completed' ? 'success' : 'warning'}>
                            {item.autoOutStatus === 'completed' ? 'Completed' : 'Scheduled'}{' '}
                            {item.autoOutAt ? `· ${formatTimeIst(item.autoOutAt, { timeOnly: true })}` : ''}
                          </StatusBadge>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>{item.geo?.targetName || '—'}</td>
                      <td>{item.geo?.distanceMeters != null ? `${item.geo.distanceMeters} m` : '—'}</td>
                      <td>{item.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
          </div>
        )}

        {/* Success Confirmation Popup Modal (with OK button) */}
        <ResponsiveModal
          open={Boolean(successModal)}
          onClose={() => setSuccessModal(null)}
          title={
            successModal?.action === 'check_in'
              ? 'Check-In Marked Successfully'
              : 'Check-Out Marked Successfully'
          }
          footer={
            <button
              type="button"
              className="btn-primary"
              style={{ minWidth: '110px' }}
              onClick={() => setSuccessModal(null)}
            >
              OK
            </button>
          }
        >
          {successModal && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <StatusBadge variant="success">Verified &amp; Recorded</StatusBadge>
                <span className="sams-form-field__hint">{formatTimeIst(successModal.markedAt)}</span>
              </div>
              <div className="att-kv-grid">
                <div className="att-kv-item">
                  <span className="att-kv-label">Employee</span>
                  <span className="att-kv-value">{successModal.employeeName}</span>
                </div>
                <div className="att-kv-item">
                  <span className="att-kv-label">HRMS ID</span>
                  <span className="att-kv-value">{successModal.employeeId}</span>
                </div>
                <div className="att-kv-item">
                  <span className="att-kv-label">Geo-Fence Target</span>
                  <span className="att-kv-value">{successModal.targetName}</span>
                </div>
                <div className="att-kv-item">
                  <span className="att-kv-label">Distance</span>
                  <span className="att-kv-value">{successModal.distanceMeters} m</span>
                </div>
                {successModal.autoOut && (
                  <div className="att-kv-item att-kv-item--full">
                    <span className="att-kv-label">Auto-Out Scheduled</span>
                    <span className="att-kv-value">
                      {formatTimeIst(successModal.autoOutAt, { timeOnly: true })}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </ResponsiveModal>

        {/* Mobile Employee, Shift & Geo Details Popup Modal */}
        <ResponsiveModal
          open={detailsModalOpen}
          onClose={() => setDetailsModalOpen(false)}
          title="Employee & Attendance Details"
          footer={
            <button
              type="button"
              className="btn-primary"
              style={{ minWidth: '100px' }}
              onClick={() => setDetailsModalOpen(false)}
            >
              OK
            </button>
          }
        >
          {employeeTag && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="att-kv-grid">
                <div className="att-kv-item">
                  <span className="att-kv-label">Employee</span>
                  <span className="att-kv-value">{employeeTag.displayName}</span>
                </div>
                <div className="att-kv-item">
                  <span className="att-kv-label">HRMS ID</span>
                  <span className="att-kv-value">{employeeTag.employeeId || employeeTag.hrmsEmployeeId}</span>
                </div>
                <div className="att-kv-item">
                  <span className="att-kv-label">Department</span>
                  <span className="att-kv-value">{employeeTag.departmentId?.name || '—'}</span>
                </div>
                <div className="att-kv-item">
                  <span className="att-kv-label">Sub-Department</span>
                  <span className="att-kv-value">{employeeTag.subDepartmentId?.name || '—'}</span>
                </div>
                <div className="att-kv-item">
                  <span className="att-kv-label">Employee Group</span>
                  <span className="att-kv-value">{employeeGroup?.name || 'Not Assigned'}</span>
                </div>
                <div className="att-kv-item">
                  <span className="att-kv-label">Shift</span>
                  <span className="att-kv-value">
                    {autoCalculatedShift ? autoCalculatedShift.name : 'Default 8h Window'}
                  </span>
                </div>
                {geoTarget && (
                  <>
                    <div className="att-kv-item">
                      <span className="att-kv-label">Geo Target</span>
                      <span className="att-kv-value">{geoTarget.name} ({geoTarget.radius}m)</span>
                    </div>
                    <div className="att-kv-item">
                      <span className="att-kv-label">Distance</span>
                      <span className="att-kv-value">
                        {distanceMeters != null ? `${distanceMeters} m` : 'Checking…'}
                      </span>
                    </div>
                  </>
                )}
              </div>
              {biometricPunches.length > 0 && (
                <div>
                  <div className="att-kv-label" style={{ marginBottom: '0.4rem' }}>
                    Today Biometric Punches ({biometricPunches.length})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                    {biometricPunches.map((p, idx) => (
                      <StatusBadge key={p._id || idx} variant={String(p.type).includes('IN') ? 'success' : 'warning'}>
                        {p.type} · {formatTimeIst(p.timestamp, { timeOnly: true })}
                      </StatusBadge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </ResponsiveModal>
      </div>
    </PageShell>
  );
}
