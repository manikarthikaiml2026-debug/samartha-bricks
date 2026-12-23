import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 255 },
    mobile: { type: String, trim: true, default: '' },
    village: { type: String, required: true, trim: true, maxlength: 255 },
    openingBalance: { type: String, required: true, default: '0.00' },
    openingDate: { type: String, default: null },
  },
  { timestamps: true }
);

customerSchema.index({ name: 1 });
customerSchema.index(
  { mobile: 1 },
  { unique: true, partialFilterExpression: { mobile: { $type: 'string', $gt: '' } } }
);

export const Customer = mongoose.model('Customer', customerSchema);
