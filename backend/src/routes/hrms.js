import { Router } from 'express';
import mongoose from 'mongoose';
import HrmsDepartment from '../models/HrmsDepartment.js';
import HrmsSubDepartment from '../models/HrmsSubDepartment.js';
import HrmsDesignation from '../models/HrmsDesignation.js';
import HrmsEmployeeTag from '../models/HrmsEmployeeTag.js';
import HrmsApiSource from '../models/HrmsApiSource.js';
import { requireAnyPermission, requirePermission, userHasPermission } from '../middleware/auth.js';
import {
  fetchEmployeesFromSource,
  findConfiguredHrmsEmployeeById,
  invalidateHrmsSourceCache,
  searchConfiguredHrmsEmployees,
} from '../services/hrmsPublicApiService.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = Router();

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
        .populate('departmentId', 'name code isActive')
        .sort({ createdAt: -1 })
        .lean(),
      HrmsDesignation.find({})
        .populate('departmentId', 'name code isActive')
        .populate('subDepartmentId', 'name code isActive')
        .sort({ createdAt: -1 })
        .lean(),
      HrmsSubDepartment.aggregate([
        {
          $group: {
            _id: '$departmentId',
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
      recentSubDepartments: subDepartments.slice(0, 5),
      recentDesignations: designations.slice(0, 5),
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

    const [departments, subDeptCounts] = await Promise.all([
      HrmsDepartment.find(filter).sort({ createdAt: -1 }).lean(),
      HrmsSubDepartment.aggregate([
        { $group: { _id: '$departmentId', count: { $sum: 1 } } },
      ]),
    ]);

    const countMap = new Map(subDeptCounts.map((row) => [String(row._id), row.count]));

    const result = departments.map((dept) => ({
      ...dept,
      subDepartmentCount: countMap.get(String(dept._id)) || 0,
    }));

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

    const subDepartmentCount = await HrmsSubDepartment.countDocuments({ departmentId: department._id });
    res.json({ ...department, subDepartmentCount });
  })
);

router.post(
  '/departments',
  requirePermission('hrms_departments', 'write'),
  asyncHandler(async (req, res) => {
    const { name, code, headName, description, isActive, metadata } = req.body;
    if (!name?.trim()) {
      return res.status(400).json({ error: 'Department name is required' });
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
      headName: headName ? String(headName).trim() : '',
      description: description ? String(description).trim() : '',
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      metadata: metadata || {},
    });

    res.status(201).json({ ...department.toObject(), subDepartmentCount: 0 });
  })
);

router.put(
  '/departments/:id',
  requirePermission('hrms_departments', 'write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid department ID' });
    }

    const { name, code, headName, description, isActive, metadata } = req.body;
    const updates = {};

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
    if (headName !== undefined) updates.headName = String(headName).trim();
    if (description !== undefined) updates.description = String(description).trim();
    if (isActive !== undefined) updates.isActive = Boolean(isActive);
    if (metadata !== undefined) updates.metadata = metadata;

    const department = await HrmsDepartment.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    }).lean();

    if (!department) return res.status(404).json({ error: 'HRMS Department not found' });

    const subDepartmentCount = await HrmsSubDepartment.countDocuments({ departmentId: department._id });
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

    const subCount = await HrmsSubDepartment.countDocuments({ departmentId: req.params.id });
    if (subCount > 0) {
      return res.status(400).json({
        error: `Cannot delete department with ${subCount} sub-department(s). Delete its sub-departments first.`,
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
    const filter = {};
    if (req.query.departmentId) {
      if (!mongoose.Types.ObjectId.isValid(req.query.departmentId)) {
        return res.status(400).json({ error: 'Invalid departmentId filter' });
      }
      filter.departmentId = req.query.departmentId;
    }
    if (req.query.isActive === 'true') filter.isActive = true;
    if (req.query.isActive === 'false') filter.isActive = false;

    const search = String(req.query.search || '').trim();
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ name: regex }, { code: regex }, { headName: regex }, { description: regex }];
    }

    const [subDepartments, designationCounts] = await Promise.all([
      HrmsSubDepartment.find(filter)
        .populate('departmentId', 'name code isActive')
        .sort({ createdAt: -1 })
        .lean(),
      HrmsDesignation.aggregate([
        {
          $group: {
            _id: '$subDepartmentId',
            designationCount: { $sum: 1 },
            totalRequiredManpower: { $sum: { $ifNull: ['$requiredManpower', 0] } },
          },
        },
      ]),
    ]);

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
      const stats = desigMap.get(String(sub._id)) || {
        designationCount: 0,
        totalRequiredManpower: 0,
      };
      return {
        ...sub,
        designationCount: stats.designationCount,
        totalRequiredManpower: stats.totalRequiredManpower,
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
      .populate('departmentId', 'name code isActive')
      .lean();
    if (!subDept) return res.status(404).json({ error: 'HRMS Sub-Department not found' });
    res.json(subDept);
  })
);

