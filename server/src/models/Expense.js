import mongoose from 'mongoose';

const expenseSchema = new mongoose.Schema(
  {
    expenseDate: { type: String, required: true, index: true },
    category: {
      type: String,
      enum: ['BUSINESS', 'TRANSPORT', 'OWNER'],
      required: true,
      index: true,
    },
    amount: { type: String, required: true },
    account: { type: String, enum: ['Cash', 'Bank'], required: true },
    description: { type: String, required: true, trim: true, maxlength: 500 },
    linkedLabourTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LabourTransaction',
      default: null,
      index: true,
    },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Expense = mongoose.model('Expense', expenseSchema);
