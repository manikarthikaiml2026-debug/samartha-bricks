import React, { useEffect, useState } from 'react';
import { Edit2, PackagePlus, Plus, Trash2, X } from 'lucide-react';
import {
  api,
  formatINR,
  generateRequestKey,
  getTodayLocalIso,
} from '../api/client';

const MATERIAL_OPTIONS = [
  { material: 'Cement', unit: 'BAG', step: '1' },
  { material: '6mm', unit: 'TON', step: '0.000001' },
  { material: 'Dust', unit: 'TON', step: '0.000001' },
  { material: 'Fly Ash', unit: 'VEHICLE', step: '1' },
  { material: 'Bed Material', unit: 'VEHICLE', step: '1' },
];

export function ProcurementPage() {
  const [suppliers, setSuppliers] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [period, setPeriod] = useState('monthly');

  const [editingId, setEditingId] = useState(null);
  const [createRequestKey, setCreateRequestKey] = useState(() => generateRequestKey());
  const [purchaseDate, setPurchaseDate] = useState(getTodayLocalIso());
  const [supplierMode, setSupplierMode] = useState('existing');
  const [supplierId, setSupplierId] = useState('');
  const [newSupplier, setNewSupplier] = useState({ name: '', mobile: '', addressVillage: '' });
  const [lines, setLines] = useState([{ material: 'Cement', quantity: '', rate: '', amount: '' }]);
  const [customTotalAmount, setCustomTotalAmount] = useState(null);
  const [amountPaid, setAmountPaid] = useState('0');
  const [paymentAccount, setPaymentAccount] = useState('Cash');
  const [notes, setNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function loadAll() {
    const [suppRes, purRes] = await Promise.all([
      api.get('/suppliers'),
      api.get(`/purchases?period=${period}`),
    ]);
    setSuppliers(suppRes.suppliers || []);
    setPurchases(purRes.purchases || []);
  }

  useEffect(() => {
    loadAll().catch((e) => setError(e.message));
  }, [period]);

  const computedLines = lines.map((l) => {
    const meta = MATERIAL_OPTIONS.find((m) => m.material === l.material) || MATERIAL_OPTIONS[0];
    const autoAmt = Math.round((Number(l.quantity) || 0) * (Number(l.rate) || 0) * 100) / 100;
    const amt =
      l.amount !== '' && l.amount !== undefined ? Number(l.amount) || 0 : autoAmt;
    return { ...l, unit: meta.unit, step: meta.step, amount: amt };
  });

  const autoTotalAmount = Math.round(computedLines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
  const totalAmount =
    customTotalAmount !== null && customTotalAmount !== ''
      ? Number(customTotalAmount) || 0
      : autoTotalAmount;
  const paidNum = Number(amountPaid) || 0;
  const newPayable = Math.round((totalAmount - paidNum) * 100) / 100;

  function resetForm() {
    setEditingId(null);
    setCreateRequestKey(generateRequestKey());
    setPurchaseDate(getTodayLocalIso());
    setSupplierMode('existing');
    setSupplierId('');
    setNewSupplier({ name: '', mobile: '', addressVillage: '' });
    setLines([{ material: 'Cement', quantity: '', rate: '', amount: '' }]);
    setCustomTotalAmount(null);
    setAmountPaid('0');
    setPaymentAccount('Cash');
    setNotes('');
  }

  function startEdit(p) {
    setEditingId(p._id);
    setPurchaseDate(p.purchaseDate);
    setSupplierMode('existing');
    setSupplierId(p.supplierId?._id || p.supplierId);
    setLines(
      p.lines.map((l) => ({
        material: l.material,
        quantity: String(l.quantity),
        rate: String(l.rate),
        amount: String(l.amount),
      }))
    );
    const linesSum = p.lines.reduce((s, l) => s + (Number(l.amount) || 0), 0);
    setCustomTotalAmount(
      Math.abs((Number(p.totalAmount) || 0) - linesSum) > 0.009 ? String(p.totalAmount) : null
    );
    setAmountPaid(String(p.amountPaid));
    setPaymentAccount(p.paymentAccount || 'Cash');
    setNotes(p.notes || '');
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
        purchaseDate,
        supplierMode,
        supplierId: supplierMode === 'existing' ? supplierId : undefined,
        newSupplier: supplierMode === 'new' ? newSupplier : undefined,
        lines: lines.map((l) => ({
          material: l.material,
          quantity: l.quantity,
          rate: l.rate,
          amount: l.amount || undefined,
        })),
        totalAmount:
          customTotalAmount !== null && customTotalAmount !== '' ? customTotalAmount : undefined,
        amountPaid: amountPaid || '0',
        paymentAccount: paidNum > 0 ? paymentAccount : null,
        notes,
        createRequestKey,
      };

      if (editingId) {
        await api.put(`/purchases/${editingId}`, payload);
        setSuccess('Purchase updated. Cement stock and supplier payable recalculated.');
      } else {
        const res = await api.post('/purchases', payload);
        setSuccess(
          res.idempotentReplay
            ? 'Purchase already recorded (duplicate submission prevented).'
            : 'Material purchase saved and received immediately. Cement stock & supplier ledger updated.'
        );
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
    if (!window.confirm('Delete this purchase? Cement stock and supplier payable will be reversed.')) return;
    setError('');
    setSuccess('');
    try {
      await api.del(`/purchases/${id}`);
      setSuccess('Purchase deleted and balances reversed.');
      if (editingId === id) resetForm();
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <PackagePlus size={16} /> {editingId ? 'Edit Material Purchase' : 'New Material Purchase'}
          </h3>
          {editingId && (
            <button className="btn btn-sm btn-outline" onClick={resetForm}>
              Cancel Edit
            </button>
          )}
        </div>

        <div className="alert-banner alert-warning" style={{ marginBottom: 12 }}>
          Material purchases are separate from Business Expenses. Saving a purchase marks material as received immediately (Cement increases Cement Stock).
        </div>

        {error && <div className="alert-banner alert-error" style={{ marginBottom: 12 }}>{error}</div>}
        {success && <div className="alert-banner alert-success" style={{ marginBottom: 12 }}>{success}</div>}

        <form onSubmit={handleSubmit} className="stack">
          <div className="row-between">
            <div className="tabs">
              <button
                type="button"
                className={`tab-btn ${supplierMode === 'existing' ? 'active' : ''}`}
                onClick={() => setSupplierMode('existing')}
              >
                Existing Supplier
              </button>
              {!editingId && (
                <button
                  type="button"
                  className={`tab-btn ${supplierMode === 'new' ? 'active' : ''}`}
                  onClick={() => setSupplierMode('new')}
                >
                  New Supplier
                </button>
              )}
            </div>
            <div className="field" style={{ minWidth: 180 }}>
              <label>Purchase Date</label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
              />
            </div>
          </div>

          {supplierMode === 'existing' ? (
            <div className="field">
              <label>Select Supplier</label>
              <select
                required
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
              >
                <option value="">-- Choose supplier --</option>
                {suppliers.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}{s.mobile ? ` (${s.mobile})` : ''} — Outstanding: {formatINR(s.outstanding)}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="form-grid">
              <div className="field">
                <label>Supplier Name</label>
                <input
                  type="text"
                  required
                  value={newSupplier.name}
                  onChange={(e) => setNewSupplier({ ...newSupplier, name: e.target.value })}
                  placeholder="e.g. Jayshree Crusher"
                />
              </div>
              <div className="field">
                <label>Mobile (Optional, 10 digits)</label>
                <input
                  type="text"
                  value={newSupplier.mobile}
                  onChange={(e) => setNewSupplier({ ...newSupplier, mobile: e.target.value })}
                  placeholder="Optional (e.g. 9876543210)"
                />
              </div>
              <div className="field">
                <label>Address / Village</label>
                <input
                  type="text"
                  required
                  value={newSupplier.addressVillage}
                  onChange={(e) =>
                    setNewSupplier({ ...newSupplier, addressVillage: e.target.value })
                  }
                  placeholder="Plant / Village"
                />
              </div>
            </div>
          )}

          {/* Material Lines */}
          <div>
            <div className="row-between" style={{ marginBottom: 8 }}>
              <strong style={{ fontSize: 13.5 }}>Material Lines</strong>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setLines([...lines, { material: '6mm', quantity: '', rate: '' }])}
              >
                <Plus size={14} /> Add Material Line
              </button>
            </div>

            <div className="stack" style={{ gap: 8 }}>
              {lines.map((line, idx) => {
                const c = computedLines[idx];
                return (
                  <div
                    key={idx}
                    className="form-grid"
                    style={{ padding: 10, background: 'var(--surface-alt)', borderRadius: 8, alignItems: 'end' }}
                  >
                    <div className="field">
                      <label>Material</label>
                      <select
                        value={line.material}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx].material = e.target.value;
                          setLines(next);
                          setCustomTotalAmount(null);
                        }}
                      >
                        {MATERIAL_OPTIONS.map((m) => (
                          <option key={m.material} value={m.material}>
                            {m.material} ({m.unit})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>Quantity ({c.unit})</label>
                      <input
                        type="number"
                        min={c.unit === 'TON' ? '0.000001' : '1'}
                        step={c.step}
                        required
                        value={line.quantity}
                        onChange={(e) => {
                          const next = [...lines];
                          const qty = e.target.value;
                          next[idx].quantity = qty;
                          next[idx].amount =
                            qty && next[idx].rate
                              ? (Math.round((Number(qty) || 0) * (Number(next[idx].rate) || 0) * 100) / 100).toFixed(2)
                              : '';
                          setLines(next);
                          setCustomTotalAmount(null);
                        }}
                        placeholder={c.unit === 'TON' ? 'e.g. 27.5' : 'e.g. 720'}
                      />
                    </div>
                    <div className="field">
                      <label>Rate per {c.unit} (₹)</label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        value={line.rate}
                        onChange={(e) => {
                          const next = [...lines];
                          const rate = e.target.value;
                          next[idx].rate = rate;
                          next[idx].amount =
                            next[idx].quantity && rate
                              ? (Math.round((Number(next[idx].quantity) || 0) * (Number(rate) || 0) * 100) / 100).toFixed(2)
                              : '';
                          setLines(next);
                          setCustomTotalAmount(null);
                        }}
                      />
                    </div>
                    <div className="field">
                      <label>Line Amount (Auto / Editable)</label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        value={line.amount}
                        onChange={(e) => {
                          const next = [...lines];
                          const amt = e.target.value;
                          next[idx].amount = amt;
                          const q = Number(next[idx].quantity) || 0;
                          if (q > 0 && Number(amt) > 0) {
                            next[idx].rate = (Number(amt) / q).toFixed(2);
                          }
                          setLines(next);
                          setCustomTotalAmount(null);
                        }}
                        placeholder="Auto-calculated"
                      />
                    </div>
                    {lines.length > 1 && (
                      <div>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => {
                            setLines(lines.filter((_, i) => i !== idx));
                            setCustomTotalAmount(null);
                          }}
                        >
                          <X size={14} /> Remove
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label>Purchase Total (Auto / Editable)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={customTotalAmount !== null ? customTotalAmount : autoTotalAmount}
                onChange={(e) => setCustomTotalAmount(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Amount Paid at Purchase (0 = Credit)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value)}
              />
            </div>
            {paidNum > 0 && (
              <div className="field">
                <label>Payment Account</label>
                <select value={paymentAccount} onChange={(e) => setPaymentAccount(e.target.value)}>
                  <option value="Cash">Cash</option>
                  <option value="Bank">Bank</option>
                </select>
              </div>
            )}
            <div className="field">
              <label>New Supplier Payable (Auto / Editable)</label>
              <input
                type="number"
                step="0.01"
                value={newPayable}
                onChange={(e) => {
                  const bal = Number(e.target.value) || 0;
                  const paid = Math.max(0, Math.round((totalAmount - bal) * 100) / 100);
                  setAmountPaid(String(paid));
                }}
                style={{ color: newPayable > 0 ? 'var(--amber)' : 'var(--green)', fontWeight: 700 }}
              />
            </div>
          </div>

          <div className="field">
            <label>Notes (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Bill / vehicle details"
            />
          </div>

          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Plus size={16} /> {busy ? 'Saving...' : editingId ? 'Update Purchase' : 'Save Purchase'}
            </button>
          </div>
        </form>
      </div>

      {/* Purchase History */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Purchase History</h3>
          <div className="tabs">
            {[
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
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Supplier</th>
                <th>Materials</th>
                <th className="num">Total Amount</th>
                <th className="num">Paid</th>
                <th className="num">Balance Payable</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {purchases.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-muted">No material purchases found.</td>
                </tr>
              ) : (
                purchases.map((p) => {
                  const bal = Number(p.totalAmount) - Number(p.amountPaid || 0);
                  return (
                    <tr key={p._id}>
                      <td>{p.purchaseDate}</td>
                      <td>
                        <strong>{p.supplierId?.name || 'Supplier'}</strong>
                        <div style={{ fontSize: 11.5, color: 'var(--text-light)' }}>
                          {p.supplierId?.mobile || '-'}
                        </div>
                      </td>
                      <td>
                        {p.lines.map((l, i) => (
                          <div key={i}>
                            {l.material}: {l.quantity} {l.unit} × {formatINR(l.rate)} ={' '}
                            <strong>{formatINR(l.amount)}</strong>
                          </div>
                        ))}
                      </td>
                      <td className="num"><strong>{formatINR(p.totalAmount)}</strong></td>
                      <td className="num text-green">{formatINR(p.amountPaid)}</td>
                      <td className="num text-red">{formatINR(bal)}</td>
                      <td>
                        <div className="row">
                          <button className="btn btn-sm btn-outline" onClick={() => startEdit(p)}>
                            <Edit2 size={13} />
                          </button>
                          <button className="btn btn-sm btn-danger" onClick={() => handleDelete(p._id)}>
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