router.post(
  '/sub-departments',
  requirePermission('hrms_sub_departments', 'write'),
  asyncHandler(async (req, res) => {
    const { departmentId, name, code, headName, description, isActive, metadata } = req.body;

    if (!departmentId || !mongoose.Types.ObjectId.isValid(departmentId)) {
      return res.status(400).json({ error: 'Valid HRMS Department is required' });
    }
    const parentDept = await HrmsDepartment.findById(departmentId);
    if (!parentDept) {
      return res.status(404).json({ error: 'Selected HRMS Department was not found' });
    }
    if (!name?.trim()) {
      return res.status(400).json({ error: 'Sub-department name is required' });
    }

    const slug = slugify(req.body.slug || name);
    if (!slug) {
      return res.status(400).json({ error: 'Sub-department name must contain valid characters' });
    }

    const existing = await HrmsSubDepartment.findOne({ departmentId, slug });
    if (existing) {
      return res.status(409).json({
        error: `Sub-department "${existing.name}" already exists under ${parentDept.name}`,
      });
    }

    const subDept = await HrmsSubDepartment.create({
      departmentId,
      name: name.trim(),
      code: code ? String(code).trim().toUpperCase() : '',
      slug,
      headName: headName ? String(headName).trim() : '',
      description: description ? String(description).trim() : '',
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      metadata: metadata || {},
    });

    const populated = await HrmsSubDepartment.findById(subDept._id)
      .populate('departmentId', 'name code isActive')
      .lean();

    res.status(201).json(populated);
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

    const { departmentId, name, code, headName, description, isActive, metadata } = req.body;
    const targetDeptId = departmentId !== undefined ? departmentId : existing.departmentId;

    if (!mongoose.Types.ObjectId.isValid(targetDeptId)) {
      return res.status(400).json({ error: 'Valid HRMS Department is required' });
    }
    if (departmentId !== undefined) {
      const parentDept = await HrmsDepartment.findById(departmentId);
      if (!parentDept) return res.status(404).json({ error: 'Selected HRMS Department was not found' });
    }

    const targetName = name !== undefined ? name.trim() : existing.name;
    if (!targetName) return res.status(400).json({ error: 'Sub-department name is required' });

    const targetSlug = slugify(targetName);
    if (!targetSlug) return res.status(400).json({ error: 'Sub-department name must contain valid characters' });

    const duplicate = await HrmsSubDepartment.findOne({
      departmentId: targetDeptId,
      slug: targetSlug,
      _id: { $ne: existing._id },
    });
    if (duplicate) {
      return res.status(409).json({
        error: `Sub-department "${duplicate.name}" already exists in the selected HRMS department`,
      });
    }

    const updates = {
      departmentId: targetDeptId,
      name: targetName,
      slug: targetSlug,
      ...(code !== undefined && { code: String(code).trim().toUpperCase() }),
      ...(headName !== undefined && { headName: String(headName).trim() }),
      ...(description !== undefined && { description: String(description).trim() }),
      ...(isActive !== undefined && { isActive: Boolean(isActive) }),
      ...(metadata !== undefined && { metadata }),
    };

    const updated = await HrmsSubDepartment.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    })
      .populate('departmentId', 'name code isActive')
      .lean();

    res.json(updated);
  })
);

router.delete(
  '/sub-departments/:id',
  requirePermission('hrms_sub_departments', 'write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid sub-department ID' });
    }

    const desigCount = await HrmsDesignation.countDocuments({ subDepartmentId: req.params.id });
    if (desigCount > 0) {
      return res.status(400).json({
        error: `Cannot delete sub-department with ${desigCount} designation(s). Delete its designations first.`,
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
    if (req.query.isActive === 'true') filter.isActive = true;
    if (req.query.isActive === 'false') filter.isActive = false;

    const search = String(req.query.search || '').trim();
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ name: regex }, { code: regex }, { description: regex }];
    }

    const [designations, tagCounts] = await Promise.all([
      HrmsDesignation.find(filter)
        .populate('departmentId', 'name code isActive')
        .populate('subDepartmentId', 'name code isActive')
        .sort({ createdAt: -1 })
        .lean(),
      HrmsEmployeeTag.aggregate([
        { $match: { isActive: true } },
        { $group: { _id: '$designationId', count: { $sum: 1 } } },
      ]),
    ]);

    const tagMap = new Map(tagCounts.map((row) => [String(row._id), row.count]));
    const result = designations.map((desig) => ({
      ...desig,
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
      .populate('subDepartmentId', 'name code isActive')
      .lean();
    if (!designation) return res.status(404).json({ error: 'HRMS Designation not found' });
    res.json(designation);
  })
);

