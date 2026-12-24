'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';

const GeoTagMapModal = dynamic(() => import('./GeoTagMapModal'), {
  ssr: false,
  loading: () => null,
});

/**
 * Reusable Geo-Tagging form section with manual inputs, browser GPS capture,
 * and interactive Leaflet map point selection.
 */
export default function GeoTagFieldSection({
  idPrefix = 'geo-tag',
  latitude,
  longitude,
  radius,
  address,
  onLatitudeChange,
  onLongitudeChange,
  onRadiusChange,
  onAddressChange,
  onError,
}) {
  const [locating, setLocating] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);

  function handleUseCurrentLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onError?.('Geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    onError?.('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onLatitudeChange(pos.coords.latitude.toFixed(6));
        onLongitudeChange(pos.coords.longitude.toFixed(6));
        setLocating(false);
      },
      (err) => {
        onError?.(err?.message || 'Unable to retrieve current GPS location.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function handleClear() {
    onLatitudeChange('');
    onLongitudeChange('');
    onRadiusChange('100');
    onAddressChange('');
  }

  return (
    <>
      <div
        style={{
          padding: '0.85rem',
          borderRadius: '10px',
          border: '1px solid var(--border-color)',
          background: 'var(--surface-secondary)',
          marginBottom: '1rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap',
            marginBottom: '0.65rem',
          }}
        >
          <strong style={{ fontSize: '0.85rem' }}>Geo-Tagging (Location)</strong>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => setMapOpen(true)}
            >
              Select on Map
            </button>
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
                onClick={handleClear}
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.6rem' }}>
          <div className="form-group" style={{ marginBottom: '0.5rem' }}>
            <label htmlFor={`${idPrefix}-lat`}>Latitude</label>
            <input
              id={`${idPrefix}-lat`}
              type="number"
              step="any"
              value={latitude}
              onChange={(e) => onLatitudeChange(e.target.value)}
              placeholder="e.g. 17.385044"
            />
          </div>
          <div className="form-group" style={{ marginBottom: '0.5rem' }}>
            <label htmlFor={`${idPrefix}-lng`}>Longitude</label>
            <input
              id={`${idPrefix}-lng`}
              type="number"
              step="any"
              value={longitude}
              onChange={(e) => onLongitudeChange(e.target.value)}
              placeholder="e.g. 78.486671"
            />
          </div>
          <div className="form-group" style={{ marginBottom: '0.5rem' }}>
            <label htmlFor={`${idPrefix}-radius`}>Radius (m)</label>
            <input
              id={`${idPrefix}-radius`}
              type="number"
              min={1}
              max={100000}
              value={radius}
              onChange={(e) => onRadiusChange(e.target.value)}
              placeholder="100"
            />
          </div>
        </div>

        <div className="form-group" style={{ marginBottom: 0 }}>
          <label htmlFor={`${idPrefix}-address`}>Location / Address Label</label>
          <input
            id={`${idPrefix}-address`}
            value={address}
            onChange={(e) => onAddressChange(e.target.value)}
            placeholder="Optional site address or landmark"
          />
        </div>
      </div>

      {mapOpen && (
        <GeoTagMapModal
          initialLatitude={latitude}
          initialLongitude={longitude}
          initialRadius={radius}
          initialAddress={address}
          onClose={() => setMapOpen(false)}
          onApply={(picked) => {
            onLatitudeChange(picked.latitude);
            onLongitudeChange(picked.longitude);
            onRadiusChange(picked.radius);
            onAddressChange(picked.address);
            onError?.('');
            setMapOpen(false);
          }}
        />
      )}
    </>
  );
}
