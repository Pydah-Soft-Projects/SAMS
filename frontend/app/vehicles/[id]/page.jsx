"use client";

import React, { useState, useEffect, use } from 'react';
import Link from 'next/link';
import PageShell from '@/components/PageShell';
import {
  PageContainer,
  SectionCard,
  ResponsiveGrid,
  StatusBadge,
  LoadingState,
  EmptyState,
} from '@/components/ui';

export default function EquipmentProfilePage({ params }) {
  const unwrappedParams = use(params);
  const { id } = unwrappedParams;

  const [vehicle, setVehicle] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch(`/api/vehicles/${id}`).then((r) => r.json()),
      fetch(`/api/equipment/idle-monitoring/timeline/${id}`).then((r) => r.json()),
    ])
      .then(([vehData, timeData]) => {
        setVehicle(vehData);
        setTimeline(Array.isArray(timeData) ? timeData : []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <PageShell title="Equipment Profile">
        <PageContainer>
          <LoadingState message="Loading equipment profile…" />
        </PageContainer>
      </PageShell>
    );
  }

  if (!vehicle || vehicle.error) {
    return (
      <PageShell
        title="Equipment Profile"
        actions={
          <Link href="/vehicles" className="btn-secondary btn-sm">
            Back to Master
          </Link>
        }
      >
        <PageContainer>
          <EmptyState
            title="Equipment not found"
            description="The requested vehicle or equipment record could not be loaded."
            action={
              <Link href="/vehicles" className="btn-primary">
                Back to Vehicle Master
              </Link>
            }
          />
        </PageContainer>
      </PageShell>
    );
  }

  let currentStatus = 'Unknown';
  let currentDept = 'None';
  let idleSince = null;

  if (timeline.length > 0) {
    const lastEvent = timeline[timeline.length - 1];
    if (lastEvent.type === 'movement_in') {
      currentStatus = 'Working';
      currentDept = (lastEvent.details || '').split(' (')[0].replace('Entered ', '');
    } else if (lastEvent.type === 'movement_out' || (lastEvent.type || '').startsWith('idle_')) {
      currentStatus = 'Idle';
      const startIdleEvent = [...timeline].reverse().find((e) => e.type === 'idle_start');
      if (startIdleEvent) idleSince = new Date(startIdleEvent.timestamp);
    }
  }

  const statusTone =
    currentStatus === 'Working' ? 'success' : currentStatus === 'Idle' ? 'warning' : 'neutral';

  return (
    <PageShell
      title={`Equipment Profile: ${vehicle.plateNumber}`}
      description="Vehicle details, live operational status, AI metadata, and movement timeline"
      actions={
        <Link href="/vehicles" className="btn-secondary btn-sm">
          Back to Master
        </Link>
      }
    >
      <PageContainer>
        <ResponsiveGrid cols="split-2-1">
          <SectionCard title="Current Status">
            <ResponsiveGrid cols="2">
              <div>
                <div className="sams-stat-card__label">State</div>
                <div style={{ marginTop: '0.35rem' }}>
                  <StatusBadge variant={statusTone}>{currentStatus}</StatusBadge>
                </div>
              </div>

              {currentStatus === 'Working' && (
                <div>
                  <div className="sams-stat-card__label">Current Department</div>
                  <div style={{ fontWeight: 600, marginTop: '0.35rem' }}>{currentDept}</div>
                </div>
              )}

              {currentStatus === 'Idle' && idleSince && (
                <div>
                  <div className="sams-stat-card__label">Idle Since</div>
                  <div style={{ fontWeight: 600, marginTop: '0.35rem' }}>{idleSince.toLocaleString()}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--color-danger)', fontWeight: 600, marginTop: '0.15rem' }}>
                    {Math.floor((new Date() - idleSince) / 60000)} mins ago
                  </div>
                </div>
              )}

              <div>
                <div className="sams-stat-card__label">Current Shift</div>
                <div style={{ fontWeight: 600, marginTop: '0.35rem' }}>N/A</div>
              </div>
            </ResponsiveGrid>
          </SectionCard>

          <SectionCard title="Basic Details">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div>
                <div className="sams-stat-card__label">Vehicle Number</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '1.05rem' }}>
                  {vehicle.plateNumber}
                </div>
              </div>
              <div>
                <div className="sams-stat-card__label">Equipment Type</div>
                <div style={{ fontWeight: 500 }}>{vehicle.typeId?.name || 'Unknown'}</div>
              </div>
              <div>
                <div className="sams-stat-card__label">Category</div>
                <div style={{ fontWeight: 500 }}>{vehicle.categoryId?.name || 'Unknown'}</div>
              </div>
              <div>
                <div className="sams-stat-card__label">Master Status</div>
                <div style={{ marginTop: '0.25rem' }}>
                  <StatusBadge variant={vehicle.status === 'Active' ? 'success' : 'danger'}>
                    {vehicle.status}
                  </StatusBadge>
                </div>
              </div>
            </div>
          </SectionCard>
        </ResponsiveGrid>

        {vehicle.aiMetadata && Object.keys(vehicle.aiMetadata).length > 0 && (
          <SectionCard title="AI Enrollment Metadata">
            <ResponsiveGrid cols="4">
              <div>
                <div className="sams-stat-card__label">Extracted Plate</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, marginTop: '0.25rem' }}>
                  {vehicle.aiMetadata.frontPlateNumber || vehicle.aiMetadata.rearPlateNumber || 'N/A'}
                </div>
              </div>
              <div>
                <div className="sams-stat-card__label">Vehicle Type</div>
                <div style={{ fontWeight: 500, marginTop: '0.25rem' }}>
                  {vehicle.aiMetadata.vehicleType || 'N/A'}
                </div>
              </div>
              <div>
                <div className="sams-stat-card__label">Vehicle Color</div>
                <div style={{ fontWeight: 500, marginTop: '0.25rem' }}>
                  {vehicle.aiMetadata.vehicleColor || 'N/A'}
                </div>
              </div>
              <div>
                <div className="sams-stat-card__label">OCR Confidence</div>
                <div style={{ fontWeight: 600, marginTop: '0.25rem' }}>
                  {vehicle.aiMetadata.confidence?.ocr || 0}%
                </div>
              </div>
            </ResponsiveGrid>
          </SectionCard>
        )}

        <SectionCard title="Chronological Timeline" subtitle={`${timeline.length} recorded event(s)`}>
          {timeline.length === 0 ? (
            <EmptyState title="No events recorded" description="Movement and idle events will appear here." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', borderLeft: '2px solid var(--border-color)', paddingLeft: '1.25rem', marginLeft: '0.5rem' }}>
              {timeline.map((event, idx) => {
                let dotColor = 'var(--color-primary)';
                if (event.type === 'movement_in') dotColor = 'var(--color-success)';
                if (event.type === 'movement_out') dotColor = 'var(--text-secondary)';
                if (event.type === 'idle_start') dotColor = 'var(--color-warning)';
                if (event.type === 'idle_alert') dotColor = 'var(--color-danger)';

                return (
                  <div key={idx} style={{ position: 'relative' }}>
                    <span
                      style={{
                        position: 'absolute',
                        left: '-1.65rem',
                        top: '0.35rem',
                        width: '10px',
                        height: '10px',
                        borderRadius: '50%',
                        background: dotColor,
                        border: '2px solid var(--surface-base)',
                        boxShadow: '0 0 0 1px var(--border-color)',
                      }}
                    />
                    <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{event.title}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.1rem' }}>
                      {new Date(event.timestamp).toLocaleString()}
                    </div>
                    <p style={{ margin: '0.35rem 0 0', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                      {event.details}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      </PageContainer>
    </PageShell>
  );
}
