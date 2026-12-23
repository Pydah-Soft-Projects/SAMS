import HrmsApiSource from '../models/HrmsApiSource.js';

const DEFAULT_UNIT2_SOURCE = {
  name: 'UNIT - 2',
  url: 'https://hrmsu2.sleipl.com/api/employees/public',
  headerName: 'x-api-key',
  apiKey: 'lihrms_74704d1d6a7fc42bdfa4190100d65109127f944f0d52b3fd0f399937b10cd9c2',
  isActive: true,
};

const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const sourceCache = new Map(); // sourceId -> { employees, expiresAt }

export function invalidateHrmsSourceCache(sourceId) {
  if (sourceId) {
    sourceCache.delete(String(sourceId));
  } else {
    sourceCache.clear();
  }
}

export async function seedDefaultHrmsApiSource() {
  const count = await HrmsApiSource.countDocuments({});
  if (count > 0) return { seeded: false };
  await HrmsApiSource.create(DEFAULT_UNIT2_SOURCE);
  return { seeded: true };
}

function normalizeEmployeeRecord(raw, source) {
  const id = raw?._id ?? raw?.id ?? raw?.emp_no ?? raw?.empNo ?? '';
  const empNo = raw?.emp_no ?? raw?.empNo ?? raw?.employeeId ?? raw?.employee_id ?? '';
  const displayName = raw?.employee_name ?? raw?.name ?? raw?.displayName ?? '';
  const email = raw?.email ?? '';
  const hrmsDepartment = raw?.departmentName ?? raw?.department_name ?? raw?.department ?? '';
  const isActive =
    raw?.isActive !== undefined
      ? Boolean(raw.isActive)
      : raw?.is_active !== undefined
        ? Boolean(raw.is_active)
        : String(raw?.status || 'Active').toLowerCase() === 'active';

  return {
    _id: String(id).trim(),
    employeeId: String(empNo).trim(),
    displayName: String(displayName).trim(),
    email: String(email).trim().toLowerCase(),
    hrmsDepartment: String(hrmsDepartment).trim(),
    isActive,
    sourceId: String(source._id),
    sourceName: source.name,
  };
}

export async function fetchEmployeesFromSource(source, { bypassCache = false } = {}) {
  const key = String(source._id);
  const cached = !bypassCache ? sourceCache.get(key) : null;
  if (cached && Date.now() < cached.expiresAt) {
    return cached.employees;
  }

  const headerName = String(source.headerName || 'x-api-key').trim() || 'x-api-key';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    let response;
    try {
      response = await fetch(source.url, {
        method: 'GET',
        headers: {
          [headerName]: source.apiKey,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
    } catch (err) {
      const causeMsg = err?.cause?.message || err?.message || 'Network error';
      const causeCode = err?.cause?.code ? ` (${err.cause.code})` : '';
      throw new Error(`Failed to reach HRMS API "${source.name}" (${source.url}): ${causeMsg}${causeCode}`);
    }

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`HRMS API "${source.name}" responded with HTTP ${response.status}${text ? `: ${text.slice(0, 120)}` : ''}`);
    }

    const payload = await response.json();
    const rawList = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.data)
        ? payload.data
        : Array.isArray(payload?.employees)
          ? payload.employees
          : [];

    const employees = rawList
      .map((item) => normalizeEmployeeRecord(item, source))
      .filter((emp) => emp._id && emp.displayName && emp.isActive);

    sourceCache.set(key, { employees, expiresAt: Date.now() + CACHE_TTL_MS });

    // Best-effort metadata update without blocking the response
    HrmsApiSource.updateOne(
      { _id: source._id },
      { $set: { lastSyncedAt: new Date(), lastEmployeeCount: employees.length } }
    ).catch(() => {});

    return employees;
  } finally {
    clearTimeout(timeout);
  }
}

export async function searchConfiguredHrmsEmployees(search, excludeIds = [], sourceId = '') {
  const filter = { isActive: true };
  if (sourceId) filter._id = sourceId;

  const sources = await HrmsApiSource.find(filter).sort({ createdAt: 1 }).lean();
  if (sources.length === 0) {
    const error = new Error('No active HRMS API sources configured. Add one in HRMS Settings.');
    error.status = 400;
    throw error;
  }

  const settled = await Promise.allSettled(sources.map((src) => fetchEmployeesFromSource(src)));
  const allEmployees = [];
  const errors = [];

  for (const result of settled) {
    if (result.status === 'fulfilled') {
      allEmployees.push(...result.value);
    } else {
      errors.push(result.reason?.message || 'Failed to reach HRMS API source');
    }
  }

  if (allEmployees.length === 0 && errors.length > 0) {
    const error = new Error(errors[0]);
    error.status = 502;
    throw error;
  }

  const excluded = new Set((excludeIds || []).map(String));
  const query = String(search || '').trim().toLowerCase();

  const matched = [];
  for (const emp of allEmployees) {
    if (excluded.has(emp._id)) continue;
    if (query) {
      const hay = `${emp.displayName} ${emp.employeeId} ${emp.email} ${emp.hrmsDepartment} ${emp.sourceName}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }
    matched.push(emp);
    if (matched.length >= 50) break;
  }

  return matched;
}

export async function findConfiguredHrmsEmployeeById(hrmsEmployeeId, sourceId = '') {
  const targetId = String(hrmsEmployeeId || '').trim();
  if (!targetId) return null;

  const filter = { isActive: true };
  if (sourceId) filter._id = sourceId;

  const sources = await HrmsApiSource.find(filter).sort({ createdAt: 1 }).lean();
  for (const src of sources) {
    try {
      const employees = await fetchEmployeesFromSource(src);
      const found = employees.find((e) => e._id === targetId);
      if (found) return found;
    } catch {
      // continue checking remaining active sources
    }
  }
  return null;
}
