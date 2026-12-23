import { Settings } from '../models/Settings.js';
import { OpeningBalance } from '../models/OpeningBalance.js';
import { User } from '../models/User.js';
import { getTodayIso } from '../utils/dates.js';

export async function ensureAdminAndDefaults() {
  const email = (process.env.ADMIN_EMAIL || 'samartha@gmail.com').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || 'Admin@1234';
  const name = process.env.ADMIN_NAME || 'Admin';

  // Remove legacy default admin@smartbrick.com account if replaced by configured admin
  if (email !== 'admin@smartbrick.com') {
    await User.collection.deleteMany({ email: 'admin@smartbrick.com' });
  }

  const existingAdmin = await User.collection.findOne({ email });
  if (!existingAdmin) {
    await User.create({ name, email, password, role: 'ADMIN' });
  } else if (!existingAdmin.password || existingAdmin.passwordHash !== undefined) {
    // Use native collection driver so Mongoose strict mode does not strip $unset for passwordHash
    await User.collection.updateOne(
      { _id: existingAdmin._id },
      {
        $set: { password: existingAdmin.password || password, updatedAt: new Date() },
        $unset: { passwordHash: '' },
      }
    );
  }

  // Ensure every user document has a plain `password` field before removing any `passwordHash`
  await User.collection.updateMany(
    { $or: [{ password: { $exists: false } }, { password: null }, { password: '' }] },
    { $set: { password, updatedAt: new Date() } }
  );

  // Remove legacy passwordHash only when a non-empty plain password exists
  await User.collection.updateMany(
    { passwordHash: { $exists: true }, password: { $exists: true, $ne: '' } },
    { $unset: { passwordHash: '' } }
  );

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
