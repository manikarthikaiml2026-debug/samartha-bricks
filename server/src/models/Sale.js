import mongoose from 'mongoose';

const saleItemSchema = new mongoose.Schema(
  {
    brickType: { type: String, enum: ['4-inch', '6-inch'], required: true },
    quantity: { type: Number, required: true, min: 1 },
    rate: { type: String, required: true },
    amount: { type: String, required: true },
    // Snapshot of configurable standard cost per brick at sale creation/edit for COGS
    unitCost: { type: String, required: true, default: '0.00' },
  },
  { _id: false }
);

const saleSchema = new mongoose.Schema(
  {
    invoiceNo: { type: Number, required: true, unique: true, index: true },
    saleDate: { type: String, required: true, index: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    items: {
      type: [saleItemSchema],
      validate: [(v) => Array.isArray(v) && v.length > 0, 'At least one sale item row is required'],
    },
    brickTotal: { type: String, required: true },
    transportAmount: { type: String, required: true, default: '0.00' },
    totalBill: { type: String, required: true },
    amountReceived: { type: String, required: true, default: '0.00' },
    paymentAccount: { type: String, enum: ['Cash', 'Bank', null], default: null },
    createRequestKey: { type: String, default: null },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

saleSchema.index(
  { createRequestKey: 1 },
  { unique: true, partialFilterExpression: { createRequestKey: { $type: 'string' } } }
);

export const Sale = mongoose.model('Sale', saleSchema);
