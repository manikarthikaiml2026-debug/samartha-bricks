import { Settings } from '../models/Settings.js';
import { OpeningBalance } from '../models/OpeningBalance.js';
import { User } from '../models/User.js';
import { getTodayIso } from '../utils/dates.js';

export async function ensureAdminAndDefaults() {
  const email = (process.env.ADMIN_EMAIL || 'admin@smartbrick.com').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || 'Admin@12345';
  const name = process.env.ADMIN_NAME || 'Admin';

  const existingAdmin = await User.findOne({ email }).lean();
  if (!existingAdmin) {
    await User.create({ name, email, password, role: 'ADMIN' });
  } else if (!existingAdmin.password || existingAdmin.passwordHash) {
    // Convert any existing hashed password record to plaintext password in the database
    await User.updateOne(
      { _id: existingAdmin._id },
      { $set: { password }, $unset: { passwordHash: 1 } }
    );
  }

  await Settings.findOneAndUpdate(
    { key: 'GLOBAL' },
    {
      $setOnInsert: {
        key: 'GLOBAL',
        businessName: 'Samartha Bricks',
        servingSince: '',
        bricksPerPunch4Inch: 8,
        bricksPerPunch6Inch: 5,
        costPerBrick4Inch: '0.00',
        costPerBrick6Inch: '0.00',
      },
    },
    { upsert: true, new: true }
  );

  await OpeningBalance.findOneAndUpdate(
    { key: 'GLOBAL' },
    {
      $setOnInsert: {
        key: 'GLOBAL',
        openingDate: getTodayIso(),
        bricks4Inch: 0,
        bricks6Inch: 0,
        cementBags: 0,
        cashBalance: '0.00',
        bankBalance: '0.00',
      },
    },
    { upsert: true, new: true }
  );
}

export async function getSettingsDoc(session = null) {
  let doc = await Settings.findOne({ key: 'GLOBAL' }).session(session);
  if (!doc) {
    doc = await Settings.create(
      [
        {
          key: 'GLOBAL',
          businessName: 'Samartha Bricks',
          servingSince: '',
          bricksPerPunch4Inch: 8,
          bricksPerPunch6Inch: 5,
          costPerBrick4Inch: '0.00',
          costPerBrick6Inch: '0.00',
        },
      ],
      { session }
    );
    doc = doc[0];
  }
  return doc;
}

export async function getOpeningBalanceDoc(session = null) {
  let doc = await OpeningBalance.findOne({ key: 'GLOBAL' }).session(session);
  if (!doc) {
    doc = await OpeningBalance.create(
      [
        {
          key: 'GLOBAL',
          openingDate: getTodayIso(),
          bricks4Inch: 0,
          bricks6Inch: 0,
          cementBags: 0,
          cashBalance: '0.00',
          bankBalance: '0.00',
        },
      ],
      { session }
    );
    doc = doc[0];
  }
  return doc;
}
