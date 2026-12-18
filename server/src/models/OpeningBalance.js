import mongoose from 'mongoose';

const openingBalanceSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'GLOBAL', unique: true },
    openingDate: { type: String, required: true },
    bricks4Inch: { type: Number, required: true, min: 0, default: 0 },
    bricks6Inch: { type: Number, required: true, min: 0, default: 0 },
    cementBags: { type: Number, required: true, min: 0, default: 0 },
    cashBalance: { type: String, required: true, default: '0.00' },
    bankBalance: { type: String, required: true, default: '0.00' },
  },
  { timestamps: true }
);

export const OpeningBalance = mongoose.model('OpeningBalance', openingBalanceSchema);
