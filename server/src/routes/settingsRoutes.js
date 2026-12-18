import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getOpeningBalanceDoc, getSettingsDoc } from '../services/settingsService.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { moneyStr, parseNonNegativeMoney, parseQuantity } from '../utils/decimal.js';
import { normalizeDateIso } from '../utils/dates.js';
import { validateOptionalText, validateRequiredText } from '../utils/validators.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const [settings, openingBalances] = await Promise.all([
      getSettingsDoc(),
      getOpeningBalanceDoc(),
    ]);
    res.json({ settings, openingBalances });
  })
);

router.put(
  '/',
  asyncHandler(async (req, res) => {
    const doc = await getSettingsDoc();
    const before = doc.toObject();

    if (req.body.businessName !== undefined) {
      doc.businessName = validateRequiredText(req.body.businessName, 'Business name', 120);
    }
    if (req.body.servingSince !== undefined) {
      doc.servingSince = validateOptionalText(req.body.servingSince, 'Serving since', 40);
    }
    if (req.body.bricksPerPunch4Inch !== undefined) {
      doc.bricksPerPunch4Inch = Number(
        parseQuantity(req.body.bricksPerPunch4Inch, { allowDecimal: false }).toFixed(0)
      );
    }
    if (req.body.bricksPerPunch6Inch !== undefined) {
      doc.bricksPerPunch6Inch = Number(
        parseQuantity(req.body.bricksPerPunch6Inch, { allowDecimal: false }).toFixed(0)
      );
    }
    if (req.body.costPerBrick4Inch !== undefined) {
      doc.costPerBrick4Inch = moneyStr(
        parseNonNegativeMoney(req.body.costPerBrick4Inch, '4-inch brick cost')
      );
    }
    if (req.body.costPerBrick6Inch !== undefined) {
      doc.costPerBrick6Inch = moneyStr(
        parseNonNegativeMoney(req.body.costPerBrick6Inch, '6-inch brick cost')
      );
    }

    await doc.save();
    await AuditEvent.create({
      entityType: 'SETTINGS',
      entityId: doc._id,
      action: 'UPDATE',
      beforeData: before,
      afterData: doc.toObject(),
      actorId: req.user._id,
    });

    res.json({ settings: doc });
  })
);

router.put(
  '/opening-balances',
  asyncHandler(async (req, res) => {
    const doc = await getOpeningBalanceDoc();
    const before = doc.toObject();

    if (req.body.openingDate !== undefined) {
      doc.openingDate = normalizeDateIso(req.body.openingDate, true);
    }
    if (req.body.bricks4Inch !== undefined) {
      doc.bricks4Inch = Number(
        parseQuantity(req.body.bricks4Inch, { allowDecimal: false, allowZero: true }).toFixed(0)
      );
    }
    if (req.body.bricks6Inch !== undefined) {
      doc.bricks6Inch = Number(
        parseQuantity(req.body.bricks6Inch, { allowDecimal: false, allowZero: true }).toFixed(0)
      );
    }
    if (req.body.cementBags !== undefined) {
      doc.cementBags = Number(
        parseQuantity(req.body.cementBags, { allowDecimal: false, allowZero: true }).toFixed(0)
      );
    }
    if (req.body.cashBalance !== undefined) {
      doc.cashBalance = moneyStr(
        parseNonNegativeMoney(req.body.cashBalance, 'Opening Cash balance')
      );
    }
    if (req.body.bankBalance !== undefined) {
      doc.bankBalance = moneyStr(
        parseNonNegativeMoney(req.body.bankBalance, 'Opening Bank balance')
      );
    }

    await doc.save();
    await AuditEvent.create({
      entityType: 'OPENING_BALANCE',
      entityId: doc._id,
      action: 'UPDATE',
      beforeData: before,
      afterData: doc.toObject(),
      actorId: req.user._id,
    });

    res.json({ openingBalances: doc });
  })
);

export default router;