router.post(
  '/designations',
  requirePermission('hrms_designations', 'write'),
  asyncHandler(async (req, res) => {
    const { subDepartmentId, name, code, requiredManpower, description, isActive, metadata } = req.body;

    if (!subDepartmentId || !mongoose.Types.ObjectId.isValid(subDepartmentId)) {
      return res.status(400).json({ error: 'Valid HRMS Sub-Department is required' });
    }
    const subDept = await HrmsSubDepartment.findById(subDepartmentId);
    if (!subDept) {
      return res.status(404).json({ error: 'Selected HRMS Sub-Department was not found' });
    }
    if (!name?.trim()) {
      return res.status(400).json({ error: 'Designation name is required' });
    }

    const parsedManpower = parseRequiredManpower(requiredManpower);
    if (parsedManpower === null) {
      return res.status(400).json({ error: 'Manpower required must be a non-negative whole number' });
    }

    const slug = slugify(req.body.slug || name);
    if (!slug) {
      return res.status(400).json({ error: 'Designation name must contain valid characters' });
    }

    const existing = await HrmsDesignation.findOne({ subDepartmentId, slug });
    if (existing) {
      return res.status(409).json({
        error: `Designation "${existing.name}" already exists under ${subDept.name}`,
      });
    }

    const designation = await HrmsDesignation.create({
      departmentId: subDept.departmentId,
      subDepartmentId: subDept._id,
      name: name.trim(),
      code: code ? String(code).trim().toUpperCase() : '',
      slug,
      requiredManpower: parsedManpower,
      description: description ? String(description).trim() : '',
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      metadata: metadata || {},
    });

    const populated = await HrmsDesignation.findById(designation._id)
      .populate('departmentId', 'name code isActive')
      .populate('subDepartmentId', 'name code isActive')
      .lean();

    res.status(201).json(populated);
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

    const { subDepartmentId, name, code, requiredManpower, description, isActive, metadata } = req.body;

    let targetSubDeptId = existing.subDepartmentId;
    let targetDeptId = existing.departmentId;

    if (subDepartmentId !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(subDepartmentId)) {
        return res.status(400).json({ error: 'Valid HRMS Sub-Department is required' });
      }
      const subDept = await HrmsSubDepartment.findById(subDepartmentId);
      if (!subDept) {
        return res.status(404).json({ error: 'Selected HRMS Sub-Department was not found' });
      }
      targetSubDeptId = subDept._id;
      targetDeptId = subDept.departmentId;
    }

    const targetName = name !== undefined ? name.trim() : existing.name;
    if (!targetName) return res.status(400).json({ error: 'Designation name is required' });

    const targetSlug = slugify(targetName);
    if (!targetSlug) return res.status(400).json({ error: 'Designation name must contain valid characters' });

    const duplicate = await HrmsDesignation.findOne({
      subDepartmentId: targetSubDeptId,
      slug: targetSlug,
      _id: { $ne: existing._id },
    });
    if (duplicate) {
      return res.status(409).json({
        error: `Designation "${duplicate.name}" already exists in the selected sub-department`,
      });
    }

    const updates = {
      departmentId: targetDeptId,
      subDepartmentId: targetSubDeptId,
      name: targetName,
      slug: targetSlug,
      ...(code !== undefined && { code: String(code).trim().toUpperCase() }),
      ...(description !== undefined && { description: String(description).trim() }),
      ...(isActive !== undefined && { isActive: Boolean(isActive) }),
      ...(metadata !== undefined && { metadata }),
    };

    if (requiredManpower !== undefined) {
      const parsedManpower = parseRequiredManpower(requiredManpower);
      if (parsedManpower === null) {
        return res.status(400).json({ error: 'Manpower required must be a non-negative whole number' });
      }
      updates.requiredManpower = parsedManpower;
    }

    const updated = await HrmsDesignation.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    })
      .populate('departmentId', 'name code isActive')
      .populate('subDepartmentId', 'name code isActive')
      .lean();

    res.json(updated);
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
    const { designationId, hrmsEmployeeId, sourceId, notes, isActive } = req.body;

    if (!designationId || !mongoose.Types.ObjectId.isValid(designationId)) {
      return res.status(400).json({ error: 'Valid HRMS Designation is required' });
    }
    const designation = await HrmsDesignation.findById(designationId);
    if (!designation) {
      return res.status(404).json({ error: 'Selected HRMS Designation was not found' });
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
      departmentId: designation.departmentId,
      subDepartmentId: designation.subDepartmentId,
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

    const { designationId, notes, isActive } = req.body;
    const updates = {};

    if (designationId !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(designationId)) {
        return res.status(400).json({ error: 'Valid HRMS Designation is required' });
      }
      const designation = await HrmsDesignation.findById(designationId);
      if (!designation) {
        return res.status(404).json({ error: 'Selected HRMS Designation was not found' });
      }
      updates.departmentId = designation.departmentId;
      updates.subDepartmentId = designation.subDepartmentId;
      updates.designationId = designation._id;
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

export default router;
