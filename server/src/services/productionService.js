import { Production } from '../models/Production.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { withDbTransaction } from '../config/db.js';
import { normalizeDateIso, resolvePeriodRange } from '../utils/dates.js';
import { parseQuantity } from '../utils/decimal.js';
import { validateBrickType, validateOptionalText } from '../utils/validators.js';
import { getSettingsDoc } from './settingsService.js';
import { getStockSummary } from './stockService.js';

export async function createProduction(payload, actorId = null) {
  const productionDate = normalizeDateIso(payload.productionDate, true);
  const brickType = validateBrickType(payload.brickType);
  const punches = Number(parseQuantity(payload.punches, { allowDecimal: false }).toFixed(0));
  const cementBagsUsed = Number(
    parseQuantity(payload.cementBagsUsed, { allowDecimal: false, allowZero: true }).toFixed(0)
  );
  const totalLabour = Number(
    parseQuantity(payload.totalLabour, { allowDecimal: false, allowZero: true }).toFixed(0)
  );
  const notes = validateOptionalText(payload.notes, 'Notes', 500);

  return withDbTransaction(async (session) => {
    const settings = await getSettingsDoc(session);
    const defaultBpp =
      brickType === '4-inch' ? settings.bricksPerPunch4Inch : settings.bricksPerPunch6Inch;
    const bricksPerPunch =
      payload.bricksPerPunch !== undefined && payload.bricksPerPunch !== ''
        ? Number(parseQuantity(payload.bricksPerPunch, { allowDecimal: false }).toFixed(0))
        : defaultBpp;
    const totalBricks =
      payload.totalBricks !== undefined && payload.totalBricks !== ''
        ? Number(parseQuantity(payload.totalBricks, { allowDecimal: false }).toFixed(0))
        : punches * bricksPerPunch;

    const stock = await getStockSummary(session);
    if (stock.cement.bags < cementBagsUsed) {
      const err = new Error(
        `Insufficient cement stock: ${stock.cement.bags} bags available, ${cementBagsUsed} bags required`
      );
      err.statusCode = 400;
      throw err;
    }

    const [doc] = await Production.create(
      [
        {
          productionDate,
          brickType,
          punches,
          bricksPerPunch,
          totalBricks,
          cementBagsUsed,
          totalLabour,
          notes,
        },
      ],
      { session }
    );

    await AuditEvent.create(
      [
        {
          entityType: 'PRODUCTION',
          entityId: doc._id,
          action: 'CREATE',
          beforeData: null,
          afterData: doc.toObject(),
          actorId,
        },
      ],
      { session }
    );

    return doc;
  });
}

