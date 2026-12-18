import mongoose from 'mongoose';

const productionSchema = new mongoose.Schema(
  {
    productionDate: { type: String, required: true, index: true },
    brickType: { type: String, enum: ['4-inch', '6-inch'], required: true },
    punches: { type: Number, required: true, min: 1 },
    bricksPerPunch: { type: Number, required: true, min: 1 },
    totalBricks: { type: Number, required: true, min: 1 },
    cementBagsUsed: { type: Number, required: true, min: 0 },
    totalLabour: { type: Number, required: true, min: 0 },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Production = mongoose.model('Production', productionSchema);
