import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';

import { connectDB } from '../src/config/db.js';
import { ensureAdminAndDefaults } from '../src/services/settingsService.js';
import { User } from '../src/models/User.js';
import { getTodayIso } from '../src/utils/dates.js';
import { createApp } from '../src/app.js';

const TODAY = getTodayIso();

let replSet;
let app;
let token;

function keyHex() {
  return crypto.randomBytes(32).toString('hex');
}

test.before(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: { arch: 'x64', version: '7.0.14' },
  });
  const uri = replSet.getUri();
  process.env.JWT_SECRET = 'test-secret-smartbrick';
  await connectDB(uri);
  await ensureAdminAndDefaults();
  app = createApp();
});

test.after(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

test('1. Admin login, settings, and opening balances', async () => {
  // Verify legacy default admin@smartbrick.com is removed and passwordHash is cleaned up
  await User.collection.insertOne({
    name: 'Old Default',
    email: 'admin@smartbrick.com',
    password: 'Admin@12345',
    role: 'ADMIN',
  });
  await User.collection.updateOne(
    { email: 'samartha@gmail.com' },
    { $set: { passwordHash: '$2a$10$legacyhashvalue' } }
  );
  await User.collection.insertOne({
    name: 'Secondary',
    email: 'secondary@smartbrick.com',
    passwordHash: '$2a$10$legacyhashvalue',
    role: 'ADMIN',
  });
  await ensureAdminAndDefaults();
  const oldDefault = await User.collection.findOne({ email: 'admin@smartbrick.com' });
  assert.equal(oldDefault, null);

  const rawAfter = await User.collection.findOne({ email: 'samartha@gmail.com' });
  assert.equal('passwordHash' in rawAfter, false);
  assert.equal(rawAfter.password, 'Admin@1234');

  const rawSecond = await User.collection.findOne({ email: 'secondary@smartbrick.com' });
  assert.equal('passwordHash' in rawSecond, false);
  assert.equal(rawSecond.password, 'Admin@1234');
  await User.collection.deleteOne({ email: 'secondary@smartbrick.com' });

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'samartha@gmail.com', password: 'Admin@1234' });
  assert.equal(loginRes.status, 200);
  assert.ok(loginRes.body.token);
  token = loginRes.body.token;

  const adminDoc = await User.findOne({ email: 'samartha@gmail.com' }).lean();
  assert.equal(adminDoc.password, 'Admin@1234');
  assert.equal(adminDoc.passwordHash, undefined);

  const setRes = await request(app)
    .put('/api/settings')
    .set('Authorization', `Bearer ${token}`)
    .send({
      bricksPerPunch4Inch: 8,
      bricksPerPunch6Inch: 5,
      costPerBrick4Inch: '5.00',
      costPerBrick6Inch: '20.00',
    });
  assert.equal(setRes.status, 200);
  assert.equal(setRes.body.settings.bricksPerPunch6Inch, 5);
  assert.equal(setRes.body.settings.costPerBrick6Inch, '20.00');

  const openRes = await request(app)
    .put('/api/settings/opening-balances')
    .set('Authorization', `Bearer ${token}`)
    .send({
      openingDate: '2026-12-01',
      bricks4Inch: 1000,
      bricks6Inch: 6000,
      cementBags: 50,
      cashBalance: '0.00',
      bankBalance: '0.00',
    });
  assert.equal(openRes.status, 200);
  assert.equal(openRes.body.openingBalances.cementBags, 50);
});

