import mongoose from 'mongoose';

let cachedSupportsTx = null;

export async function connectDB(uri) {
  if (!uri) {
    throw new Error('MONGODB_URI is not defined');
  }
  if (mongoose.connection.readyState === 1) {
    if (cachedSupportsTx === null) {
      cachedSupportsTx = await detectTransactionSupport();
    }
    return mongoose.connection;
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  cachedSupportsTx = await detectTransactionSupport();
  await ensurePartialCustomerMobileIndex();
  return mongoose.connection;
}

async function ensurePartialCustomerMobileIndex() {
  try {
    const coll = mongoose.connection.db.collection('customers');
    const indexes = await coll.indexes();
    const oldMobileIdx = indexes.find(
      (idx) => idx.name === 'mobile_1' && !idx.partialFilterExpression
    );
    if (oldMobileIdx) {
      await coll.dropIndex('mobile_1');
    }
    await coll.createIndex(
      { mobile: 1 },
      {
        name: 'mobile_1',
        unique: true,
        partialFilterExpression: { mobile: { $type: 'string', $gt: '' } },
      }
    );
  } catch {
    // Ignore when collection does not exist yet or during restricted operations
  }
}

async function detectTransactionSupport() {
  try {
    const admin = mongoose.connection.db.admin();
    const info = await admin.command({ hello: 1 });
    return Boolean(info.setName || info.msg === 'isdbgrid');
  } catch {
    return false;
  }
}

export function supportsTransactions() {
  return Boolean(cachedSupportsTx);
}

/**
 * Executes `work(session)` inside a MongoDB ACID transaction when supported
 * (Atlas / replica set / MongoMemoryReplSet), or runs with `session = null`
 * on standalone local dev instances while keeping logic consistent.
 */
export async function withDbTransaction(work) {
  if (!cachedSupportsTx) {
    return work(null);
  }
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
