import mongoose from 'mongoose';

const customerPaymentSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    paymentDate: { type: String, required: true, index: true },
    amount: { type: String, required: true },
    account: { type: String, enum: ['Cash', 'Bank'], required: true },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const CustomerPayment = mongoose.model('CustomerPayment', customerPaymentSchema);