test('2. Procurement, idempotency (v14/v15), cement stock & supplier ledger', async () => {
  const reqKey = keyHex();
  const payload = {
    purchaseDate: TODAY,
    supplierMode: 'new',
    newSupplier: {
      name: 'Jayshree Crusher',
      mobile: '9876543210',
      addressVillage: 'Narsapur',
    },
    lines: [
      { material: 'Cement', quantity: '70', rate: '350' },
      { material: '6mm', quantity: '27.5', rate: '550' },
    ],
    amountPaid: '10000',
    paymentAccount: 'Cash',
    createRequestKey: reqKey,
  };

  const res1 = await request(app)
    .post('/api/purchases')
    .set('Authorization', `Bearer ${token}`)
    .send(payload);
  assert.equal(res1.status, 201);
  assert.equal(res1.body.idempotentReplay, false);
  assert.equal(res1.body.purchase.totalAmount, '39625.00');

  // Same key + same payload (even 27.500000 formatting equivalent) -> idempotent replay
  const resReplay = await request(app)
    .post('/api/purchases')
    .set('Authorization', `Bearer ${token}`)
    .send({
      ...payload,
      lines: [
        { material: 'Cement', quantity: '70', rate: '350.00' },
        { material: '6mm', quantity: '27.500000', rate: '550.00' },
      ],
    });
  assert.equal(resReplay.status, 200);
  assert.equal(resReplay.body.idempotentReplay, true);
  assert.equal(resReplay.body.purchase._id, res1.body.purchase._id);

  // Same key + different payload -> 409 conflict
  const resConflict = await request(app)
    .post('/api/purchases')
    .set('Authorization', `Bearer ${token}`)
    .send({ ...payload, amountPaid: '5000' });
  assert.equal(resConflict.status, 409);

  // Stock: 50 opening + 70 purchased = 120 bags (strictly < 120 triggers alert, so 120 is NOT alert)
  const stockRes = await request(app)
    .get('/api/reports/stock')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(stockRes.status, 200);
  assert.equal(stockRes.body.cement.bags, 120);
  assert.equal(stockRes.body.alerts.lowCement, false);

  // Supplier outstanding = 39625 - 10000 = 29625.00
  const suppRes = await request(app)
    .get('/api/suppliers')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(suppRes.body.totalSupplierOutstanding, '29625.00');
  const supplierId = suppRes.body.suppliers[0]._id;

  // Standalone supplier payment of 29625 -> outstanding 0.00
  const spRes = await request(app)
    .post('/api/suppliers/payments')
    .set('Authorization', `Bearer ${token}`)
    .send({
      supplierId,
      paymentDate: TODAY,
      amount: '29625',
      account: 'Bank',
      createRequestKey: keyHex(),
    });
  assert.equal(spRes.status, 201);

  const suppAfter = await request(app)
    .get(`/api/suppliers/${supplierId}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(suppAfter.body.outstanding, '0.00');
  assert.equal(suppAfter.body.creditAdvance, '0.00');
});

test('3. Production calculation, cement shortage block, historical bricksPerPunch preservation', async () => {
  // Insufficient cement (> 120 bags) must block
  const blockRes = await request(app)
    .post('/api/production')
    .set('Authorization', `Bearer ${token}`)
    .send({
      productionDate: TODAY,
      brickType: '6-inch',
      punches: 100,
      cementBagsUsed: 121,
      totalLabour: 5,
    });
  assert.equal(blockRes.status, 400);

  // Valid 6-inch production: 300 punches * 5 = 1500 bricks, 35 cement bags
  const p1 = await request(app)
    .post('/api/production')
    .set('Authorization', `Bearer ${token}`)
    .send({
      productionDate: TODAY,
      brickType: '6-inch',
      punches: 300,
      cementBagsUsed: 35,
      totalLabour: 9,
    });
  assert.equal(p1.status, 201);
  assert.equal(p1.body.production.totalBricks, 1500);
  assert.equal(p1.body.production.bricksPerPunch, 5);

  // Second production entry on SAME date (4-inch: 60 * 8 = 480 bricks, 10 cement bags)
  const p2 = await request(app)
    .post('/api/production')
    .set('Authorization', `Bearer ${token}`)
    .send({
      productionDate: TODAY,
      brickType: '4-inch',
      punches: 60,
      cementBagsUsed: 10,
      totalLabour: 6,
    });
  assert.equal(p2.status, 201);
  assert.equal(p2.body.production.totalBricks, 480);

  // Change setting to 6 bricks/punch; historical p1 must remain 5 bricks/punch (1500)
  await request(app)
    .put('/api/settings')
    .set('Authorization', `Bearer ${token}`)
    .send({ bricksPerPunch6Inch: 6 });

  const prodList = await request(app)
    .get('/api/production?period=all')
    .set('Authorization', `Bearer ${token}`);
  const oldP1 = prodList.body.entries.find((e) => e._id === p1.body.production._id);
  assert.equal(oldP1.bricksPerPunch, 5);
  assert.equal(oldP1.totalBricks, 1500);

  // Restore setting back to 5
  await request(app)
    .put('/api/settings')
    .set('Authorization', `Bearer ${token}`)
    .send({ bricksPerPunch6Inch: 5 });

  // Stock check: 6-inch = 6000 + 1500 = 7500; 4-inch = 1000 + 480 = 1480; cement = 120 - 45 = 75 (< 120 alert)
  const stockRes = await request(app)
    .get('/api/reports/stock')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(stockRes.body.bricks.sixInch, 7500);
  assert.equal(stockRes.body.bricks.fourInch, 1480);
  assert.equal(stockRes.body.cement.bags, 75);
  assert.equal(stockRes.body.alerts.lowCement, true);
});

test('4. Sales, integer invoiceNo, idempotency, FIFO customer ledger, edit/delete', async () => {
  const saleKey = keyHex();
  const salePayload = {
    saleDate: TODAY,
    customerMode: 'new',
    newCustomer: { name: 'Ramesh', mobile: '9123456789', village: 'Kothapalli' },
    items: [
      { brickType: '6-inch', quantity: 250, rate: '34' },
      { brickType: '4-inch', quantity: 100, rate: '10' },
    ],
    transportAmount: '1500',
    amountReceived: '5000',
    paymentAccount: 'Cash',
    createRequestKey: saleKey,
  };

  const s1 = await request(app)
    .post('/api/sales')
    .set('Authorization', `Bearer ${token}`)
    .send(salePayload);
  assert.equal(s1.status, 201);
  assert.equal(s1.body.sale.invoiceNo, 1);
  assert.equal(s1.body.sale.brickTotal, '9500.00');
  assert.equal(s1.body.sale.totalBill, '11000.00');
  const customerId = s1.body.sale.customerId;

  // Replay exact sale -> idempotent
  const s1Replay = await request(app)
    .post('/api/sales')
    .set('Authorization', `Bearer ${token}`)
    .send(salePayload);
  assert.equal(s1Replay.status, 200);
  assert.equal(s1Replay.body.idempotentReplay, true);
  assert.equal(s1Replay.body.sale.invoiceNo, 1);

  // Create Sale #2 (Credit sale = 8500.00)
  const s2 = await request(app)
    .post('/api/sales')
    .set('Authorization', `Bearer ${token}`)
    .send({
      saleDate: TODAY,
      customerMode: 'existing',
      customerId,
      items: [{ brickType: '6-inch', quantity: 250, rate: '34' }],
      transportAmount: '0',
      amountReceived: '0',
      createRequestKey: keyHex(),
    });
  assert.equal(s2.status, 201);
  assert.equal(s2.body.sale.invoiceNo, 2);

  // Standalone customer payment 8000 (Bank) -> FIFO clears Sale #1 (6000) and 2000 of Sale #2 (leaving 6500)
  const cpRes = await request(app)
    .post('/api/customers/payments')
    .set('Authorization', `Bearer ${token}`)
    .send({
      customerId,
      paymentDate: TODAY,
      amount: '8000',
      account: 'Bank',
    });
  assert.equal(cpRes.status, 201);

  const custDetail = await request(app)
    .get(`/api/customers/${customerId}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(custDetail.body.totalOutstanding, '6500.00');
  assert.equal(custDetail.body.unpaidBuckets.length, 1);
  assert.equal(custDetail.body.unpaidBuckets[0].invoiceNo, 2);
  assert.equal(custDetail.body.unpaidBuckets[0].remainingDue, '6500.00');

  // Sale with insufficient stock must be blocked
  const overStockSale = await request(app)
    .post('/api/sales')
    .set('Authorization', `Bearer ${token}`)
    .send({
      saleDate: TODAY,
      customerMode: 'existing',
      customerId,
      items: [{ brickType: '6-inch', quantity: 50000, rate: '34' }],
      transportAmount: '0',
      amountReceived: '0',
      createRequestKey: keyHex(),
    });
  assert.equal(overStockSale.status, 400);

  // Delete Sale #2 -> stock restored (+250 6-inch) and standalone payment excess becomes Customer Credit/Advance (2000.00)
  const delS2 = await request(app)
    .delete(`/api/sales/${s2.body.sale._id}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(delS2.status, 200);

  const custAfterDel = await request(app)
    .get(`/api/customers/${customerId}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(custAfterDel.body.totalOutstanding, '0.00');
  assert.equal(custAfterDel.body.creditAdvance, '2000.00');
});

test('5. Labour linked expense, Expense separation, Cash Book, P&L, and Dashboard integrity', async () => {
  const labRes = await request(app)
    .post('/api/labour')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Suresh' });
  assert.equal(labRes.status, 201);
  const labourerId = labRes.body.labourer._id;

  // Labour advance 2000 (Cash) -> auto-creates Business Expense 2000
  const advRes = await request(app)
    .post('/api/labour/transactions')
    .set('Authorization', `Bearer ${token}`)
    .send({
      labourerId,
      type: 'ADVANCE',
      transactionDate: TODAY,
      amount: '2000',
      account: 'Cash',
    });
  assert.equal(advRes.status, 201);
  assert.ok(advRes.body.transaction.linkedExpenseId);

  // Labour settlement payment 500 (Cash) -> reduces outstanding to 1500, no duplicate expense
  const payRes = await request(app)
    .post('/api/labour/transactions')
    .set('Authorization', `Bearer ${token}`)
    .send({
      labourerId,
      type: 'PAYMENT',
      transactionDate: TODAY,
      amount: '500',
      account: 'Cash',
    });
  assert.equal(payRes.status, 201);

  const labDetail = await request(app)
    .get(`/api/labour/${labourerId}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(labDetail.body.outstanding, '1500.00');

  // Add Transport expense 600 (Cash) and Owner withdrawal 3000 (Bank)
  await request(app)
    .post('/api/expenses')
    .set('Authorization', `Bearer ${token}`)
    .send({
      expenseDate: TODAY,
      category: 'TRANSPORT',
      amount: '600',
      account: 'Cash',
      description: 'Diesel',
    });
  await request(app)
    .post('/api/expenses')
    .set('Authorization', `Bearer ${token}`)
    .send({
      expenseDate: TODAY,
      category: 'OWNER',
      amount: '3000',
      account: 'Bank',
      description: 'Personal Hospital',
    });

  // Business P&L check:
  // Sale #1 BrickTotal = 9500.00 (Transport 1500 excluded from Sales Revenue!)
  // COGS = 250 * 20.00 + 100 * 5.00 = 5000 + 500 = 5500.00
  // Gross Profit = 9500 - 5500 = 4000.00
  // Business Operating Expenses = 2000.00 (Labour Advance ONLY; Transport 600, Owner 3000, Purchase 39625 excluded!)
  // Net Profit = 4000 - 2000 = 2000.00
  // Transport Profit = 1500 - 600 = 900.00
  const pnlRes = await request(app)
    .get(`/api/reports/pnl?period=daily&date=${TODAY}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(pnlRes.status, 200);
  assert.equal(pnlRes.body.businessPnL.salesRevenue, '9500.00');
  assert.equal(pnlRes.body.businessPnL.cogs, '5500.00');
  assert.equal(pnlRes.body.businessPnL.grossProfit, '4000.00');
  assert.equal(pnlRes.body.businessPnL.businessOperatingExpenses, '2000.00');
  assert.equal(pnlRes.body.businessPnL.netProfit, '2000.00');
  assert.equal(pnlRes.body.transportPnL.transportRevenue, '1500.00');
  assert.equal(pnlRes.body.transportPnL.transportExpenses, '600.00');
  assert.equal(pnlRes.body.transportPnL.transportProfit, '900.00');

  // Cash Book check (no double counting of linked labour advance):
  // Cash IN: Sale #1 5000 + Labour payment 500 = 5500
  // Cash OUT: Purchase paid 10000 + Labour advance 2000 + Transport expense 600 = 12600 -> Cash = -7100.00
  // Bank IN: Customer payment 8000 = 8000
  // Bank OUT: Supplier payment 29625 + Owner withdrawal 3000 = 32625 -> Bank = -24625.00
  const cbRes = await request(app)
    .get('/api/reports/cashbook?period=all')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(cbRes.status, 200);
  assert.equal(cbRes.body.current.cash, '-7100.00');
  assert.equal(cbRes.body.current.bank, '-24625.00');

  // Dashboard check: Cash Book intentionally excluded from Dashboard
  const dashRes = await request(app)
    .get('/api/reports/dashboard')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(dashRes.status, 200);
  assert.equal(dashRes.body.cashBook, undefined);
  assert.equal(dashRes.body.todaysSales.sixInchSold, 250);
  assert.equal(dashRes.body.todaysSales.fourInchSold, 100);
  assert.equal(dashRes.body.todaysInformation.totalExpensesToday, '5600.00');
  assert.ok(dashRes.body.stock);
  assert.ok(dashRes.body.businessPerformance);
  assert.ok(Array.isArray(dashRes.body.trends));
  assert.ok(Array.isArray(dashRes.body.alerts));
});

test('6. Manual post-calculation overrides on Production totalBricks and Sales brickTotal/totalBill', async () => {
  // Production with custom totalBricks override (100 * 5 = 500 auto, overridden to 495)
  const prodRes = await request(app)
    .post('/api/production')
    .set('Authorization', `Bearer ${token}`)
    .send({
      productionDate: TODAY,
      brickType: '6-inch',
      punches: 100,
      bricksPerPunch: 5,
      totalBricks: 495,
      cementBagsUsed: 1,
      totalLabour: 2,
    });
  assert.equal(prodRes.status, 201);
  assert.equal(prodRes.body.production.bricksPerPunch, 5);
  assert.equal(prodRes.body.production.totalBricks, 495);

  const delProd = await request(app)
    .delete(`/api/production/${prodRes.body.production._id}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(delProd.status, 200);

  // Sales with custom totalBill override (250 * 34 = 8500 auto -> edited to 8400)
  const custRes = await request(app)
    .get('/api/customers')
    .set('Authorization', `Bearer ${token}`);
  const ramesh = custRes.body.customers.find((c) => c.mobile === '9123456789');
  assert.ok(ramesh);

  const saleKey = keyHex();
  const sCustom = await request(app)
    .post('/api/sales')
    .set('Authorization', `Bearer ${token}`)
    .send({
      saleDate: TODAY,
      customerMode: 'existing',
      customerId: ramesh._id,
      items: [{ brickType: '6-inch', quantity: 250, rate: '34' }],
      transportAmount: '0',
      totalBill: '8400',
      amountReceived: '8400',
      paymentAccount: 'Cash',
      createRequestKey: saleKey,
    });
  assert.equal(sCustom.status, 201);
  assert.equal(sCustom.body.sale.brickTotal, '8400.00');
  assert.equal(sCustom.body.sale.totalBill, '8400.00');

  // Update sale with brickTotal override (8300 + 200 transport = 8500)
  const sUpd = await request(app)
    .put(`/api/sales/${sCustom.body.sale._id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({
      saleDate: TODAY,
      customerId: ramesh._id,
      items: [{ brickType: '6-inch', quantity: 250, rate: '34' }],
      brickTotal: '8300',
      transportAmount: '200',
      amountReceived: '8500',
      paymentAccount: 'Cash',
    });
  assert.equal(sUpd.status, 200);
  assert.equal(sUpd.body.sale.brickTotal, '8300.00');
  assert.equal(sUpd.body.sale.totalBill, '8500.00');

  const delSale = await request(app)
    .delete(`/api/sales/${sCustom.body.sale._id}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(delSale.status, 200);
});

test('7. Optional mobile numbers allowed for multiple customers and suppliers', async () => {
  // Two customers with blank mobile numbers must both succeed (partial unique index)
  const c1 = await request(app)
    .post('/api/customers')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Customer No Phone 1', mobile: '', village: 'Rampur', openingBalance: '500' });
  assert.equal(c1.status, 201);
  assert.equal(c1.body.customer.mobile, '');

  const c2 = await request(app)
    .post('/api/customers')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Customer No Phone 2', village: 'Rampur', openingBalance: '250' });
  assert.equal(c2.status, 201);
  assert.equal(c2.body.customer.mobile, '');

  // Invalid non-empty mobile still rejected
  const badCust = await request(app)
    .post('/api/customers')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Bad Phone', mobile: '12345', village: 'Rampur' });
  assert.equal(badCust.status, 400);

  // Two different suppliers with blank mobile numbers must both succeed
  const sup1 = await request(app)
    .post('/api/suppliers')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Supplier No Phone 1', addressVillage: 'Nalgonda', openingBalance: '1000' });
  assert.equal(sup1.status, 201);
  assert.equal(sup1.body.supplier.mobile, '');

  const sup2 = await request(app)
    .post('/api/suppliers')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Supplier No Phone 2', mobile: '', addressVillage: 'Nalgonda', openingBalance: '500' });
  assert.equal(sup2.status, 201);
  assert.equal(sup2.body.supplier.mobile, '');
});
