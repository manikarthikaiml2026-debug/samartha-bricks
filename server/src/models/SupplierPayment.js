import mongoose from 'mongoose';

const supplierPaymentSchema = new mongoose.Schema(
  {
    supplierId: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    paymentDate: { type: String, required: true, index: true },
    amount: { type: String, required: true },
    account: { type: String, enum: ['Cash', 'Bank'], required: true },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    createRequestKey: { type: String, default: null },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

supplierPaymentSchema.index(
  { createRequestKey: 1 },
  { unique: true, partialFilterExpression: { createRequestKey: { $type: 'string' } } }
);

export const SupplierPayment = mongoose.model('SupplierPayment', supplierPaymentSchema);
