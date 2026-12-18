import mongoose from 'mongoose';

const labourerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 255, index: true },
    mobile: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { timestamps: true }
);

export const Labourer = mongoose.model('Labourer', labourerSchema);
