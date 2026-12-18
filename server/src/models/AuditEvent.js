import mongoose from 'mongoose';

const auditEventSchema = new mongoose.Schema(
  {
    entityType: {
      type: String,
      enum: [
        'SALE',
        'PURCHASE',
        'SUPPLIER_PAYMENT',
        'CUSTOMER_PAYMENT',
        'PRODUCTION',
        'EXPENSE',
        'LABOUR_TRANSACTION',
        'SETTINGS',
        'OPENING_BALANCE',
      ],
      required: true,
      index: true,
    },
    entityId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    action: { type: String, enum: ['CREATE', 'UPDATE', 'DELETE'], required: true },
    createRequestKey: { type: String, default: null, index: true },
    beforeData: { type: mongoose.Schema.Types.Mixed, default: null },
    afterData: { type: mongoose.Schema.Types.Mixed, default: null },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export const AuditEvent = mongoose.model('AuditEvent', auditEventSchema);
