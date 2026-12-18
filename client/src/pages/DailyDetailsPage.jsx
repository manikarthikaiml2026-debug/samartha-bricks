import React, { useEffect, useState } from 'react';
import { api, formatINR, formatNum, getTodayLocalIso } from '../api/client';

export function DailyDetailsPage() {
  const [date, setDate] = useState(getTodayLocalIso());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        setLoading(true);
        const res = await api.get(`/reports/daily?date=${date}`);
        if (active) {
          setData(res);
          setError('');
        }
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [date]);

  return (
    <div className="stack">
      <div className="card">
        <div className="row-between">
          <div>
            <h3 className="card-title">Daily Business Summary (Read-Only)</h3>
            <div style={{ fontSize: 12.5, color: 'var(--text-light)' }}>
              Automatically fetched from Production, Sales, Expenses, and Payments for the selected date.
            </div>
          </div>
          <div className="field" style={{ minWidth: 180 }}>
            <label>Selected Date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
      </div>

      {error && <div className="alert-banner alert-error">{error}</div>}
      {loading && <div className="card">Loading daily details...</div>}

      {data && (
        <>
          {/* Daily Cash Summary */}
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Daily Cash Summary ({data.date})</h3>
              <span className="badge badge-slate">
                Daily net cash movement only (not cumulative cash-in-hand)
              </span>
            </div>
            <div className="grid grid-3">
              <div>
                <div className="stat-label">Total Cash Inflows</div>
                <div className="stat-value text-green">
                  {formatINR(data.dailyCashSummary.totalCashReceived)}
                </div>
                <div className="stat-sub">
                  Sales: {formatINR(data.dailyCashSummary.cashReceivedFromSales)} | Customer Pay:{' '}
                  {formatINR(data.dailyCashSummary.cashReceivedFromCustomerPayments)}
                </div>
              </div>
              <div>
                <div className="stat-label">Total Cash Outflows</div>
                <div className="stat-value text-red">
                  {formatINR(data.dailyCashSummary.totalCashOutflows)}
                </div>
                <div className="stat-sub">
                  Purchases: {formatINR(data.dailyCashSummary.cashPaidForPurchases)} | Supplier Pay:{' '}
                  {formatINR(data.dailyCashSummary.cashPaidToSuppliers)} | Expenses:{' '}
                  {formatINR(data.dailyCashSummary.cashPaidForExpenses)} | Labour Adv:{' '}
                  {formatINR(data.dailyCashSummary.cashPaidForLabourAdvances)}
                </div>
              </div>
              <div>
                <div className="stat-label">Today's Net Cash</div>
                <div
                  className={`stat-value ${
                    Number(data.dailyCashSummary.todaysNetCash) >= 0 ? 'text-green' : 'text-red'
                  }`}
                >
                  {formatINR(data.dailyCashSummary.todaysNetCash)}
                </div>
              </div>
            </div>
          </div>

          {/* Today's Production */}
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Production on {data.date}</h3>
              <div className="row">
                <span className="badge badge-blue">4-inch: {formatNum(data.production.fourInch)}</span>
                <span className="badge badge-blue">6-inch: {formatNum(data.production.sixInch)}</span>
                <span className="badge badge-slate">
                  Cement Used: {formatNum(data.production.cementBagsUsed)} bags
                </span>
                <span className="badge badge-slate">Labour: {formatNum(data.production.totalLabour)}</span>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Brick Type</th>
                    <th className="num">Bricks / Punch</th>
                    <th className="num">Punches</th>
                    <th className="num">Total Produced</th>
                    <th className="num">Cement Bags</th>
                    <th className="num">Total Labour</th>
                  </tr>
                </thead>
                <tbody>
                  {data.production.entries.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-muted">No production entries recorded for {data.date}.</td>
                    </tr>
                  ) : (
                    data.production.entries.map((p) => (
                      <tr key={p._id}>
                        <td>{p.brickType}</td>
                        <td className="num">{p.bricksPerPunch}</td>
                        <td className="num">{formatNum(p.punches)}</td>
                        <td className="num"><strong>{formatNum(p.totalBricks)}</strong></td>
                        <td className="num">{formatNum(p.cementBagsUsed)}</td>
                        <td className="num">{formatNum(p.totalLabour)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Today's Sales */}
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Sales on {data.date}</h3>
              <div className="row">
                <span className="badge badge-blue">6-inch: {formatNum(data.sales.sixInchSold)}</span>
                <span className="badge badge-blue">4-inch: {formatNum(data.sales.fourInchSold)}</span>
                <span className="badge badge-slate">Total Billed: {formatINR(data.sales.totalBill)}</span>
                <span className="badge badge-green">Received: {formatINR(data.sales.amountReceived)}</span>
                <span className="badge badge-amber">Credit: {formatINR(data.sales.creditCreated)}</span>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Sale ID</th>
                    <th>Customer</th>
                    <th>Mobile</th>
                    <th>Items (Type × Qty @ Rate = Amt)</th>
                    <th className="num">Transport</th>
                    <th className="num">Total Bill</th>
                    <th className="num">Received</th>
                    <th className="num">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sales.entries.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-muted">No sales recorded for {data.date}.</td>
                    </tr>
                  ) : (
                    data.sales.entries.map((s) => (
                      <tr key={s._id}>
                        <td><strong>#{s.invoiceNo}</strong></td>
                        <td>{s.customerId?.name || 'Customer'}</td>
                        <td>{s.customerId?.mobile || '-'}</td>
                        <td>
                          {s.items.map((it, i) => (
                            <div key={i}>
                              {it.brickType}: {formatNum(it.quantity)} × {formatINR(it.rate)} ={' '}
                              <strong>{formatINR(it.amount)}</strong>
                            </div>
                          ))}
                        </td>
                        <td className="num">{formatINR(s.transportAmount)}</td>
                        <td className="num"><strong>{formatINR(s.totalBill)}</strong></td>
                        <td className="num text-green">{formatINR(s.amountReceived)}</td>
                        <td className="num text-amber">{formatINR(s.saleBalance)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Today's Expenses (Strictly Separated) */}
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Expenses on {data.date}</h3>
              <div className="row">
                <span className="badge badge-blue">Business: {formatINR(data.expenses.businessTotal)}</span>
                <span className="badge badge-amber">Transport: {formatINR(data.expenses.transportTotal)}</span>
                <span className="badge badge-slate">Owner: {formatINR(data.expenses.ownerTotal)}</span>
                <span className="badge badge-red">Total: {formatINR(data.expenses.totalExpenses)}</span>
              </div>
            </div>
            <div className="grid grid-3">
              {[
                ['Business Expenses', data.expenses.business],
                ['Transport Expenses', data.expenses.transport],
                ['Owner Withdrawals', data.expenses.owner],
              ].map(([title, list]) => (
                <div key={title} style={{ background: 'var(--surface-alt)', padding: 12, borderRadius: 8 }}>
                  <strong style={{ fontSize: 13 }}>{title}</strong>
                  {list.length === 0 ? (
                    <div className="text-muted" style={{ fontSize: 12.5, marginTop: 6 }}>None</div>
                  ) : (
                    list.map((e) => (
                      <div key={e._id} className="row-between" style={{ fontSize: 12.5, marginTop: 6 }}>
                        <span>{e.description}</span>
                        <strong className="num">{formatINR(e.amount)}</strong>
                      </div>
                    ))
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
