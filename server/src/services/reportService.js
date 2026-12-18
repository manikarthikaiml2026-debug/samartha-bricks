import Decimal from 'decimal.js';
import { Production } from '../models/Production.js';
import { Sale } from '../models/Sale.js';
import { Purchase } from '../models/Purchase.js';
import { CustomerPayment } from '../models/CustomerPayment.js';
import { SupplierPayment } from '../models/SupplierPayment.js';
import { Expense } from '../models/Expense.js';
import { LabourTransaction } from '../models/LabourTransaction.js';
import { getStockSummary } from './stockService.js';
import { getCustomerOutstandingList } from './salesService.js';
import { getSupplierLedgerSummaryList } from './supplierService.js';
import { getLabourLedgerList } from './labourService.js';
import { addDaysIso, getTodayIso, normalizeDateIso, resolvePeriodRange } from '../utils/dates.js';
import { moneyStr, mulMoney, roundMoney, subMoney } from '../utils/decimal.js';

export async function getDailyDetails(dateInput) {
  const date = normalizeDateIso(dateInput, true);

  const [productions, sales, expenses, customerPayments, supplierPayments, purchases, labourTxs] =
    await Promise.all([
      Production.find({ isDeleted: false, productionDate: date }).sort({ createdAt: 1 }).lean(),
      Sale.find({ isDeleted: false, saleDate: date })
        .populate('customerId', 'name mobile village')
        .sort({ invoiceNo: 1 })
        .lean(),
      Expense.find({ isDeleted: false, expenseDate: date }).sort({ createdAt: 1 }).lean(),
      CustomerPayment.find({ isDeleted: false, paymentDate: date })
        .populate('customerId', 'name mobile')
        .sort({ createdAt: 1 })
        .lean(),
      SupplierPayment.find({ isDeleted: false, paymentDate: date })
        .populate('supplierId', 'name mobile')
        .sort({ createdAt: 1 })
        .lean(),
      Purchase.find({ isDeleted: false, purchaseDate: date })
        .populate('supplierId', 'name mobile')
        .sort({ createdAt: 1 })
        .lean(),
      LabourTransaction.find({ isDeleted: false, transactionDate: date })
        .populate('labourerId', 'name')
        .sort({ createdAt: 1 })
        .lean(),
    ]);

  // Production Summary
  let prod4Inch = 0;
  let prod6Inch = 0;
  let prodCement = 0;
  let prodLabour = 0;
  for (const p of productions) {
    if (p.brickType === '4-inch') prod4Inch += p.totalBricks;
    if (p.brickType === '6-inch') prod6Inch += p.totalBricks;
    prodCement += p.cementBagsUsed;
    prodLabour += p.totalLabour;
  }

  // Sales Summary
  let salesTotalBill = new Decimal(0);
  let salesAmountReceived = new Decimal(0);
  let salesCreditCreated = new Decimal(0);
  let salesFourInch = 0;
  let salesSixInch = 0;
  const formattedSales = sales.map((s) => {
    const bill = roundMoney(s.totalBill);
    const recv = roundMoney(s.amountReceived || 0);
    const bal = subMoney(bill, recv);
    salesTotalBill = salesTotalBill.plus(bill);
    salesAmountReceived = salesAmountReceived.plus(recv);
    if (bal.gt(0)) salesCreditCreated = salesCreditCreated.plus(bal);
    for (const item of s.items || []) {
      if (item.brickType === '4-inch') salesFourInch += item.quantity || 0;
      if (item.brickType === '6-inch') salesSixInch += item.quantity || 0;
    }
    return {
      ...s,
      saleBalance: moneyStr(bal),
    };
  });

  // Expenses Summary (strictly separated into Business, Transport, Owner)
  const businessExpenses = [];
  const transportExpenses = [];
  const ownerExpenses = [];
  let businessTotal = new Decimal(0);
  let transportTotal = new Decimal(0);
  let ownerTotal = new Decimal(0);

  for (const e of expenses) {
    const amt = roundMoney(e.amount);
    if (e.category === 'BUSINESS') {
      businessExpenses.push(e);
      businessTotal = businessTotal.plus(amt);
    } else if (e.category === 'TRANSPORT') {
      transportExpenses.push(e);
      transportTotal = transportTotal.plus(amt);
    } else if (e.category === 'OWNER') {
      ownerExpenses.push(e);
      ownerTotal = ownerTotal.plus(amt);
    }
  }
  const totalExpenses = businessTotal.plus(transportTotal).plus(ownerTotal);

  // Daily Cash Summary (all actual cash movements on `date`, without double-counting linked labour advances)
  let cashInFromSales = salesAmountReceived;
  let cashInFromCustomerPayments = new Decimal(0);
  for (const cp of customerPayments) {
    cashInFromCustomerPayments = cashInFromCustomerPayments.plus(cp.amount);
  }
  let cashInFromLabourPayments = new Decimal(0);
  let cashOutForLabourAdvances = new Decimal(0);
  for (const lt of labourTxs) {
    if (lt.type === 'PAYMENT') cashInFromLabourPayments = cashInFromLabourPayments.plus(lt.amount);
    if (lt.type === 'ADVANCE') cashOutForLabourAdvances = cashOutForLabourAdvances.plus(lt.amount);
  }
  let cashOutForPurchases = new Decimal(0);
  for (const pu of purchases) {
    cashOutForPurchases = cashOutForPurchases.plus(pu.amountPaid || 0);
  }
  let cashOutForSupplierPayments = new Decimal(0);
  for (const sp of supplierPayments) {
    cashOutForSupplierPayments = cashOutForSupplierPayments.plus(sp.amount);
  }
  let cashOutForUnlinkedExpenses = new Decimal(0);
  for (const ex of expenses) {
    if (!ex.linkedLabourTransactionId) {
      cashOutForUnlinkedExpenses = cashOutForUnlinkedExpenses.plus(ex.amount);
    }
  }

  const totalCashIn = cashInFromSales
    .plus(cashInFromCustomerPayments)
    .plus(cashInFromLabourPayments);
  const totalCashOut = cashOutForPurchases
    .plus(cashOutForSupplierPayments)
    .plus(cashOutForUnlinkedExpenses)
    .plus(cashOutForLabourAdvances);
  const todaysNetCash = totalCashIn.minus(totalCashOut);

  return {
    date,
    production: {
      entries: productions,
      fourInch: prod4Inch,
      sixInch: prod6Inch,
      totalBricks: prod4Inch + prod6Inch,
      cementBagsUsed: prodCement,
      totalLabour: prodLabour,
    },
    sales: {
      entries: formattedSales,
      totalBill: moneyStr(salesTotalBill),
      amountReceived: moneyStr(salesAmountReceived),
      creditCreated: moneyStr(salesCreditCreated),
      fourInchSold: salesFourInch,
      sixInchSold: salesSixInch,
      totalBricksSold: salesFourInch + salesSixInch,
    },
    expenses: {
      business: businessExpenses,
      transport: transportExpenses,
      owner: ownerExpenses,
      businessTotal: moneyStr(businessTotal),
      transportTotal: moneyStr(transportTotal),
      ownerTotal: moneyStr(ownerTotal),
      totalExpenses: moneyStr(totalExpenses),
    },
    paymentsAndPurchases: {
      customerPayments,
      supplierPayments,
      purchases,
      labourTransactions: labourTxs,
    },
    dailyCashSummary: {
      cashReceivedFromSales: moneyStr(cashInFromSales),
      cashReceivedFromCustomerPayments: moneyStr(cashInFromCustomerPayments),
      cashReceivedFromLabourSettlements: moneyStr(cashInFromLabourPayments),
      totalCashReceived: moneyStr(totalCashIn),
      cashPaidForPurchases: moneyStr(cashOutForPurchases),
      cashPaidToSuppliers: moneyStr(cashOutForSupplierPayments),
      cashPaidForExpenses: moneyStr(cashOutForUnlinkedExpenses),
      cashPaidForLabourAdvances: moneyStr(cashOutForLabourAdvances),
      totalCashOutflows: moneyStr(totalCashOut),
      todaysNetCash: moneyStr(todaysNetCash),
    },
  };
}

