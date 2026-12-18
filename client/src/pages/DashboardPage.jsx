import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Factory,
  Hammer,
  PackagePlus,
  Plus,
  Receipt,
  ShoppingCart,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react';
import { api, formatINR, formatNum } from '../api/client';
import { useAuth } from '../context/authStore';
import { TrendChart } from '../components/TrendChart';

export function DashboardPage() {
  const { branding } = useAuth();
  const [data, setData] = useState(null);
  const [perfPeriod, setPerfPeriod] = useState('today');
  const [trendRange, setTrendRange] = useState('7d');
  const [trendMetric, setTrendMetric] = useState('salesValue');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        setLoading(true);
        const res = await api.get(
          `/reports/dashboard?perfPeriod=${perfPeriod}&trendRange=${trendRange}`
        );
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
  }, [perfPeriod, trendRange]);

  if (loading && !data) {
    return (
      <div className="stack">
        <div className="card skeleton-card" style={{ height: 74 }} />
        <div className="grid grid-4 dashboard-kpi-grid">
          <div className="card skeleton-card" style={{ height: 118 }} />
          <div className="card skeleton-card" style={{ height: 118 }} />
          <div className="card skeleton-card" style={{ height: 118 }} />
          <div className="card skeleton-card" style={{ height: 118 }} />
        </div>
        <div className="grid grid-2">
          <div className="card skeleton-card" style={{ height: 220 }} />
          <div className="card skeleton-card" style={{ height: 220 }} />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return <div className="alert-banner alert-error">{error}</div>;
  }

  const { stock, todaysProduction, todaysSales, todaysInformation } = data;
  const perf = data.businessPerformance;

  return (
    <div className="stack">
      {/* Executive Header Banner */}
      <div className="hero-banner anim-fade-up">
        <div className="row" style={{ gap: 12 }}>
          <img src="/logo.png" alt={branding.businessName} className="brand-logo-img brand-logo-md" />
          <div>
            <div className="hero-title">{branding.businessName}</div>
            <div className="hero-sub">
              {branding.servingSince ? `Serving Since ${branding.servingSince}` : 'Serving Quality Cement Bricks'} • Live Business Overview ({data.today})
            </div>
          </div>
        </div>
        <Link to="/daily" className="btn btn-sm hero-btn">
          Today's Details <ArrowRight size={14} />
        </Link>
      </div>

      {/* Quick Actions (Section M) */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: 10 }}>
          <span className="card-title">Quick Actions</span>
        </div>
        <div className="quick-actions-grid">
          <Link to="/sales?new=1" className="btn btn-primary btn-sm">
            <Plus size={14} /> New Sale
          </Link>
          <Link to="/production?new=1" className="btn btn-dark btn-sm">
            <Factory size={14} /> Production
          </Link>
          <Link to="/procurement?new=1" className="btn btn-outline btn-sm">
            <PackagePlus size={14} /> Purchase
          </Link>
          <Link to="/customers?pay=1" className="btn btn-outline btn-sm">
            <Users size={14} /> Customer Pay
          </Link>
          <Link to="/suppliers?pay=1" className="btn btn-outline btn-sm">
            <Truck size={14} /> Supplier Pay
          </Link>
          <Link to="/expenses?new=1" className="btn btn-outline btn-sm">
            <Receipt size={14} /> Expense
          </Link>
        </div>
      </div>

      {/* Sections A, B, C, D, E: Core Top Metrics */}
      <div className="grid grid-4 dashboard-kpi-grid">
        {/* A. Total Brick Stock */}
        <div className={`card kpi-card ${stock.alerts.lowTotalBricks ? 'card-alert-red pulse-alert' : ''}`}>
          <div className="row-between">
            <div className="stat-label">Total Brick Stock</div>
            <Link to="/inventory" className="text-muted" title="View Inventory">
              <Boxes size={16} />
            </Link>
          </div>
          <div className={`stat-value ${stock.alerts.lowTotalBricks ? 'text-red' : ''}`}>
            {formatNum(stock.bricks.total)}
          </div>
          <div className="stat-sub row-between" style={{ marginTop: 10 }}>
            <span className={stock.alerts.lowBricks6Inch ? 'text-red' : ''}>
              <strong>6-inch:</strong> {formatNum(stock.bricks.sixInch)}
            </span>
            <span className={stock.alerts.lowBricks4Inch ? 'text-red' : ''}>
              <strong>4-inch:</strong> {formatNum(stock.bricks.fourInch)}
            </span>
          </div>
        </div>

        {/* B. Total Cement Stock */}
        <div className={`card kpi-card ${stock.alerts.lowCement ? 'card-alert-red pulse-alert' : ''}`}>
          <div className="row-between">
            <div className="stat-label">Total Cement Stock</div>
            <Link to="/inventory" className="text-muted">
              <ArrowRight size={15} />
            </Link>
          </div>
          <div className={`stat-value ${stock.alerts.lowCement ? 'text-red' : ''}`}>
            {formatNum(stock.cement.bags)} <span style={{ fontSize: 14, fontWeight: 600 }}>bags</span>
          </div>
          <div className="stat-sub">
            {stock.alerts.lowCement ? (
              <span className="badge badge-red">Low Stock (&lt; 120 bags)</span>
            ) : (
              'Alert threshold: < 120 bags'
            )}
          </div>
        </div>

        {/* C. Today's Production */}
        <div className="card kpi-card">
          <div className="row-between">
            <div className="stat-label">Today's Production</div>
            <Link to="/production" className="text-muted">
              <Factory size={16} />
            </Link>
          </div>
          <div className="stat-value">{formatNum(todaysProduction.total)}</div>
          <div className="stat-sub row-between" style={{ marginTop: 10 }}>
            <span>6-inch: {formatNum(todaysProduction.sixInch)}</span>
            <span>4-inch: {formatNum(todaysProduction.fourInch)}</span>
          </div>
        </div>

        {/* D. Today's Sales */}
        <div className="card kpi-card">
          <div className="row-between">
            <div className="stat-label">Today's Sales</div>
            <Link to="/sales" className="text-muted">
              <ShoppingCart size={16} />
            </Link>
          </div>
          <div className="stat-value">{formatINR(todaysSales.totalSalesValue)}</div>
          <div className="stat-sub row-between" style={{ marginTop: 8 }}>
            <span><strong>6-inch:</strong> {formatNum(todaysSales.sixInchSold)}</span>
            <span><strong>4-inch:</strong> {formatNum(todaysSales.fourInchSold)}</span>
          </div>
          <div className="stat-sub" style={{ marginTop: 6 }}>
            <div>Received: <strong className="text-green">{formatINR(todaysSales.amountReceivedToday)}</strong></div>
            <div>Credit: <strong className="text-amber">{formatINR(todaysSales.creditCreatedToday)}</strong></div>
          </div>
        </div>
      </div>

      {/* Section E, G, H, I: Ledgers Summary */}
      <div className="grid grid-3">
        {/* E & G. Total Outstanding Balance / Customer Outstanding Ledger */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Users size={16} /> Customer Outstanding Ledger
            </h3>
            <Link to="/customers" className="btn btn-sm btn-outline">
              Open Ledger
            </Link>
          </div>
          <div className="stat-value text-amber">
            {formatINR(data.customerOutstanding.totalOutstanding)}
          </div>
          <div className="stat-sub">
            {data.customerOutstanding.customersWithBalanceCount} customer(s) with pending balance
          </div>
          {data.customerOutstanding.topCustomers.length > 0 && (
            <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
              {data.customerOutstanding.topCustomers.map((c) => (
                <div key={c._id} className="row-between" style={{ fontSize: 12.5, padding: '3px 0' }}>
                  <Link to={`/customers?id=${c._id}`} style={{ color: 'var(--text)', textDecoration: 'none' }}>
                    {c.name} ({c.mobile})
                  </Link>
                  <strong className="num">{formatINR(c.totalOutstanding)}</strong>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* H. Labour Ledger */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Hammer size={16} /> Labour Ledger
            </h3>
            <Link to="/labour" className="btn btn-sm btn-outline">
              Open Ledger
            </Link>
          </div>
          <div className="stat-value">{formatINR(data.labourLedger.totalOutstanding)}</div>
          <div className="stat-sub">
            {data.labourLedger.labourersWithOutstandingCount} labourer(s) with pending advance balance
          </div>
        </div>

        {/* I. Supplier Outstanding Ledger */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Truck size={16} /> Supplier Outstanding Ledger
            </h3>
            <Link to="/suppliers" className="btn btn-sm btn-outline">
              Open Ledger
            </Link>
          </div>
          <div className="stat-value text-red">
            {formatINR(data.supplierOutstanding.totalOutstanding)}
          </div>
          <div className="stat-sub">
            {data.supplierOutstanding.suppliersWithPayableCount} supplier(s) with payable balance
          </div>
        </div>
      </div>

      {/* Section F & J: Today's Information + Business Performance */}
      <div className="grid grid-2">
        {/* F. Today's Information */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Today's Information ({data.today})</h3>
            <Link to="/daily" className="btn btn-sm btn-outline">
              Full Daily Details
            </Link>
          </div>
          <div className="table-wrap">
            <table>
              <tbody>
                <tr>
                  <td>Sales Bills ({todaysInformation.salesBillsCount})</td>
                  <td className="num">
                    <strong>6&quot;: {formatNum(todaysSales.sixInchSold)} | 4&quot;: {formatNum(todaysSales.fourInchSold)}</strong>
                  </td>
                </tr>
                <tr>
                  <td>Production Entries</td>
                  <td className="num"><strong>{todaysInformation.productionEntriesCount}</strong></td>
                </tr>
                <tr>
                  <td>Customer Payments ({todaysInformation.customerPaymentsCount})</td>
                  <td className="num text-green"><strong>{formatINR(todaysInformation.customerPaymentsTotal)}</strong></td>
                </tr>
                <tr>
                  <td>Supplier Payments ({todaysInformation.supplierPaymentsCount})</td>
                  <td className="num text-red"><strong>{formatINR(todaysInformation.supplierPaymentsTotal)}</strong></td>
                </tr>
                <tr>
                  <td>Material Purchases</td>
                  <td className="num"><strong>{todaysInformation.purchasesCount}</strong></td>
                </tr>
                <tr>
                  <td>Business Expenses</td>
                  <td className="num text-blue"><strong>{formatINR(todaysInformation.businessExpensesTotal)}</strong></td>
                </tr>
                <tr>
                  <td>Transport Expenses</td>
                  <td className="num text-amber"><strong>{formatINR(todaysInformation.transportExpensesTotal)}</strong></td>
                </tr>
                <tr>
                  <td>Owner Withdrawals</td>
                  <td className="num"><strong>{formatINR(todaysInformation.ownerExpensesTotal)}</strong></td>
                </tr>
                <tr className="total-row">
                  <td>Total Expenses (Today)</td>
                  <td className="num text-red">{formatINR(todaysInformation.totalExpensesToday)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* J. Business Performance */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <TrendingUp size={16} /> Business Performance
            </h3>
            <div className="tabs">
              {[
                ['today', 'Today'],
                ['weekly', 'This Week'],
                ['monthly', 'This Month'],
                ['yearly', 'This Year'],
              ].map(([val, lbl]) => (
                <button
                  key={val}
                  className={`tab-btn ${perfPeriod === val ? 'active' : ''}`}
                  onClick={() => setPerfPeriod(val)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-3" style={{ marginTop: 6 }}>
            <div style={{ padding: 12, background: 'var(--surface-alt)', borderRadius: 8 }}>
              <div className="stat-label">Gross Profit</div>
              <div className="stat-value" style={{ fontSize: 19 }}>
                {formatINR(perf.businessPnL.grossProfit)}
              </div>
              <div className="stat-sub">Rev {formatINR(perf.businessPnL.salesRevenue)}</div>
            </div>
            <div style={{ padding: 12, background: 'var(--surface-alt)', borderRadius: 8 }}>
              <div className="stat-label">Net Profit</div>
              <div
                className={`stat-value ${
                  Number(perf.businessPnL.netProfit) >= 0 ? 'text-green' : 'text-red'
                }`}
                style={{ fontSize: 19 }}
              >
                {formatINR(perf.businessPnL.netProfit)}
              </div>
              <div className="stat-sub">OpEx {formatINR(perf.businessPnL.businessOperatingExpenses)}</div>
            </div>
            <div style={{ padding: 12, background: 'var(--surface-alt)', borderRadius: 8 }}>
              <div className="stat-label">Transport Profit</div>
              <div
                className={`stat-value ${
                  Number(perf.transportPnL.transportProfit) >= 0 ? 'text-blue' : 'text-red'
                }`}
                style={{ fontSize: 19 }}
              >
                {formatINR(perf.transportPnL.transportProfit)}
              </div>
              <div className="stat-sub">
                {formatINR(perf.transportPnL.transportRevenue)} - {formatINR(perf.transportPnL.transportExpenses)}
              </div>
            </div>
          </div>
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-light)' }}>
            Period: {perf.startDate} to {perf.endDate}. COGS: {formatINR(perf.businessPnL.cogs)}.{' '}
            <Link to="/reports">View Full P&amp;L</Link>
          </div>
        </div>
      </div>

      {/* Section K & L: Trends + Alerts & Attention Required */}
      <div className="grid grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Sales &amp; Production Trends</h3>
            <div className="row">
              <div className="tabs">
                {[
                  ['salesValue', 'Sales ₹'],
                  ['bricksSold', 'Sold'],
                  ['bricksProduced', 'Produced'],
                ].map(([m, l]) => (
                  <button
                    key={m}
                    className={`tab-btn ${trendMetric === m ? 'active' : ''}`}
                    onClick={() => setTrendMetric(m)}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <div className="tabs">
                {[
                  ['7d', '7D'],
                  ['30d', '30D'],
                  ['12m', '12M'],
                ].map(([r, l]) => (
                  <button
                    key={r}
                    className={`tab-btn ${trendRange === r ? 'active' : ''}`}
                    onClick={() => setTrendRange(r)}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <TrendChart data={data.trends} metric={trendMetric} />
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <AlertTriangle size={16} /> Alerts &amp; Attention Required
            </h3>
          </div>
          {data.alerts.length === 0 ? (
            <div className="alert-banner alert-success">
              All brick and cement stock levels are healthy and no pending alerts.
            </div>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              {data.alerts.map((al) => (
                <div
                  key={al.id}
                  className={`alert-banner ${
                    al.severity === 'critical'
                      ? 'alert-error'
                      : al.severity === 'warning'
                      ? 'alert-warning'
                      : ''
                  }`}
                  style={
                    al.severity === 'info'
                      ? { background: 'var(--blue-soft)', color: 'var(--blue)', border: '1px solid #bfdbfe' }
                      : undefined
                  }
                >
                  <div>
                    <strong>{al.title}:</strong> {al.message}
                  </div>
                  <Link to={al.link} className="btn btn-sm btn-outline">
                    View
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
