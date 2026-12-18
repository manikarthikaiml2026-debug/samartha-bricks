import mongoose from 'mongoose';

const purchaseLineSchema = new mongoose.Schema(
  {
    material: {
      type: String,
      enum: ['Cement', '6mm', 'Dust', 'Fly Ash', 'Bed Material'],
      required: true,
    },
    unit: {
      type: String,
      enum: ['BAG', 'TON', 'VEHICLE'],
      required: true,
    },
    // Stored as exact string (integer string for BAG/VEHICLE, decimal string up to 6 places for TON)
    quantity: { type: String, required: true },
    rate: { type: String, required: true },
    amount: { type: String, required: true },
  },
  { _id: false }
);

const purchaseSchema = new mongoose.Schema(
  {
    purchaseDate: { type: String, required: true, index: true },
    supplierId: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    lines: {
      type: [purchaseLineSchema],
      validate: [(v) => Array.isArray(v) && v.length > 0, 'At least one material line is required'],
    },
    totalAmount: { type: String, required: true },
    amountPaid: { type: String, required: true, default: '0.00' },
    paymentAccount: { type: String, enum: ['Cash', 'Bank', null], default: null },
    createRequestKey: { type: String, default: null },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

purchaseSchema.index(
  { createRequestKey: 1 },
  { unique: true, partialFilterExpression: { createRequestKey: { $type: 'string' } } }
);

export const Purchase = mongoose.model('Purchase', purchaseSchema);