export async function getProfitAndLossReport(query = {}) {
  const { start, end } = resolvePeriodRange(query);

  const [sales, expenses, purchases, supplierPayments, customerPayments] = await Promise.all([
    Sale.find({ isDeleted: false, saleDate: { $gte: start, $lte: end } }).lean(),
    Expense.find({ isDeleted: false, expenseDate: { $gte: start, $lte: end } }).lean(),
    Purchase.find({ isDeleted: false, purchaseDate: { $gte: start, $lte: end } }).lean(),
    SupplierPayment.find({ isDeleted: false, paymentDate: { $gte: start, $lte: end } }).lean(),
    CustomerPayment.find({ isDeleted: false, paymentDate: { $gte: start, $lte: end } }).lean(),
  ]);

  // Locked v12 Rule #4: Main Business Sales Revenue includes brick sales revenue ONLY (excludes transport).
  let salesRevenue = new Decimal(0);
  let cogs = new Decimal(0);
  let transportRevenue = new Decimal(0);
  let total4InchSold = 0;
  let total6InchSold = 0;

  for (const s of sales) {
    salesRevenue = salesRevenue.plus(s.brickTotal);
    transportRevenue = transportRevenue.plus(s.transportAmount || 0);
    for (const item of s.items) {
      const lineCogs = mulMoney(item.quantity, item.unitCost || '0.00');
      cogs = cogs.plus(lineCogs);
      if (item.brickType === '4-inch') total4InchSold += item.quantity;
      if (item.brickType === '6-inch') total6InchSold += item.quantity;
    }
  }

  let businessOperatingExpenses = new Decimal(0);
  let transportExpenses = new Decimal(0);
  let ownerWithdrawals = new Decimal(0);

  for (const e of expenses) {
    if (e.category === 'BUSINESS') {
      businessOperatingExpenses = businessOperatingExpenses.plus(e.amount);
    } else if (e.category === 'TRANSPORT') {
      transportExpenses = transportExpenses.plus(e.amount);
    } else if (e.category === 'OWNER') {
      ownerWithdrawals = ownerWithdrawals.plus(e.amount);
    }
  }

  const grossProfit = salesRevenue.minus(cogs).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const netProfit = grossProfit
    .minus(businessOperatingExpenses)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const transportProfit = transportRevenue
    .minus(transportExpenses)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  let totalPurchased = new Decimal(0);
  for (const p of purchases) totalPurchased = totalPurchased.plus(p.totalAmount);

  let totalSupplierCashPaid = new Decimal(0);
  for (const p of purchases) totalSupplierCashPaid = totalSupplierCashPaid.plus(p.amountPaid || 0);
  for (const sp of supplierPayments) {
    totalSupplierCashPaid = totalSupplierCashPaid.plus(sp.amount);
  }

  let totalCustomerCashReceived = new Decimal(0);
  for (const s of sales) {
    totalCustomerCashReceived = totalCustomerCashReceived.plus(s.amountReceived || 0);
  }
  for (const cp of customerPayments) {
    totalCustomerCashReceived = totalCustomerCashReceived.plus(cp.amount);
  }

  return {
    period: query.period || 'monthly',
    startDate: start,
    endDate: end,
    businessPnL: {
      salesRevenue: moneyStr(salesRevenue),
      cogs: moneyStr(cogs),
      grossProfit: moneyStr(grossProfit),
      businessOperatingExpenses: moneyStr(businessOperatingExpenses),
      netProfit: moneyStr(netProfit),
    },
    transportPnL: {
      transportRevenue: moneyStr(transportRevenue),
      transportExpenses: moneyStr(transportExpenses),
      transportProfit: moneyStr(transportProfit),
    },
    nonPnLMetrics: {
      ownerWithdrawals: moneyStr(ownerWithdrawals),
      totalPurchasesInPeriod: moneyStr(totalPurchased),
      totalSupplierCashPaid: moneyStr(totalSupplierCashPaid),
      totalCustomerCashReceived: moneyStr(totalCustomerCashReceived),
      total4InchSold,
      total6InchSold,
      saleCount: sales.length,
    },
  };
}

