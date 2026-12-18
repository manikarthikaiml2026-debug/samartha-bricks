import { Production } from '../models/Production.js';
import { Sale } from '../models/Sale.js';
import { Purchase } from '../models/Purchase.js';
import { getOpeningBalanceDoc } from './settingsService.js';

export const LOW_STOCK_THRESHOLDS = {
  TOTAL_BRICKS: 25000,
  BRICKS_6_INCH: 20000,
  BRICKS_4_INCH: 5000,
  CEMENT_BAGS: 120,
};

/**
 * Single source of truth for Stock / Inventory.
 * Brick Stock = Opening + Produced - Sold
 * Cement Stock = Opening + Purchased - Used in Production
 * 6mm, Dust, Fly Ash, Bed Material are NOT stock-tracked per locked rules.
 */
export async function getStockSummary(session = null) {
  const opening = await getOpeningBalanceDoc(session);

  const [prodAgg, saleAgg, purchaseAgg] = await Promise.all([
    Production.aggregate([
      { $match: { isDeleted: false } },
      {
        $group: {
          _id: '$brickType',
          totalProduced: { $sum: '$totalBricks' },
          totalCementUsed: { $sum: '$cementBagsUsed' },
        },
      },
    ]).session(session),

    Sale.aggregate([
      { $match: { isDeleted: false } },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.brickType',
          totalSold: { $sum: '$items.quantity' },
        },
      },
    ]).session(session),

    Purchase.aggregate([
      { $match: { isDeleted: false } },
      { $unwind: '$lines' },
      { $match: { 'lines.material': 'Cement' } },
      {
        $group: {
          _id: null,
          totalPurchased: { $sum: { $toInt: '$lines.quantity' } },
        },
      },
    ]).session(session),
  ]);

  let produced4Inch = 0;
  let produced6Inch = 0;
  let cementUsed = 0;
  for (const row of prodAgg) {
    if (row._id === '4-inch') produced4Inch = row.totalProduced;
    if (row._id === '6-inch') produced6Inch = row.totalProduced;
    cementUsed += row.totalCementUsed || 0;
  }

  let sold4Inch = 0;
  let sold6Inch = 0;
  for (const row of saleAgg) {
    if (row._id === '4-inch') sold4Inch = row.totalSold;
    if (row._id === '6-inch') sold6Inch = row.totalSold;
  }

  const cementPurchased = purchaseAgg.length > 0 ? purchaseAgg[0].totalPurchased : 0;

  const bricks4Inch = opening.bricks4Inch + produced4Inch - sold4Inch;
  const bricks6Inch = opening.bricks6Inch + produced6Inch - sold6Inch;
  const totalBricks = bricks4Inch + bricks6Inch;
  const cementBags = opening.cementBags + cementPurchased - cementUsed;

  // Strictly 'below' threshold (<); equal to threshold is NOT low stock
  const alerts = {
    lowTotalBricks: totalBricks < LOW_STOCK_THRESHOLDS.TOTAL_BRICKS,
    lowBricks6Inch: bricks6Inch < LOW_STOCK_THRESHOLDS.BRICKS_6_INCH,
    lowBricks4Inch: bricks4Inch < LOW_STOCK_THRESHOLDS.BRICKS_4_INCH,
    lowCement: cementBags < LOW_STOCK_THRESHOLDS.CEMENT_BAGS,
  };

  return {
    bricks: {
      total: totalBricks,
      fourInch: bricks4Inch,
      sixInch: bricks6Inch,
      openingFourInch: opening.bricks4Inch,
      openingSixInch: opening.bricks6Inch,
      producedFourInch: produced4Inch,
      producedSixInch: produced6Inch,
      soldFourInch: sold4Inch,
      soldSixInch: sold6Inch,
    },
    cement: {
      bags: cementBags,
      openingBags: opening.cementBags,
      purchasedBags: cementPurchased,
      usedBags: cementUsed,
    },
    thresholds: LOW_STOCK_THRESHOLDS,
    alerts,
  };
}
