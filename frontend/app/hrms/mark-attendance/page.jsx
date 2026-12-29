'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import PageShell from '@/components/PageShell';
import CameraCapture from '@/components/CameraCapture';
import SubDepartmentQrScanner from '@/components/SubDepartmentQrScanner';
import { api } from '@/lib/api/client';
import { useAuth } from '@/components/AuthProvider';
import { resolvePhotoUrl } from '@/lib/photoUrl';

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

export default function HrmsMarkAttendancePage() {
  const { user } = useAuth();
  const [context, setContext] = useState(null);
  const [selectedTagId, setSelectedTagId] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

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
      setSuccessMsg(
        `${action === 'check_in' ? 'Check-In' : 'Check-Out'} marked successfully (${res.distanceMeters}m from ${res.targetName}).${autoOutNote}`
      );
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
      title="Mark Attendance"
      description="View your employee group, biometric IN/OUT punches, auto-calculated shift, and mark geo-verified photo attendance."
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: 1160 }}>
        {error && <div className="alert alert-error">{error}</div>}
        {successMsg && <div className="alert alert-success">{successMsg}</div>}

        {!loading && !context?.isHrmsTaggedUser && Array.isArray(context?.taggedEmployees) && (
          <div className="card">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label htmlFor="mark-att-emp-select">Select Tagged HRMS Employee</label>
              <select
                id="mark-att-emp-select"
                value={selectedTagId}
                onChange={(e) => setSelectedTagId(e.target.value)}
              >
                <option value="">-- Choose an employee --</option>
                {context.taggedEmployees.map((emp) => (
                  <option key={emp._id} value={emp._id}>
                    {emp.displayName} {emp.employeeId ? `(${emp.employeeId})` : ''} —{' '}
                    {emp.departmentId?.name || 'No Dept'}
                    {emp.employeeGroupName ? ` · Group: ${emp.employeeGroupName}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {loading ? (
          <div className="card">
            <p className="text-muted">Loading attendance details...</p>
          </div>
        ) : !employeeTag ? (
          <div className="empty-state">
            <p>
              {user?.isHrmsTaggedUser
                ? 'Your tagged employee record could not be loaded.'
                : 'Select a tagged HRMS employee above to view biometrics and mark attendance.'}
            </p>
          </div>
        ) : (
          <>
            <div className="grid-2" style={{ alignItems: 'start' }}>
              {/* Left column: Employee, Employee Group & Shift, Geo-location */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                <div className="card">
                  <h3>Employee &amp; Department</h3>
                  <div style={{ display: 'grid', gap: '0.55rem', marginTop: '0.75rem', fontSize: '0.88rem' }}>
                    <div>
                      <span className="text-muted">Name: </span>
                      <strong>{employeeTag.displayName}</strong>
                    </div>
                    <div>
                      <span className="text-muted">HRMS ID: </span>
                      <strong>{employeeTag.employeeId || employeeTag.hrmsEmployeeId}</strong>
                    </div>
                    <div>
                      <span className="text-muted">Department: </span>
                      <strong>{employeeTag.departmentId?.name || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-muted">Sub-Department: </span>
                      <strong>{employeeTag.subDepartmentId?.name || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-muted">Designation: </span>
                      <strong>{employeeTag.designationId?.name || '—'}</strong>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                      <span className="text-muted">HRMS FRS: </span>
                      {context?.frsRegistration?.registered ? (
                        <span className="badge badge-success">FRS Registered</span>
                      ) : (
                        <span className="badge badge-warning">FRS Not Registered</span>
                      )}
                      {context?.frsRegistration?.photoUrl && (
                        <img
                          src={resolvePhotoUrl(context.frsRegistration.photoUrl)}
                          alt={employeeTag.displayName}
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: '50%',
                            objectFit: 'cover',
                            border: '1px solid var(--border-subtle)',
                          }}
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* Separate Employee Group & Auto-Calculated Shift Card */}
                <div className="card">
                  <h3>Employee Group &amp; Auto-Calculated Shift</h3>
                  <div style={{ display: 'grid', gap: '0.6rem', marginTop: '0.75rem', fontSize: '0.88rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span className="text-muted">Employee Group: </span>
                      {employeeGroup?.name ? (
                        <span className="badge badge-info">
                          {employeeGroup.name}
                          {employeeGroup.code ? ` (${employeeGroup.code})` : ''}
                        </span>
                      ) : (
                        <span className="badge badge-secondary">Not Assigned</span>
                      )}
                    </div>

                    {autoCalculatedShift ? (
                      <>
                        <div>
                          <span className="text-muted">Auto-Calculated Shift: </span>
                          <strong>{autoCalculatedShift.name}</strong>
                          {(autoCalculatedShift.startTime || autoCalculatedShift.endTime) && (
                            <span className="text-muted">
                              {' '}
                              ({autoCalculatedShift.startTime || '—'} – {autoCalculatedShift.endTime || '—'})
                            </span>
                          )}
                        </div>
                        <div>
                          <span className="text-muted">Calculated Hours: </span>
                          <strong>{autoCalculatedShift.calculatedHours ?? autoCalculatedShift.durationHours} hrs</strong>
                        </div>
                      </>
                    ) : (
                      <p className="field-hint" style={{ margin: 0 }}>
                        No shift schedule returned for today; default 8h Auto-Out window applies.
                      </p>
                    )}

                    {/* Initial Login Auto-Out Status */}
                    <div
                      style={{
                        marginTop: '0.35rem',
                        padding: '0.6rem 0.75rem',
                        borderRadius: 8,
                        background: 'var(--surface-secondary)',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      {initialAutoOutLog ? (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span>
                            <strong>Initial Scan Auto-Out:</strong>{' '}
                            {formatTimeIst(initialAutoOutLog.autoOutAt, { timeOnly: true })}
                          </span>
                          <span
                            className={`badge ${
                              initialAutoOutLog.autoOutStatus === 'completed'
                                ? 'badge-success'
                                : 'badge-warning'
                            }`}
                          >
                            {initialAutoOutLog.autoOutStatus === 'completed'
                              ? 'Auto-Out Completed'
                              : 'Auto-Out Scheduled'}
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted">
                          Initial scan is marked as <strong>Entry</strong>. Based on the Employee Group, shift &amp; hours are calculated and <strong>Checkout is automated</strong>
                          {autoCalculatedShift?.autoOutAt
                            ? ` at ${formatTimeIst(autoCalculatedShift.autoOutAt, { timeOnly: true })}`
                            : ''}
                          .
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Department Geo-Location Check */}
                <div className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                    <h3 style={{ margin: 0 }}>Department Geo-Location Check</h3>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={fetchLocation}
                      disabled={gpsLoading}
                    >
                      {gpsLoading ? 'Locating...' : 'Refresh GPS'}
                    </button>
                  </div>

                  {!geoTarget ? (
                    <div className="alert alert-error" style={{ marginTop: '0.85rem' }}>
                      No geo-location is tagged to {employeeTag.subDepartmentId?.name || employeeTag.departmentId?.name || 'this department'}. Ask an administrator to add a geo-tag in HRMS Departments / Sub-Departments.
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gap: '0.65rem', marginTop: '0.85rem', fontSize: '0.88rem' }}>
                      <div>
                        <span className="text-muted">Target ({geoTarget.source === 'sub_department' ? 'Sub-Dept' : 'Department'}): </span>
                        <strong>{geoTarget.name}</strong>
                        {geoTarget.address ? ` · ${geoTarget.address}` : ''}
                      </div>
                      <div>
                        <span className="text-muted">Allowed Radius: </span>
                        <strong>{geoTarget.radius} m</strong>
                      </div>

                      {gpsError ? (
                        <div className="alert alert-error">{gpsError}</div>
                      ) : gps ? (
                        <>
                          <div>
                            <span className="text-muted">Your Coordinates: </span>
                            <span className="font-mono">
                              {gps.latitude.toFixed(6)}, {gps.longitude.toFixed(6)}
                            </span>
                            {gps.accuracy ? ` (±${gps.accuracy}m)` : ''}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <span className="text-muted">Distance: </span>
                            <strong>{distanceMeters} m</strong>
                            <span className={`badge ${isWithinGeoFence ? 'badge-success' : 'badge-danger'}`}>
                              {isWithinGeoFence ? 'Within Geo-Fence' : 'Outside Geo-Fence'}
                            </span>
                          </div>
                        </>
                      ) : (
                        <p className="field-hint">Fetching your current GPS position...</p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Right column: Mandatory Camera Photo + Biometric IN/OUTs */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                <form className="card" onSubmit={handleSubmit}>
                  <div className="stage-indicator" style={{ marginBottom: '1rem' }}>
                    <div className={`stage ${qrReady ? 'done' : 'active'}`}>
                      1. {employeeTag.subDepartmentId?._id ? 'Sub-Department QR' : 'Department QR'}
                    </div>
                    <div className={`stage ${photoBlob ? 'done' : qrReady ? 'active' : ''}`}>
                      2. Live Human Photo
                    </div>
                  </div>

                  <h3>
                    Step 1:{' '}
                    {employeeTag.subDepartmentId?._id ? 'Sub-Department QR Scan' : 'Department QR Scan'}
                  </h3>
                  <p className="field-hint" style={{ marginBottom: '0.75rem' }}>
                    Scan the QR code of{' '}
                    <strong>
                      {employeeTag.subDepartmentId?.name ||
                        employeeTag.departmentId?.name ||
                        'your Department'}
                    </strong>
                    . Step 2 opens automatically once verified.
                  </p>

                  <SubDepartmentQrScanner
                    expectedSubDepartmentId={employeeTag.subDepartmentId?._id || ''}
                    expectedSubDepartmentName={employeeTag.subDepartmentId?.name || ''}
                    expectedDepartmentId={employeeTag.departmentId?._id || ''}
                    expectedDepartmentName={employeeTag.departmentId?.name || ''}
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

                  <hr className="divider" />

                  <h3>Step 2: Live Human Photo Verification (Mandatory)</h3>
                  <p className="field-hint" style={{ marginBottom: '0.85rem' }}>
                    {qrReady
                      ? 'Physical human face & liveness check is active (screens/photos are blocked).'
                      : 'Complete Step 1 (Sub-Department QR scan) to auto-open the camera.'}
                  </p>

                  {qrReady ? (
                    <>
                      <CameraCapture
                        onCapture={handlePhotoCapture}
                        label="Capture Live Photo"
                        autoStart={true}
                        defaultFacingMode="user"
                        requireHumanLiveness={true}
                      />

                      {frsValidating && (
                        <div className="alert alert-info" style={{ marginTop: '0.75rem' }}>
                          Validating face against HRMS FRS...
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
                          style={{ marginTop: '0.75rem' }}
                        >
                          <strong>
                            {frsResult.status === 'matched'
                              ? 'FRS Verification Success: '
                              : frsResult.status === 'unregistered'
                                ? 'FRS Not Registered: '
                                : 'FRS Verification Failed: '}
                          </strong>
                          {frsResult.message}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="empty-state" style={{ padding: '1.5rem' }}>
                      <p style={{ margin: 0 }}>Waiting for Step 1 (Sub-Department QR scan)...</p>
                    </div>
                  )}

                  <div className="form-group" style={{ marginTop: '1rem' }}>
                    <label htmlFor="mark-att-action">Attendance Action</label>
                    <select
                      id="mark-att-action"
                      value={action}
                      onChange={(e) => setAction(e.target.value)}
                    >
                      <option value="check_in">Check In (Initial Scan — Auto-Out)</option>
                      <option value="check_out">Check Out</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label htmlFor="mark-att-notes">Notes (Optional)</label>
                    <input
                      id="mark-att-notes"
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Optional remark"
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn-primary btn-block"
                    disabled={
                      submitting ||
                      frsValidating ||
                      frsResult?.status === 'mismatch' ||
                      !qrReady ||
                      !photoBlob ||
                      !gps ||
                      !geoTarget ||
                      !isWithinGeoFence
                    }
                  >
                    {submitting
                      ? 'Marking Attendance...'
                      : action === 'check_in'
                        ? 'Mark Check-In (Auto-Out)'
                        : 'Mark Check-Out'}
                  </button>
                </form>

                {/* Biometric IN & OUTs (Today) */}
                <div className="card">
                  <h3>Biometric IN &amp; OUTs (Today)</h3>
                  <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginTop: '0.6rem', fontSize: '0.85rem' }}>
                    <div>
                      <span className="text-muted">First IN: </span>
                      <strong>{formatTimeIst(context?.firstIn, { timeOnly: true })}</strong>
                    </div>
                    <div>
                      <span className="text-muted">Last OUT: </span>
                      <strong>{formatTimeIst(context?.lastOut, { timeOnly: true })}</strong>
                    </div>
                  </div>
                  {biometricPunches.length === 0 ? (
                    <div style={{ marginTop: '0.65rem' }}>
                      {context?.biometricNotice ? (
                        <div className="field-hint" style={{ color: 'var(--color-warning-hover, #d97706)' }}>
                          {context.biometricNotice}
                        </div>
                      ) : (
                        <p className="field-hint">
                          No biometric punches recorded in HRMS for today yet.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="table-scroll" style={{ marginTop: '0.75rem' }}>
                      <table className="reg-table">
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
                                <span
                                  className={`badge ${
                                    String(punch.type).includes('IN') ? 'badge-success' : 'badge-warning'
                                  }`}
                                >
                                  {punch.type}
                                </span>
                              </td>
                              <td>{formatTimeIst(punch.timestamp, { timeOnly: true })}</td>
                              <td>{punch.deviceName || punch.subType || 'Biometric'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {/* Recent Attendance Marks */}
        {history.length > 0 && (
          <div className="card">
            <h3>Recent Attendance Marks</h3>
            <div className="table-scroll" style={{ marginTop: '0.75rem' }}>
              <table className="reg-table">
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
                            style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8 }}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <span className={`badge ${item.action === 'check_in' ? 'badge-success' : 'badge-info'}`}>
                          {item.action === 'check_in' ? 'Check In' : 'Check Out'}
                        </span>
                      </td>
                      <td>{formatTimeIst(item.markedAt)}</td>
                      <td>
                        <div>{item.employeeGroupName || '—'}</div>
                        {item.shift?.name && (
                          <div className="sub-text">
                            {item.shift.name}
                            {item.shift.startTime ? ` (${item.shift.startTime}–${item.shift.endTime})` : ''}
                          </div>
                        )}
                      </td>
                      <td>
                        {item.autoOut ? (
                          <span
                            className={`badge ${
                              item.autoOutStatus === 'completed' ? 'badge-success' : 'badge-warning'
                            }`}
                          >
                            {item.autoOutStatus === 'completed' ? 'Completed' : 'Scheduled'}{' '}
                            {item.autoOutAt ? `· ${formatTimeIst(item.autoOutAt, { timeOnly: true })}` : ''}
                          </span>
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
          </div>
        )}
      </div>
    </PageShell>
  );
}
