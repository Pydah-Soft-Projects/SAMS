import mongoose from 'mongoose';

/**
 * HRMS Sub-Department model — created as an independent component
 * and optionally tagged to one or more `HrmsDepartment` records.
 * Intentionally decoupled from SAMS facility `Department` and `Division`.
 */
const hrmsSubDepartmentSchema = new mongoose.Schema(
  {
    departmentIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'HrmsDepartment',
      },
    ],
    // Legacy single-department field kept in sync with departmentIds[0] for backward compatibility
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsDepartment',
      default: null,
    },
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true, uppercase: true, default: '' },
    slug: { type: String, required: true, lowercase: true, trim: true },
    headName: { type: String, trim: true, default: '' },
    headDesignationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsDesignation',
      default: null,
    },
    description: { type: String, trim: true, default: '' },
    geoTag: {
      latitude: { type: Number, min: -90, max: 90, default: null },
      longitude: { type: Number, min: -180, max: 180, default: null },
      radius: { type: Number, min: 1, max: 100000, default: 100 },
      address: { type: String, trim: true, default: '' },
    },
    isActive: { type: Boolean, default: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

hrmsSubDepartmentSchema.index({ slug: 1 }, { unique: true });
hrmsSubDepartmentSchema.index({ departmentIds: 1, isActive: 1 });
hrmsSubDepartmentSchema.index({ departmentId: 1, isActive: 1 });

export default mongoose.model('HrmsSubDepartment', hrmsSubDepartmentSchema);
