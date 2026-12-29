'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api/client';
import FormFieldsEditor, { emptyFormField, normalizeFormFields } from '@/components/FormFieldsEditor';
import useRequireWrite from '@/hooks/useRequireWrite';
import PayFrequencySettings from '@/components/PayFrequencySettings';
import { PageContainer, SectionCard, FormSection, FormField, LoadingState } from '@/components/ui';

export default function CreateRolePage() {
  const router = useRouter();
  const { allowed, loading: permLoading } = useRequireWrite('registration_roles', '/roles/manage');
  const [roleName, setRoleName] = useState('');
  const [roleDescription, setRoleDescription] = useState('');
  const [isShiftBased, setIsShiftBased] = useState(false);
  const [payFrequencies, setPayFrequencies] = useState([]);
  const [customPayDaysOptions, setCustomPayDaysOptions] = useState([]);
  const [customDayInput, setCustomDayInput] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [fields, setFields] = useState([emptyFormField(0)]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  function handleRoleNameChange(value) {
    setRoleName(value);
    if (!formTitle || formTitle.endsWith(' Registration')) {
      setFormTitle(value.trim() ? `${value.trim()} Registration` : '');
    }
  }

  function togglePayFrequency(value) {
    setPayFrequencies((prev) => {
      const next = prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value];
      if (value === 'custom_days' && !next.includes('custom_days')) {
        setCustomPayDaysOptions([]);
        setCustomDayInput('');
      }
      return next;
    });
  }

  function addCustomDayOption() {
    const days = Number(customDayInput);
    if (!Number.isInteger(days) || days < 1) {
      setError('Enter a valid number of days (1 or more)');
      return;
    }
    if (customPayDaysOptions.includes(days)) {
      setCustomDayInput('');
      return;
    }
    setError('');
    setCustomPayDaysOptions((prev) => [...prev, days].sort((a, b) => a - b));
    setCustomDayInput('');
  }

  function removeCustomDayOption(days) {
    setCustomPayDaysOptions((prev) => prev.filter((item) => item !== days));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!roleName.trim()) {
      setError('Role name is required');
      return;
    }

    const validFields = normalizeFormFields(fields);
    if (!validFields.length) {
      setError('Add at least one form field with a label');
      return;
    }

    if (payFrequencies.includes('custom_days') && customPayDaysOptions.length === 0) {
      setError('Add at least one custom day option, or unselect "Custom Days"');
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const role = await api.roles.create({
        name: roleName.trim(),
        description: roleDescription.trim(),
        isShiftBased,
        payFrequencies,
        customPayDaysOptions: payFrequencies.includes('custom_days') ? customPayDaysOptions : [],
      });

      await api.forms.create({
        roleId: role._id,
        title: formTitle.trim() || `${role.name} Registration`,
        description: formDescription.trim(),
        fields: validFields,
      });

      setSuccess(`Role "${role.name}" and registration form created successfully.`);
      setRoleName('');
      setRoleDescription('');
      setIsShiftBased(false);
      setPayFrequencies([]);
      setCustomPayDaysOptions([]);
      setCustomDayInput('');
      setFormTitle('');
      setFormDescription('');
      setFields([emptyFormField(0)]);

      setTimeout(() => router.push('/roles/manage'), 1500);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  if (permLoading || !allowed) {
    return <LoadingState message="Checking permissions…" />;
  }

  return (
    <PageContainer variant="narrow">
      <form onSubmit={handleSubmit} className="sams-form-section">
        <SectionCard title="1. Role Details" subtitle="Define the role name and description">
          <FormSection columns="2">
            <FormField label="Role Name" required>
              <input
                value={roleName}
                onChange={(e) => handleRoleNameChange(e.target.value)}
                placeholder="e.g. Student, Staff, Visitor, Labour"
              />
            </FormField>
            <FormField label="Role Description">
              <input
                value={roleDescription}
                onChange={(e) => setRoleDescription(e.target.value)}
                placeholder="Optional description for this role"
              />
            </FormField>
          </FormSection>
        </SectionCard>

        <SectionCard title="2. Registration Form" subtitle="Design the dynamic registration form for this role">
          <div className="sams-form-section">
            <FormSection columns="2">
              <FormField label="Form Title">
                <input
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Staff Registration"
                />
              </FormField>
              <FormField label="Form Description">
                <input
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Optional form description"
                />
              </FormField>
            </FormSection>

            <div>
              <h4 style={{ marginBottom: '0.75rem', fontSize: '0.95rem' }}>Form Fields</h4>
              <FormFieldsEditor fields={fields} onChange={setFields} />
            </div>
          </div>
        </SectionCard>

        {error && <p className="error-msg">{error}</p>}
        {success && <p className="success-msg">{success}</p>}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? 'Creating Role & Form...' : 'Create Role & Form'}
          </button>
        </div>
      </form>
    </PageContainer>
  );
}
