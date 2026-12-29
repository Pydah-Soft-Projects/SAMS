'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

/**
 * Live camera QR scanner for HRMS Sub-Department QR codes.
 * Expects QR JSON payload: { type: 'hrms_sub_department', subDepartmentId, name, ... }.
 */
export default function SubDepartmentQrScanner({
  expectedSubDepartmentId = '',
  expectedSubDepartmentName = '',
  expectedDepartmentId = '',
  expectedDepartmentName = '',
  allowedSubDepartments = [],
  allowedDepartments = [],
  verifiedData = null,
  autoStart = false,
  onVerified,
  onReset,
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);

  const [scanning, setScanning] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [error, setError] = useState('');

  const stopScanner = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }, []);

  useEffect(() => {
    return () => stopScanner();
  }, [stopScanner]);

  useEffect(() => {
    if (autoStart && !verifiedData) {
      startScanner(facingMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, verifiedData]);

  const handleDecoded = useCallback(
    (rawText) => {
      let parsed = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        setError('Invalid QR code format. Please scan a valid HRMS Department / Sub-Department QR.');
        return false;
      }

      const allowedSubIds = new Set(
        (allowedSubDepartments || []).map((s) => String(s._id || s)).filter(Boolean)
      );
      if (expectedSubDepartmentId) allowedSubIds.add(String(expectedSubDepartmentId));

      const allowedDeptIds = new Set(
        (allowedDepartments || []).map((d) => String(d._id || d)).filter(Boolean)
      );
      if (expectedDepartmentId) allowedDeptIds.add(String(expectedDepartmentId));

      if (parsed?.type === 'hrms_sub_department' && parsed?.subDepartmentId) {
        if (allowedSubIds.size === 0) {
          setError('No Sub-Departments are assigned to verify against.');
          return false;
        }
        if (!allowedSubIds.has(String(parsed.subDepartmentId))) {
          setError(
            `Scanned "${parsed.name || 'Sub-Department'}", which is not mapped to your designation or department.`
          );
          return false;
        }
      } else if (parsed?.type === 'hrms_department' && parsed?.departmentId) {
        if (allowedDeptIds.size === 0) {
          setError('No Department is assigned to verify against.');
          return false;
        }
        if (!allowedDeptIds.has(String(parsed.departmentId))) {
          setError(
            `Scanned "${parsed.name || 'Department'}", but your assigned Department is "${expectedDepartmentName || expectedDepartmentId}".`
          );
          return false;
        }
      } else {
        setError('This QR code is not a valid HRMS Department or Sub-Department QR.');
        return false;
      }

      setError('');
      stopScanner();
      onVerified?.(parsed, rawText);
      return true;
    },
    [
      expectedSubDepartmentId,
      expectedDepartmentId,
      expectedDepartmentName,
      allowedSubDepartments,
      allowedDepartments,
      onVerified,
      stopScanner,
    ]
  );

  const scanFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState !== 4) {
      rafRef.current = requestAnimationFrame(scanFrame);
      return;
    }

    const w = video.videoWidth;
    const h = video.videoHeight;
    if (w > 0 && h > 0) {
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert',
      });
      if (code?.data) {
        const accepted = handleDecoded(code.data);
        if (accepted) return;
      }
    }

    rafRef.current = requestAnimationFrame(scanFrame);
  }, [handleDecoded]);

  const startScanner = useCallback(
    async (mode = facingMode) => {
      stopScanner();
      setError('');
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setError('Camera access is not supported in this browser.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode }, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        streamRef.current = stream;
        setScanning(true);

        requestAnimationFrame(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(() => {});
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        });
      } catch (err) {
        setError(err?.message || 'Unable to access camera for QR scanning.');
      }
    },
    [facingMode, scanFrame, stopScanner]
  );

  const toggleFacing = useCallback(() => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (scanning) startScanner(next);
  }, [facingMode, scanning, startScanner]);

  if (verifiedData) {
    return (
      <div
        style={{
          padding: '0.85rem 1rem',
          borderRadius: 10,
          background: 'var(--color-success-light, #D1FAE5)',
          border: '1px solid rgba(16, 185, 129, 0.35)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontWeight: 700, color: 'var(--color-success-hover, #059669)', fontSize: '0.9rem' }}>
            {verifiedData.type === 'hrms_department' ? 'Department QR Verified' : 'Sub-Department QR Verified'}
          </div>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)' }}>
            {verifiedData.name}
            {verifiedData.code ? ` (${verifiedData.code})` : ''}
          </div>
        </div>
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => {
            onReset?.();
            startScanner(facingMode);
          }}
        >
          Rescan QR
        </button>
      </div>
    );
  }

  return (
    <div>
      {error && (
        <div className="alert alert-error" style={{ marginBottom: '0.75rem' }}>
          {error}
        </div>
      )}

      {!scanning ? (
        <button
          type="button"
          className="btn-primary btn-block"
          onClick={() => startScanner(facingMode)}
        >
          {expectedSubDepartmentId ? 'Scan Sub-Department QR Code' : 'Scan Department QR Code'}
        </button>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div
            style={{
              position: 'relative',
              width: '100%',
              aspectRatio: '4 / 3',
              background: '#0f172a',
              borderRadius: 12,
              overflow: 'hidden',
              border: '1px solid var(--border-color)',
            }}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
            <div
              style={{
                position: 'absolute',
                inset: '18%',
                border: '2px dashed rgba(255,255,255,0.85)',
                borderRadius: 12,
                pointerEvents: 'none',
              }}
            />
          </div>
          <canvas ref={canvasRef} style={{ display: 'none' }} />
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn-secondary btn-sm" onClick={toggleFacing}>
              Flip Camera ({facingMode === 'environment' ? 'Rear' : 'Front'})
            </button>
            <button type="button" className="btn-ghost btn-sm" onClick={stopScanner}>
              Stop Scanner
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
