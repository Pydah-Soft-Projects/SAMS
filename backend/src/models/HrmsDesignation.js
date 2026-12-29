import mongoose from 'mongoose';

/**
 * HRMS Designation model — created as an independent component
 * and optionally mapped to one or more `HrmsSubDepartment` records,
 * tracking the required manpower count per designation.
 */
const shiftLimitSchema = new mongoose.Schema(
  {
    _id: false,
    shiftName: { type: String, required: true, trim: true },
    maxManpower: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const hrmsDesignationSchema = new mongoose.Schema(
  {
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsDepartment',
      default: null,
    },
    subDepartmentIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'HrmsSubDepartment',
      },
    ],
    // Legacy single sub-department field kept in sync with subDepartmentIds[0] for backward compatibility
    subDepartmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsSubDepartment',
      default: null,
    },
    subDepartmentMappings: [
      {
        _id: false,
        subDepartmentId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'HrmsSubDepartment',
          required: true,
        },
        requiredManpower: {
          type: Number,
          min: 0,
          default: 0,
        },
        shiftLimits: {
          type: [shiftLimitSchema],
          default: [],
        },
      },
    ],
    shiftLimits: {
      type: [shiftLimitSchema],
      default: [],
    },
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true, uppercase: true, default: '' },
    slug: { type: String, required: true, lowercase: true, trim: true },
    requiredManpower: { type: Number, required: true, min: 0, default: 0 },
    description: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

hrmsDesignationSchema.index({ slug: 1 }, { unique: true });
hrmsDesignationSchema.index({ subDepartmentIds: 1, isActive: 1 });
hrmsDesignationSchema.index({ departmentId: 1, subDepartmentId: 1, isActive: 1 });

export default mongoose.model('HrmsDesignation', hrmsDesignationSchema);
