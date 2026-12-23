import mongoose from 'mongoose';

/**
 * HRMS Designation model scoped to an `HrmsSubDepartment` (and its parent `HrmsDepartment`),
 * tracking the required manpower count per designation.
 */
const hrmsDesignationSchema = new mongoose.Schema(
  {
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsDepartment',
      required: true,
    },
    subDepartmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsSubDepartment',
      required: true,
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

hrmsDesignationSchema.index({ subDepartmentId: 1, slug: 1 }, { unique: true });
hrmsDesignationSchema.index({ departmentId: 1, subDepartmentId: 1, isActive: 1 });

export default mongoose.model('HrmsDesignation', hrmsDesignationSchema);
