import mongoose from 'mongoose';

/**
 * Stores external HRMS Employee Public API endpoints (1..N units/sources).
 */
const hrmsApiSourceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    headerName: { type: String, trim: true, default: 'x-api-key' },
    apiKey: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
    lastSyncedAt: { type: Date, default: null },
    lastEmployeeCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

hrmsApiSourceSchema.index({ isActive: 1, name: 1 });

export default mongoose.model('HrmsApiSource', hrmsApiSourceSchema);
