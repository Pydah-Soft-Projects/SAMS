import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import QRCode from 'qrcode';
import HrmsDepartment from '../models/HrmsDepartment.js';
import HrmsSubDepartment from '../models/HrmsSubDepartment.js';
import HrmsDesignation from '../models/HrmsDesignation.js';
import HrmsEmployeeTag from '../models/HrmsEmployeeTag.js';
import HrmsEmployeeRegistration from '../models/HrmsEmployeeRegistration.js';
import HrmsApiSource from '../models/HrmsApiSource.js';
import HrmsAttendanceLog from '../models/HrmsAttendanceLog.js';
import Registration from '../models/Registration.js';
import { requireAnyPermission, requirePermission, userHasPermission } from '../middleware/auth.js';
import { createMulter } from '../utils/storage.js';
import { isObjectStorageEnabled, uploadPhoto, deleteStoredObject } from '../services/objectStorage.js';
import { haversineDistance } from '../services/geoLocationService.js';
import { todayDateStringIst } from '../utils/istTime.js';
import {
  fetchEmployeesFromSource,
  fetchHrmsBiometricAndGroupData,
  findConfiguredHrmsEmployeeById,
  invalidateHrmsSourceCache,
  listConfiguredHrmsEmployees,
  searchConfiguredHrmsEmployees,
} from '../services/hrmsPublicApiService.js';
import {
  extractFaceEmbedding,
  compareFaceEmbeddings,
  searchFaceEmbeddings,
} from '../services/aiClient.js';
import {
  HRMS_FACE_ID_PREFIX,
  indexHrmsEmployeeRegistration,
  removeHrmsEmployeeFromFaceIndex,
} from '../services/faceIndexService.js';
import { photoUrlFromPath } from '../utils/displayInfo.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = Router();