export async function getTrends(range = '7d') {
  const today = getTodayIso();

  if (range === '12m') {
    const todayDate = new Date(`${today}T00:00:00Z`);
    const months = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth() - i, 1));
      const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      months.push(ym);
    }
    const startDate = `${months[0]}-01`;
    const [sales, productions] = await Promise.all([
      Sale.find({ isDeleted: false, saleDate: { $gte: startDate, $lte: today } }).lean(),
      Production.find({ isDeleted: false, productionDate: { $gte: startDate, $lte: today } }).lean(),
    ]);

    const map = new Map(
      months.map((ym) => [
        ym,
        { label: ym, salesValue: new Decimal(0), bricksSold: 0, bricksProduced: 0 },
      ])
    );

    for (const s of sales) {
      const ym = s.saleDate.slice(0, 7);
      const row = map.get(ym);
      if (row) {
        row.salesValue = row.salesValue.plus(s.totalBill);
        row.bricksSold += s.items.reduce((sum, it) => sum + it.quantity, 0);
      }
    }
    for (const p of productions) {
      const ym = p.productionDate.slice(0, 7);
      const row = map.get(ym);
      if (row) {
        row.bricksProduced += p.totalBricks;
      }
    }
    return [...map.values()].map((r) => ({ ...r, salesValue: Number(moneyStr(r.salesValue)) }));
  }

  const days = range === '30d' ? 30 : 7;
  const startDate = addDaysIso(today, -(days - 1));
  const labels = [];
  for (let i = 0; i < days; i++) {
    labels.push(addDaysIso(startDate, i));
  }

  const [sales, productions] = await Promise.all([
    Sale.find({ isDeleted: false, saleDate: { $gte: startDate, $lte: today } }).lean(),
    Production.find({ isDeleted: false, productionDate: { $gte: startDate, $lte: today } }).lean(),
  ]);

  const map = new Map(
    labels.map((dt) => [
      dt,
      { label: dt, salesValue: new Decimal(0), bricksSold: 0, bricksProduced: 0 },
    ])
  );

  for (const s of sales) {
    const row = map.get(s.saleDate);
    if (row) {
      row.salesValue = row.salesValue.plus(s.totalBill);
      row.bricksSold += s.items.reduce((sum, it) => sum + it.quantity, 0);
    }
  }
  for (const p of productions) {
    const row = map.get(p.productionDate);
    if (row) {
      row.bricksProduced += p.totalBricks;
    }
  }

  return [...map.values()].map((r) => ({ ...r, salesValue: Number(moneyStr(r.salesValue)) }));
}

