import HrmsApiSource from '../models/HrmsApiSource.js';
import HrmsEmployeeTag from '../models/HrmsEmployeeTag.js';
import { shiftEndAtIst } from '../utils/istTime.js';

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

function extractNameField(value) {
  if (!value) return '';
  if (typeof value === 'object') {
    return String(value.name || value.label || value.title || '').trim();
  }
  return String(value).trim();
}

function normalizeEmployeeRecord(raw, source) {
  const id = raw?._id ?? raw?.id ?? raw?.emp_no ?? raw?.empNo ?? '';
  const empNo = raw?.emp_no ?? raw?.empNo ?? raw?.employeeId ?? raw?.employee_id ?? '';
  const displayName = raw?.employee_name ?? raw?.name ?? raw?.displayName ?? '';
  const email = raw?.email ?? '';
  const phone = raw?.phone ?? raw?.mobile ?? raw?.phoneNumber ?? raw?.contact ?? '';
  const hrmsDivision =
    extractNameField(raw?.divisionName) ||
    extractNameField(raw?.division_name) ||
    extractNameField(raw?.division) ||
    extractNameField(raw?.unitName) ||
    extractNameField(raw?.unit) ||
    '';
  const hrmsDepartment =
    extractNameField(raw?.departmentName) ||
    extractNameField(raw?.department_name) ||
    extractNameField(raw?.department) ||
    '';
  const hrmsDesignation =
    extractNameField(raw?.designationName) ||
    extractNameField(raw?.designation_name) ||
    extractNameField(raw?.designation) ||
    '';
  const isActive =
    raw?.isActive !== undefined
      ? Boolean(raw.isActive)
      : raw?.is_active !== undefined
        ? Boolean(raw.is_active)
        : String(raw?.status || 'Active').toLowerCase() === 'active';

  const employeeGroupName = String(
    raw?.employee_group_name ?? raw?.employee_group ?? raw?.group_name ?? raw?.group ?? ''
  ).trim();
  const employeeGroupCode = String(raw?.group_code ?? raw?.employee_group_code ?? '').trim();
  const shifts = raw?.shifts && typeof raw.shifts === 'object' ? raw.shifts : null;
  const biometricShifts = Array.isArray(raw?.biometricShifts) ? raw.biometricShifts : [];
  const inTime = raw?.inTime ?? raw?.in_time ?? null;
  const outTime = raw?.outTime ?? raw?.out_time ?? null;
  const attendanceStatus = raw?.attendanceStatus ?? null;
  const attendanceDate = raw?.attendanceDate ?? null;

  return {
    _id: String(id).trim(),
    employeeId: String(empNo).trim(),
    displayName: String(displayName).trim(),
    email: String(email).trim().toLowerCase(),
    phone: String(phone).trim(),
    hrmsDivision,
    hrmsDepartment: String(hrmsDepartment).trim(),
    hrmsDesignation,
    employeeGroupName,
    employeeGroupCode,
    shifts,
    biometricShifts,
    inTime,
    outTime,
    attendanceStatus,
    attendanceDate,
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
      const hay = `${emp.displayName} ${emp.employeeId} ${emp.email} ${emp.hrmsDivision} ${emp.hrmsDepartment} ${emp.sourceName}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }
    matched.push(emp);
    if (matched.length >= 50) break;
  }

  return matched;
}

export async function listConfiguredHrmsEmployees({ sourceId = '', division = '', department = '', search = '' } = {}) {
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

  const divisionSet = new Set();
  const departmentSet = new Set();
  for (const emp of allEmployees) {
    const div = emp.hrmsDivision || emp.sourceName || '';
    if (div) divisionSet.add(div);
    if (emp.hrmsDepartment) departmentSet.add(emp.hrmsDepartment);
  }

  const divFilter = String(division || '').trim().toLowerCase();
  const deptFilter = String(department || '').trim().toLowerCase();
  const query = String(search || '').trim().toLowerCase();

  const employees = allEmployees.filter((emp) => {
    const empDiv = (emp.hrmsDivision || emp.sourceName || '').toLowerCase();
    const empDept = (emp.hrmsDepartment || '').toLowerCase();
    if (divFilter && empDiv !== divFilter) return false;
    if (deptFilter && empDept !== deptFilter) return false;
    if (query) {
      const hay = `${emp.employeeId} ${emp.displayName} ${emp.email} ${emp.hrmsDivision} ${emp.hrmsDepartment} ${emp.sourceName}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  employees.sort((a, b) => {
    const aKey = a.employeeId || a.displayName;
    const bKey = b.employeeId || b.displayName;
    return aKey.localeCompare(bKey, undefined, { numeric: true, sensitivity: 'base' });
  });

  return {
    employees,
    divisions: Array.from(divisionSet).sort((a, b) => a.localeCompare(b)),
    departments: Array.from(departmentSet).sort((a, b) => a.localeCompare(b)),
    sources: sources.map((s) => ({ _id: String(s._id), name: s.name })),
  };
}

export async function findConfiguredHrmsEmployeeById(
  hrmsEmployeeId,
  sourceId = '',
  { bypassCache = false } = {}
) {
  const targetId = String(hrmsEmployeeId || '').trim();
  if (!targetId) return null;

  const filter = { isActive: true };
  if (sourceId) filter._id = sourceId;

  const sources = await HrmsApiSource.find(filter).sort({ createdAt: 1 }).lean();
  for (const src of sources) {
    try {
      const employees = await fetchEmployeesFromSource(src, { bypassCache });
      const found = employees.find(
        (e) => e._id === targetId || e.employeeId === targetId
      );
      if (found) return found;
    } catch {
      // continue checking remaining active sources
    }
  }
  return null;
}

/**
 * Verify an HRMS tagged employee's password against the configured HRMS API source's /api/auth/login endpoint.
 * Returns { ok: boolean, token?: string, origin?: string, user?: object }.
 */
export async function verifyHrmsApiEmployeePassword({ tag, identifier, password }) {
  if (!password || !tag) return { ok: false };

  const sources = [];
  if (tag.sourceId && typeof tag.sourceId === 'object' && tag.sourceId.url) {
    sources.push(tag.sourceId);
  } else if (tag.sourceId) {
    const src = await HrmsApiSource.findById(tag.sourceId).lean();
    if (src?.isActive && src?.url) sources.push(src);
  }

  if (sources.length === 0) {
    const activeSources = await HrmsApiSource.find({ isActive: true }).sort({ createdAt: 1 }).lean();
    sources.push(...activeSources);
  }

  const loginIdentifiers = [
    ...new Set(
      [tag.employeeId, tag.email, identifier]
        .map((v) => String(v || '').trim())
        .filter(Boolean)
    ),
  ];

  for (const src of sources) {
    let origin;
    try {
      origin = new URL(src.url).origin;
    } catch {
      continue;
    }

    for (const candidateId of loginIdentifiers) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(`${origin}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            identifier: candidateId,
            email: candidateId,
            password,
          }),
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        const hrmsToken = data?.token || data?.accessToken || data?.data?.token || '';
        const hrmsUser = data?.user || data?.data?.user || null;
        if (response.ok && data?.success !== false && (hrmsToken || hrmsUser || data?.data)) {
          return { ok: true, token: hrmsToken, origin, user: hrmsUser };
        }
      } catch {
        // try next identifier/source
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  return { ok: false };
}

function parseMinutesFromHHmm(hhmm) {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min)) return null;
  return h * 60 + min;
}

function currentIstMinutes(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === 'hour')?.value || 0) % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value || 0);
  return h * 60 + m;
}

function normalizeShiftItem(s, sourceLabel = '') {
  if (!s) return null;
  const shiftObj = s.shiftId && typeof s.shiftId === 'object' ? s.shiftId : s;
  const name = String(shiftObj.name || s.shiftName || '').trim();
  const startTime = String(shiftObj.startTime || s.shiftStartTime || s.startTime || '').trim();
  const endTime = String(shiftObj.endTime || s.shiftEndTime || s.endTime || '').trim();

  let calculatedHours = Number(shiftObj.duration ?? shiftObj.durationHours ?? s.duration);
  if (!Number.isFinite(calculatedHours) || calculatedHours <= 0) {
    const startMin = parseMinutesFromHHmm(startTime);
    const endMin = parseMinutesFromHHmm(endTime);
    if (startMin !== null && endMin !== null) {
      let diff = endMin - startMin;
      if (diff <= 0) diff += 1440;
      calculatedHours = Math.round((diff / 60) * 100) / 100;
    } else {
      calculatedHours = 8;
    }
  }

  if (!name) return null;
  return {
    _id: shiftObj._id ? String(shiftObj._id) : '',
    name,
    startTime,
    endTime,
    durationHours: calculatedHours,
    calculatedHours,
    source: sourceLabel || '',
  };
}

export function autoCalculateShift({ availableShifts = [], detectedShifts = [], firstInTimestamp = null, date }) {
  // 1. Prefer shift already detected by HRMS attendance engine
  for (const ds of detectedShifts) {
    const normalized = normalizeShiftItem(ds, 'hrms_detected');
    if (normalized) {
      const autoOutAt =
        shiftEndAtIst(date, normalized.startTime, normalized.endTime) ||
        new Date((firstInTimestamp ? new Date(firstInTimestamp).getTime() : Date.now()) + normalized.durationHours * 3600 * 1000);
      return { ...normalized, autoOutAt };
    }
  }

  // 2. Otherwise pick the closest shift from employee group / available shifts using first biometric IN (or current IST time)
  const candidates = availableShifts
    .map((s) => normalizeShiftItem(s, s.source || 'employee_group'))
    .filter(Boolean);

  if (candidates.length === 0) return null;

  const refMinutes = firstInTimestamp
    ? currentIstMinutes(new Date(firstInTimestamp))
    : currentIstMinutes(new Date());

  let best = candidates[0];
  let bestDiff = Infinity;
  for (const c of candidates) {
    const startMin = parseMinutesFromHHmm(c.startTime);
    if (startMin === null) continue;
    let diff = Math.abs(refMinutes - startMin);
    if (diff > 720) diff = 1440 - diff; // wrap across midnight
    if (diff < bestDiff) {
      bestDiff = diff;
      best = c;
    }
  }

  const autoOutAt =
    shiftEndAtIst(date, best.startTime, best.endTime) ||
    new Date((firstInTimestamp ? new Date(firstInTimestamp).getTime() : Date.now()) + best.durationHours * 3600 * 1000);

  return { ...best, autoOutAt };
}

async function fetchJsonSafe(url, headers = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json', ...headers },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetch biometric IN/OUT punches, Employee Group, and auto-calculated shift from HRMS for a tagged employee.
 */
export async function fetchHrmsBiometricAndGroupData({ tag, date, hrmsToken = '' }) {
  const empNo = String(tag?.employeeId || '').trim();
  const fallbackGroup = tag?.employeeGroupName
    ? {
        _id: tag.employeeGroupId || '',
        name: tag.employeeGroupName,
        code: tag.employeeGroupCode || '',
      }
    : null;

  if (!empNo) {
    return {
      employeeGroup: fallbackGroup,
      biometricPunches: [],
      firstIn: null,
      lastOut: null,
      availableShifts: [],
      shiftSource: '',
      autoCalculatedShift: null,
      biometricNotice: 'Employee ID is missing on this tag.',
    };
  }

  const sourceId = tag?.sourceId?._id || tag?.sourceId || '';
  const publicEmp = await findConfiguredHrmsEmployeeById(
    tag?.hrmsEmployeeId || empNo,
    sourceId ? String(sourceId) : '',
    { bypassCache: true }
  );

  let employeeGroup = fallbackGroup;
  if (publicEmp?.employeeGroupName) {
    employeeGroup = {
      _id: tag?.employeeGroupId || '',
      name: publicEmp.employeeGroupName,
      code: publicEmp.employeeGroupCode || '',
    };
    if (tag?._id && employeeGroup.name !== tag.employeeGroupName) {
      HrmsEmployeeTag.updateOne(
        { _id: tag._id },
        {
          $set: {
            employeeGroupName: employeeGroup.name,
            employeeGroupCode: employeeGroup.code,
          },
        }
      ).catch(() => {});
    }
  }

  // Extract biometric IN/OUT punches & shifts directly from public API (x-api-key)
  let biometricPunches = [];
  if (publicEmp) {
    const bioShifts = Array.isArray(publicEmp.biometricShifts) ? publicEmp.biometricShifts : [];
    for (const s of bioShifts) {
      if (s?.inTime) {
        biometricPunches.push({
          _id: `pub-in-${s.shiftNumber || biometricPunches.length}`,
          timestamp: s.inTime,
          type: 'IN',
          subType: s.shiftName || 'biometric',
          deviceName: s.shiftName ? `Shift ${s.shiftNumber || 1}: ${s.shiftName}` : 'Biometric',
        });
      }
      if (s?.outTime) {
        biometricPunches.push({
          _id: `pub-out-${s.shiftNumber || biometricPunches.length}`,
          timestamp: s.outTime,
          type: 'OUT',
          subType: s.shiftName || 'biometric',
          deviceName: s.shiftName ? `Shift ${s.shiftNumber || 1}: ${s.shiftName}` : 'Biometric',
        });
      }
    }
    if (biometricPunches.length === 0) {
      if (publicEmp.inTime) {
        biometricPunches.push({
          _id: 'pub-in-0',
          timestamp: publicEmp.inTime,
          type: 'IN',
          subType: 'biometric',
          deviceName: 'Biometric',
        });
      }
      if (publicEmp.outTime) {
        biometricPunches.push({
          _id: 'pub-out-0',
          timestamp: publicEmp.outTime,
          type: 'OUT',
          subType: 'biometric',
          deviceName: 'Biometric',
        });
      }
    }
    biometricPunches.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  }

  const publicDetectedShifts = [];
  if (publicEmp?.biometricShifts?.length) {
    publicDetectedShifts.push(...publicEmp.biometricShifts);
  }
  if (publicEmp?.shifts?.assignedShift) {
    publicDetectedShifts.push(publicEmp.shifts.assignedShift);
  }
  const publicAvailableShifts = Array.isArray(publicEmp?.shifts?.weekdaySchedule)
    ? publicEmp.shifts.weekdaySchedule
    : [];

  let sourceDoc = null;
  if (sourceId) {
    sourceDoc = await HrmsApiSource.findById(sourceId).lean();
  }
  if (!sourceDoc) {
    sourceDoc = await HrmsApiSource.findOne({ isActive: true }).sort({ createdAt: 1 }).lean();
  }

  let origin = tag?.hrmsAuthOrigin || '';
  if (!origin && sourceDoc?.url) {
    try {
      origin = new URL(sourceDoc.url).origin;
    } catch {
      origin = '';
    }
  }

  const token = hrmsToken || tag?.hrmsAuthToken || '';
  if (!origin || !token) {
    const inPunches = biometricPunches.filter((p) => p.type.includes('IN'));
    const outPunches = biometricPunches.filter((p) => p.type.includes('OUT'));
    const firstIn = inPunches[0]?.timestamp || biometricPunches[0]?.timestamp || null;
    const lastOut =
      outPunches.length > 0
        ? outPunches[outPunches.length - 1].timestamp
        : biometricPunches.length > 1
          ? biometricPunches[biometricPunches.length - 1].timestamp
          : null;

    const autoCalculatedShift = autoCalculateShift({
      availableShifts: publicAvailableShifts,
      detectedShifts: publicDetectedShifts,
      firstInTimestamp: firstIn,
      date,
    });

    return {
      employeeGroup,
      biometricPunches,
      firstIn,
      lastOut,
      availableShifts: publicAvailableShifts.map((s) => normalizeShiftItem(s, 'public_api')).filter(Boolean),
      shiftSource: 'public_api',
      autoCalculatedShift,
      biometricNotice: '',
    };
  }

  const authHeaders = { Authorization: `Bearer ${token}` };

  const [empRes, availShiftsRes, detailRes] = await Promise.all([
    fetchJsonSafe(`${origin}/api/employees/${encodeURIComponent(empNo)}`, authHeaders),
    fetchJsonSafe(
      `${origin}/api/attendance/${encodeURIComponent(empNo)}/${encodeURIComponent(date)}/available-shifts`,
      authHeaders
    ),
    fetchJsonSafe(
      `${origin}/api/attendance/detail?employeeNumber=${encodeURIComponent(empNo)}&date=${encodeURIComponent(date)}`,
      authHeaders
    ),
  ]);

  let listRecord = null;
  if (!detailRes?.data) {
    const listRes = await fetchJsonSafe(
      `${origin}/api/attendance/list?employeeNumber=${encodeURIComponent(empNo)}&startDate=${encodeURIComponent(date)}&endDate=${encodeURIComponent(date)}`,
      authHeaders
    );
    if (Array.isArray(listRes?.data) && listRes.data.length > 0) {
      listRecord = listRes.data[0];
    }
  }

  // 1. Employee Group
  const empData = empRes?.data || empRes?.employee || empRes || null;
  const rawGroup = empData?.employee_group_id || empData?.employeeGroup || null;
  if (rawGroup && typeof rawGroup === 'object' && rawGroup.name) {
    employeeGroup = {
      _id: String(rawGroup._id || ''),
      name: String(rawGroup.name).trim(),
      code: String(rawGroup.code || '').trim(),
    };
    if (tag?._id && employeeGroup.name !== tag.employeeGroupName) {
      HrmsEmployeeTag.updateOne(
        { _id: tag._id },
        {
          $set: {
            employeeGroupId: employeeGroup._id,
            employeeGroupName: employeeGroup.name,
            employeeGroupCode: employeeGroup.code,
          },
        }
      ).catch(() => {});
    }
  }

  // 2. Biometric IN/OUT punches from AttendanceRawLog + record.shifts + public API fallback
  const rawLogs = Array.isArray(detailRes?.rawLogs) ? detailRes.rawLogs : [];
  if (rawLogs.length > 0) {
    biometricPunches = rawLogs
      .map((log) => ({
        _id: String(log._id || ''),
        timestamp: log.timestamp || log.punchTime || log.createdAt,
        type: String(log.type || log.direction || log.inOut || 'IN').toUpperCase(),
        subType: log.subType || log.source || 'biometric',
        deviceName: log.deviceName || log.deviceId || '',
      }))
      .filter((p) => p.timestamp)
      .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  }

  const dailyRecord = detailRes?.data || listRecord || null;
  if (biometricPunches.length === 0 && dailyRecord) {
    const derived = [];
    const shiftList = Array.isArray(dailyRecord.shifts) ? dailyRecord.shifts : [];
    for (const s of shiftList) {
      if (s?.inTime) derived.push({ _id: `in-${derived.length}`, timestamp: s.inTime, type: 'IN', subType: 'attendance', deviceName: 'Biometric' });
      if (s?.outTime) derived.push({ _id: `out-${derived.length}`, timestamp: s.outTime, type: 'OUT', subType: 'attendance', deviceName: 'Biometric' });
    }
    if (derived.length === 0) {
      if (dailyRecord.inTime) derived.push({ _id: 'in-0', timestamp: dailyRecord.inTime, type: 'IN', subType: 'attendance', deviceName: 'Biometric' });
      if (dailyRecord.outTime) derived.push({ _id: 'out-0', timestamp: dailyRecord.outTime, type: 'OUT', subType: 'attendance', deviceName: 'Biometric' });
    }
    biometricPunches = derived.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  }

  const inPunches = biometricPunches.filter((p) => p.type.includes('IN'));
  const outPunches = biometricPunches.filter((p) => p.type.includes('OUT'));
  const firstIn = inPunches[0]?.timestamp || biometricPunches[0]?.timestamp || null;
  const lastOut =
    outPunches.length > 0
      ? outPunches[outPunches.length - 1].timestamp
      : biometricPunches.length > 1
        ? biometricPunches[biometricPunches.length - 1].timestamp
        : null;

  // 3. Available shifts & auto-calculated shift
  const availableShifts =
    Array.isArray(availShiftsRes?.data) && availShiftsRes.data.length > 0
      ? availShiftsRes.data
      : publicAvailableShifts;
  const shiftSource = String(availShiftsRes?.source || 'public_api');
  const detectedShifts =
    Array.isArray(dailyRecord?.shifts) && dailyRecord.shifts.length > 0
      ? dailyRecord.shifts
      : publicDetectedShifts;

  const autoCalculatedShift = autoCalculateShift({
    availableShifts,
    detectedShifts,
    firstInTimestamp: firstIn,
    date,
  });

  return {
    employeeGroup,
    biometricPunches,
    firstIn,
    lastOut,
    availableShifts: availableShifts.map((s) => normalizeShiftItem(s, shiftSource)).filter(Boolean),
    shiftSource,
    autoCalculatedShift,
    biometricNotice: '',
  };
}