const upload = createMulter('hrms-employees', (req, file) => {
  const empId = String(req.params.hrmsEmployeeId || 'emp').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${empId}-${Date.now()}${path.extname(file.originalname) || '.jpg'}`;
});

function slugify(name) {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseGeoTagInput(geoTagInput) {
  if (geoTagInput === undefined) return { provided: false };
  if (geoTagInput === null) {
    return {
      provided: true,
      value: { latitude: null, longitude: null, radius: 100, address: '' },
    };
  }
  if (typeof geoTagInput !== 'object') {
    return { error: 'geoTag must be an object', status: 400 };
  }

  const rawLat = geoTagInput.latitude;
  const rawLng = geoTagInput.longitude;
  const hasLat = rawLat !== undefined && rawLat !== null && String(rawLat).trim() !== '';
  const hasLng = rawLng !== undefined && rawLng !== null && String(rawLng).trim() !== '';

  if (hasLat !== hasLng) {
    return { error: 'Both latitude and longitude are required when setting a geo-tag', status: 400 };
  }

  let latitude = null;
  let longitude = null;
  if (hasLat && hasLng) {
    latitude = Number(rawLat);
    longitude = Number(rawLng);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      return { error: 'Latitude must be between -90 and 90', status: 400 };
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return { error: 'Longitude must be between -180 and 180', status: 400 };
    }
  }

  let radius = 100;
  if (geoTagInput.radius !== undefined && geoTagInput.radius !== null && String(geoTagInput.radius).trim() !== '') {
    radius = Number(geoTagInput.radius);
    if (!Number.isFinite(radius) || radius < 1 || radius > 100000) {
      return { error: 'Geo-tag radius must be between 1 and 100000 meters', status: 400 };
    }
  }

  const address = geoTagInput.address !== undefined ? String(geoTagInput.address || '').trim() : '';

  return {
    provided: true,
    value: { latitude, longitude, radius, address },
  };
}

function normalizeSubDepartment(sub) {
  if (!sub) return sub;
  const rawList = Array.isArray(sub.departmentIds) && sub.departmentIds.length > 0
    ? sub.departmentIds
    : sub.departmentId
      ? [sub.departmentId]
      : [];
  const seen = new Set();
  const departmentIds = [];
  for (const item of rawList) {
    if (!item) continue;
    const key = String(item._id || item);
    if (!seen.has(key)) {
      seen.add(key);
      departmentIds.push(item);
    }
  }
  return {
    ...sub,
    departmentIds,
    departmentId: departmentIds[0] || null,
  };
}

async function resolveDepartmentIdsInput(departmentIdsInput, departmentIdInput) {
  let raw = [];
  if (departmentIdsInput !== undefined) {
    if (!Array.isArray(departmentIdsInput)) {
      return { error: 'departmentIds must be an array', status: 400 };
    }
    raw = departmentIdsInput;
  } else if (departmentIdInput !== undefined) {
    raw = departmentIdInput ? [departmentIdInput] : [];
  } else {
    return { provided: false, ids: [] };
  }

  const uniqueIds = [...new Set(raw.map((id) => String(id || '').trim()).filter(Boolean))];
  for (const id of uniqueIds) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return { error: 'Invalid HRMS Department ID', status: 400 };
    }
  }

  if (uniqueIds.length > 0) {
    const foundCount = await HrmsDepartment.countDocuments({ _id: { $in: uniqueIds } });
    if (foundCount !== uniqueIds.length) {
      return { error: 'One or more selected HRMS Departments were not found', status: 404 };
    }
  }

  return { provided: true, ids: uniqueIds };
}

function resolveShiftLimitsInput(rawLimits) {
  if (rawLimits === undefined) return { provided: false, limits: [] };
  if (!Array.isArray(rawLimits)) {
    return { error: 'shiftLimits must be an array', status: 400 };
  }
  const map = new Map();
  for (const item of rawLimits) {
    const shiftName = String(item?.shiftName || '').trim();
    if (!shiftName) continue;
    const parsedMax = parseRequiredManpower(item?.maxManpower);
    if (parsedMax === null) {
      return { error: 'Shift max manpower must be a non-negative whole number', status: 400 };
    }
    map.set(shiftName.toLowerCase(), { shiftName, maxManpower: parsedMax });
  }
  return { provided: true, limits: [...map.values()] };
}

function normalizeDesignation(desig) {
  if (!desig) return desig;
  const rawMappings = Array.isArray(desig.subDepartmentMappings) && desig.subDepartmentMappings.length > 0
    ? desig.subDepartmentMappings
    : null;

  let subDepartmentMappings = [];
  if (rawMappings) {
    const seen = new Set();
    for (const m of rawMappings) {
      if (!m?.subDepartmentId) continue;
      const key = String(m.subDepartmentId._id || m.subDepartmentId);
      if (seen.has(key)) continue;
      seen.add(key);
      subDepartmentMappings.push({
        subDepartmentId: m.subDepartmentId,
        requiredManpower: Number(m.requiredManpower) || 0,
        shiftLimits: Array.isArray(m.shiftLimits) ? m.shiftLimits : [],
      });
    }
  } else {
    const rawList = Array.isArray(desig.subDepartmentIds) && desig.subDepartmentIds.length > 0
      ? desig.subDepartmentIds
      : desig.subDepartmentId
        ? [desig.subDepartmentId]
        : [];
    const seen = new Set();
    rawList.forEach((item, idx) => {
      if (!item) return;
      const key = String(item._id || item);
      if (seen.has(key)) return;
      seen.add(key);
      subDepartmentMappings.push({
        subDepartmentId: item,
        requiredManpower: idx === 0 ? Number(desig.requiredManpower) || 0 : 0,
        shiftLimits: [],
      });
    });
  }

  const subDepartmentIds = subDepartmentMappings.map((m) => m.subDepartmentId);
  const totalManpower =
    subDepartmentMappings.length > 0
      ? subDepartmentMappings.reduce((sum, m) => sum + (Number(m.requiredManpower) || 0), 0)
      : Number(desig.requiredManpower) || 0;

  return {
    ...desig,
    subDepartmentMappings,
    subDepartmentIds,
    subDepartmentId: subDepartmentIds[0] || null,
    requiredManpower: totalManpower,
    shiftLimits: Array.isArray(desig.shiftLimits) ? desig.shiftLimits : [],
  };
}

async function resolveSubDepartmentMappingsInput(
  mappingsInput,
  subDepartmentIdsInput,
  subDepartmentIdInput,
  fallbackManpower = 0
) {
  let rawEntries = null;
  if (mappingsInput !== undefined) {
    if (!Array.isArray(mappingsInput)) {
      return { error: 'subDepartmentMappings must be an array', status: 400 };
    }
    rawEntries = mappingsInput.map((entry) => ({
      subDepartmentId: String(entry?.subDepartmentId?._id || entry?.subDepartmentId || '').trim(),
      requiredManpower: entry?.requiredManpower,
      shiftLimits: entry?.shiftLimits,
    }));
  } else if (subDepartmentIdsInput !== undefined) {
    if (!Array.isArray(subDepartmentIdsInput)) {
      return { error: 'subDepartmentIds must be an array', status: 400 };
    }
    rawEntries = subDepartmentIdsInput.map((id, idx) => ({
      subDepartmentId: String(id || '').trim(),
      requiredManpower: idx === 0 ? fallbackManpower : 0,
    }));
  } else if (subDepartmentIdInput !== undefined) {
    rawEntries = subDepartmentIdInput
      ? [{ subDepartmentId: String(subDepartmentIdInput).trim(), requiredManpower: fallbackManpower }]
      : [];
  } else {
    return { provided: false, mappings: [], ids: [], docs: [], totalManpower: 0 };
  }

  const mapById = new Map();
  for (const entry of rawEntries) {
    if (!entry.subDepartmentId) continue;
    if (!mongoose.Types.ObjectId.isValid(entry.subDepartmentId)) {
      return { error: 'Invalid HRMS Sub-Department ID', status: 400 };
    }
    const parsedCount = parseRequiredManpower(entry.requiredManpower);
    if (parsedCount === null) {
      return { error: 'Manpower required must be a non-negative whole number', status: 400 };
    }
    const resolvedSubShiftLimits = resolveShiftLimitsInput(entry.shiftLimits);
    if (resolvedSubShiftLimits.error) {
      return { error: resolvedSubShiftLimits.error, status: resolvedSubShiftLimits.status };
    }
    mapById.set(entry.subDepartmentId, {
      subDepartmentId: entry.subDepartmentId,
      requiredManpower: parsedCount,
      shiftLimits: resolvedSubShiftLimits.provided ? resolvedSubShiftLimits.limits : [],
    });
  }

  const mappings = [...mapById.values()];
  const ids = mappings.map((m) => m.subDepartmentId);
  let docs = [];
  if (ids.length > 0) {
    docs = await HrmsSubDepartment.find({ _id: { $in: ids } }).lean();
    if (docs.length !== ids.length) {
      return { error: 'One or more selected HRMS Sub-Departments were not found', status: 404 };
    }
  }

  const totalManpower = mappings.reduce((sum, m) => sum + m.requiredManpower, 0);
  return { provided: true, mappings, ids, docs, totalManpower };
}

// ─── Dashboard ───────────────────────────────────────────────────────────────

router.get(
  '/dashboard',
  requireAnyPermission(['hrms', 'hrms_departments', 'hrms_sub_departments', 'hrms_designations', 'hrms_employee_tagging'], 'read'),
  asyncHandler(async (req, res) => {
    const [
      departments,
      subDepartments,
      designations,
      subDeptCounts,
      designationDeptCounts,
      totalTaggedEmployees,
      activeTaggedEmployees,
    ] = await Promise.all([
      HrmsDepartment.find({}).sort({ createdAt: -1 }).lean(),
      HrmsSubDepartment.find({})
        .populate('departmentIds', 'name code isActive')
        .populate('departmentId', 'name code isActive')
        .sort({ createdAt: -1 })
        .lean(),
      HrmsDesignation.find({})
        .populate('departmentId', 'name code isActive')
        .populate('subDepartmentIds', 'name code isActive')
        .populate('subDepartmentId', 'name code isActive')
        .populate('subDepartmentMappings.subDepartmentId', 'name code isActive')
        .sort({ createdAt: -1 })
        .lean(),
      HrmsSubDepartment.aggregate([
        {
          $project: {
            isActive: 1,
            deptRefs: {
              $cond: [
                { $gt: [{ $size: { $ifNull: ['$departmentIds', []] } }, 0] },
                '$departmentIds',
                { $cond: [{ $ne: ['$departmentId', null] }, ['$departmentId'], []] },
              ],
            },
          },
        },
        { $unwind: '$deptRefs' },
        {
          $group: {
            _id: '$deptRefs',
            totalCount: { $sum: 1 },
            activeCount: {
              $sum: { $cond: [{ $eq: ['$isActive', true] }, 1, 0] },
            },
          },
        },
      ]),
      HrmsDesignation.aggregate([
        {
          $group: {
            _id: '$departmentId',
            totalCount: { $sum: 1 },
            activeCount: {
              $sum: { $cond: [{ $eq: ['$isActive', true] }, 1, 0] },
            },
            totalManpower: { $sum: { $ifNull: ['$requiredManpower', 0] } },
            activeManpower: {
              $sum: { $cond: [{ $eq: ['$isActive', true] }, { $ifNull: ['$requiredManpower', 0] }, 0] },
            },
          },
        },
      ]),
      HrmsEmployeeTag.countDocuments({}),
      HrmsEmployeeTag.countDocuments({ isActive: true }),
    ]);

    const subCountMap = new Map(
      subDeptCounts.map((row) => [String(row._id), { total: row.totalCount, active: row.activeCount }])
    );
    const desigDeptMap = new Map(
      designationDeptCounts.map((row) => [
        String(row._id),
        {
          total: row.totalCount,
          active: row.activeCount,
          totalManpower: row.totalManpower,
          activeManpower: row.activeManpower,
        },
      ])
    );

    const activeDepartments = departments.filter((d) => d.isActive).length;
    const activeSubDepartments = subDepartments.filter((s) => s.isActive).length;
    const activeDesignationsList = designations.filter((d) => d.isActive);
    const totalRequiredManpower = designations.reduce((sum, d) => sum + (Number(d.requiredManpower) || 0), 0);
    const activeRequiredManpower = activeDesignationsList.reduce(
      (sum, d) => sum + (Number(d.requiredManpower) || 0),
      0
    );

    const departmentBreakdown = departments.map((dept) => {
      const subCounts = subCountMap.get(String(dept._id)) || { total: 0, active: 0 };
      const desigCounts = desigDeptMap.get(String(dept._id)) || {
        total: 0,
        active: 0,
        totalManpower: 0,
        activeManpower: 0,
      };
      return {
        _id: dept._id,
        name: dept.name,
        code: dept.code,
        isActive: dept.isActive,
        subDepartmentCount: subCounts.total,
        activeSubDepartmentCount: subCounts.active,
        designationCount: desigCounts.total,
        activeDesignationCount: desigCounts.active,
        requiredManpower: desigCounts.activeManpower,
        totalManpower: desigCounts.totalManpower,
      };
    });

    res.json({
      summary: {
        totalDepartments: departments.length,
        activeDepartments,
        inactiveDepartments: departments.length - activeDepartments,
        totalSubDepartments: subDepartments.length,
        activeSubDepartments,
        inactiveSubDepartments: subDepartments.length - activeSubDepartments,
        totalDesignations: designations.length,
        activeDesignations: activeDesignationsList.length,
        inactiveDesignations: designations.length - activeDesignationsList.length,
        totalRequiredManpower,
        activeRequiredManpower,
        totalTaggedEmployees,
        activeTaggedEmployees,
      },
      departmentBreakdown,
      recentDepartments: departments.slice(0, 5),
      recentSubDepartments: subDepartments.slice(0, 5).map(normalizeSubDepartment),
      recentDesignations: designations.slice(0, 5).map(normalizeDesignation),
    });
  })
);

// ─── HRMS Departments ────────────────────────────────────────────────────────

router.get(
  '/departments',
  requireAnyPermission(['hrms', 'hrms_departments', 'hrms_sub_departments'], 'read'),
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.isActive === 'true') filter.isActive = true;
    if (req.query.isActive === 'false') filter.isActive = false;

    const search = String(req.query.search || '').trim();
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ name: regex }, { code: regex }, { headName: regex }, { description: regex }];
    }

    const [departments, subDeptCounts, allSubDepts, allDesignations, tagCountsByDesig] = await Promise.all([
      HrmsDepartment.find(filter)
        .populate('headDesignationId', 'name code requiredManpower')
        .sort({ createdAt: -1 })
        .lean(),
      HrmsSubDepartment.aggregate([
        {
          $project: {
            deptRefs: {
              $cond: [
                { $gt: [{ $size: { $ifNull: ['$departmentIds', []] } }, 0] },
                '$departmentIds',
                { $cond: [{ $ne: ['$departmentId', null] }, ['$departmentId'], []] },
              ],
            },
          },
        },
        { $unwind: '$deptRefs' },
        { $group: { _id: '$deptRefs', count: { $sum: 1 } } },
      ]),
      HrmsSubDepartment.find({ isActive: true }).select('_id departmentId departmentIds').lean(),
      HrmsDesignation.find({ isActive: true })
        .select('name code departmentId subDepartmentId subDepartmentIds subDepartmentMappings requiredManpower')
        .lean(),
      HrmsEmployeeTag.aggregate([
        { $match: { isActive: true } },
        { $group: { _id: '$designationId', count: { $sum: 1 } } },
      ]),
    ]);

    const countMap = new Map(subDeptCounts.map((row) => [String(row._id), row.count]));
    const taggedCountMap = new Map(tagCountsByDesig.map((r) => [String(r._id), r.count]));
    const subToDepts = new Map();
    for (const s of allSubDepts) {
      const refs = Array.isArray(s.departmentIds) && s.departmentIds.length > 0
        ? s.departmentIds
        : s.departmentId
          ? [s.departmentId]
          : [];
      subToDepts.set(String(s._id), refs.map(String));
    }

    const desigsByDept = new Map();
    for (const d of allDesignations) {
      const deptIdsForDesig = new Set();
      if (d.departmentId) deptIdsForDesig.add(String(d.departmentId));
      const subRefs = Array.isArray(d.subDepartmentMappings) && d.subDepartmentMappings.length > 0
        ? d.subDepartmentMappings.map((m) => m.subDepartmentId)
        : Array.isArray(d.subDepartmentIds) && d.subDepartmentIds.length > 0
          ? d.subDepartmentIds
          : d.subDepartmentId
            ? [d.subDepartmentId]
            : [];
      for (const sid of subRefs) {
        const mappedDepts = subToDepts.get(String(sid)) || [];
        for (const did of mappedDepts) deptIdsForDesig.add(did);
      }

      const item = {
        _id: d._id,
        name: d.name,
        code: d.code || '',
        requiredManpower: Number(d.requiredManpower) || 0,
        taggedCount: taggedCountMap.get(String(d._id)) || 0,
      };
      for (const did of deptIdsForDesig) {
        if (!desigsByDept.has(did)) desigsByDept.set(did, []);
        desigsByDept.get(did).push(item);
      }
    }

    const result = departments.map((dept) => {
      const mapped = (desigsByDept.get(String(dept._id)) || []).sort(
        (a, b) => (b.requiredManpower + b.taggedCount) - (a.requiredManpower + a.taggedCount)
      );
      return {
        ...dept,
        subDepartmentCount: countMap.get(String(dept._id)) || 0,
        mappedHeadDesignations: mapped,
      };
    });

    res.json(result);
  })
);

router.get(
  '/departments/:id',
  requirePermission('hrms_departments', 'read'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid department ID' });
    }
    const department = await HrmsDepartment.findById(req.params.id).lean();
    if (!department) return res.status(404).json({ error: 'HRMS Department not found' });

    const subDepartmentCount = await HrmsSubDepartment.countDocuments({
      $or: [{ departmentIds: department._id }, { departmentId: department._id }],
    });
    res.json({ ...department, subDepartmentCount });
  })
);

router.get(
  '/departments/:id/qr',
  requireAnyPermission(['hrms', 'hrms_departments'], 'read'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid department ID' });
    }
    const department = await HrmsDepartment.findById(req.params.id).lean();
    if (!department) return res.status(404).json({ error: 'HRMS Department not found' });

    const hasGeo =
      department.geoTag?.latitude !== null &&
      department.geoTag?.latitude !== undefined &&
      department.geoTag?.longitude !== null &&
      department.geoTag?.longitude !== undefined;

    const qrPayload = JSON.stringify({
      type: 'hrms_department',
      departmentId: String(department._id),
      name: department.name,
      code: department.code || '',
      slug: department.slug,
      ...(hasGeo
        ? {
            geoTag: {
              latitude: department.geoTag.latitude,
              longitude: department.geoTag.longitude,
              radius: department.geoTag.radius || 100,
              address: department.geoTag.address || '',
            },
          }
        : {}),
    });

    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      width: 320,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    });

    res.json({ qrDataUrl, qrPayload, department });
  })
);

router.post(
  '/departments',
  requirePermission('hrms_departments', 'write'),
  asyncHandler(async (req, res) => {
    const { name, code, headName, headDesignationId, description, geoTag, isActive, metadata } = req.body;
    if (!name?.trim()) {
      return res.status(400).json({ error: 'Department name is required' });
    }

    const parsedGeo = parseGeoTagInput(geoTag);
    if (parsedGeo.error) {
      return res.status(parsedGeo.status).json({ error: parsedGeo.error });
    }

    let resolvedHeadDesigId = null;
    let resolvedHeadName = headName ? String(headName).trim() : '';
    if (headDesignationId) {
      if (!mongoose.Types.ObjectId.isValid(headDesignationId)) {
        return res.status(400).json({ error: 'Invalid headDesignationId' });
      }
      const headDesig = await HrmsDesignation.findById(headDesignationId).lean();
      if (!headDesig) {
        return res.status(404).json({ error: 'Selected head designation was not found' });
      }
      resolvedHeadDesigId = headDesig._id;
      if (!resolvedHeadName) resolvedHeadName = headDesig.name;
    }

    const slug = slugify(req.body.slug || name);
    if (!slug) {
      return res.status(400).json({ error: 'Department name must contain valid characters' });
    }

    const existing = await HrmsDepartment.findOne({ slug });
    if (existing) {
      return res.status(409).json({ error: `An HRMS department named "${existing.name}" already exists` });
    }

    const department = await HrmsDepartment.create({
      name: name.trim(),
      code: code ? String(code).trim().toUpperCase() : '',
      slug,
      headName: resolvedHeadName,
      headDesignationId: resolvedHeadDesigId,
      description: description ? String(description).trim() : '',
      ...(parsedGeo.provided && { geoTag: parsedGeo.value }),
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      metadata: metadata || {},
    });

    const populated = await HrmsDepartment.findById(department._id)
      .populate('headDesignationId', 'name code requiredManpower')
      .lean();
    res.status(201).json({ ...populated, subDepartmentCount: 0, mappedHeadDesignations: [] });
  })
);

router.put(
  '/departments/:id',
  requirePermission('hrms_departments', 'write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid department ID' });
    }

    const { name, code, headName, headDesignationId, description, geoTag, isActive, metadata } = req.body;
    const updates = {};

    if (geoTag !== undefined) {
      const parsedGeo = parseGeoTagInput(geoTag);
      if (parsedGeo.error) {
        return res.status(parsedGeo.status).json({ error: parsedGeo.error });
      }
      updates.geoTag = parsedGeo.value;
    }

    if (name !== undefined) {
      if (!name?.trim()) return res.status(400).json({ error: 'Department name is required' });
      const newSlug = slugify(name);
      if (!newSlug) return res.status(400).json({ error: 'Department name must contain valid characters' });
      const duplicate = await HrmsDepartment.findOne({ slug: newSlug, _id: { $ne: req.params.id } });
      if (duplicate) {
        return res.status(409).json({ error: `An HRMS department named "${duplicate.name}" already exists` });
      }
      updates.name = name.trim();
      updates.slug = newSlug;
    }
    if (code !== undefined) updates.code = String(code).trim().toUpperCase();
    if (headDesignationId !== undefined) {
      if (!headDesignationId) {
        updates.headDesignationId = null;
        if (headName === undefined) updates.headName = '';
      } else {
        if (!mongoose.Types.ObjectId.isValid(headDesignationId)) {
          return res.status(400).json({ error: 'Invalid headDesignationId' });
        }
        const headDesig = await HrmsDesignation.findById(headDesignationId).lean();
        if (!headDesig) {
          return res.status(404).json({ error: 'Selected head designation was not found' });
        }
        updates.headDesignationId = headDesig._id;
        updates.headName = headDesig.name;
      }
    }
    if (headName !== undefined && headDesignationId === undefined) {
      updates.headName = String(headName).trim();
    }
    if (description !== undefined) updates.description = String(description).trim();
    if (isActive !== undefined) updates.isActive = Boolean(isActive);
    if (metadata !== undefined) updates.metadata = metadata;

    const department = await HrmsDepartment.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    })
      .populate('headDesignationId', 'name code requiredManpower')
      .lean();

    if (!department) return res.status(404).json({ error: 'HRMS Department not found' });

    const subDepartmentCount = await HrmsSubDepartment.countDocuments({
      $or: [{ departmentIds: department._id }, { departmentId: department._id }],
    });
    res.json({ ...department, subDepartmentCount });
  })
);

router.delete(
  '/departments/:id',
  requirePermission('hrms_departments', 'write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid department ID' });
    }

    const subCount = await HrmsSubDepartment.countDocuments({
      $or: [{ departmentIds: req.params.id }, { departmentId: req.params.id }],
    });
    if (subCount > 0) {
      return res.status(400).json({
        error: `Cannot delete department with ${subCount} tagged sub-department(s). Untag them first.`,
      });
    }

    const department = await HrmsDepartment.findByIdAndDelete(req.params.id);
    if (!department) return res.status(404).json({ error: 'HRMS Department not found' });

    res.json({ message: 'HRMS Department deleted' });
  })
);

// ─── HRMS Sub-Departments ────────────────────────────────────────────────────

router.get(
  '/sub-departments',
  requireAnyPermission(['hrms', 'hrms_sub_departments', 'hrms_designations'], 'read'),
  asyncHandler(async (req, res) => {
    const andClauses = [];
    if (req.query.departmentId) {
      if (!mongoose.Types.ObjectId.isValid(req.query.departmentId)) {
        return res.status(400).json({ error: 'Invalid departmentId filter' });
      }
      andClauses.push({
        $or: [{ departmentIds: req.query.departmentId }, { departmentId: req.query.departmentId }],
      });
    } else if (req.query.untagged === 'true') {
      andClauses.push({
        $and: [
          { $or: [{ departmentIds: { $exists: false } }, { departmentIds: { $size: 0 } }] },
          { departmentId: null },
        ],
      });
    }

    if (req.query.isActive === 'true') andClauses.push({ isActive: true });
    if (req.query.isActive === 'false') andClauses.push({ isActive: false });

    const search = String(req.query.search || '').trim();
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      andClauses.push({
        $or: [{ name: regex }, { code: regex }, { headName: regex }, { description: regex }],
      });
    }

    const filter = andClauses.length > 0 ? { $and: andClauses } : {};

    const [subDepartments, designationCounts, allDesignations, tagCountsByDesig] = await Promise.all([
      HrmsSubDepartment.find(filter)
        .populate('departmentIds', 'name code isActive')
        .populate('departmentId', 'name code isActive')
        .populate('headDesignationId', 'name code requiredManpower')
        .sort({ createdAt: -1 })
        .lean(),
      HrmsDesignation.aggregate([
        {
          $project: {
            entries: {
              $cond: [
                { $gt: [{ $size: { $ifNull: ['$subDepartmentMappings', []] } }, 0] },
                '$subDepartmentMappings',
                {
                  $map: {
                    input: {
                      $cond: [
                        { $gt: [{ $size: { $ifNull: ['$subDepartmentIds', []] } }, 0] },
                        '$subDepartmentIds',
                        { $cond: [{ $ne: ['$subDepartmentId', null] }, ['$subDepartmentId'], []] },
                      ],
                    },
                    as: 'sid',
                    in: {
                      subDepartmentId: '$$sid',
                      requiredManpower: { $ifNull: ['$requiredManpower', 0] },
                    },
                  },
                },
              ],
            },
          },
        },
        { $unwind: '$entries' },
        {
          $group: {
            _id: '$entries.subDepartmentId',
            designationCount: { $sum: 1 },
            totalRequiredManpower: { $sum: { $ifNull: ['$entries.requiredManpower', 0] } },
          },
        },
      ]),
      HrmsDesignation.find({ isActive: true })
        .select('name code subDepartmentId subDepartmentIds subDepartmentMappings requiredManpower')
        .lean(),
      HrmsEmployeeTag.aggregate([
        { $match: { isActive: true } },
        { $group: { _id: '$designationId', count: { $sum: 1 } } },
      ]),
    ]);

    const taggedCountMap = new Map(tagCountsByDesig.map((r) => [String(r._id), r.count]));
    const desigsBySub = new Map();
    for (const d of allDesignations) {
      if (Array.isArray(d.subDepartmentMappings) && d.subDepartmentMappings.length > 0) {
        for (const m of d.subDepartmentMappings) {
          if (!m?.subDepartmentId) continue;
          const sid = String(m.subDepartmentId);
          if (!desigsBySub.has(sid)) desigsBySub.set(sid, []);
          desigsBySub.get(sid).push({
            _id: d._id,
            name: d.name,
            code: d.code || '',
            requiredManpower: Number(m.requiredManpower) || 0,
            taggedCount: taggedCountMap.get(String(d._id)) || 0,
          });
        }
      } else {
        const refs = Array.isArray(d.subDepartmentIds) && d.subDepartmentIds.length > 0
          ? d.subDepartmentIds
          : d.subDepartmentId
            ? [d.subDepartmentId]
            : [];
        for (const sidRaw of refs) {
          const sid = String(sidRaw);
          if (!desigsBySub.has(sid)) desigsBySub.set(sid, []);
          desigsBySub.get(sid).push({
            _id: d._id,
            name: d.name,
            code: d.code || '',
            requiredManpower: Number(d.requiredManpower) || 0,
            taggedCount: taggedCountMap.get(String(d._id)) || 0,
          });
        }
      }
    }

    const desigMap = new Map(
      designationCounts.map((row) => [
        String(row._id),
        {
          designationCount: row.designationCount,
          totalRequiredManpower: row.totalRequiredManpower,
        },
      ])
    );

    const result = subDepartments.map((sub) => {
      const normalized = normalizeSubDepartment(sub);
      const stats = desigMap.get(String(sub._id)) || {
        designationCount: 0,
        totalRequiredManpower: 0,
      };
      const mapped = (desigsBySub.get(String(sub._id)) || []).sort(
        (a, b) => (b.requiredManpower + b.taggedCount) - (a.requiredManpower + a.taggedCount)
      );
      return {
        ...normalized,
        designationCount: stats.designationCount,
        totalRequiredManpower: stats.totalRequiredManpower,
        mappedHeadDesignations: mapped,
      };
    });

    res.json(result);
  })
);

router.get(
  '/sub-departments/:id',
  requirePermission('hrms_sub_departments', 'read'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid sub-department ID' });
    }
    const subDept = await HrmsSubDepartment.findById(req.params.id)
      .populate('departmentIds', 'name code isActive')
      .populate('departmentId', 'name code isActive')
      .lean();
    if (!subDept) return res.status(404).json({ error: 'HRMS Sub-Department not found' });
    res.json(normalizeSubDepartment(subDept));
  })
);

router.get(
  '/sub-departments/:id/qr',
  requireAnyPermission(['hrms', 'hrms_sub_departments'], 'read'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid sub-department ID' });
    }
    const subDept = await HrmsSubDepartment.findById(req.params.id)
      .populate('departmentIds', 'name code isActive')
      .populate('departmentId', 'name code isActive')
      .lean();
    if (!subDept) return res.status(404).json({ error: 'HRMS Sub-Department not found' });

    const normalized = normalizeSubDepartment(subDept);
    const hasGeo =
      normalized.geoTag?.latitude !== null &&
      normalized.geoTag?.latitude !== undefined &&
      normalized.geoTag?.longitude !== null &&
      normalized.geoTag?.longitude !== undefined;

    const qrPayload = JSON.stringify({
      type: 'hrms_sub_department',
      subDepartmentId: String(normalized._id),
      name: normalized.name,
      code: normalized.code || '',
      slug: normalized.slug,
      departmentIds: normalized.departmentIds.map((d) => String(d._id || d)),
      ...(hasGeo
        ? {
            geoTag: {
              latitude: normalized.geoTag.latitude,
              longitude: normalized.geoTag.longitude,
              radius: normalized.geoTag.radius || 100,
              address: normalized.geoTag.address || '',
            },
          }
        : {}),
    });

    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      width: 320,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    });

    res.json({ qrDataUrl, qrPayload, subDepartment: normalized });
  })
);

router.post(
  '/sub-departments',
  requirePermission('hrms_sub_departments', 'write'),
  asyncHandler(async (req, res) => {
    const { departmentIds, departmentId, name, code, headName, headDesignationId, description, geoTag, isActive, metadata } = req.body;

    const resolvedDepts = await resolveDepartmentIdsInput(departmentIds, departmentId);
    if (resolvedDepts.error) {
      return res.status(resolvedDepts.status).json({ error: resolvedDepts.error });
    }

    const parsedGeo = parseGeoTagInput(geoTag);
    if (parsedGeo.error) {
      return res.status(parsedGeo.status).json({ error: parsedGeo.error });
    }

    if (!name?.trim()) {
      return res.status(400).json({ error: 'Sub-department name is required' });
    }

    const slug = slugify(req.body.slug || name);
    if (!slug) {
      return res.status(400).json({ error: 'Sub-department name must contain valid characters' });
    }

    const existing = await HrmsSubDepartment.findOne({ slug });
    if (existing) {
      return res.status(409).json({
        error: `Sub-department "${existing.name}" already exists`,
      });
    }

    let resolvedHeadDesigId = null;
    let resolvedHeadName = headName ? String(headName).trim() : '';
    if (headDesignationId) {
      if (!mongoose.Types.ObjectId.isValid(headDesignationId)) {
        return res.status(400).json({ error: 'Invalid headDesignationId' });
      }
      const headDesig = await HrmsDesignation.findById(headDesignationId).lean();
      if (!headDesig) {
        return res.status(404).json({ error: 'Selected head designation was not found' });
      }
      resolvedHeadDesigId = headDesig._id;
      if (!resolvedHeadName) resolvedHeadName = headDesig.name;
    }

    const subDept = await HrmsSubDepartment.create({
      departmentIds: resolvedDepts.ids,
      departmentId: resolvedDepts.ids[0] || null,
      name: name.trim(),
      code: code ? String(code).trim().toUpperCase() : '',
      slug,
      headName: resolvedHeadName,
      headDesignationId: resolvedHeadDesigId,
      description: description ? String(description).trim() : '',
      ...(parsedGeo.provided && { geoTag: parsedGeo.value }),
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      metadata: metadata || {},
    });

    const populated = await HrmsSubDepartment.findById(subDept._id)
      .populate('departmentIds', 'name code isActive')
      .populate('departmentId', 'name code isActive')
      .populate('headDesignationId', 'name code requiredManpower')
      .lean();

    res.status(201).json(normalizeSubDepartment(populated));
  })
);

router.put(
  '/sub-departments/:id',
  requirePermission('hrms_sub_departments', 'write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid sub-department ID' });
    }

    const existing = await HrmsSubDepartment.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'HRMS Sub-Department not found' });

    const { departmentIds, departmentId, name, code, headName, headDesignationId, description, geoTag, isActive, metadata } = req.body;

    const resolvedDepts = await resolveDepartmentIdsInput(departmentIds, departmentId);
    if (resolvedDepts.error) {
      return res.status(resolvedDepts.status).json({ error: resolvedDepts.error });
    }

    let parsedGeo = { provided: false };
    if (geoTag !== undefined) {
      parsedGeo = parseGeoTagInput(geoTag);
      if (parsedGeo.error) {
        return res.status(parsedGeo.status).json({ error: parsedGeo.error });
      }
    }

    const targetName = name !== undefined ? name.trim() : existing.name;
    if (!targetName) return res.status(400).json({ error: 'Sub-department name is required' });

    const targetSlug = slugify(targetName);
    if (!targetSlug) return res.status(400).json({ error: 'Sub-department name must contain valid characters' });

    const duplicate = await HrmsSubDepartment.findOne({
      slug: targetSlug,
      _id: { $ne: existing._id },
    });
    if (duplicate) {
      return res.status(409).json({
        error: `Sub-department "${duplicate.name}" already exists`,
      });
    }

    const updates = {
      name: targetName,
      slug: targetSlug,
      ...(resolvedDepts.provided && {
        departmentIds: resolvedDepts.ids,
        departmentId: resolvedDepts.ids[0] || null,
      }),
      ...(code !== undefined && { code: String(code).trim().toUpperCase() }),
      ...(resolvedShiftLimits.provided && { shiftLimits: resolvedShiftLimits.limits }),
      ...(description !== undefined && { description: String(description).trim() }),
      ...(parsedGeo.provided && { geoTag: parsedGeo.value }),
      ...(isActive !== undefined && { isActive: Boolean(isActive) }),
      ...(metadata !== undefined && { metadata }),
    };

    if (headDesignationId !== undefined) {
      if (!headDesignationId) {
        updates.headDesignationId = null;
        if (headName === undefined) updates.headName = '';
      } else {
        if (!mongoose.Types.ObjectId.isValid(headDesignationId)) {
          return res.status(400).json({ error: 'Invalid headDesignationId' });
        }
        const headDesig = await HrmsDesignation.findById(headDesignationId).lean();
        if (!headDesig) {
          return res.status(404).json({ error: 'Selected head designation was not found' });
        }
        updates.headDesignationId = headDesig._id;
        updates.headName = headDesig.name;
      }
    } else if (headName !== undefined) {
      updates.headName = String(headName).trim();
    }

    const updated = await HrmsSubDepartment.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    })
      .populate('departmentIds', 'name code isActive')
      .populate('departmentId', 'name code isActive')
      .populate('headDesignationId', 'name code requiredManpower')
      .lean();

    res.json(normalizeSubDepartment(updated));
  })
);

router.delete(
  '/sub-departments/:id',
  requirePermission('hrms_sub_departments', 'write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid sub-department ID' });
    }

    const desigCount = await HrmsDesignation.countDocuments({
      $or: [{ subDepartmentIds: req.params.id }, { subDepartmentId: req.params.id }],
    });
    if (desigCount > 0) {
      return res.status(400).json({
        error: `Cannot delete sub-department with ${desigCount} mapped designation(s). Unmap them first.`,
      });
    }

    const subDept = await HrmsSubDepartment.findByIdAndDelete(req.params.id);
    if (!subDept) return res.status(404).json({ error: 'HRMS Sub-Department not found' });

    res.json({ message: 'HRMS Sub-Department deleted' });
  })
);

// ─── HRMS Designations (Sub-Department-wise) ─────────────────────────────────

function parseRequiredManpower(value) {
  if (value === undefined || value === null || value === '') return 0;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || !Number.isInteger(num)) {
    return null;
  }
  return num;
}

router.get(
  '/designations',
  requireAnyPermission(['hrms', 'hrms_sub_departments', 'hrms_designations', 'hrms_employee_tagging'], 'read'),
  asyncHandler(async (req, res) => {
    const andClauses = [];
    if (req.query.departmentId) {
      if (!mongoose.Types.ObjectId.isValid(req.query.departmentId)) {
        return res.status(400).json({ error: 'Invalid departmentId filter' });
      }
      andClauses.push({ departmentId: req.query.departmentId });
    }
    if (req.query.subDepartmentId) {
      if (!mongoose.Types.ObjectId.isValid(req.query.subDepartmentId)) {
        return res.status(400).json({ error: 'Invalid subDepartmentId filter' });
      }
      andClauses.push({
        $or: [{ subDepartmentIds: req.query.subDepartmentId }, { subDepartmentId: req.query.subDepartmentId }],
      });
    } else if (req.query.unmapped === 'true') {
      andClauses.push({
        $and: [
          { $or: [{ subDepartmentIds: { $exists: false } }, { subDepartmentIds: { $size: 0 } }] },
          { subDepartmentId: null },
        ],
      });
    }
    if (req.query.isActive === 'true') andClauses.push({ isActive: true });
    if (req.query.isActive === 'false') andClauses.push({ isActive: false });

    const search = String(req.query.search || '').trim();
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      andClauses.push({ $or: [{ name: regex }, { code: regex }, { description: regex }] });
    }

    const filter = andClauses.length > 0 ? { $and: andClauses } : {};

    const [designations, tagCounts] = await Promise.all([
      HrmsDesignation.find(filter)
        .populate('departmentId', 'name code isActive')
        .populate('subDepartmentIds', 'name code isActive')
        .populate('subDepartmentId', 'name code isActive')
        .populate('subDepartmentMappings.subDepartmentId', 'name code isActive')
        .sort({ createdAt: -1 })
        .lean(),
      HrmsEmployeeTag.aggregate([
        { $match: { isActive: true } },
        { $group: { _id: '$designationId', count: { $sum: 1 } } },
      ]),
    ]);

    const tagMap = new Map(tagCounts.map((row) => [String(row._id), row.count]));
    const result = designations.map((desig) => ({
      ...normalizeDesignation(desig),
      taggedCount: tagMap.get(String(desig._id)) || 0,
    }));

    res.json(result);
  })
);

router.get(
  '/designations/:id',
  requirePermission('hrms_designations', 'read'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid designation ID' });
    }
    const designation = await HrmsDesignation.findById(req.params.id)
      .populate('departmentId', 'name code isActive')
      .populate('subDepartmentIds', 'name code isActive')
      .populate('subDepartmentId', 'name code isActive')
      .populate('subDepartmentMappings.subDepartmentId', 'name code isActive')
      .lean();
    if (!designation) return res.status(404).json({ error: 'HRMS Designation not found' });
    res.json(normalizeDesignation(designation));
  })
);

router.post(
  '/designations',
  requirePermission('hrms_designations', 'write'),
  asyncHandler(async (req, res) => {
    const {
      departmentId,
      subDepartmentMappings,
      subDepartmentIds,
      subDepartmentId,
      name,
      code,
      requiredManpower,
      shiftLimits,
      description,
      isActive,
      metadata,
    } = req.body;

    const resolvedShiftLimits = resolveShiftLimitsInput(shiftLimits);
    if (resolvedShiftLimits.error) {
      return res.status(resolvedShiftLimits.status).json({ error: resolvedShiftLimits.error });
    }

    const parsedFallbackManpower = parseRequiredManpower(requiredManpower);
    if (parsedFallbackManpower === null) {
      return res.status(400).json({ error: 'Manpower required must be a non-negative whole number' });
    }

    const resolvedSubs = await resolveSubDepartmentMappingsInput(
      subDepartmentMappings,
      subDepartmentIds,
      subDepartmentId,
      parsedFallbackManpower
    );
    if (resolvedSubs.error) {
      return res.status(resolvedSubs.status).json({ error: resolvedSubs.error });
    }

    const firstSub = resolvedSubs.docs[0] || null;
    let resolvedDeptId = firstSub?.departmentIds?.[0] || firstSub?.departmentId || null;
    if (departmentId) {
      if (!mongoose.Types.ObjectId.isValid(departmentId)) {
        return res.status(400).json({ error: 'Invalid HRMS Department ID' });
      }
      const dept = await HrmsDepartment.findById(departmentId);
      if (!dept) return res.status(404).json({ error: 'Selected HRMS Department was not found' });
      resolvedDeptId = dept._id;
    }

    if (!name?.trim()) {
      return res.status(400).json({ error: 'Designation name is required' });
    }

    const slug = slugify(req.body.slug || name);
    if (!slug) {
      return res.status(400).json({ error: 'Designation name must contain valid characters' });
    }

    const existing = await HrmsDesignation.findOne({ slug });
    if (existing) {
      return res.status(409).json({
        error: `Designation "${existing.name}" already exists`,
      });
    }

    const finalManpower =
      resolvedSubs.provided && resolvedSubs.mappings.length > 0
        ? resolvedSubs.totalManpower
        : requiredManpower !== undefined
          ? parsedFallbackManpower
          : 0;

    const designation = await HrmsDesignation.create({
      departmentId: resolvedDeptId,
      subDepartmentMappings: resolvedSubs.mappings,
      subDepartmentIds: resolvedSubs.ids,
      subDepartmentId: resolvedSubs.ids[0] || null,
      name: name.trim(),
      code: code ? String(code).trim().toUpperCase() : '',
      slug,
      requiredManpower: finalManpower,
      shiftLimits: resolvedShiftLimits.provided ? resolvedShiftLimits.limits : [],
      description: description ? String(description).trim() : '',
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      metadata: metadata || {},
    });

    const populated = await HrmsDesignation.findById(designation._id)
      .populate('departmentId', 'name code isActive')
      .populate('subDepartmentIds', 'name code isActive')
      .populate('subDepartmentId', 'name code isActive')
      .populate('subDepartmentMappings.subDepartmentId', 'name code isActive')
      .lean();

    res.status(201).json(normalizeDesignation(populated));
  })
);

router.put(
  '/designations/:id',
  requirePermission('hrms_designations', 'write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid designation ID' });
    }

    const existing = await HrmsDesignation.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'HRMS Designation not found' });

    const {
      departmentId,
      subDepartmentMappings,
      subDepartmentIds,
      subDepartmentId,
      name,
      code,
      requiredManpower,
      shiftLimits,
      description,
      isActive,
      metadata,
    } = req.body;

    const resolvedShiftLimits = resolveShiftLimitsInput(shiftLimits);
    if (resolvedShiftLimits.error) {
      return res.status(resolvedShiftLimits.status).json({ error: resolvedShiftLimits.error });
    }

    let parsedFallbackManpower = existing.requiredManpower || 0;
    if (requiredManpower !== undefined) {
      const parsed = parseRequiredManpower(requiredManpower);
      if (parsed === null) {
        return res.status(400).json({ error: 'Manpower required must be a non-negative whole number' });
      }
      parsedFallbackManpower = parsed;
    }

    const resolvedSubs = await resolveSubDepartmentMappingsInput(
      subDepartmentMappings,
      subDepartmentIds,
      subDepartmentId,
      parsedFallbackManpower
    );
    if (resolvedSubs.error) {
      return res.status(resolvedSubs.status).json({ error: resolvedSubs.error });
    }

    let targetDeptId = existing.departmentId;
    if (resolvedSubs.provided && departmentId === undefined) {
      const firstSub = resolvedSubs.docs[0] || null;
      if (firstSub) {
        targetDeptId = firstSub.departmentIds?.[0] || firstSub.departmentId || null;
      } else if (resolvedSubs.ids.length === 0) {
        targetDeptId = null;
      }
    }

    if (departmentId !== undefined) {
      if (!departmentId) {
        targetDeptId = null;
      } else {
        if (!mongoose.Types.ObjectId.isValid(departmentId)) {
          return res.status(400).json({ error: 'Invalid HRMS Department ID' });
        }
        const dept = await HrmsDepartment.findById(departmentId);
        if (!dept) return res.status(404).json({ error: 'Selected HRMS Department was not found' });
        targetDeptId = dept._id;
      }
    }

    const targetName = name !== undefined ? name.trim() : existing.name;
    if (!targetName) return res.status(400).json({ error: 'Designation name is required' });

    const targetSlug = slugify(targetName);
    if (!targetSlug) return res.status(400).json({ error: 'Designation name must contain valid characters' });

    const duplicate = await HrmsDesignation.findOne({
      slug: targetSlug,
      _id: { $ne: existing._id },
    });
    if (duplicate) {
      return res.status(409).json({
        error: `Designation "${duplicate.name}" already exists`,
      });
    }

    const updates = {
      departmentId: targetDeptId,
      name: targetName,
      slug: targetSlug,
      ...(resolvedSubs.provided && {
        subDepartmentMappings: resolvedSubs.mappings,
        subDepartmentIds: resolvedSubs.ids,
        subDepartmentId: resolvedSubs.ids[0] || null,
        requiredManpower:
          resolvedSubs.mappings.length > 0
            ? resolvedSubs.totalManpower
            : requiredManpower !== undefined
              ? parsedFallbackManpower
              : 0,
      }),
      ...(!resolvedSubs.provided && requiredManpower !== undefined && {
        requiredManpower: parsedFallbackManpower,
      }),
      ...(code !== undefined && { code: String(code).trim().toUpperCase() }),
      ...(resolvedShiftLimits.provided && { shiftLimits: resolvedShiftLimits.limits }),
      ...(description !== undefined && { description: String(description).trim() }),
      ...(isActive !== undefined && { isActive: Boolean(isActive) }),
      ...(metadata !== undefined && { metadata }),
    };

    const updated = await HrmsDesignation.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    })
      .populate('departmentId', 'name code isActive')
      .populate('subDepartmentIds', 'name code isActive')
      .populate('subDepartmentId', 'name code isActive')
      .populate('subDepartmentMappings.subDepartmentId', 'name code isActive')
      .lean();

    res.json(normalizeDesignation(updated));
  })
);

router.delete(
  '/designations/:id',
  requirePermission('hrms_designations', 'write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid designation ID' });
    }

    const tagCount = await HrmsEmployeeTag.countDocuments({ designationId: req.params.id });
    if (tagCount > 0) {
      return res.status(400).json({
        error: `Cannot delete designation with ${tagCount} tagged employee(s). Untag them first.`,
      });
    }

    const designation = await HrmsDesignation.findByIdAndDelete(req.params.id);
    if (!designation) return res.status(404).json({ error: 'HRMS Designation not found' });

    res.json({ message: 'HRMS Designation deleted' });
  })
);

// ─── HRMS Employee Tagging to Designations ───────────────────────────────────

router.get(
  '/employees/search',
  requirePermission('hrms_employee_tagging', 'read'),
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '').trim();
    if (search.length > 0 && search.length < 2) {
      return res.status(400).json({ error: 'Search must be at least 2 characters' });
    }
    if (search.length > 100) {
      return res.status(400).json({ error: 'Search must be 100 characters or fewer' });
    }

    const sourceId = req.query.sourceId ? String(req.query.sourceId) : '';
    if (sourceId && !mongoose.Types.ObjectId.isValid(sourceId)) {
      return res.status(400).json({ error: 'Invalid sourceId filter' });
    }

    const taggedIds = await HrmsEmployeeTag.distinct('hrmsEmployeeId', {
      hrmsEmployeeId: { $type: 'string' },
    });
    const employees = await searchConfiguredHrmsEmployees(search, taggedIds, sourceId);
    res.json(employees);
  })
);

router.get(
  '/employee-tags',
  requireAnyPermission(['hrms', 'hrms_designations', 'hrms_employee_tagging'], 'read'),
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.departmentId) {
      if (!mongoose.Types.ObjectId.isValid(req.query.departmentId)) {
        return res.status(400).json({ error: 'Invalid departmentId filter' });
      }
      filter.departmentId = req.query.departmentId;
    }
    if (req.query.subDepartmentId) {
      if (!mongoose.Types.ObjectId.isValid(req.query.subDepartmentId)) {
        return res.status(400).json({ error: 'Invalid subDepartmentId filter' });
      }
      filter.subDepartmentId = req.query.subDepartmentId;
    }
    if (req.query.designationId) {
      if (!mongoose.Types.ObjectId.isValid(req.query.designationId)) {
        return res.status(400).json({ error: 'Invalid designationId filter' });
      }
      filter.designationId = req.query.designationId;
    }
    if (req.query.isActive === 'true') filter.isActive = true;
    if (req.query.isActive === 'false') filter.isActive = false;

    const search = String(req.query.search || '').trim();
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      filter.$or = [
        { displayName: regex },
        { employeeId: regex },
        { email: regex },
        { notes: regex },
      ];
    }

    const tags = await HrmsEmployeeTag.find(filter)
      .populate('departmentId', 'name code isActive')
      .populate('subDepartmentId', 'name code isActive')
      .populate('designationId', 'name code requiredManpower isActive')
      .sort({ createdAt: -1 })
      .lean();

    res.json(tags);
  })
);

router.post(
  '/employee-tags',
  requirePermission('hrms_employee_tagging', 'write'),
  asyncHandler(async (req, res) => {
    const { designationId, subDepartmentId, hrmsEmployeeId, sourceId, notes, isActive } = req.body;

    if (!designationId || !mongoose.Types.ObjectId.isValid(designationId)) {
      return res.status(400).json({ error: 'Valid HRMS Designation is required' });
    }
    const designation = await HrmsDesignation.findById(designationId);
    if (!designation) {
      return res.status(404).json({ error: 'Selected HRMS Designation was not found' });
    }

    let resolvedSubDeptId = designation.subDepartmentIds?.[0] || designation.subDepartmentId || null;
    if (subDepartmentId && mongoose.Types.ObjectId.isValid(subDepartmentId)) {
      resolvedSubDeptId = subDepartmentId;
    }

    if (!hrmsEmployeeId || !String(hrmsEmployeeId).trim()) {
      return res.status(400).json({ error: 'Valid HRMS Employee is required' });
    }
    const employee = await findConfiguredHrmsEmployeeById(String(hrmsEmployeeId), sourceId || '');
    if (!employee) {
      return res.status(404).json({ error: 'Active HRMS employee not found in configured API sources' });
    }

    const existingTag = await HrmsEmployeeTag.findOne({ hrmsEmployeeId: employee._id }).populate(
      'designationId',
      'name'
    );
    if (existingTag) {
      return res.status(409).json({
        error: `${employee.displayName} is already tagged to "${existingTag.designationId?.name || 'a designation'}"`,
      });
    }

    const tag = await HrmsEmployeeTag.create({
      departmentId: designation.departmentId || null,
      subDepartmentId: resolvedSubDeptId,
      designationId: designation._id,
      hrmsEmployeeId: employee._id,
      employeeId: employee.employeeId || '',
      displayName: employee.displayName,
      email: employee.email || '',
      sourceId: employee.sourceId && mongoose.Types.ObjectId.isValid(employee.sourceId) ? employee.sourceId : null,
      sourceName: employee.sourceName || '',
      notes: notes ? String(notes).trim() : '',
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      taggedBy: req.user?._id || null,
    });

    const populated = await HrmsEmployeeTag.findById(tag._id)
      .populate('departmentId', 'name code isActive')
      .populate('subDepartmentId', 'name code isActive')
      .populate('designationId', 'name code requiredManpower isActive')
      .lean();

    res.status(201).json(populated);
  })
);

router.put(
  '/employee-tags/:id',
  requirePermission('hrms_employee_tagging', 'write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid employee tag ID' });
    }

    const existing = await HrmsEmployeeTag.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Employee tag not found' });

    const { designationId, subDepartmentId, notes, isActive } = req.body;
    const updates = {};

    if (designationId !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(designationId)) {
        return res.status(400).json({ error: 'Valid HRMS Designation is required' });
      }
      const designation = await HrmsDesignation.findById(designationId);
      if (!designation) {
        return res.status(404).json({ error: 'Selected HRMS Designation was not found' });
      }
      updates.departmentId = designation.departmentId || null;
      updates.subDepartmentId =
        subDepartmentId && mongoose.Types.ObjectId.isValid(subDepartmentId)
          ? subDepartmentId
          : designation.subDepartmentIds?.[0] || designation.subDepartmentId || null;
      updates.designationId = designation._id;
    } else if (subDepartmentId !== undefined) {
      updates.subDepartmentId =
        subDepartmentId && mongoose.Types.ObjectId.isValid(subDepartmentId) ? subDepartmentId : null;
    }

    if (notes !== undefined) updates.notes = String(notes).trim();
    if (isActive !== undefined) updates.isActive = Boolean(isActive);

    const updated = await HrmsEmployeeTag.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    })
      .populate('departmentId', 'name code isActive')
      .populate('subDepartmentId', 'name code isActive')
      .populate('designationId', 'name code requiredManpower isActive')
      .lean();

    res.json(updated);
  })
);

router.delete(
  '/employee-tags/:id',
  requirePermission('hrms_employee_tagging', 'write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid employee tag ID' });
    }

    const tag = await HrmsEmployeeTag.findByIdAndDelete(req.params.id);
    if (!tag) return res.status(404).json({ error: 'Employee tag not found' });

    res.json({ message: 'Employee untagged from designation' });
  })
);

// ─── HRMS API Sources (Settings) ─────────────────────────────────────────────

function maskApiKey(key) {
  const str = String(key || '');
  if (str.length <= 12) return '••••••••';
  return `${str.slice(0, 8)}••••••••${str.slice(-4)}`;
}

function serializeSource(source, includeKey = false) {
  return {
    _id: source._id,
    name: source.name,
    url: source.url,
    headerName: source.headerName || 'x-api-key',
    apiKeyMasked: maskApiKey(source.apiKey),
    ...(includeKey ? { apiKey: source.apiKey } : {}),
    isActive: source.isActive,
    lastSyncedAt: source.lastSyncedAt,
    lastEmployeeCount: source.lastEmployeeCount || 0,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
  };
}

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

router.get(
  '/settings/sources',
  requireAnyPermission(['hrms_settings', 'hrms_employee_tagging'], 'read'),
  asyncHandler(async (req, res) => {
    const canWriteSettings = userHasPermission(req.user, 'hrms_settings', 'write');
    const sources = await HrmsApiSource.find({}).sort({ createdAt: 1 }).lean();
    res.json(sources.map((src) => serializeSource(src, canWriteSettings)));
  })
);

router.post(
  '/settings/sources',
  requirePermission('hrms_settings', 'write'),
  asyncHandler(async (req, res) => {
    const { name, url, headerName, apiKey, isActive } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'Source / Unit name is required' });
    if (!isValidHttpUrl(url)) return res.status(400).json({ error: 'A valid http/https API URL is required' });
    if (!apiKey?.trim()) return res.status(400).json({ error: 'API key is required' });

    const source = await HrmsApiSource.create({
      name: name.trim(),
      url: url.trim(),
      headerName: headerName?.trim() || 'x-api-key',
      apiKey: apiKey.trim(),
      isActive: isActive !== undefined ? Boolean(isActive) : true,
    });

    invalidateHrmsSourceCache();
    res.status(201).json(serializeSource(source.toObject(), true));
  })
);

router.put(
  '/settings/sources/:id',
  requirePermission('hrms_settings', 'write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid API source ID' });
    }

    const { name, url, headerName, apiKey, isActive } = req.body;
    const updates = {};

    if (name !== undefined) {
      if (!name?.trim()) return res.status(400).json({ error: 'Source / Unit name is required' });
      updates.name = name.trim();
    }
    if (url !== undefined) {
      if (!isValidHttpUrl(url)) return res.status(400).json({ error: 'A valid http/https API URL is required' });
      updates.url = url.trim();
    }
    if (headerName !== undefined) {
      updates.headerName = headerName.trim() || 'x-api-key';
    }
    if (apiKey !== undefined && apiKey.trim()) {
      updates.apiKey = apiKey.trim();
    }
    if (isActive !== undefined) {
      updates.isActive = Boolean(isActive);
    }

    const updated = await HrmsApiSource.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    }).lean();

    if (!updated) return res.status(404).json({ error: 'HRMS API source not found' });

    invalidateHrmsSourceCache(req.params.id);
    res.json(serializeSource(updated, true));
  })
);

router.delete(
  '/settings/sources/:id',
  requirePermission('hrms_settings', 'write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid API source ID' });
    }

    const deleted = await HrmsApiSource.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'HRMS API source not found' });

    invalidateHrmsSourceCache(req.params.id);
    res.json({ message: 'HRMS API source deleted' });
  })
);

router.post(
  '/settings/sources/:id/test',
  requirePermission('hrms_settings', 'write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid API source ID' });
    }

    const source = await HrmsApiSource.findById(req.params.id).lean();
    if (!source) return res.status(404).json({ error: 'HRMS API source not found' });

    const employees = await fetchEmployeesFromSource(source, { bypassCache: true });
    const refreshed = await HrmsApiSource.findById(req.params.id).lean();
    res.json({
      ok: true,
      employeeCount: employees.length,
      source: serializeSource(refreshed || source, true),
    });
  })
);

// ─── HRMS Mark Attendance (Department Geo-Tag + Mandatory Photo) ─────────────

const uploadAttendancePhoto = createMulter(
  'hrms-attendance',
  (_req, file) => `hrms-att-${Date.now()}-${Math.round(Math.random() * 1e6)}${file.originalname?.match(/\.[a-z0-9]+$/i)?.[0] || '.jpg'}`
);

function resolveDepartmentGeoTarget(tag) {
  const subGeo = tag?.subDepartmentId?.geoTag;
  if (subGeo && Number.isFinite(subGeo.latitude) && Number.isFinite(subGeo.longitude)) {
    return {
      source: 'sub_department',
      name: tag.subDepartmentId.name || 'Sub-Department',
      latitude: subGeo.latitude,
      longitude: subGeo.longitude,
      radius: Number(subGeo.radius) || 100,
      address: subGeo.address || '',
    };
  }
  const deptGeo = tag?.departmentId?.geoTag;
  if (deptGeo && Number.isFinite(deptGeo.latitude) && Number.isFinite(deptGeo.longitude)) {
    return {
      source: 'department',
      name: tag.departmentId.name || 'Department',
      latitude: deptGeo.latitude,
      longitude: deptGeo.longitude,
      radius: Number(deptGeo.radius) || 100,
      address: deptGeo.address || '',
    };
  }
  return null;
}

async function loadPopulatedTagForAttendance(req, tagIdOverride = '') {
  const targetId = req.user?.isHrmsTaggedUser
    ? req.user.hrmsTag?._id || req.user._id
    : tagIdOverride;
  if (!targetId || !mongoose.Types.ObjectId.isValid(targetId)) return null;

  return HrmsEmployeeTag.findOne({ _id: targetId, isActive: true })
    .select('+hrmsAuthToken')
    .populate('sourceId', 'name url isActive')
    .populate('departmentId', 'name code slug geoTag isActive')
    .populate('subDepartmentId', 'name code slug geoTag isActive')
    .populate('designationId', 'name code isActive departmentId subDepartmentId subDepartmentIds subDepartmentMappings shiftLimits requiredManpower')
    .lean();
}

async function resolveEligibleLocationsForTag(tag) {
  if (!tag) return { allowedSubDepartments: [], allowedDepartments: [] };
  const desig = tag.designationId || {};

  const deptIds = new Set();
  if (tag.departmentId?._id) deptIds.add(String(tag.departmentId._id));
  if (desig.departmentId) deptIds.add(String(desig.departmentId._id || desig.departmentId));

  const mappedSubIds = new Set();
  if (tag.subDepartmentId?._id) mappedSubIds.add(String(tag.subDepartmentId._id));
  if (desig.subDepartmentId) mappedSubIds.add(String(desig.subDepartmentId._id || desig.subDepartmentId));
  if (Array.isArray(desig.subDepartmentIds)) {
    desig.subDepartmentIds.forEach((s) => s && mappedSubIds.add(String(s._id || s)));
  }
  if (Array.isArray(desig.subDepartmentMappings)) {
    desig.subDepartmentMappings.forEach((m) => m?.subDepartmentId && mappedSubIds.add(String(m.subDepartmentId._id || m.subDepartmentId)));
  }

  const orClauses = [];
  if (mappedSubIds.size > 0) {
    orClauses.push({ _id: { $in: [...mappedSubIds] } });
  }
  if (deptIds.size > 0) {
    orClauses.push({ departmentId: { $in: [...deptIds] } });
    orClauses.push({ departmentIds: { $in: [...deptIds] } });
  }

  const allowedSubDepartments = orClauses.length > 0
    ? await HrmsSubDepartment.find({ isActive: true, $or: orClauses })
        .select('name code slug geoTag departmentId departmentIds')
        .sort({ name: 1 })
        .lean()
    : [];

  const allowedDepartments = deptIds.size > 0
    ? await HrmsDepartment.find({ isActive: true, _id: { $in: [...deptIds] } })
        .select('name code slug geoTag')
        .sort({ name: 1 })
        .lean()
    : [];

  return { allowedSubDepartments, allowedDepartments };
}

async function syncAutoOutStatusForToday(tagId, today) {
  const now = new Date();
  await HrmsAttendanceLog.updateMany(
    {
      hrmsTagId: tagId,
      attendanceDate: today,
      autoOut: true,
      autoOutStatus: 'scheduled',
      autoOutAt: { $lte: now },
    },
    { $set: { autoOutStatus: 'completed' } }
  ).catch(() => {});
}

function stripSensitiveTagFields(tag) {
  if (!tag) return null;
  const { hrmsAuthToken, ...rest } = tag;
  return rest;
}

router.get(
  '/mark-attendance/context',
  requireAnyPermission(['hrms_mark_attendance', 'hrms'], 'read'),
  asyncHandler(async (req, res) => {
    const today = todayDateStringIst();
    const requestedTagId = String(req.query.tagId || '').trim();

    if (req.user?.isHrmsTaggedUser) {
      const tag = await loadPopulatedTagForAttendance(req);
      if (!tag) {
        return res.status(404).json({ error: 'Active employee tag not found' });
      }
      await syncAutoOutStatusForToday(tag._id, today);

      const [geoTarget, eligibleLocations, todayLogs, biometricData, frsDoc] = await Promise.all([
        Promise.resolve(resolveDepartmentGeoTarget(tag)),
        resolveEligibleLocationsForTag(tag),
        HrmsAttendanceLog.find({
          hrmsTagId: tag._id,
          attendanceDate: today,
        })
          .sort({ markedAt: -1 })
          .lean(),
        fetchHrmsBiometricAndGroupData({ tag, date: today }),
        HrmsEmployeeRegistration.findOne({ hrmsEmployeeId: tag.hrmsEmployeeId })
          .select('photoPath frsStatus registeredAt')
          .lean(),
      ]);

      return res.json({
        attendanceDate: today,
        isHrmsTaggedUser: true,
        employeeTag: stripSensitiveTagFields(tag),
        geoTarget,
        allowedSubDepartments: eligibleLocations.allowedSubDepartments,
        allowedDepartments: eligibleLocations.allowedDepartments,
        todayLogs,
        taggedEmployees: [],
        frsRegistration: frsDoc
          ? {
              registered: frsDoc.frsStatus === 'verified' && Boolean(frsDoc.photoPath),
              frsStatus: frsDoc.frsStatus,
              photoUrl: frsDoc.photoPath ? photoUrlFromPath(frsDoc.photoPath) : null,
              registeredAt: frsDoc.registeredAt || null,
            }
          : { registered: false, frsStatus: 'unregistered', photoUrl: null, registeredAt: null },
        ...biometricData,
      });
    }

    const taggedEmployees = await HrmsEmployeeTag.find({ isActive: true })
      .populate('departmentId', 'name code slug geoTag')
      .populate('subDepartmentId', 'name code slug geoTag')
      .populate('designationId', 'name code')
      .sort({ displayName: 1 })
      .lean();

    const selectedTag = requestedTagId
      ? await loadPopulatedTagForAttendance(req, requestedTagId)
      : null;
    if (selectedTag) {
      await syncAutoOutStatusForToday(selectedTag._id, today);
    }

    const [geoTarget, eligibleLocations, todayLogs, biometricData, frsDoc] = selectedTag
      ? await Promise.all([
          Promise.resolve(resolveDepartmentGeoTarget(selectedTag)),
          resolveEligibleLocationsForTag(selectedTag),
          HrmsAttendanceLog.find({
            hrmsTagId: selectedTag._id,
            attendanceDate: today,
          })
            .sort({ markedAt: -1 })
            .lean(),
          fetchHrmsBiometricAndGroupData({ tag: selectedTag, date: today }),
          HrmsEmployeeRegistration.findOne({ hrmsEmployeeId: selectedTag.hrmsEmployeeId })
            .select('photoPath frsStatus registeredAt')
            .lean(),
        ])
      : [
          null,
          { allowedSubDepartments: [], allowedDepartments: [] },
          [],
          {
            employeeGroup: null,
            biometricPunches: [],
            firstIn: null,
            lastOut: null,
            availableShifts: [],
            shiftSource: '',
            autoCalculatedShift: null,
          },
          null,
        ];

    return res.json({
      attendanceDate: today,
      isHrmsTaggedUser: false,
      employeeTag: stripSensitiveTagFields(selectedTag),
      geoTarget,
      allowedSubDepartments: eligibleLocations.allowedSubDepartments,
      allowedDepartments: eligibleLocations.allowedDepartments,
      todayLogs,
      taggedEmployees,
      frsRegistration: frsDoc
        ? {
            registered: frsDoc.frsStatus === 'verified' && Boolean(frsDoc.photoPath),
            frsStatus: frsDoc.frsStatus,
            photoUrl: frsDoc.photoPath ? photoUrlFromPath(frsDoc.photoPath) : null,
            registeredAt: frsDoc.registeredAt || null,
          }
        : { registered: false, frsStatus: 'unregistered', photoUrl: null, registeredAt: null },
      ...biometricData,
    });
  })
);

router.get(
  '/mark-attendance/history',
  requireAnyPermission(['hrms_mark_attendance', 'hrms'], 'read'),
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.user?.isHrmsTaggedUser) {
      filter.hrmsTagId = req.user.hrmsTag?._id || req.user._id;
    } else if (req.query.tagId && mongoose.Types.ObjectId.isValid(req.query.tagId)) {
      filter.hrmsTagId = req.query.tagId;
    }
    if (req.query.date) {
      filter.attendanceDate = String(req.query.date).trim();
    }

    const logs = await HrmsAttendanceLog.find(filter)
      .populate('departmentId', 'name code')
      .populate('subDepartmentId', 'name code')
      .populate('designationId', 'name code')
      .sort({ markedAt: -1 })
      .limit(50)
      .lean();

    res.json(logs);

  })
);

router.post(
  '/mark-attendance',
  requireAnyPermission(['hrms_mark_attendance', 'hrms'], 'write'),
  uploadAttendancePhoto.single('photo'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'A live photo is mandatory to mark attendance' });
    }

    const tag = await loadPopulatedTagForAttendance(req, req.body?.tagId);
    if (!tag) {
      return res.status(404).json({ error: 'Active tagged HRMS employee not found' });
    }

    const { allowedSubDepartments, allowedDepartments } = await resolveEligibleLocationsForTag(tag);
    const allowedSubMap = new Map(allowedSubDepartments.map((s) => [String(s._id), s]));
    const allowedDeptMap = new Map(allowedDepartments.map((d) => [String(d._id), d]));

    let scannedSubDepartmentId = req.body?.scannedSubDepartmentId
      ? String(req.body.scannedSubDepartmentId).trim()
      : '';
    let scannedDepartmentId = req.body?.scannedDepartmentId
      ? String(req.body.scannedDepartmentId).trim()
      : '';
    if ((!scannedSubDepartmentId || !scannedDepartmentId) && req.body?.qrPayload) {
      try {
        const parsedQr = JSON.parse(String(req.body.qrPayload));
        if (parsedQr?.type === 'hrms_sub_department' && parsedQr?.subDepartmentId) {
          scannedSubDepartmentId = String(parsedQr.subDepartmentId).trim();
        } else if (parsedQr?.type === 'hrms_department' && parsedQr?.departmentId) {
          scannedDepartmentId = String(parsedQr.departmentId).trim();
        }
      } catch {
        // invalid JSON handled below
      }
    }

    // Use scanned sub-department's geoTag if it is eligible and geo-tagged; otherwise fall back to tag's geoTarget
    const scannedSubDoc = scannedSubDepartmentId ? allowedSubMap.get(scannedSubDepartmentId) : null;
    const scannedSubGeo = scannedSubDoc?.geoTag;
    const geoTarget =
      scannedSubGeo && Number.isFinite(scannedSubGeo.latitude) && Number.isFinite(scannedSubGeo.longitude)
        ? {
            source: 'sub_department',
            name: scannedSubDoc.name || 'Sub-Department',
            latitude: scannedSubGeo.latitude,
            longitude: scannedSubGeo.longitude,
            radius: Number(scannedSubGeo.radius) || 100,
            address: scannedSubGeo.address || '',
          }
        : resolveDepartmentGeoTarget(tag);

    if (!geoTarget) {
      return res.status(400).json({
        error: 'No geo-location is tagged to this employee’s department or sub-department. Please configure a geo-tag first.',
      });
    }

    const latitude = Number(req.body?.latitude);
    const longitude = Number(req.body?.longitude);
    const accuracyRaw = req.body?.accuracy;
    const accuracy =
      accuracyRaw !== undefined && accuracyRaw !== null && String(accuracyRaw).trim() !== ''
        ? Number(accuracyRaw)
        : null;

    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return res.status(400).json({ error: 'Valid GPS latitude and longitude are required to mark attendance' });
    }

    const distanceMeters = Math.round(
      haversineDistance(latitude, longitude, geoTarget.latitude, geoTarget.longitude)
    );
    if (distanceMeters > geoTarget.radius) {
      return res.status(403).json({
        error: `You are outside the "${geoTarget.name}" geo-fence (${distanceMeters}m away; allowed radius ${geoTarget.radius}m).`,
        distanceMeters,
        allowedRadius: geoTarget.radius,
        targetName: geoTarget.name,
      });
    }

    let photoPath = '';
    if (isObjectStorageEnabled() && req.file.buffer) {
      const ext = req.file.originalname?.match(/\.[a-z0-9]+$/i)?.[0] || '.jpg';
      const filename = `hrms-att-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;
      const uploaded = await uploadPhoto(req.file.buffer, 'hrms-attendance', filename, req.file.mimetype);
      photoPath = typeof uploaded === 'string' ? uploaded : uploaded?.url || uploaded?.key || '';
    } else if (req.file.filename) {
      photoPath = `/uploads/hrms-attendance/${req.file.filename}`;
    }

    if (!photoPath) {
      return res.status(500).json({ error: 'Failed to store attendance photo' });
    }

    const today = todayDateStringIst();
    const lastLogToday = await HrmsAttendanceLog.findOne({
      hrmsTagId: tag._id,
      attendanceDate: today,
    })
      .sort({ markedAt: -1 })
      .lean();

    const requestedAction = req.body?.action;
    const action =
      requestedAction === 'check_in' || requestedAction === 'check_out'
        ? requestedAction
        : lastLogToday?.action === 'check_in'
          ? 'check_out'
          : 'check_in';

    let qrVerified = false;
    if (action === 'check_in') {
      if (allowedSubMap.size > 0) {
        if (scannedSubDepartmentId) {
          if (!allowedSubMap.has(scannedSubDepartmentId)) {
            return res.status(403).json({
              error: `Scanned Sub-Department QR is not mapped to your designation (${tag.designationId?.name || 'Designation'}) or department.`,
            });
          }
          qrVerified = true;
        } else if (scannedDepartmentId && allowedDeptMap.has(scannedDepartmentId)) {
          qrVerified = true;
        } else {
          return res.status(400).json({
            error: 'Sub-Department or Department QR scan is mandatory before marking initial entry.',
          });
        }
      } else if (allowedDeptMap.size > 0) {
        if (!scannedDepartmentId) {
          return res.status(400).json({
            error: 'Department QR scan is mandatory before marking initial entry.',
          });
        }
        if (!allowedDeptMap.has(scannedDepartmentId)) {
          return res.status(403).json({
            error: `Scanned QR does not match your assigned Department (${tag.departmentId?.name || 'assigned department'}).`,
          });
        }
        qrVerified = true;
      } else {
        return res.status(400).json({
          error: 'Employee is not mapped to a Department or Sub-Department.',
        });
      }
    } else if (
      (scannedSubDepartmentId && allowedSubMap.has(scannedSubDepartmentId)) ||
      (scannedDepartmentId && allowedDeptMap.has(scannedDepartmentId))
    ) {
      qrVerified = true;
    }

    const biometricData = await fetchHrmsBiometricAndGroupData({ tag, date: today });
    const autoShift = biometricData.autoCalculatedShift;

    // Enforce shift-wise designation manpower limitation on check-in
    if (action === 'check_in' && tag.designationId?._id) {
      const desig = tag.designationId;
      const effectiveSubId = scannedSubDepartmentId || (tag.subDepartmentId?._id ? String(tag.subDepartmentId._id) : '');
      const shiftName = String(autoShift?.name || '').trim();
      const shiftLower = shiftName.toLowerCase();

      const subMapping = effectiveSubId && Array.isArray(desig.subDepartmentMappings)
        ? desig.subDepartmentMappings.find((m) => String(m.subDepartmentId) === effectiveSubId)
        : null;

      let limitEntry = null;
      if (shiftLower && subMapping && Array.isArray(subMapping.shiftLimits)) {
        limitEntry = subMapping.shiftLimits.find((l) => String(l.shiftName || '').trim().toLowerCase() === shiftLower);
      }
      if (!limitEntry && shiftLower && Array.isArray(desig.shiftLimits)) {
        limitEntry = desig.shiftLimits.find((l) => String(l.shiftName || '').trim().toLowerCase() === shiftLower);
      }

      if (limitEntry && Number.isFinite(Number(limitEntry.maxManpower))) {
        const maxAllowed = Number(limitEntry.maxManpower);
        const countQuery = {
          attendanceDate: today,
          action: 'check_in',
          designationId: desig._id,
          hrmsTagId: { $ne: tag._id },
          'shift.name': new RegExp(`^${shiftName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
        };
        if (effectiveSubId) {
          countQuery.subDepartmentId = effectiveSubId;
        } else if (tag.departmentId?._id) {
          countQuery.departmentId = tag.departmentId._id;
        }
        const checkedInTagIds = await HrmsAttendanceLog.distinct('hrmsTagId', countQuery);
        if (checkedInTagIds.length >= maxAllowed) {
          return res.status(403).json({
            error: `Shift limit reached for "${desig.name}" in "${geoTarget.name}" (${shiftName}: ${checkedInTagIds.length}/${maxAllowed} checked in).`,
          });
        }
      }
    }

    const isInitialScan = !lastLogToday && action === 'check_in';
    const autoOutAt = isInitialScan
      ? autoShift?.autoOutAt || new Date(Date.now() + (autoShift?.durationHours || 8) * 3600 * 1000)
      : null;

    const log = await HrmsAttendanceLog.create({
      hrmsTagId: tag._id,
      hrmsEmployeeId: tag.hrmsEmployeeId,
      employeeId: tag.employeeId || '',
      displayName: tag.displayName,
      departmentId: scannedDepartmentId || tag.departmentId?._id || null,
      subDepartmentId: scannedSubDepartmentId || tag.subDepartmentId?._id || null,
      designationId: tag.designationId?._id || null,
      attendanceDate: today,
      action,
      markedAt: new Date(),
      photoPath,
      geo: {
        latitude,
        longitude,
        accuracy: Number.isFinite(accuracy) ? accuracy : null,
        distanceMeters,
        targetSource: geoTarget.source,
        targetName: geoTarget.name,
        targetLatitude: geoTarget.latitude,
        targetLongitude: geoTarget.longitude,
        targetRadiusMeters: geoTarget.radius,
      },
      employeeGroupName: biometricData.employeeGroup?.name || tag.employeeGroupName || '',
      shift: autoShift
        ? {
            name: autoShift.name,
            startTime: autoShift.startTime,
            endTime: autoShift.endTime,
            durationHours: autoShift.durationHours,
            source: autoShift.source,
          }
        : undefined,
      biometricSummary: {
        firstIn: biometricData.firstIn ? new Date(biometricData.firstIn) : null,
        lastOut: biometricData.lastOut ? new Date(biometricData.lastOut) : null,
        punchCount: biometricData.biometricPunches?.length || 0,
      },
      autoOut: isInitialScan,
      autoOutAt,
      autoOutStatus: isInitialScan ? 'scheduled' : 'none',
      qrVerified,
      humanLivenessVerified: req.body?.humanLivenessVerified === 'true',
      scannedSubDepartmentId:
        qrVerified && mongoose.Types.ObjectId.isValid(scannedSubDepartmentId)
          ? scannedSubDepartmentId
          : null,
      scannedDepartmentId:
        qrVerified && mongoose.Types.ObjectId.isValid(scannedDepartmentId)
          ? scannedDepartmentId
          : null,
      notes: req.body?.notes ? String(req.body.notes).trim() : '',
      markedByUserId: req.user?._id || null,
      ipAddress: req.ip || '',
      userAgent: req.get('user-agent') || '',
    });

    const populated = await HrmsAttendanceLog.findById(log._id)
      .populate('departmentId', 'name code')
      .populate('subDepartmentId', 'name code')
      .populate('designationId', 'name code')
      .lean();

    res.status(201).json({
      log: populated,
      distanceMeters,
      allowedRadius: geoTarget.radius,
      targetName: geoTarget.name,
      autoOut: isInitialScan,
      autoOutAt,
      autoCalculatedShift: autoShift,
      employeeGroup: biometricData.employeeGroup,
    });
  })
);

// ─── HRMS Sub-Department Threshold & Attendance Reports ──────────────────────

router.get(
  '/reports/attendance',
  requireAnyPermission(['hrms', 'hrms_mark_attendance', 'reports'], 'read'),
  asyncHandler(async (req, res) => {
    const date = String(req.query.date || todayDateStringIst()).trim();
    const departmentIdFilter = String(req.query.departmentId || '').trim();
    const subDepartmentIdFilter = String(req.query.subDepartmentId || '').trim();
    const search = String(req.query.search || '').trim().toLowerCase();

    const subFilter = { isActive: true };
    if (departmentIdFilter && mongoose.Types.ObjectId.isValid(departmentIdFilter)) {
      subFilter.$or = [
        { departmentIds: departmentIdFilter },
        { departmentId: departmentIdFilter },
      ];
    }
    if (subDepartmentIdFilter && mongoose.Types.ObjectId.isValid(subDepartmentIdFilter)) {
      subFilter._id = subDepartmentIdFilter;
    }

    const tagFilter = { isActive: true };
    if (departmentIdFilter && mongoose.Types.ObjectId.isValid(departmentIdFilter)) {
      tagFilter.departmentId = departmentIdFilter;
    }
    if (subDepartmentIdFilter && mongoose.Types.ObjectId.isValid(subDepartmentIdFilter)) {
      tagFilter.subDepartmentId = subDepartmentIdFilter;
    }

    const [departments, subDepartments, designations, tags, logs, activeSources] = await Promise.all([
      HrmsDepartment.find({ isActive: true }).select('name code').sort({ name: 1 }).lean(),
      HrmsSubDepartment.find(subFilter)
        .populate('departmentIds', 'name code')
        .populate('departmentId', 'name code')
        .sort({ name: 1 })
        .lean(),
      HrmsDesignation.find({ isActive: true }).lean(),
      HrmsEmployeeTag.find(tagFilter)
        .populate('departmentId', 'name code')
        .populate('subDepartmentId', 'name code')
        .populate('designationId', 'name code requiredManpower')
        .sort({ displayName: 1 })
        .lean(),
      HrmsAttendanceLog.find({ attendanceDate: date }).sort({ markedAt: -1 }).lean(),
      HrmsApiSource.find({ isActive: true }).lean(),
    ]);

    // Fetch live thumb IN/OUTs from configured HRMS API sources (for the requested date)
    const publicEmpMap = new Map();
    await Promise.allSettled(
      activeSources.map(async (src) => {
        const list = await fetchEmployeesFromSource(src, { bypassCache: true });
        for (const emp of list) {
          if (emp._id) publicEmpMap.set(`${src._id}:${emp._id}`, emp);
          if (emp.employeeId) publicEmpMap.set(`${src._id}:${emp.employeeId}`, emp);
          if (emp.employeeId && !publicEmpMap.has(`emp:${emp.employeeId}`)) {
            publicEmpMap.set(`emp:${emp.employeeId}`, emp);
          }
        }
      })
    );

    // Calculate configured threshold (requiredManpower) per sub-department AND direct department
    const thresholdBySub = new Map();
    const directThresholdByDept = new Map();
    for (const d of designations) {
      if (Array.isArray(d.subDepartmentMappings) && d.subDepartmentMappings.length > 0) {
        for (const m of d.subDepartmentMappings) {
          if (!m?.subDepartmentId) continue;
          const k = String(m.subDepartmentId);
          thresholdBySub.set(k, (thresholdBySub.get(k) || 0) + (Number(m.requiredManpower) || 0));
        }
      } else {
        const subIds =
          Array.isArray(d.subDepartmentIds) && d.subDepartmentIds.length > 0
            ? d.subDepartmentIds
            : d.subDepartmentId
              ? [d.subDepartmentId]
              : [];
        if (subIds.length > 0) {
          for (const sid of subIds) {
            const k = String(sid);
            thresholdBySub.set(k, (thresholdBySub.get(k) || 0) + (Number(d.requiredManpower) || 0));
          }
        } else if (d.departmentId) {
          const dk = String(d.departmentId);
          directThresholdByDept.set(
            dk,
            (directThresholdByDept.get(dk) || 0) + (Number(d.requiredManpower) || 0)
          );
        }
      }
    }

    // Group today's attendance logs by hrmsTagId
    const logsByTag = new Map();
    for (const log of logs) {
      const k = String(log.hrmsTagId);
      if (!logsByTag.has(k)) logsByTag.set(k, []);
      logsByTag.get(k).push(log);
    }

    const employeeRows = [];
    const subStatsMap = new Map();

    for (const sub of subDepartments) {
      const sid = String(sub._id);
      const norm = normalizeSubDepartment(sub);
      subStatsMap.set(sid, {
        _id: sid,
        name: norm.name,
        code: norm.code || '',
        departmentName: norm.departmentIds.map((d) => d?.name).filter(Boolean).join(', ') || '—',
        configuredThreshold: thresholdBySub.get(sid) || 0,
        taggedCount: 0,
        markedPunchesCount: 0,
        withActiveQrEntryCount: 0,
        withoutQrEntryCount: 0,
        thumbLogsCount: 0,
      });
    }

    for (const tag of tags) {
      const tagId = String(tag._id);
      const tagLogs = logsByTag.get(tagId) || [];
      const checkInLog = tagLogs.find((l) => l.action === 'check_in') || null;
      const latestLog = tagLogs[0] || null;

      const hasMarkedPunch = tagLogs.length > 0;
      const hasActiveQrEntry = Boolean(
        tagLogs.some((l) => l.action === 'check_in' && l.qrVerified)
      );

      const srcKey = tag.sourceId ? String(tag.sourceId) : '';
      const publicEmp =
        (srcKey && publicEmpMap.get(`${srcKey}:${tag.hrmsEmployeeId}`)) ||
        (srcKey && tag.employeeId && publicEmpMap.get(`${srcKey}:${tag.employeeId}`)) ||
        (tag.employeeId && publicEmpMap.get(`emp:${tag.employeeId}`)) ||
        null;

      const matchesDate =
        publicEmp &&
        (!publicEmp.attendanceDate || publicEmp.attendanceDate === date);
      const bioShifts = matchesDate && Array.isArray(publicEmp.biometricShifts)
        ? publicEmp.biometricShifts
        : [];
      const thumbInTime = matchesDate
        ? publicEmp.inTime || bioShifts[0]?.inTime || null
        : null;
      const thumbOutTime = matchesDate
        ? publicEmp.outTime || bioShifts[bioShifts.length - 1]?.outTime || null
        : null;
      const thumbStatus = matchesDate
        ? publicEmp.attendanceStatus || (thumbInTime ? 'IN' : null)
        : null;
      const thumbShiftName = bioShifts[0]?.shiftName || '';
      const hasThumbLog = Boolean(thumbInTime || thumbOutTime);

      const sid = tag.subDepartmentId?._id ? String(tag.subDepartmentId._id) : '';
      const did = tag.departmentId?._id ? String(tag.departmentId._id) : '';
      if (sid && subStatsMap.has(sid)) {
        const s = subStatsMap.get(sid);
        s.taggedCount += 1;
        if (hasMarkedPunch) s.markedPunchesCount += 1;
        if (hasActiveQrEntry) s.withActiveQrEntryCount += 1;
        else s.withoutQrEntryCount += 1;
        if (hasThumbLog) s.thumbLogsCount += 1;
      } else if (!sid && did && !subDepartmentIdFilter) {
        const directKey = `dept-${did}`;
        if (!subStatsMap.has(directKey)) {
          subStatsMap.set(directKey, {
            _id: directKey,
            name: `${tag.departmentId?.name || 'Department'} (Direct)`,
            code: tag.departmentId?.code || '',
            departmentName: tag.departmentId?.name || '—',
            configuredThreshold: directThresholdByDept.get(did) || 0,
            taggedCount: 0,
            markedPunchesCount: 0,
            withActiveQrEntryCount: 0,
            withoutQrEntryCount: 0,
            thumbLogsCount: 0,
          });
        }
        const s = subStatsMap.get(directKey);
        s.taggedCount += 1;
        if (hasMarkedPunch) s.markedPunchesCount += 1;
        if (hasActiveQrEntry) s.withActiveQrEntryCount += 1;
        else s.withoutQrEntryCount += 1;
        if (hasThumbLog) s.thumbLogsCount += 1;
      }

      if (search) {
        const hay = `${tag.displayName} ${tag.employeeId} ${tag.departmentId?.name || ''} ${tag.subDepartmentId?.name || ''} ${tag.designationId?.name || ''} ${tag.employeeGroupName || ''}`.toLowerCase();
        if (!hay.includes(search)) continue;
      }

      employeeRows.push({
        _id: tagId,
        displayName: tag.displayName,
        employeeId: tag.employeeId || tag.hrmsEmployeeId,
        departmentName: tag.departmentId?.name || '—',
        subDepartmentId: sid,
        subDepartmentName: tag.subDepartmentId?.name || '—',
        designationName: tag.designationId?.name || '—',
        employeeGroupName: tag.employeeGroupName || '',
        hasMarkedPunch,
        hasActiveQrEntry,
        latestAction: latestLog?.action || null,
        entryTime: checkInLog?.markedAt || latestLog?.markedAt || null,
        photoPath: checkInLog?.photoPath || latestLog?.photoPath || '',
        distanceMeters: checkInLog?.geo?.distanceMeters ?? latestLog?.geo?.distanceMeters ?? null,
        shiftName: checkInLog?.shift?.name || latestLog?.shift?.name || '',
        calculatedHours: checkInLog?.shift?.durationHours ?? latestLog?.shift?.durationHours ?? null,
        autoOut: Boolean(checkInLog?.autoOut),
        autoOutStatus: checkInLog?.autoOutStatus || 'none',
        autoOutAt: checkInLog?.autoOutAt || null,
        hasThumbLog,
        thumbInTime,
        thumbOutTime,
        thumbStatus,
        thumbShiftName,
      });
    }

    const subDepartmentSummary = Array.from(subStatsMap.values());
    const totals = subDepartmentSummary.reduce(
      (acc, s) => {
        acc.configuredThreshold += s.configuredThreshold;
        acc.taggedCount += s.taggedCount;
        acc.markedPunchesCount += s.markedPunchesCount;
        acc.withActiveQrEntryCount += s.withActiveQrEntryCount;
        acc.withoutQrEntryCount += s.withoutQrEntryCount;
        acc.thumbLogsCount += s.thumbLogsCount;
        return acc;
      },
      {
        configuredThreshold: 0,
        taggedCount: 0,
        markedPunchesCount: 0,
        withActiveQrEntryCount: 0,
        withoutQrEntryCount: 0,
        thumbLogsCount: 0,
      }
    );

    res.json({
      date,
      totals,
      subDepartmentSummary,
      employees: employeeRows,
      filters: {
        departments,
        subDepartments: subDepartments.map((s) => ({ _id: s._id, name: s.name, code: s.code })),
      },

    });
  })
);


// ─── HRMS Employee Register (Division / Department + Photo Capture + FRS) ────

function cleanupTempFile(file) {
  if (file?.path && fs.existsSync(file.path)) {
    try {
      fs.unlinkSync(file.path);
    } catch {
      // ignore cleanup error
    }
  }
}

async function deleteStoredPhotoIfAny(photoPath) {
  if (!photoPath) return;
  try {
    if (photoPath.includes('cloudinary.com') || photoPath.includes('amazonaws.com')) {
      await deleteStoredObject(photoPath);
    } else if (fs.existsSync(photoPath)) {
      fs.unlinkSync(photoPath);
    }
  } catch (err) {
    console.error('Failed to delete old HRMS employee photo:', err.message);
  }
}

function serializeHrmsRegistration(reg) {
  if (!reg) return null;
  return {
    _id: reg._id,
    hrmsEmployeeId: reg.hrmsEmployeeId,
    employeeId: reg.employeeId,
    displayName: reg.displayName,
    email: reg.email,
    division: reg.division,
    department: reg.department,
    designation: reg.designation,
    sourceId: reg.sourceId,
    sourceName: reg.sourceName,
    photoUrl: photoUrlFromPath(reg.photoPath),
    frsStatus: reg.frsStatus,
    registeredAt: reg.registeredAt,
    updatedAt: reg.updatedAt,
  };
}

router.get(
  '/employee-register/employees',
  requireAnyPermission(['hrms', 'hrms_employee_register', 'hrms_employee_tagging'], 'read'),
  asyncHandler(async (req, res) => {
    const sourceId = req.query.sourceId ? String(req.query.sourceId) : '';
    if (sourceId && !mongoose.Types.ObjectId.isValid(sourceId)) {
      return res.status(400).json({ error: 'Invalid sourceId filter' });
    }
    const division = String(req.query.division || '').trim();
    const department = String(req.query.department || '').trim();
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || 'all').trim().toLowerCase();

    const [{ employees, divisions, departments, sources }, registrations] = await Promise.all([
      listConfiguredHrmsEmployees({ sourceId, division, department, search }),
      HrmsEmployeeRegistration.find({}).select('-faceEmbedding').lean(),
    ]);

    const regMap = new Map(registrations.map((r) => [String(r.hrmsEmployeeId), r]));

    const merged = employees.map((emp) => {
      const reg = regMap.get(String(emp._id));
      const divisionLabel = emp.hrmsDivision || emp.sourceName || '';
      return {
        ...emp,
        division: divisionLabel,
        department: emp.hrmsDepartment || '',
        designation: emp.hrmsDesignation || '',
        isRegistered: Boolean(reg && reg.frsStatus === 'verified' && reg.photoPath),
        frsStatus: reg?.frsStatus || 'unregistered',
        photoUrl: reg?.photoPath ? photoUrlFromPath(reg.photoPath) : null,
        registeredAt: reg?.registeredAt || null,
        registrationId: reg?._id || null,
      };
    });

    const registeredCount = merged.filter((e) => e.isRegistered).length;
    const filtered =
      status === 'registered'
        ? merged.filter((e) => e.isRegistered)
        : status === 'unregistered'
          ? merged.filter((e) => !e.isRegistered)
          : merged;

    res.json({
      employees: filtered,
      divisions,
      departments,
      sources,
      summary: {
        total: merged.length,
        registered: registeredCount,
        unregistered: merged.length - registeredCount,
      },
    });
  })
);

router.post(
  '/employee-register/identify-face',
  requireAnyPermission(['hrms', 'hrms_employee_register', 'hrms_employee_tagging'], 'read'),
  upload.single('photo'),
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Photo is required' });

    const imageBuffer = req.file.buffer || fs.readFileSync(req.file.path);
    try {
      const { embedding, face_detected } = await extractFaceEmbedding(
        imageBuffer,
        req.file.filename || req.file.originalname,
        req.file.mimetype
      );

      if (!face_detected || !embedding?.length) {
        return res.status(400).json({ error: 'No face detected in the photo. Please retake.' });
      }

      const MATCH_THRESHOLD = parseFloat(process.env.FACE_MATCH_THRESHOLD || '0.42');
      const searchResult = await searchFaceEmbeddings(embedding, {
        topK: 5,
        threshold: MATCH_THRESHOLD,
      });

      const hrmsMatches = (searchResult.matches || []).filter(
        (m) => typeof m?.id === 'string' && m.id.startsWith(HRMS_FACE_ID_PREFIX)
      );

      const candidates = [];
      for (const m of hrmsMatches) {
        const regId = m.id.slice(HRMS_FACE_ID_PREFIX.length);
        if (!mongoose.Types.ObjectId.isValid(regId)) continue;
        const reg = await HrmsEmployeeRegistration.findById(regId).select('-faceEmbedding').lean();
        if (!reg) continue;
        candidates.push({
          ...serializeHrmsRegistration(reg),
          similarity: m.similarity,
        });
      }

      const best = candidates[0] || null;
      res.json({
        matched: Boolean(best && best.similarity >= MATCH_THRESHOLD),
        similarity: best?.similarity ?? 0,
        threshold: MATCH_THRESHOLD,
        employee: best,
        candidates,
      });
    } finally {
      cleanupTempFile(req.file);
    }
  })
);

router.post(
  '/employee-register/:hrmsEmployeeId/photo',
  requireAnyPermission(['hrms_employee_register', 'hrms_employee_tagging'], 'write'),
  upload.single('photo'),
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Photo is required' });

    const hrmsEmployeeId = String(req.params.hrmsEmployeeId || '').trim();
    const sourceId = req.body.sourceId ? String(req.body.sourceId) : '';
    const force = String(req.body.force || '').toLowerCase() === 'true';

    const employee = await findConfiguredHrmsEmployeeById(hrmsEmployeeId, sourceId);
    if (!employee) {
      cleanupTempFile(req.file);
      return res.status(404).json({ error: 'Active HRMS employee not found in configured API sources' });
    }

    const imageBuffer = req.file.buffer || fs.readFileSync(req.file.path);
    let embedding;
    let face_detected;
    try {
      ({ embedding, face_detected } = await extractFaceEmbedding(
        imageBuffer,
        req.file.filename || req.file.originalname,
        req.file.mimetype
      ));
    } catch (err) {
      cleanupTempFile(req.file);
      throw err;
    }

    if (!face_detected || !embedding?.length) {
      cleanupTempFile(req.file);
      return res.status(400).json({ error: 'No face detected in the photo. Please retake.' });
    }

    const existing = await HrmsEmployeeRegistration.findOne({ hrmsEmployeeId: employee._id });
    const ownFaceIndexId = existing ? `${HRMS_FACE_ID_PREFIX}${existing._id.toString()}` : null;

    if (!force) {
      try {
        const MATCH_THRESHOLD = parseFloat(process.env.FACE_MATCH_THRESHOLD || '0.42');
        const dupResult = await searchFaceEmbeddings(embedding, {
          topK: 3,
          threshold: MATCH_THRESHOLD,
        });
        const otherMatches = (dupResult.matches || []).filter(
          (m) => m?.id && (!ownFaceIndexId || m.id !== ownFaceIndexId)
        );
        if (otherMatches.length > 0) {
          const duplicates = [];
          for (const m of otherMatches) {
            if (typeof m.id === 'string' && m.id.startsWith(HRMS_FACE_ID_PREFIX)) {
              const id = m.id.slice(HRMS_FACE_ID_PREFIX.length);
              const hrmsDoc = mongoose.Types.ObjectId.isValid(id)
                ? await HrmsEmployeeRegistration.findById(id).select('-faceEmbedding').lean()
                : null;
              if (hrmsDoc) {
                duplicates.push({
                  type: 'hrms_employee',
                  displayName: hrmsDoc.displayName,
                  employeeId: hrmsDoc.employeeId,
                  division: hrmsDoc.division,
                  department: hrmsDoc.department,
                  photoUrl: photoUrlFromPath(hrmsDoc.photoPath),
                  matchScore: m.similarity,
                });
              }
            } else if (mongoose.Types.ObjectId.isValid(m.id)) {
              const regDoc = await Registration.findById(m.id)
                .populate('roleId', 'name')
                .select('-faceEmbedding')
                .lean();
              if (regDoc) {
                duplicates.push({
                  type: 'registration',
                  displayName: regDoc.displayName || 'Registered Person',
                  employeeId: regDoc.registrationCode || '',
                  department: regDoc.roleId?.name || '',
                  photoUrl: photoUrlFromPath(regDoc.photoPath),
                  matchScore: m.similarity,
                });
              }
            }
          }
          if (duplicates.length > 0) {
            cleanupTempFile(req.file);
            return res.status(409).json({
              error: 'This face matches an already registered person/employee.',
              duplicates,
            });
          }
        }
      } catch (err) {
        console.error('HRMS duplicate face check error:', err.message);
      }
    }

    if (existing?.photoPath) {
      await deleteStoredPhotoIfAny(existing.photoPath);
    }

    let photoUrl;
    if (isObjectStorageEnabled()) {
      const filename = `hrms-${employee._id}-${Date.now()}.jpg`;
      const result = await uploadPhoto(
        imageBuffer,
        'hrms-employees',
        filename,
        req.file.mimetype || 'image/jpeg'
      );
      photoUrl = result.url;
      cleanupTempFile(req.file);
    } else {
      photoUrl = req.file.path;
    }

    const divisionLabel = employee.hrmsDivision || employee.sourceName || '';
    const updated = await HrmsEmployeeRegistration.findOneAndUpdate(
      { hrmsEmployeeId: employee._id },
      {
        $set: {
          hrmsEmployeeId: employee._id,
          employeeId: employee.employeeId || '',
          displayName: employee.displayName,
          email: employee.email || '',
          division: divisionLabel,
          department: employee.hrmsDepartment || '',
          designation: employee.hrmsDesignation || '',
          sourceId:
            employee.sourceId && mongoose.Types.ObjectId.isValid(employee.sourceId)
              ? employee.sourceId
              : null,
          sourceName: employee.sourceName || '',
          photoPath: photoUrl,
          faceEmbedding: embedding,
          frsStatus: 'verified',
          registeredBy: req.user?._id || null,
          registeredAt: new Date(),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    try {
      await indexHrmsEmployeeRegistration(updated);
    } catch (err) {
      console.error('Failed to index HRMS employee face:', err.message);
    }

    res.json({
      registration: serializeHrmsRegistration(updated),
      photoUrl: photoUrlFromPath(updated.photoPath),
    });
  })
);

router.post(
  '/employee-register/:hrmsEmployeeId/validate-face',
  requireAnyPermission(['hrms', 'hrms_employee_register', 'hrms_employee_tagging', 'hrms_mark_attendance'], 'read'),
  upload.single('photo'),
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Photo is required' });

    const hrmsEmployeeId = String(req.params.hrmsEmployeeId || '').trim();
    const registration = await HrmsEmployeeRegistration.findOne({ hrmsEmployeeId }).lean();
    if (!registration || !registration.faceEmbedding?.length) {
      cleanupTempFile(req.file);
      return res.status(400).json({
        error: 'This employee does not have a registered FRS photo yet. Capture and save their photo first.',
      });
    }

    const imageBuffer = req.file.buffer || fs.readFileSync(req.file.path);
    try {
      const { embedding, face_detected } = await extractFaceEmbedding(
        imageBuffer,
        req.file.filename || req.file.originalname,
        req.file.mimetype
      );

      if (!face_detected || !embedding?.length) {
        return res.status(400).json({ error: 'No face detected in the photo. Please retake.' });
      }

      const MATCH_THRESHOLD = parseFloat(process.env.FACE_MATCH_THRESHOLD || '0.42');
      const result = await compareFaceEmbeddings(registration.faceEmbedding, embedding);
      const similarity = Number(result?.similarity ?? 0);

      res.json({
        matched: similarity >= MATCH_THRESHOLD,
        similarity,
        threshold: MATCH_THRESHOLD,
        employee: serializeHrmsRegistration(registration),
      });
    } finally {
      cleanupTempFile(req.file);
    }
  })
);

router.delete(
  '/employee-register/:hrmsEmployeeId',
  requireAnyPermission(['hrms_employee_register', 'hrms_employee_tagging'], 'write'),
  asyncHandler(async (req, res) => {
    const hrmsEmployeeId = String(req.params.hrmsEmployeeId || '').trim();
    const deleted = await HrmsEmployeeRegistration.findOneAndDelete({ hrmsEmployeeId });
    if (!deleted) {
      return res.status(404).json({ error: 'Employee FRS registration not found' });
    }

    await deleteStoredPhotoIfAny(deleted.photoPath);
    try {
      await removeHrmsEmployeeFromFaceIndex(deleted._id);
    } catch (err) {
      console.error('Failed to remove HRMS employee from face index:', err.message);
    }

    res.json({ message: 'Employee FRS registration removed' });
  })
);

export default router;
