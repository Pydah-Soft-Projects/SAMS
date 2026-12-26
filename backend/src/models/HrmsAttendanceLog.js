import mongoose from 'mongoose';

const hrmsAttendanceLogSchema = new mongoose.Schema(
  {
    hrmsTagId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsEmployeeTag',
      required: true,
      index: true,
    },
    hrmsEmployeeId: {
      type: String,
      required: true,
      trim: true,
      index: true,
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
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsDepartment',
      default: null,
      index: true,
    },
    subDepartmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsSubDepartment',
      default: null,
    },
    designationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsDesignation',
      default: null,
    },
    attendanceDate: {
      type: String,
      required: true,
      index: true,
    },
    action: {
      type: String,
      enum: ['check_in', 'check_out'],
      default: 'check_in',
    },
    markedAt: {
      type: Date,
      default: Date.now,
    },
    photoPath: {
      type: String,
      required: true,
    },
    geo: {
      latitude: { type: Number, required: true },
      longitude: { type: Number, required: true },
      accuracy: { type: Number, default: null },
      distanceMeters: { type: Number, required: true },
      targetSource: { type: String, enum: ['sub_department', 'department'], required: true },
      targetName: { type: String, default: '' },
      targetLatitude: { type: Number, required: true },
      targetLongitude: { type: Number, required: true },
      targetRadiusMeters: { type: Number, required: true },
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    employeeGroupName: {
      type: String,
      trim: true,
      default: '',
    },
    shift: {
      name: { type: String, default: '' },
      startTime: { type: String, default: '' },
      endTime: { type: String, default: '' },
      durationHours: { type: Number, default: null },
      source: { type: String, default: '' },
    },
    biometricSummary: {
      firstIn: { type: Date, default: null },
      lastOut: { type: Date, default: null },
      punchCount: { type: Number, default: 0 },
    },
    autoOut: {
      type: Boolean,
      default: false,
    },
    autoOutAt: {
      type: Date,
      default: null,
    },
    autoOutStatus: {
      type: String,
      enum: ['none', 'scheduled', 'completed'],
      default: 'none',
    },
    qrVerified: {
      type: Boolean,
      default: false,
    },
    humanLivenessVerified: {
      type: Boolean,
      default: false,
    },
    scannedSubDepartmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsSubDepartment',
      default: null,
    },
    scannedDepartmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HrmsDepartment',
      default: null,
    },
    markedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    ipAddress: {
      type: String,
      default: '',
    },
    userAgent: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

hrmsAttendanceLogSchema.index({ hrmsTagId: 1, attendanceDate: 1, markedAt: -1 });
hrmsAttendanceLogSchema.index({ departmentId: 1, attendanceDate: 1 });

export default mongoose.model('HrmsAttendanceLog', hrmsAttendanceLogSchema);
