import mongoose from 'mongoose';

/**
 * Tags an active HRMS employee (from the HRMS employees database)
 * to a specific HRMS Designation (and its Sub-Department & Department).
 */
const hrmsEmployeeTagSchema = new mongoose.Schema(
  {
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsDepartment',
      default: null,
    },
    subDepartmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsSubDepartment',
      default: null,
    },
    designationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsDesignation',
      required: true,
    },
    hrmsEmployeeId: {
      type: String,
      required: true,
      trim: true,
    },
    employeeId: {
      type: String,
      trim: true,
      default: '',
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    sourceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsApiSource',
      default: null,
    },
    sourceName: {
      type: String,
      trim: true,
      default: '',
    },
    employeeGroupId: {
      type: String,
      trim: true,
      default: '',
    },
    employeeGroupName: {
      type: String,
      trim: true,
      default: '',
    },
    employeeGroupCode: {
      type: String,
      trim: true,
      default: '',
    },
    hrmsAuthToken: {
      type: String,
      default: '',
      select: false,
    },
    hrmsAuthOrigin: {
      type: String,
      trim: true,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    taggedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SystemUser',
      default: null,
    },
  },
  { timestamps: true }
);

hrmsEmployeeTagSchema.index({ hrmsEmployeeId: 1 }, { unique: true });
hrmsEmployeeTagSchema.index({ designationId: 1, isActive: 1 });
hrmsEmployeeTagSchema.index({ departmentId: 1, subDepartmentId: 1, isActive: 1 });

export default mongoose.model('HrmsEmployeeTag', hrmsEmployeeTagSchema);