export async function getDashboardData({
  perfPeriod = 'today',
  perfStartDate,
  perfEndDate,
  trendRange = '7d',
} = {}) {
  const today = getTodayIso();

  const [
    stock,
    daily,
    customerSummary,
    supplierSummary,
    labourSummary,
    performance,
    trends,
  ] = await Promise.all([
    getStockSummary(),
    getDailyDetails(today),
    getCustomerOutstandingList(false),
    getSupplierLedgerSummaryList(),
    getLabourLedgerList(),
    getProfitAndLossReport({
      period: perfPeriod,
      date: today,
      startDate: perfStartDate,
      endDate: perfEndDate,
    }),
    getTrends(trendRange),
  ]);

  // Actionable alerts derived strictly from defined rules
  const alerts = [];
  if (stock.alerts.lowTotalBricks) {
    alerts.push({
      id: 'low-total-bricks',
      severity: 'critical',
      title: 'Total Brick Stock Low',
      message: `Total brick stock is ${stock.bricks.total.toLocaleString()} (below ${stock.thresholds.TOTAL_BRICKS.toLocaleString()}).`,
      link: '/inventory',
    });
  }
  if (stock.alerts.lowBricks6Inch) {
    alerts.push({
      id: 'low-6inch',
      severity: 'critical',
      title: '6-Inch Brick Stock Low',
      message: `6-inch stock is ${stock.bricks.sixInch.toLocaleString()} (below ${stock.thresholds.BRICKS_6_INCH.toLocaleString()}).`,
      link: '/production',
    });
  }
  if (stock.alerts.lowBricks4Inch) {
    alerts.push({
      id: 'low-4inch',
      severity: 'critical',
      title: '4-Inch Brick Stock Low',
      message: `4-inch stock is ${stock.bricks.fourInch.toLocaleString()} (below ${stock.thresholds.BRICKS_4_INCH.toLocaleString()}).`,
      link: '/production',
    });
  }
  if (stock.alerts.lowCement) {
    alerts.push({
      id: 'low-cement',
      severity: 'critical',
      title: 'Cement Stock Low',
      message: `Cement stock is ${stock.cement.bags} bags (below ${stock.thresholds.CEMENT_BAGS} bags).`,
      link: '/procurement',
    });
  }
  if (new Decimal(customerSummary.totalCustomerOutstanding).gt(0)) {
    alerts.push({
      id: 'customer-outstanding',
      severity: 'warning',
      title: 'Customer Receivables Pending',
      message: `${customerSummary.customers.length} customer(s) have total outstanding of ₹${customerSummary.totalCustomerOutstanding}.`,
      link: '/customers',
    });
  }
  if (new Decimal(supplierSummary.totalSupplierOutstanding).gt(0)) {
    alerts.push({
      id: 'supplier-payable',
      severity: 'info',
      title: 'Supplier Payables Pending',
      message: `Total supplier payable is ₹${supplierSummary.totalSupplierOutstanding}.`,
      link: '/suppliers',
    });
  }

  return {
    today,
    stock,
    todaysProduction: {
      fourInch: daily.production.fourInch,
      sixInch: daily.production.sixInch,
      total: daily.production.totalBricks,
      cementBagsUsed: daily.production.cementBagsUsed,
      totalLabour: daily.production.totalLabour,
      entriesCount: daily.production.entries.length,
    },
    todaysSales: {
      totalSalesValue: daily.sales.totalBill,
      amountReceivedToday: daily.sales.amountReceived,
      creditCreatedToday: daily.sales.creditCreated,
      fourInchSold: daily.sales.fourInchSold,
      sixInchSold: daily.sales.sixInchSold,
      totalBricksSold: daily.sales.totalBricksSold,
      count: daily.sales.entries.length,
    },
    todaysInformation: {
      salesBillsCount: daily.sales.entries.length,
      productionEntriesCount: daily.production.entries.length,
      customerPaymentsCount: daily.paymentsAndPurchases.customerPayments.length,
      customerPaymentsTotal: daily.dailyCashSummary.cashReceivedFromCustomerPayments,
      supplierPaymentsCount: daily.paymentsAndPurchases.supplierPayments.length,
      supplierPaymentsTotal: daily.dailyCashSummary.cashPaidToSuppliers,
      purchasesCount: daily.paymentsAndPurchases.purchases.length,
      businessExpensesTotal: daily.expenses.businessTotal,
      transportExpensesTotal: daily.expenses.transportTotal,
      ownerExpensesTotal: daily.expenses.ownerTotal,
      totalExpensesToday: daily.expenses.totalExpenses,
    },
    customerOutstanding: {
      totalOutstanding: customerSummary.totalCustomerOutstanding,
      totalCredit: customerSummary.totalCustomerCredit,
      customersWithBalanceCount: customerSummary.customers.length,
      topCustomers: customerSummary.customers.slice(0, 5),
    },
    labourLedger: {
      totalOutstanding: labourSummary.totalLabourOutstanding,
      labourersWithOutstandingCount: labourSummary.labourersWithOutstandingCount,
    },
    supplierOutstanding: {
      totalOutstanding: supplierSummary.totalSupplierOutstanding,
      totalCredit: supplierSummary.totalSupplierCredit,
      suppliersWithPayableCount: supplierSummary.suppliers.filter(
        (s) => new Decimal(s.outstanding).gt(0)
      ).length,
    },
    businessPerformance: performance,
    trends,
    alerts,
  };
}
