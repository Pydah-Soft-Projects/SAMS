'use client';

import { useCallback, useEffect, useState } from 'react';
import PageShell from '@/components/PageShell';
import WriteAccess from '@/components/WriteAccess';
import { api } from '@/lib/api/client';
import { formatDate } from '@/lib/formatDate';

function SourceFormModal({ initialData, onClose, onSaved }) {
  const isEdit = Boolean(initialData?._id);
  const [name, setName] = useState(initialData?.name || '');
  const [url, setUrl] = useState(initialData?.url || '');
  const [headerName, setHeaderName] = useState(initialData?.headerName || 'x-api-key');
  const [apiKey, setApiKey] = useState(initialData?.apiKey || '');
  const [showKey, setShowKey] = useState(false);
  const [isActive, setIsActive] = useState(initialData?.isActive !== undefined ? initialData.isActive : true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Source / Unit name is required');
      return;
    }
    if (!url.trim()) {
      setError('API URL is required');
      return;
    }
    if (!isEdit && !apiKey.trim()) {
      setError('API Key is required');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payload = {
        name: name.trim(),
        url: url.trim(),
        headerName: headerName.trim() || 'x-api-key',
        isActive,
      };
      if (apiKey.trim()) {
        payload.apiKey = apiKey.trim();
      }
      const saved = isEdit
        ? await api.hrms.settings.updateSource(initialData._id, payload)
        : await api.hrms.settings.createSource(payload);
      onSaved(saved, isEdit);
    } catch (err) {
      setError(err.message || 'Failed to save HRMS API source');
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
      aria-label={isEdit ? 'Edit HRMS API Source' : 'Add HRMS API Source'}
    >
      <div
        className="reg-details-modal"
        style={{ maxWidth: 580, width: '95vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="reg-details-modal__header no-print">
          <div className="reg-details-modal__title-wrap">
            <div>
              <h3 className="reg-details-modal__title">
                {isEdit ? 'Edit HRMS API Source' : 'Add HRMS API Source'}
              </h3>
              <p className="reg-details-modal__sub">
                Configure an external HRMS Employee Public API endpoint and key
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
              <label htmlFor="hrms-src-name">
                Unit / Source Name <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <input
                id="hrms-src-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. UNIT - 2, UNIT - 3, Corporate HRMS"
                autoFocus
              />
            </div>

            <div className="form-group">
              <label htmlFor="hrms-src-url">
                API URL <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <input
                id="hrms-src-url"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://hrmsu2.sleipl.com/api/employees/public"
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '0.75rem' }}>
              <div className="form-group">
                <label htmlFor="hrms-src-header">Header Name</label>
                <input
                  id="hrms-src-header"
                  value={headerName}
                  onChange={(e) => setHeaderName(e.target.value)}
                  placeholder="x-api-key"
                />
              </div>

              <div className="form-group">
                <label htmlFor="hrms-src-key">
                  API Key {!isEdit && <span style={{ color: 'var(--danger)' }}>*</span>}
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    id="hrms-src-key"
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={isEdit ? 'Leave blank to keep existing key' : 'Enter API key'}
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setShowKey((s) => !s)}
                  >
                    {showKey ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
            </div>

            <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                id="hrms-src-active"
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                style={{ width: 'auto' }}
              />
              <label htmlFor="hrms-src-active" style={{ margin: 0, cursor: 'pointer' }}>
                Active (include in Employee Tagging search)
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '1.25rem' }}>
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Add API Source'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function HrmsSettingsPage() {
  const [sources, setSources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [modalState, setModalState] = useState({ open: false, data: null });

  const loadSources = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await api.hrms.settings.listSources();
      setSources(rows || []);
    } catch (err) {
      setError(err.message || 'Failed to load HRMS API sources');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSources();
  }, [loadSources]);

  async function handleTest(source) {
    setTestingId(source._id);
    setError('');
    setSuccess('');
    try {
      const res = await api.hrms.settings.testSource(source._id);
      setSuccess(
        `Connection to "${source.name}" succeeded — ${res.employeeCount} active employee(s) fetched.`
      );
      loadSources();
    } catch (err) {
      setError(`Test failed for "${source.name}": ${err.message}`);
    } finally {
      setTestingId('');
    }
  }

  async function handleToggleActive(source) {
    setError('');
    setSuccess('');
    try {
      await api.hrms.settings.updateSource(source._id, { isActive: !source.isActive });
      setSuccess(`"${source.name}" marked as ${!source.isActive ? 'Active' : 'Inactive'}.`);
      loadSources();
    } catch (err) {
      setError(err.message || 'Failed to update status');
    }
  }

  async function handleDelete(source) {
    if (!window.confirm(`Delete HRMS API source "${source.name}"?`)) return;
    setError('');
    setSuccess('');
    try {
      await api.hrms.settings.deleteSource(source._id);
      setSuccess(`API source "${source.name}" deleted.`);
      loadSources();
    } catch (err) {
      setError(err.message || 'Failed to delete API source');
    }
  }

  return (
    <PageShell
      title="HRMS Settings — Employee API Sources"
      description="Configure one or more HRMS Employee Public API endpoints and API keys used for Employee Tagging"
      toolbar={
        <WriteAccess module="hrms_settings">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setModalState({ open: true, data: null })}
          >
            + Add API Source
          </button>
        </WriteAccess>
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

      <div className="card">
        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading HRMS API sources...</p>
        ) : sources.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-muted)' }}>
            <p style={{ marginBottom: '0.75rem' }}>No HRMS API sources configured yet.</p>
            <WriteAccess module="hrms_settings">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setModalState({ open: true, data: null })}
              >
                + Add First API Source
              </button>
            </WriteAccess>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Unit / Source</th>
                  <th>Endpoint URL</th>
                  <th>Header &amp; API Key</th>
                  <th>Last Synced</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sources.map((src) => (
                  <tr key={src._id}>
                    <td style={{ fontWeight: 600 }}>{src.name}</td>
                    <td>
                      <code style={{ fontSize: '0.78rem', wordBreak: 'break-all' }}>{src.url}</code>
                    </td>
                    <td>
                      <div style={{ fontSize: '0.8rem' }}>
                        <span className="badge badge-neutral" style={{ marginRight: 6 }}>
                          {src.headerName || 'x-api-key'}
                        </span>
                        <code>{src.apiKeyMasked}</code>
                      </div>
                    </td>
                    <td>
                      {src.lastSyncedAt ? (
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                            {src.lastEmployeeCount} employees
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {formatDate(src.lastSyncedAt)}
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Not tested yet</span>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${src.isActive ? 'badge-success' : 'badge-danger'}`}>
                        {src.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <WriteAccess module="hrms_settings">
                        <div style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleTest(src)}
                            disabled={testingId === src._id}
                          >
                            {testingId === src._id ? 'Testing...' : 'Test'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setModalState({ open: true, data: src })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleToggleActive(src)}
                          >
                            {src.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDelete(src)}
                          >
                            Delete
                          </button>
                        </div>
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
        <SourceFormModal
          initialData={modalState.data}
          onClose={() => setModalState({ open: false, data: null })}
          onSaved={(saved, isEdit) => {
            setModalState({ open: false, data: null });
            setSuccess(`HRMS API source "${saved.name}" ${isEdit ? 'updated' : 'added'}.`);
            loadSources();
          }}
        />
      )}
    </PageShell>
  );
}