export async function updateProduction(productionId, payload, actorId = null) {
  const productionDate = normalizeDateIso(payload.productionDate, true);
  const brickType = validateBrickType(payload.brickType);
  const punches = Number(parseQuantity(payload.punches, { allowDecimal: false }).toFixed(0));
  const cementBagsUsed = Number(
    parseQuantity(payload.cementBagsUsed, { allowDecimal: false, allowZero: true }).toFixed(0)
  );
  const totalLabour = Number(
    parseQuantity(payload.totalLabour, { allowDecimal: false, allowZero: true }).toFixed(0)
  );
  const notes = validateOptionalText(payload.notes, 'Notes', 500);

  return withDbTransaction(async (session) => {
    const existing = await Production.findOne({ _id: productionId, isDeleted: false }).session(session);
    if (!existing) {
      const err = new Error('Production entry not found');
      err.statusCode = 404;
      throw err;
    }

    // Preserve historical bricksPerPunch if brickType unchanged; otherwise read current setting
    let bricksPerPunch = existing.bricksPerPunch;
    if (payload.bricksPerPunch !== undefined && payload.bricksPerPunch !== '') {
      bricksPerPunch = Number(
        parseQuantity(payload.bricksPerPunch, { allowDecimal: false }).toFixed(0)
      );
    } else if (brickType !== existing.brickType) {
      const settings = await getSettingsDoc(session);
      bricksPerPunch =
        brickType === '4-inch' ? settings.bricksPerPunch4Inch : settings.bricksPerPunch6Inch;
    }
    const newTotalBricks =
      payload.totalBricks !== undefined && payload.totalBricks !== ''
        ? Number(parseQuantity(payload.totalBricks, { allowDecimal: false }).toFixed(0))
        : punches * bricksPerPunch;

    const stock = await getStockSummary(session);
    // Reverse old cement usage, then check new cement usage
    const availableCementAfterReverse = stock.cement.bags + existing.cementBagsUsed;
    if (availableCementAfterReverse < cementBagsUsed) {
      const err = new Error(
        `Insufficient cement stock: ${availableCementAfterReverse} bags available after reversing previous entry, ${cementBagsUsed} bags required`
      );
      err.statusCode = 400;
      throw err;
    }

    // Check finished brick stock integrity (cannot drop below already-sold bricks)
    const oldBrickBalance =
      existing.brickType === '4-inch' ? stock.bricks.fourInch : stock.bricks.sixInch;
    if (existing.brickType === brickType) {
      const projected = oldBrickBalance - existing.totalBricks + newTotalBricks;
      if (projected < 0) {
        const err = new Error(
          `Cannot reduce production below sold bricks (${-projected} ${brickType} bricks already sold)`
        );
        err.statusCode = 400;
        throw err;
      }
    } else {
      const projectedOld = oldBrickBalance - existing.totalBricks;
      if (projectedOld < 0) {
        const err = new Error(
          `Cannot change brick type: ${-projectedOld} ${existing.brickType} bricks from this entry are already sold`
        );
        err.statusCode = 400;
        throw err;
      }
    }

    const beforeSnapshot = existing.toObject();
    existing.productionDate = productionDate;
    existing.brickType = brickType;
    existing.punches = punches;
    existing.bricksPerPunch = bricksPerPunch;
    existing.totalBricks = newTotalBricks;
    existing.cementBagsUsed = cementBagsUsed;
    existing.totalLabour = totalLabour;
    existing.notes = notes;
    await existing.save({ session });

    await AuditEvent.create(
      [
        {
          entityType: 'PRODUCTION',
          entityId: existing._id,
          action: 'UPDATE',
          beforeData: beforeSnapshot,
          afterData: existing.toObject(),
          actorId,
        },
      ],
      { session }
    );

    return existing;
  });
}

export async function deleteProduction(productionId, actorId = null) {
  return withDbTransaction(async (session) => {
    const existing = await Production.findOne({ _id: productionId, isDeleted: false }).session(session);
    if (!existing) {
      const err = new Error('Production entry not found');
      err.statusCode = 404;
      throw err;
    }

    const stock = await getStockSummary(session);
    const currentTypeStock =
      existing.brickType === '4-inch' ? stock.bricks.fourInch : stock.bricks.sixInch;
    if (currentTypeStock - existing.totalBricks < 0) {
      const err = new Error(
        `Cannot delete production entry: ${existing.totalBricks - currentTypeStock} produced ${existing.brickType} bricks have already been sold`
      );
      err.statusCode = 400;
      throw err;
    }

    const beforeSnapshot = existing.toObject();
    existing.isDeleted = true;
    existing.deletedAt = new Date();
    await existing.save({ session });

    await AuditEvent.create(
      [
        {
          entityType: 'PRODUCTION',
          entityId: existing._id,
          action: 'DELETE',
          beforeData: beforeSnapshot,
          afterData: existing.toObject(),
          actorId,
        },
      ],
      { session }
    );

    return existing;
  });
}

export async function listProductionHistory(query = {}) {
  const filter = { isDeleted: false };
  if (query.period && query.period !== 'all') {
    const { start, end } = resolvePeriodRange(query);
    filter.productionDate = { $gte: start, $lte: end };
  }
  if (query.brickType === '4-inch' || query.brickType === '6-inch') {
    filter.brickType = query.brickType;
  }
  const entries = await Production.find(filter).sort({ productionDate: -1, createdAt: -1 }).lean();

  let totalBricks = 0;
  let total4Inch = 0;
  let total6Inch = 0;
  let totalCementBags = 0;
  let totalLabour = 0;
  for (const e of entries) {
    totalBricks += e.totalBricks;
    if (e.brickType === '4-inch') total4Inch += e.totalBricks;
    if (e.brickType === '6-inch') total6Inch += e.totalBricks;
    totalCementBags += e.cementBagsUsed;
    totalLabour += e.totalLabour;
  }

  return {
    entries,
    summary: {
      count: entries.length,
      totalBricks,
      total4Inch,
      total6Inch,
      totalCementBags,
      totalLabour,
    },
  };
}
