'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Circle,
  LayersControl,
  MapContainer,
  Marker,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocationSearchService } from '@/lib/services/LocationSearchService';

// Fix Leaflet default marker icons when bundled in Next.js
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const DEFAULT_CENTER = { lat: 17.385044, lng: 78.486671 };

function MapController({ flyTarget }) {
  const map = useMap();
  useEffect(() => {
    if (flyTarget?.center) {
      map.flyTo(flyTarget.center, flyTarget.zoom, { animate: true, duration: 0.45 });
    }
  }, [flyTarget, map]);

  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 150);
    return () => clearTimeout(timer);
  }, [map]);

  return null;
}

function MapClickEvents({ onSelect }) {
  useMapEvents({
    click(e) {
      onSelect({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

export default function GeoTagMapModal({
  initialLatitude,
  initialLongitude,
  initialRadius = 100,
  initialAddress = '',
  onClose,
  onApply,
}) {
  const parsedLat = Number(initialLatitude);
  const parsedLng = Number(initialLongitude);
  const hasInitialPoint =
    String(initialLatitude ?? '').trim() !== '' &&
    String(initialLongitude ?? '').trim() !== '' &&
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng);

  const [initialCenter] = useState(
    hasInitialPoint ? { lat: parsedLat, lng: parsedLng } : DEFAULT_CENTER
  );
  const [initialZoom] = useState(hasInitialPoint ? 17 : 13);
  const [center, setCenter] = useState(initialCenter);
  const [flyTarget, setFlyTarget] = useState(null);
  const [radius, setRadius] = useState(() => {
    const r = Number(initialRadius);
    return Number.isFinite(r) && r >= 1 ? r : 100;
  });
  const [address, setAddress] = useState(initialAddress || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const searchTimeoutRef = useRef(null);

  useEffect(() => {
    if (!searchQuery.trim() || searchQuery.trim().length < 3) {
      setSearchResults([]);
      setHasSearched(false);
      return;
    }

    clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(async () => {
      if (searchQuery.trim().endsWith('(Coordinates)')) {
        setSearchResults([]);
        setHasSearched(false);
        setIsSearching(false);
        return;
      }

      setIsSearching(true);
      setHasSearched(true);

      const coordMatch = searchQuery.trim().match(/^(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)$/);
      if (coordMatch) {
        const lat = parseFloat(coordMatch[1]);
        const lng = parseFloat(coordMatch[2]);
        if (
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          lat >= -90 &&
          lat <= 90 &&
          lng >= -180 &&
          lng <= 180
        ) {
          setSearchResults([
            {
              id: 'coord',
              name: `${lat}, ${lng} (Coordinates)`,
              formattedAddress: 'Jump to coordinates',
              latitude: lat,
              longitude: lng,
            },
          ]);
          setIsSearching(false);
          return;
        }
      }

      const results = await LocationSearchService.search(searchQuery);
      setSearchResults(results.map(LocationSearchService.formatSuggestion));
      setIsSearching(false);
    }, 400);

    return () => clearTimeout(searchTimeoutRef.current);
  }, [searchQuery]);

  function handleSelectResult(result) {
    const nextCenter = { lat: result.latitude, lng: result.longitude };
    setCenter(nextCenter);
    setFlyTarget({ center: nextCenter, zoom: 17, seq: Date.now() });
    if (result.formattedAddress && result.formattedAddress !== 'Jump to coordinates') {
      setAddress(result.formattedAddress);
    }
    setSearchQuery(result.name);
    setSearchResults([]);
    setHasSearched(false);
  }

  function handleUseCurrentLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextCenter = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCenter(nextCenter);
        setFlyTarget({ center: nextCenter, zoom: 17, seq: Date.now() });
        setLocating(false);
      },
      (err) => {
        setError(err?.message || 'Unable to retrieve your current GPS location.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function handleApply() {
    const safeRadius = Number.isFinite(Number(radius)) && Number(radius) >= 1
      ? Math.min(100000, Number(radius))
      : 100;
    onApply({
      latitude: center.lat.toFixed(6),
      longitude: center.lng.toFixed(6),
      radius: String(safeRadius),
      address: address.trim(),
    });
  }

  return (
    <div
      className="pass-modal-overlay reg-details-overlay"
      style={{ zIndex: 10050 }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Select Geo-Tag Point on Map"
    >
      <div
        className="reg-details-modal"
        style={{ maxWidth: 900, width: '96vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="reg-details-modal__header no-print">
          <div className="reg-details-modal__title-wrap">
            <div>
              <h3 className="reg-details-modal__title">Select Geo-Tag Point on Map</h3>
              <p className="reg-details-modal__sub">
                Click anywhere on the map or drag the pin to set coordinates and radius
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

        <div
          className="reg-details-modal__body"
          style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', overflowY: 'auto' }}
        >
          {error && <div className="alert alert-error">{error}</div>}

          {/* Search + GPS toolbar */}
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 260px' }}>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search place, address, or enter lat, lng..."
                style={{ width: '100%' }}
              />
              {searchResults.length > 0 && (
                <ul
                  style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    zIndex: 1000,
                    background: 'var(--bg, #fff)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '8px',
                    listStyle: 'none',
                    margin: '4px 0 0',
                    padding: 0,
                    boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                    maxHeight: 220,
                    overflowY: 'auto',
                  }}
                >
                  {searchResults.map((res) => (
                    <li
                      key={res.id}
                      onClick={() => handleSelectResult(res)}
                      style={{
                        padding: '0.55rem 0.75rem',
                        borderBottom: '1px solid var(--border-color)',
                        cursor: 'pointer',
                        fontSize: '0.83rem',
                      }}
                    >
                      <div style={{ fontWeight: 600 }}>{res.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {res.formattedAddress}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {hasSearched && !isSearching && searchResults.length === 0 && searchQuery.trim().length >= 3 && (
                <div
                  style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    zIndex: 1000,
                    background: 'var(--bg, #fff)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '8px',
                    padding: '0.55rem 0.75rem',
                    marginTop: '4px',
                    fontSize: '0.82rem',
                    color: 'var(--text-muted)',
                  }}
                >
                  No matching location found.
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={handleUseCurrentLocation}
              disabled={locating}
            >
              {locating ? 'Locating...' : 'Use Current GPS'}
            </button>
          </div>

          {/* Interactive Map */}
          <div
            style={{
              height: 360,
              width: '100%',
              borderRadius: '10px',
              overflow: 'hidden',
              border: '1px solid var(--border-color)',
              position: 'relative',
            }}
          >
            <MapContainer
              center={initialCenter}
              zoom={initialZoom}
              maxZoom={22}
              style={{ height: '100%', width: '100%' }}
            >
              <LayersControl position="topright">
                <LayersControl.BaseLayer checked={true} name="Satellite (Google Hybrid)">
                  <TileLayer
                    url="https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}"
                    attribution="&copy; Google"
                    maxZoom={22}
                    maxNativeZoom={21}
                  />
                </LayersControl.BaseLayer>
                <LayersControl.BaseLayer name="Street (OpenStreetMap)">
                  <TileLayer
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    maxZoom={22}
                    maxNativeZoom={19}
                  />
                </LayersControl.BaseLayer>
              </LayersControl>

              <Marker
                position={center}
                draggable={true}
                eventHandlers={{
                  dragend: (e) => {
                    const pos = e.target.getLatLng();
                    setCenter({ lat: pos.lat, lng: pos.lng });
                  },
                }}
              />
              <Circle
                center={center}
                radius={Number(radius) || 100}
                pathOptions={{ color: '#2563eb', fillColor: '#2563eb', fillOpacity: 0.18 }}
              />
              <MapClickEvents onSelect={setCenter} />
              <MapController flyTarget={flyTarget} />
            </MapContainer>
          </div>

          {/* Coordinates, Radius & Address Controls */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '0.75rem',
              padding: '0.75rem',
              borderRadius: '10px',
              background: 'var(--surface-secondary)',
              border: '1px solid var(--border-color)',
            }}
          >
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                Selected Coordinates
              </div>
              <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                {center.lat.toFixed(6)}, {center.lng.toFixed(6)}
              </div>
            </div>

            <div>
              <label
                htmlFor="geo-map-radius"
                style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}
              >
                Radius (meters)
              </label>
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  id="geo-map-radius"
                  type="number"
                  min={1}
                  max={100000}
                  value={radius}
                  onChange={(e) => setRadius(Number(e.target.value))}
                  style={{ width: 90 }}
                />
                {[50, 100, 250, 500].map((val) => (
                  <button
                    key={val}
                    type="button"
                    className={Number(radius) === val ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                    onClick={() => setRadius(val)}
                    style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                  >
                    {val}m
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="geo-map-address"
                style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}
              >
                Location / Address Label
              </label>
              <input
                id="geo-map-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Optional site address or landmark"
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={handleApply}>
              Apply Location
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
