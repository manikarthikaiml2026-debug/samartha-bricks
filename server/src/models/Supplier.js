import mongoose from 'mongoose';

const supplierSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 255 },
    mobile: { type: String, required: true, trim: true },
    addressVillage: { type: String, required: true, trim: true, maxlength: 255 },
    openingBalance: { type: String, required: true, default: '0.00' },
    openingDate: { type: String, default: null },
  },
  { timestamps: true }
);

// Locked v12 Rule #5 & v15: Supplier duplicate matching is Name + Mobile only
supplierSchema.index({ name: 1, mobile: 1 }, { unique: true });

export const Supplier = mongoose.model('Supplier', supplierSchema);
