import React, { useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import { api, formatINR } from '../api/client';

export function CashBookPage() {
  const [data, setData] = useState(null);
  const [period, setPeriod] = useState('all');
  const [accountFilter, setAccountFilter] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get(`/reports/cashbook?period=${period}&account=${accountFilter}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [period, accountFilter]);

  if (error) return <div className="alert-banner alert-error">{error}</div>;
  if (!data) return <div className="card">Loading Cash Book...</div>;

  return (
    <div className="stack">
      <div className="grid grid-3">
        <div className="card">
          <div className="stat-label">Cash Account Balance</div>
          <div className="stat-value text-green">{formatINR(data.current.cash)}</div>
          <div className="stat-sub">Opening Cash: {formatINR(data.opening.cash)}</div>
        </div>
        <div className="card">
          <div className="stat-label">Bank Account Balance</div>
          <div className="stat-value text-blue">{formatINR(data.current.bank)}</div>
          <div className="stat-sub">Opening Bank: {formatINR(data.opening.bank)}</div>
        </div>
        <div className="card">
          <div className="stat-label">Combined Cash + Bank</div>
          <div className="stat-value">{formatINR(data.current.combined)}</div>
          <div className="stat-sub">
            Filtered Net: {formatINR(data.periodSummary.net)} (In {formatINR(data.periodSummary.inflow)} / Out{' '}
            {formatINR(data.periodSummary.outflow)})
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title"><Wallet size={16} /> Cash &amp; Bank Transaction Ledger</h3>
          <div className="row">
            <div className="tabs">
              {[
                ['daily', 'Today'],
                ['weekly', 'This Week'],
                ['monthly', 'This Month'],
                ['yearly', 'This Year'],
                ['all', 'All Time'],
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
            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border-strong)' }}
            >
              <option value="">Combined (Cash + Bank)</option>
              <option value="Cash">Cash Only</option>
              <option value="Bank">Bank Only</option>
            </select>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Account</th>
                <th>Direction</th>
                <th>Description</th>
                <th className="num">Inflow (+)</th>
                <th className="num">Outflow (-)</th>
                <th className="num">Cash Bal</th>
                <th className="num">Bank Bal</th>
                <th className="num">Combined</th>
              </tr>
            </thead>
            <tbody>
              {data.entries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-muted">No cash or bank transactions recorded.</td>
                </tr>
              ) : (
                data.entries.map((row) => (
                  <tr key={row.id}>
                    <td>{row.date}</td>
                    <td>
                      <span className={`badge ${row.account === 'Cash' ? 'badge-green' : 'badge-blue'}`}>
                        {row.account}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${row.direction === 'IN' ? 'badge-green' : 'badge-red'}`}>
                        {row.direction}
                      </span>
                    </td>
                    <td>{row.description}</td>
                    <td className="num text-green">
                      {row.direction === 'IN' ? formatINR(row.amount) : '-'}
                    </td>
                    <td className="num text-red">
                      {row.direction === 'OUT' ? formatINR(row.amount) : '-'}
                    </td>
                    <td className="num">{formatINR(row.cashAfter)}</td>
                    <td className="num">{formatINR(row.bankAfter)}</td>
                    <td className="num"><strong>{formatINR(row.combinedAfter)}</strong></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
