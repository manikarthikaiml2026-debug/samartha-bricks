import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 255 },
    mobile: { type: String, required: true, unique: true, trim: true },
    village: { type: String, required: true, trim: true, maxlength: 255 },
    openingBalance: { type: String, required: true, default: '0.00' },
    openingDate: { type: String, default: null },
  },
  { timestamps: true }
);

customerSchema.index({ name: 1 });

export const Customer = mongoose.model('Customer', customerSchema);
