'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api/client';
import { formatDate } from '@/lib/formatDate';
import { formatPayFrequency } from '@/lib/payFrequency';
import { PageContainer, SectionCard, StatusBadge, EmptyState, LoadingState } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';
import WriteAccess from '@/components/WriteAccess';

export default function ManageRolesPage() {
  const { can } = useAuth();
  const canWriteRoles = can('registration_roles', 'write');
  const canWriteRegistrations = can('registrations', 'write');
  const showActions = canWriteRoles || canWriteRegistrations;
  const [roles, setRoles] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadRoles();
  }, []);

  async function loadRoles() {
    setLoading(true);
    try {
      setRoles(await api.roles.list());
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id, name) {
    if (!confirm(`Delete role "${name}"? This cannot be undone.`)) return;
    try {
      await api.roles.delete(id);
      await loadRoles();
    } catch (e) {
      setError(e.message);
    }
  }

  async function handleToggleActive(role) {
    try {
      await api.roles.update(role._id, { isActive: !role.isActive });
      await loadRoles();
    } catch (e) {
      setError(e.message);
    }
  }

  if (loading) {
    return (
      <PageContainer>
        <LoadingState message="Loading roles…" />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      {error && <p className="error-msg">{error}</p>}

      {!canWriteRoles && (
        <p className="read-only-banner">View only — role changes require write access.</p>
      )}

      {roles.length === 0 ? (
        <EmptyState
          title="No roles created yet"
          description="Create your first registration role to start onboarding people."
          action={
            <WriteAccess module="registration_roles">
              <Link href="/roles/create" className="btn-primary">
                Create Your First Role
              </Link>
            </WriteAccess>
          }
        />
      ) : (
        <SectionCard
          title={`All Roles (${roles.length})`}
          subtitle="Manage role forms, registrations, and activation status"
          actions={
            <WriteAccess module="registration_roles">
              <Link href="/roles/create" className="btn-primary btn-sm">
                + Create Role
              </Link>
            </WriteAccess>
          }
          flush
        >
          <div className="sams-table-wrap" style={{ border: 'none', borderRadius: 0, boxShadow: 'none' }}>
            <table className="sams-table">
              <thead>
                <tr>
                  <th>Role Name</th>
                  <th>Description</th>
                  <th>Shift Based</th>
                  <th>Pay Frequency</th>
                  <th>Status</th>
                  <th>Created</th>
                  {showActions && <th style={{ textAlign: 'right' }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {roles.map((role) => (
                  <tr key={role._id} className={!role.isActive ? 'row-inactive' : undefined}>
                    <td style={{ fontWeight: 600 }}>{role.name}</td>
                    <td>{role.description || '—'}</td>
                    <td>
                      {role.isShiftBased ? (
                        <StatusBadge variant="info">Shift Required</StatusBadge>
                      ) : (
                        <span className="sams-form-field__hint">—</span>
                      )}
                    </td>
                    <td>
                      {role.payFrequencies?.length ? (
                        <span>
                          {role.payFrequencies.map((value) => formatPayFrequency(value)).join(', ')}
                        </span>
                      ) : (
                        <span className="sams-form-field__hint">—</span>
                      )}
                    </td>
                    <td>
                      <StatusBadge variant={role.isActive ? 'success' : 'danger'}>
                        {role.isActive ? 'Active' : 'Inactive'}
                      </StatusBadge>
                    </td>
                    <td>{formatDate(role.createdAt)}</td>
                    {showActions && (
                      <td>
                        <div className="sams-table__actions">
                          <WriteAccess module="registration_roles">
                            <Link href={`/roles/${role._id}/form`} className="btn-secondary btn-sm">
                              Edit Form
                            </Link>
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              onClick={() => handleToggleActive(role)}
                            >
                              {role.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              className="btn-danger btn-sm"
                              onClick={() => handleDelete(role._id, role.name)}
                            >
                              Delete
                            </button>
                          </WriteAccess>
                          <WriteAccess module="registrations">
                            <Link href={`/registrations/register?role=${role._id}`} className="btn-primary btn-sm">
                              Register
                            </Link>
                          </WriteAccess>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </PageContainer>
  );
}
