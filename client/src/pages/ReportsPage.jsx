import React, { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { api, formatINR, formatNum, getTodayLocalIso } from '../api/client';

export function ReportsPage() {
  const [period, setPeriod] = useState('monthly');
  const [date, setDate] = useState(getTodayLocalIso());
  const [startDate, setStartDate] = useState(getTodayLocalIso());
  const [endDate, setEndDate] = useState(getTodayLocalIso());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams({ period, date });
    if (period === 'custom') {
      params.set('startDate', startDate);
      params.set('endDate', endDate);
    }
    api
      .get(`/reports/pnl?${params.toString()}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [period, date, startDate, endDate]);

  return (
    <div className="stack">
      <div className="card">
        <div className="card-header">
          <h3 className="card-title"><BarChart3 size={16} /> Business &amp; Transport P&amp;L Reports</h3>
          <div className="tabs">
            {[
              ['weekly', 'Weekly (Mon-Sun)'],
              ['monthly', 'Monthly'],
              ['yearly', 'Yearly'],
              ['custom', 'Custom Range'],
            ].map(([p, l]) => (
              <button
                key={p}
                className={`tab-btn ${period === p ? 'active' : ''}`}
                onClick={() => setPeriod(p)}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="row">
          {period !== 'custom' ? (
            <div className="field" style={{ maxWidth: 220 }}>
              <label>Reference Date (Selects Week / Month / Year)</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          ) : (
            <>
              <div className="field" style={{ maxWidth: 200 }}>
                <label>Start Date</label>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="field" style={{ maxWidth: 200 }}>
                <label>End Date</label>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </div>
            </>
          )}
          {data && (
            <span className="badge badge-slate" style={{ alignSelf: 'flex-end', marginBottom: 6 }}>
              Reporting Window: {data.startDate} to {data.endDate}
            </span>
          )}
        </div>
      </div>

      {error && <div className="alert-banner alert-error">{error}</div>}

      {data && (
        <>
          <div className="grid grid-2">
            {/* Business P&L */}
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Business Profit &amp; Loss</h3>
                <span className="badge badge-blue">Excludes Transport &amp; Owner Withdrawals</span>
              </div>
              <div className="table-wrap">
                <table>
                  <tbody>
                    <tr>
                      <td>Sales Revenue (Bricks Only)</td>
                      <td className="num"><strong>{formatINR(data.businessPnL.salesRevenue)}</strong></td>
                    </tr>
                    <tr>
                      <td>Less: COGS (Standard Cost of Bricks Sold)</td>
                      <td className="num text-red">-{formatINR(data.businessPnL.cogs)}</td>
                    </tr>
                    <tr className="total-row">
                      <td>Gross Profit (Sales Revenue - COGS)</td>
                      <td className="num">{formatINR(data.businessPnL.grossProfit)}</td>
                    </tr>
                    <tr>
                      <td>Less: Business Operating Expenses (incl. Labour Advances)</td>
                      <td className="num text-red">
                        -{formatINR(data.businessPnL.businessOperatingExpenses)}
                      </td>
                    </tr>
                    <tr className="total-row">
                      <td>Net Profit</td>
                      <td
                        className={`num ${
                          Number(data.businessPnL.netProfit) >= 0 ? 'text-green' : 'text-red'
                        }`}
                      >
                        {formatINR(data.businessPnL.netProfit)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Transport P&L */}
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Transport Profit &amp; Loss</h3>
                <span className="badge badge-amber">Separate from Business P&amp;L</span>
              </div>
              <div className="table-wrap">
                <table>
                  <tbody>
                    <tr>
                      <td>Transport Revenue (Charged on Sales)</td>
                      <td className="num"><strong>{formatINR(data.transportPnL.transportRevenue)}</strong></td>
                    </tr>
                    <tr>
                      <td>Less: Transport Expenses</td>
                      <td className="num text-red">-{formatINR(data.transportPnL.transportExpenses)}</td>
                    </tr>
                    <tr className="total-row">
                      <td>Transport Profit</td>
                      <td
                        className={`num ${
                          Number(data.transportPnL.transportProfit) >= 0 ? 'text-green' : 'text-red'
                        }`}
                      >
                        {formatINR(data.transportPnL.transportProfit)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="alert-banner alert-warning" style={{ marginTop: 14 }}>
                Note: COGS uses the configurable cost per brick configured in Settings and snapshotted on each sale item.
              </div>
            </div>
          </div>

          {/* Non-P&L Cash / Balance Sheet Activity */}
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Non-P&amp;L Period Activity (Separated per Accounting Rules)</h3>
            </div>
            <div className="grid grid-4">
              <div>
                <div className="stat-label">Owner Withdrawals</div>
                <div className="stat-value" style={{ fontSize: 19 }}>
                  {formatINR(data.nonPnLMetrics.ownerWithdrawals)}
                </div>
                <div className="stat-sub">Personal; excluded from P&amp;L</div>
              </div>
              <div>
                <div className="stat-label">Material Purchases</div>
                <div className="stat-value" style={{ fontSize: 19 }}>
                  {formatINR(data.nonPnLMetrics.totalPurchasesInPeriod)}
                </div>
                <div className="stat-sub">Recorded in Procurement</div>
              </div>
              <div>
                <div className="stat-label">Supplier Cash Paid</div>
                <div className="stat-value" style={{ fontSize: 19 }}>
                  {formatINR(data.nonPnLMetrics.totalSupplierCashPaid)}
                </div>
                <div className="stat-sub">Reduces Payable &amp; Cash/Bank</div>
              </div>
              <div>
                <div className="stat-label">Bricks Sold in Period</div>
                <div className="stat-value" style={{ fontSize: 19 }}>
                  {formatNum(data.nonPnLMetrics.total6InchSold + data.nonPnLMetrics.total4InchSold)}
                </div>
                <div className="stat-sub">
                  6": {formatNum(data.nonPnLMetrics.total6InchSold)} | 4":{' '}
                  {formatNum(data.nonPnLMetrics.total4InchSold)}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
