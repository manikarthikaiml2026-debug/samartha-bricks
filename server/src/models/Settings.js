import mongoose from 'mongoose';

const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'GLOBAL', unique: true },
    businessName: { type: String, required: true, trim: true, maxlength: 120, default: 'Samartha Bricks' },
    servingSince: { type: String, trim: true, maxlength: 40, default: '' },
    bricksPerPunch4Inch: { type: Number, required: true, min: 1, default: 8 },
    bricksPerPunch6Inch: { type: Number, required: true, min: 1, default: 5 },
    // Configurable standard cost per brick for COGS (stored as 2-decimal string)
    costPerBrick4Inch: { type: String, required: true, default: '0.00' },
    costPerBrick6Inch: { type: String, required: true, default: '0.00' },
  },
  { timestamps: true }
);

export const Settings = mongoose.model('Settings', settingsSchema);
