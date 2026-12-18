import React, { useEffect, useState } from 'react';
import { Edit2, Plus, ShoppingCart, Trash2, X } from 'lucide-react';
import {
  api,
  formatINR,
  formatNum,
  generateRequestKey,
  getTodayLocalIso,
} from '../api/client';

export function SalesPage() {
  const [stock, setStock] = useState(null);
  const [sales, setSales] = useState([]);
  const [summary, setSummary] = useState(null);
  const [period, setPeriod] = useState('monthly');

  const [editingId, setEditingId] = useState(null);
  const [createRequestKey, setCreateRequestKey] = useState(() => generateRequestKey());
  const [saleDate, setSaleDate] = useState(getTodayLocalIso());
  const [customerMode, setCustomerMode] = useState('existing');
  const [searchTerm, setSearchTerm] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [selectedOutstanding, setSelectedOutstanding] = useState(null);

  const [newCustomer, setNewCustomer] = useState({ name: '', mobile: '', village: '' });
  const [items, setItems] = useState([{ brickType: '6-inch', quantity: '', rate: '' }]);
  const [transportAmount, setTransportAmount] = useState('0');
  const [amountReceived, setAmountReceived] = useState('0');
  const [paymentAccount, setPaymentAccount] = useState('Cash');
  const [notes, setNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function loadData() {
    const [stockRes, salesRes] = await Promise.all([
      api.get('/reports/stock'),
      api.get(`/sales?period=${period}`),
    ]);
    setStock(stockRes);
    setSales(salesRes.sales);
    setSummary(salesRes.summary);
  }

  useEffect(() => {
    loadData().catch((e) => setError(e.message));
  }, [period]);

  // Search existing customers by Name or Mobile only
  useEffect(() => {
    if (customerMode !== 'existing') return;
    const timer = setTimeout(async () => {
      try {
        const res = await api.get(`/customers?q=${encodeURIComponent(searchTerm)}`);
        setSuggestions(res.customers || []);
      } catch {
        setSuggestions([]);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [searchTerm, customerMode]);

  async function handleSelectCustomer(c) {
    setSelectedCustomer(c);
    setSearchTerm(`${c.name} (${c.mobile})`);
    setSuggestions([]);
    try {
      const detail = await api.get(`/customers/${c._id}`);
      setSelectedOutstanding(detail.totalOutstanding);
    } catch {
      setSelectedOutstanding('0.00');
    }
  }

  const computedItems = items.map((row) => {
    const qty = Number(row.quantity) || 0;
    const rate = Number(row.rate) || 0;
    return {
      ...row,
      amount: Math.round(qty * rate * 100) / 100,
    };
  });
  const brickTotal = computedItems.reduce((sum, r) => sum + r.amount, 0);
  const transportNum = Number(transportAmount) || 0;
  const totalBill = Math.round((brickTotal + transportNum) * 100) / 100;
  const receivedNum = Number(amountReceived) || 0;
  const saleBalance = Math.round((totalBill - receivedNum) * 100) / 100;

  function resetForm() {
    setEditingId(null);
    setCreateRequestKey(generateRequestKey());
    setSaleDate(getTodayLocalIso());
    setCustomerMode('existing');
    setSearchTerm('');
    setSelectedCustomer(null);
    setSelectedOutstanding(null);
    setNewCustomer({ name: '', mobile: '', village: '' });
    setItems([{ brickType: '6-inch', quantity: '', rate: '' }]);
    setTransportAmount('0');
    setAmountReceived('0');
    setPaymentAccount('Cash');
    setNotes('');
  }

  function startEdit(s) {
    setEditingId(s._id);
    setSaleDate(s.saleDate);
    setCustomerMode('existing');
    if (s.customerId) {
      handleSelectCustomer(s.customerId);
    }
    setItems(
      s.items.map((it) => ({
        brickType: it.brickType,
        quantity: String(it.quantity),
        rate: String(it.rate),
      }))
    );
    setTransportAmount(String(s.transportAmount));
    setAmountReceived(String(s.amountReceived));
    setPaymentAccount(s.paymentAccount || 'Cash');
    setNotes(s.notes || '');
    setError('');
    setSuccess('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const payload = {
        saleDate,
        customerMode,
        customerId: customerMode === 'existing' ? selectedCustomer?._id : undefined,
        newCustomer: customerMode === 'new' ? newCustomer : undefined,
        items: items.map((r) => ({
          brickType: r.brickType,
          quantity: Number(r.quantity),
          rate: r.rate,
        })),
        transportAmount: transportAmount || '0',
        amountReceived: amountReceived || '0',
        paymentAccount: receivedNum > 0 ? paymentAccount : null,
        notes,
        createRequestKey,
      };

      if (editingId) {
        const res = await api.put(`/sales/${editingId}`, payload);
        setSuccess(`Sale #${res.sale.invoiceNo} updated. Stock and customer ledger adjusted.`);
      } else {
        const res = await api.post('/sales', payload);
        setSuccess(
          res.idempotentReplay
            ? `Sale #${res.sale.invoiceNo} already recorded (duplicate submission prevented).`
            : `Sale #${res.sale.invoiceNo} saved. Brick stock deducted and ledger updated.`
        );
      }
      resetForm();
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(s) {
    if (!window.confirm(`Delete Sale #${s.invoiceNo}? Sold brick stock will be restored and customer balance adjusted.`)) {
      return;
    }
    setError('');
    setSuccess('');
    try {
      await api.del(`/sales/${s._id}`);
      setSuccess(`Sale #${s.invoiceNo} deleted and stock restored.`);
      if (editingId === s._id) resetForm();
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="stack">
      {stock && (
        <div className="grid grid-3">
          <div className={`card ${stock.alerts.lowBricks6Inch ? 'card-alert-red' : ''}`}>
            <div className="stat-label">Available 6-Inch Stock</div>
            <div className="stat-value">{formatNum(stock.bricks.sixInch)}</div>
          </div>
          <div className={`card ${stock.alerts.lowBricks4Inch ? 'card-alert-red' : ''}`}>
            <div className="stat-label">Available 4-Inch Stock</div>
            <div className="stat-value">{formatNum(stock.bricks.fourInch)}</div>
          </div>
          <div className="card">
            <div className="stat-label">Total Finished Stock</div>
            <div className="stat-value">{formatNum(stock.bricks.total)}</div>
          </div>
        </div>
      )}

      {/* Sale Entry Form */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <ShoppingCart size={16} /> {editingId ? 'Edit Sale' : 'Create New Sale'}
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
          <div className="row-between">
            <div className="tabs">
              <button
                type="button"
                className={`tab-btn ${customerMode === 'existing' ? 'active' : ''}`}
                onClick={() => setCustomerMode('existing')}
              >
                Existing Customer
              </button>
              {!editingId && (
                <button
                  type="button"
                  className={`tab-btn ${customerMode === 'new' ? 'active' : ''}`}
                  onClick={() => {
                    setCustomerMode('new');
                    setSelectedCustomer(null);
                    setSelectedOutstanding(null);
                  }}
                >
                  New Customer
                </button>
              )}
            </div>

            <div className="field" style={{ minWidth: 180 }}>
              <label>Sale Date</label>
              <input
                type="date"
                required
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
              />
            </div>
          </div>

          {customerMode === 'existing' ? (
            <div className="stack" style={{ gap: 8 }}>
              <div className="field">
                <label>Search Existing Customer (Name or Mobile only)</label>
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setSelectedCustomer(null);
                    setSelectedOutstanding(null);
                  }}
                  placeholder="Type customer name or 10-digit mobile..."
                />
                {!selectedCustomer && suggestions.length > 0 && (
                  <div className="suggest-list">
                    {suggestions.map((c) => (
                      <div
                        key={c._id}
                        className="suggest-item"
                        onClick={() => handleSelectCustomer(c)}
                      >
                        <span>
                          <strong>{c.name}</strong> — {c.mobile}
                        </span>
                        <span className="text-muted">{c.village}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {selectedCustomer && (
                <div className="alert-banner" style={{ background: 'var(--blue-soft)', border: '1px solid #bfdbfe' }}>
                  <div>
                    <strong>{selectedCustomer.name}</strong> | Mobile: {selectedCustomer.mobile} | Village:{' '}
                    {selectedCustomer.village}
                  </div>
                  <div>
                    Current Outstanding:{' '}
                    <strong className="text-amber">{formatINR(selectedOutstanding || 0)}</strong>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="form-grid">
              <div className="field">
                <label>Customer Name</label>
                <input
                  type="text"
                  required
                  value={newCustomer.name}
                  onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })}
                  placeholder="e.g. Ramesh"
                />
              </div>
              <div className="field">
                <label>Mobile Number (10 digits, starts 6-9)</label>
                <input
                  type="text"
                  required
                  value={newCustomer.mobile}
                  onChange={(e) => setNewCustomer({ ...newCustomer, mobile: e.target.value })}
                  placeholder="9876543210"
                />
              </div>
              <div className="field">
                <label>Village</label>
                <input
                  type="text"
                  required
                  value={newCustomer.village}
                  onChange={(e) => setNewCustomer({ ...newCustomer, village: e.target.value })}
                  placeholder="Village name"
                />
              </div>
            </div>
          )}

          {/* Brick Item Rows */}
          <div>
            <div className="row-between" style={{ marginBottom: 8 }}>
              <strong style={{ fontSize: 13.5 }}>Brick Items (4-inch / 6-inch)</strong>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() =>
                  setItems([...items, { brickType: '4-inch', quantity: '', rate: '' }])
                }
              >
                <Plus size={14} /> Add Brick Row
              </button>
            </div>

            <div className="stack" style={{ gap: 8 }}>
              {items.map((row, idx) => (
                <div
                  key={idx}
                  className="form-grid"
                  style={{
                    padding: 10,
                    background: 'var(--surface-alt)',
                    borderRadius: 8,
                    alignItems: 'end',
                  }}
                >
                  <div className="field">
                    <label>Brick Type</label>
                    <select
                      value={row.brickType}
                      onChange={(e) => {
                        const next = [...items];
                        next[idx].brickType = e.target.value;
                        setItems(next);
                      }}
                    >
                      <option value="6-inch">6-inch</option>
                      <option value="4-inch">4-inch</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Quantity (Bricks)</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={row.quantity}
                      onChange={(e) => {
                        const next = [...items];
                        next[idx].quantity = e.target.value;
                        setItems(next);
                      }}
                      placeholder="e.g. 250"
                    />
                  </div>
                  <div className="field">
                    <label>Rate per Brick (₹)</label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={row.rate}
                      onChange={(e) => {
                        const next = [...items];
                        next[idx].rate = e.target.value;
                        setItems(next);
                      }}
                      placeholder="e.g. 34"
                    />
                  </div>
                  <div className="field">
                    <label>Row Amount</label>
                    <input type="text" readOnly value={formatINR(computedItems[idx].amount)} />
                  </div>
                  {items.length > 1 && (
                    <div>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => setItems(items.filter((_, i) => i !== idx))}
                      >
                        <X size={14} /> Remove
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Billing & Payment */}
          <div className="form-grid">
            <div className="field">
              <label>Brick Total</label>
              <input type="text" readOnly value={formatINR(brickTotal)} />
            </div>
            <div className="field">
              <label>Transport Amount (0 = Own Transport)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={transportAmount}
                onChange={(e) => setTransportAmount(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Total Bill</label>
              <input type="text" readOnly value={formatINR(totalBill)} />
            </div>
            <div className="field">
              <label>Amount Received (0 = Credit Sale)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={amountReceived}
                onChange={(e) => setAmountReceived(e.target.value)}
              />
            </div>
            {receivedNum > 0 && (
              <div className="field">
                <label>Payment Account</label>
                <select value={paymentAccount} onChange={(e) => setPaymentAccount(e.target.value)}>
                  <option value="Cash">Cash</option>
                  <option value="Bank">Bank</option>
                </select>
              </div>
            )}
            <div className="field">
              <label>Sale Balance (To Customer Outstanding)</label>
              <input
                type="text"
                readOnly
                value={formatINR(saleBalance)}
                style={{ color: saleBalance > 0 ? 'var(--amber)' : 'var(--green)' }}
              />
            </div>
          </div>

          <div className="field">
            <label>Notes (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Delivery notes / remarks"
            />
          </div>

          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Plus size={16} /> {busy ? 'Saving...' : editingId ? 'Update Sale' : 'Save Sale'}
            </button>
          </div>
        </form>
      </div>

      {/* Sale History */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Sale History</h3>
          <div className="tabs">
            {[
              ['weekly', 'This Week (Mon-Sun)'],
              ['monthly', 'This Month'],
              ['yearly', 'This Year'],
              ['all', 'All Sales'],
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

        {summary && (
          <div className="row" style={{ marginBottom: 12 }}>
            <span className="badge badge-slate">Invoices: {summary.count}</span>
            <span className="badge badge-blue">Brick Revenue: {formatINR(summary.totalBrickRevenue)}</span>
            <span className="badge badge-slate">Transport: {formatINR(summary.totalTransportRevenue)}</span>
            <span className="badge badge-green">Received at Sale: {formatINR(summary.totalReceivedAtSale)}</span>
          </div>
        )}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Sale ID</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Brick Items</th>
                <th className="num">Brick Total</th>
                <th className="num">Transport</th>
                <th className="num">Total Bill</th>
                <th className="num">Received</th>
                <th className="num">Balance</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sales.length === 0 ? (
                <tr>
                  <td colSpan={10} className="text-muted">No sales found for this period.</td>
                </tr>
              ) : (
                sales.map((s) => {
                  const bal = Number(s.totalBill) - Number(s.amountReceived || 0);
                  return (
                    <tr key={s._id}>
                      <td><strong>#{s.invoiceNo}</strong></td>
                      <td>{s.saleDate}</td>
                      <td>
                        <div><strong>{s.customerId?.name || 'Customer'}</strong></div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-light)' }}>
                          {s.customerId?.mobile} • {s.customerId?.village}
                        </div>
                      </td>
                      <td>
                        {s.items.map((it, i) => (
                          <div key={i}>
                            {it.brickType}: {formatNum(it.quantity)} × {formatINR(it.rate)}
                          </div>
                        ))}
                      </td>
                      <td className="num">{formatINR(s.brickTotal)}</td>
                      <td className="num">{formatINR(s.transportAmount)}</td>
                      <td className="num"><strong>{formatINR(s.totalBill)}</strong></td>
                      <td className="num text-green">{formatINR(s.amountReceived)}</td>
                      <td className="num text-amber">{formatINR(bal)}</td>
                      <td>
                        <div className="row">
                          <button className="btn btn-sm btn-outline" onClick={() => startEdit(s)}>
                            <Edit2 size={13} />
                          </button>
                          <button className="btn btn-sm btn-danger" onClick={() => handleDelete(s)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
