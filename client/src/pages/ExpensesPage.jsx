import React, { useEffect, useState } from 'react';
import { Edit2, Plus, Receipt, Trash2 } from 'lucide-react';
import { api, formatINR, getTodayLocalIso } from '../api/client';

const CATEGORY_INFO = {
  BUSINESS: { label: 'Business Expense', badge: 'badge-blue', hint: 'Electricity, rent, repairs, salaries (NOT material purchases)' },
  TRANSPORT: { label: 'Transport Expense', badge: 'badge-amber', hint: 'Diesel, vehicle maintenance, tolls, driver transport costs' },
  OWNER: { label: 'Owner Withdrawal', badge: 'badge-slate', hint: 'Personal expenses (PG, hospital, chit) — excluded from P&L' },
};

export function ExpensesPage() {
  const [expenses, setExpenses] = useState([]);
  const [summary, setSummary] = useState(null);
  const [period, setPeriod] = useState('monthly');
  const [filterCat, setFilterCat] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [expenseDate, setExpenseDate] = useState(getTodayLocalIso());
  const [category, setCategory] = useState('BUSINESS');
  const [amount, setAmount] = useState('');
  const [account, setAccount] = useState('Cash');
  const [description, setDescription] = useState('');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadAll() {
    const res = await api.get(`/expenses?period=${period}&category=${filterCat}`);
    setExpenses(res.expenses);
    setSummary(res.summary);
  }

  useEffect(() => {
    loadAll().catch((e) => setError(e.message));
  }, [period, filterCat]);

  function resetForm() {
    setEditingId(null);
    setExpenseDate(getTodayLocalIso());
    setCategory('BUSINESS');
    setAmount('');
    setAccount('Cash');
    setDescription('');
  }

  function startEdit(e) {
    setEditingId(e._id);
    setExpenseDate(e.expenseDate);
    setCategory(e.category);
    setAmount(String(e.amount));
    setAccount(e.account);
    setDescription(e.description);
    setError('');
    setSuccess('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSubmit(ev) {
    ev.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const payload = { expenseDate, category, amount, account, description };
      if (editingId) {
        await api.put(`/expenses/${editingId}`, payload);
        setSuccess('Expense updated.');
      } else {
        await api.post('/expenses', payload);
        setSuccess('Expense saved.');
      }
      resetForm();
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this expense entry?')) return;
    setError('');
    try {
      await api.del(`/expenses/${id}`);
      setSuccess('Expense deleted.');
      if (editingId === id) resetForm();
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="stack">
      <div className="alert-banner alert-warning">
        Business, Transport, and Owner expenses are strictly separated. Do NOT enter Cement/6mm/Dust/Fly Ash/Bed Material purchases here (use Procurement). Owner withdrawals reduce Cash/Bank but never reduce Business Profit.
      </div>

      {/* Category Totals */}
      {summary && (
        <div className="grid grid-4 dashboard-kpi-grid">
          <div className="card">
            <div className="stat-label">Total Expenses (All)</div>
            <div className="stat-value text-red">{formatINR(summary.grandTotal)}</div>
          </div>
          <div className="card">
            <div className="stat-label">Business Expenses (In P&amp;L)</div>
            <div className="stat-value text-blue">{formatINR(summary.businessTotal)}</div>
          </div>
          <div className="card">
            <div className="stat-label">Transport Expenses (Transport P&amp;L)</div>
            <div className="stat-value text-amber">{formatINR(summary.transportTotal)}</div>
          </div>
          <div className="card">
            <div className="stat-label">Owner Withdrawals (Personal)</div>
            <div className="stat-value">{formatINR(summary.ownerTotal)}</div>
          </div>
        </div>
      )}

      {/* Expense Entry Form */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Receipt size={16} /> {editingId ? 'Edit Expense' : 'Add Expense'}
          </h3>
          {editingId && (
            <button className="btn btn-sm btn-outline" onClick={resetForm}>
              Cancel Edit
            </button>
          )}
        </div>

        {error && <div className="alert-banner alert-error" style={{ marginBottom: 12 }}>{error}</div>}
        {success && <div className="alert-banner alert-success" style={{ marginBottom: 12 }}>{success}</div>}

        <form onSubmit={handleSubmit} className="stack">
          <div className="tabs">
            {Object.entries(CATEGORY_INFO).map(([key, meta]) => (
              <button
                key={key}
                type="button"
                className={`tab-btn ${category === key ? 'active' : ''}`}
                onClick={() => setCategory(key)}
              >
                {meta.label}
              </button>
            ))}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-light)' }}>
            {CATEGORY_INFO[category].hint}
          </div>

          <div className="form-grid">
            <div className="field">
              <label>Actual Payment Date</label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Amount (₹)</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 5000"
              />
            </div>
            <div className="field">
              <label>Paid From Account</label>
              <select value={account} onChange={(e) => setAccount(e.target.value)}>
                <option value="Cash">Cash</option>
                <option value="Bank">Bank</option>
              </select>
            </div>
            <div className="field" style={{ gridColumn: 'span 2' }}>
              <label>Description</label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Electricity bill / Diesel / Personal hospital"
              />
            </div>
          </div>

          <div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Plus size={15} /> {busy ? 'Saving...' : editingId ? 'Update Expense' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>

      {/* Expense List */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Expense History</h3>
          <div className="row">
            <div className="tabs">
              {[
                ['daily', 'Today'],
                ['weekly', 'This Week'],
                ['monthly', 'This Month'],
                ['yearly', 'This Year'],
                ['all', 'All'],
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
              value={filterCat}
              onChange={(e) => setFilterCat(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border-strong)' }}
            >
              <option value="">All Categories</option>
              <option value="BUSINESS">Business</option>
              <option value="TRANSPORT">Transport</option>
              <option value="OWNER">Owner</option>
            </select>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Category</th>
                <th>Description</th>
                <th>Account</th>
                <th className="num">Amount</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {expenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-muted">No expenses found.</td>
                </tr>
              ) : (
                expenses.map((ex) => {
                  const info = CATEGORY_INFO[ex.category];
                  return (
                    <tr key={ex._id}>
                      <td>{ex.expenseDate}</td>
                      <td>
                        <span className={`badge ${info.badge}`}>{info.label}</span>
                        {ex.linkedLabourTransactionId && (
                          <span className="badge badge-slate" style={{ marginLeft: 4 }}>
                            Linked Labour
                          </span>
                        )}
                      </td>
                      <td>{ex.description}</td>
                      <td>{ex.account}</td>
                      <td className="num"><strong>{formatINR(ex.amount)}</strong></td>
                      <td>
                        {ex.linkedLabourTransactionId ? (
                          <span className="text-muted" style={{ fontSize: 12 }}>
                            Manage in Labour Ledger
                          </span>
                        ) : (
                          <div className="row">
                            <button className="btn btn-sm btn-outline" onClick={() => startEdit(ex)}>
                              <Edit2 size={13} />
                            </button>
                            <button className="btn btn-sm btn-danger" onClick={() => handleDelete(ex._id)}>
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
              {expenses.length > 0 && summary && (
                <tr className="total-row">
                  <td colSpan={4}>Total Expenses ({expenses.length} entries)</td>
                  <td className="num text-red">{formatINR(summary.grandTotal)}</td>
                  <td></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
