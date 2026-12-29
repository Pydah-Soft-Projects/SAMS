"use client";

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api/client';

import PageShell from '@/components/PageShell';
import PageTabs from '@/components/PageTabs';
import { PageContainer, SectionCard, LoadingState, EmptyState } from '@/components/ui';

function SettingsContent() {
  const searchParams = useSearchParams();
  const tab = searchParams.get('tab') || 'equipment';

  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.equipment.settings()
      .then(data => {
        setSettings(data);
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        alert(err.message || 'Failed to load settings');
        setLoading(false);
      });
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.equipment.updateSettings(settings);
      alert('Settings saved successfully!');
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleThresholdChange = (index, field, value) => {
    const updated = { ...settings };
    updated.thresholds[index][field] = value;
    setSettings(updated);
  };

  const toolbar = (
    <button 
      onClick={handleSave} 
      disabled={saving}
      className="btn-primary"
    >
      {saving ? 'Saving...' : 'Save Settings'}
    </button>
  );

  const tabs = [
    { label: 'Equipment Settings', path: '/equipment/settings?tab=equipment' },
    { label: 'Alert Configuration', path: '/equipment/settings?tab=alerts' }
  ];

  if (loading) {
    return (
      <PageShell title="Equipment Settings" toolbar={toolbar}>
        <PageTabs tabs={tabs} />
        <PageContainer variant="narrow">
          <LoadingState message="Loading settings…" />
        </PageContainer>
      </PageShell>
    );
  }

  return (
    <PageShell
      title="Equipment Settings"
      description="Configure enterprise equipment settings and notifications."
      toolbar={toolbar}
    >
      <PageTabs tabs={tabs} />

      <PageContainer variant="narrow">
        {tab === 'equipment' ? (
          <EmptyState
            title="Equipment Settings"
            description="Equipment Settings are currently being constructed."
          />
        ) : (
          <>
            <SectionCard title="Global Settings">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <label className="checkbox-option" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <input
                    type="checkbox"
                    checked={settings.enabled}
                    onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
                  />
                  <span>Enable Idle Monitoring</span>
                </label>
                <label className="checkbox-option" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <input
                    type="checkbox"
                    checked={settings.dashboardNotifications}
                    onChange={(e) => setSettings({ ...settings, dashboardNotifications: e.target.checked })}
                  />
                  <span>Enable Dashboard Notifications</span>
                </label>
              </div>
            </SectionCard>

            <SectionCard
              title="Alert Thresholds"
              subtitle="Configure when idle alerts should be generated. Background monitor runs every 5 minutes."
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {settings.thresholds.map((t, i) => (
                  <div
                    key={t.key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '1rem',
                      flexWrap: 'wrap',
                      padding: '0.85rem 1rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--border-color)',
                      background: 'var(--surface-secondary)',
                    }}
                  >
                    <label className="checkbox-option" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={t.enabled}
                        onChange={(e) => handleThresholdChange(i, 'enabled', e.target.checked)}
                      />
                      <span style={{ fontWeight: 600 }}>{t.label}</span>
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <input
                        type="number"
                        style={{ width: '96px', textAlign: 'right' }}
                        value={t.minutes}
                        onChange={(e) => handleThresholdChange(i, 'minutes', parseInt(e.target.value, 10) || 0)}
                      />
                      <span className="sams-form-field__hint">Minutes</span>
                    </div>
                  </div>
                ))}
              </div>
            </SectionCard>
          </>
        )}
      </PageContainer>
    </PageShell>
  );
}

export default function EquipmentSettingsPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <SettingsContent />
    </Suspense>
  );
}
