import mongoose from 'mongoose';

/**
 * Separate HRMS Department model.
 * Intentionally decoupled from SAMS facility `Department` and `Division`.
 */
const hrmsDepartmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true, uppercase: true, default: '' },
    slug: { type: String, required: true, lowercase: true, trim: true },
    headName: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

hrmsDepartmentSchema.index({ slug: 1 }, { unique: true });
hrmsDepartmentSchema.index({ isActive: 1, name: 1 });

export default mongoose.model('HrmsDepartment', hrmsDepartmentSchema);
