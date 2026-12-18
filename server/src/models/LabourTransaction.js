import mongoose from 'mongoose';

const labourTransactionSchema = new mongoose.Schema(
  {
    labourerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Labourer', required: true, index: true },
    transactionDate: { type: String, required: true, index: true },
    type: { type: String, enum: ['ADVANCE', 'PAYMENT'], required: true },
    amount: { type: String, required: true },
    account: { type: String, enum: ['Cash', 'Bank'], required: true },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    linkedExpenseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Expense',
      default: null,
    },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const LabourTransaction = mongoose.model('LabourTransaction', labourTransactionSchema);
