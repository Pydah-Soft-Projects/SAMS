import mongoose from 'mongoose';

/**
 * Stores FRS (Face Recognition System) photo & face embedding registration
 * for an active HRMS employee fetched from configured HRMS API sources.
 */
const hrmsEmployeeRegistrationSchema = new mongoose.Schema(
  {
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
    division: {
      type: String,
      trim: true,
      default: '',
    },
    department: {
      type: String,
      trim: true,
      default: '',
    },
    designation: {
      type: String,
      trim: true,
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
    photoPath: {
      type: String,
      default: '',
    },
    faceEmbedding: {
      type: [Number],
      default: [],
    },
    frsStatus: {
      type: String,
      enum: ['pending', 'verified', 'rejected'],
      default: 'verified',
    },
    registeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SystemUser',
      default: null,
    },
    registeredAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

hrmsEmployeeRegistrationSchema.index({ hrmsEmployeeId: 1 }, { unique: true });
hrmsEmployeeRegistrationSchema.index({ employeeId: 1 });
hrmsEmployeeRegistrationSchema.index({ division: 1, department: 1 });
hrmsEmployeeRegistrationSchema.index({ frsStatus: 1 });

export default mongoose.model('HrmsEmployeeRegistration', hrmsEmployeeRegistrationSchema);
