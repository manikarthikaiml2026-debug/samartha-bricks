import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, Truck } from 'lucide-react';
import { api, formatINR, generateRequestKey, getTodayLocalIso } from '../api/client';

export function SuppliersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('id');

  const [listData, setListData] = useState(null);
  const [detail, setDetail] = useState(null);

  const [showPayModal, setShowPayModal] = useState(false);
  const [paySupplierId, setPaySupplierId] = useState('');
  const [payDate, setPayDate] = useState(getTodayLocalIso());
  const [payAmount, setPayAmount] = useState('');
  const [payAccount, setPayAccount] = useState('Cash');
  const [payNotes, setPayNotes] = useState('');
  const [payRequestKey, setPayRequestKey] = useState(() => generateRequestKey());

  const [showNewModal, setShowNewModal] = useState(false);
  const [newSupp, setNewSupp] = useState({
    name: '',
    mobile: '',
    addressVillage: '',
    openingBalance: '0',
    openingDate: getTodayLocalIso(),
  });

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadList() {
    const res = await api.get('/suppliers');
    setListData(res);
  }

  async function loadDetail(id) {
    const res = await api.get(`/suppliers/${id}`);
    setDetail(res);
  }

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId).catch((e) => setError(e.message));
    } else {
      setDetail(null);
      loadList().catch((e) => setError(e.message));
    }
  }, [selectedId]);

  async function handlePaySupplier(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await api.post('/suppliers/payments', {
        supplierId: paySupplierId,
        paymentDate: payDate,
        amount: payAmount,
        account: payAccount,
        notes: payNotes,
        createRequestKey: payRequestKey,
      });
      setShowPayModal(false);
      setPayAmount('');
      setPayNotes('');
      setPayRequestKey(generateRequestKey());
      setSuccess(
        res.idempotentReplay
          ? 'Payment already recorded (duplicate submission prevented).'
          : 'Supplier payment recorded and outstanding reduced.'
      );
      if (selectedId) await loadDetail(selectedId);
      else await loadList();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSupplier(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.post('/suppliers', newSupp);
      setShowNewModal(false);
      setNewSupp({
        name: '',
        mobile: '',
        addressVillage: '',
        openingBalance: '0',
        openingDate: getTodayLocalIso(),
      });
      setSuccess('Supplier created.');
      await loadList();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePayment(paymentId) {
    if (!window.confirm('Delete this supplier payment and restore supplier payable?')) return;
    setError('');
    try {
      await api.del(`/suppliers/payments/${paymentId}`);
      setSuccess('Supplier payment deleted.');
      if (selectedId) await loadDetail(selectedId);
    } catch (err) {
      setError(err.message);
    }
  }

  if (selectedId && detail) {
    return (
      <div className="stack">
        <div className="row-between">
          <button className="btn btn-outline btn-sm" onClick={() => setSearchParams({})}>
            <ArrowLeft size={15} /> Back to Supplier Ledger
          </button>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => {
              setPaySupplierId(detail.supplier._id);
              setPayRequestKey(generateRequestKey());
              setShowPayModal(true);
            }}
          >
            <Plus size={15} /> Pay Supplier
          </button>
        </div>

        {error && <div className="alert-banner alert-error">{error}</div>}
        {success && <div className="alert-banner alert-success">{success}</div>}

        <div className="card">
          <div className="grid grid-4">
            <div>
              <div className="stat-label">Supplier</div>
              <div className="stat-value" style={{ fontSize: 19 }}>{detail.supplier.name}</div>
              <div className="stat-sub">
                {detail.supplier.mobile ? `${detail.supplier.mobile} • ` : ''}{detail.supplier.addressVillage}
              </div>
            </div>
            <div>
              <div className="stat-label">Current Payable</div>
              <div className="stat-value text-red">{formatINR(detail.outstanding)}</div>
              {Number(detail.creditAdvance) > 0 && (
                <div className="stat-sub text-green">
                  Supplier Credit/Advance: {formatINR(detail.creditAdvance)}
                </div>
              )}
            </div>
            <div>
              <div className="stat-label">Opening + Purchased</div>
              <div className="stat-value" style={{ fontSize: 18 }}>
                {formatINR(Number(detail.openingBalance) + Number(detail.totalPurchased))}
              </div>
            </div>
            <div>
              <div className="stat-label">Total Paid</div>
              <div className="stat-value text-green" style={{ fontSize: 18 }}>
                {formatINR(detail.totalPaid)}
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Supplier Transaction History</h3>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Details</th>
                  <th className="num">Purchase Amt</th>
                  <th className="num">Amount Paid</th>
                  <th className="num">Running Payable</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {detail.history.map((h) => (
                  <tr key={`${h.type}-${h.id}`}>
                    <td>{h.date}</td>
                    <td>
                      <span className={`badge ${h.type === 'PAYMENT' ? 'badge-green' : 'badge-slate'}`}>
                        {h.type}
                      </span>
                    </td>
                    <td>
                      {h.lines
                        ? h.lines.map((l, i) => (
                            <div key={i}>
                              {l.material}: {l.quantity} {l.unit} × {formatINR(l.rate)}
                            </div>
                          ))
                        : h.description || h.notes || '-'}
                    </td>
                    <td className="num">{formatINR(h.purchaseAmount)}</td>
                    <td className="num text-green">
                      {formatINR(h.amountPaid)}{' '}
                      {h.paymentAccount ? <small>({h.paymentAccount})</small> : ''}
                    </td>
                    <td className="num text-red">
                      <strong>{formatINR(h.runningOutstanding)}</strong>
                      {Number(h.runningCredit) > 0 && (
                        <div className="text-green" style={{ fontSize: 11 }}>
                          Credit: {formatINR(h.runningCredit)}
                        </div>
                      )}
                    </td>
                    <td>
                      {h.type === 'PAYMENT' && (
                        <button
                          className="btn btn-sm btn-danger"
                          onClick={() => handleDeletePayment(h.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {showPayModal && (
          <SupplierPayModal
            suppliers={[detail.supplier]}
            supplierId={paySupplierId}
            setSupplierId={setPaySupplierId}
            date={payDate}
            setDate={setPayDate}
            amount={payAmount}
            setAmount={setPayAmount}
            account={payAccount}
            setAccount={setPayAccount}
            notes={payNotes}
            setNotes={setPayNotes}
            busy={busy}
            onClose={() => setShowPayModal(false)}
            onSubmit={handlePaySupplier}
          />
        )}
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="row-between">
          <div>
            <h3 className="card-title"><Truck size={16} /> Supplier Outstanding Ledger</h3>
            <div style={{ fontSize: 12.5, color: 'var(--text-light)' }}>
              Supplier payments reduce payables &amp; Cash/Bank balances without counting as Business P&amp;L expenses.
            </div>
          </div>
          <div className="row">
            <button className="btn btn-outline btn-sm" onClick={() => setShowNewModal(true)}>
              <Plus size={14} /> Add Supplier
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                setPaySupplierId(listData?.suppliers[0]?._id || '');
                setPayRequestKey(generateRequestKey());
                setShowPayModal(true);
              }}
            >
              <Plus size={14} /> Pay Supplier
            </button>
          </div>
        </div>
      </div>

      {error && <div className="alert-banner alert-error">{error}</div>}
      {success && <div className="alert-banner alert-success">{success}</div>}

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Sl No</th>
                <th>Supplier Name</th>
                <th>Mobile</th>
                <th>Address / Village</th>
                <th className="num">Opening</th>
                <th className="num">Purchased</th>
                <th className="num">Paid</th>
                <th className="num">Outstanding Payable</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {!listData ? (
                <tr>
                  <td colSpan={9}>Loading suppliers...</td>
                </tr>
              ) : listData.suppliers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-muted">No suppliers recorded yet.</td>
                </tr>
              ) : (
                <>
                  {listData.suppliers.map((s, idx) => (
                    <tr key={s._id}>
                      <td>{idx + 1}</td>
                      <td>
                        <button
                          className="btn btn-sm btn-outline"
                          style={{ border: 'none', padding: 0, color: 'var(--blue)', fontWeight: 700 }}
                          onClick={() => setSearchParams({ id: s._id })}
                        >
                          {s.name}
                        </button>
                      </td>
                      <td>{s.mobile || '-'}</td>
                      <td>{s.addressVillage}</td>
                      <td className="num">{formatINR(s.openingBalance)}</td>
                      <td className="num">{formatINR(s.totalPurchased)}</td>
                      <td className="num text-green">{formatINR(s.totalPaid)}</td>
                      <td className="num text-red">
                        <strong>{formatINR(s.outstanding)}</strong>
                        {Number(s.creditAdvance) > 0 && (
                          <div className="text-green" style={{ fontSize: 11.5 }}>
                            Advance Credit: {formatINR(s.creditAdvance)}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="row">
                          <button
                            className="btn btn-sm btn-outline"
                            onClick={() => setSearchParams({ id: s._id })}
                          >
                            Ledger
                          </button>
                          <button
                            className="btn btn-sm btn-primary"
                            onClick={() => {
                              setPaySupplierId(s._id);
                              setPayRequestKey(generateRequestKey());
                              setShowPayModal(true);
                            }}
                          >
                            Pay
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  <tr className="total-row">
                    <td colSpan={7}>Total Payable Across Suppliers</td>
                    <td className="num text-red">{formatINR(listData.totalSupplierOutstanding)}</td>
                    <td></td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showPayModal && listData && (
        <SupplierPayModal
          suppliers={listData.suppliers}
          supplierId={paySupplierId}
          setSupplierId={setPaySupplierId}
          date={payDate}
          setDate={setPayDate}
          amount={payAmount}
          setAmount={setPayAmount}
          account={payAccount}
          setAccount={setPayAccount}
          notes={payNotes}
          setNotes={setPayNotes}
          busy={busy}
          onClose={() => setShowPayModal(false)}
          onSubmit={handlePaySupplier}
        />
      )}

      {showNewModal && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <div className="card-header">
              <h3 className="card-title">Add New Supplier</h3>
              <button className="btn btn-sm btn-outline" onClick={() => setShowNewModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleCreateSupplier} className="stack">
              <div className="field">
                <label>Supplier Name</label>
                <input
                  required
                  value={newSupp.name}
                  onChange={(e) => setNewSupp({ ...newSupp, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Mobile Number (Optional, 10 digits)</label>
                <input
                  value={newSupp.mobile}
                  onChange={(e) => setNewSupp({ ...newSupp, mobile: e.target.value })}
                  placeholder="Optional (e.g. 9876543210)"
                />
              </div>
              <div className="field">
                <label>Address / Village</label>
                <input
                  required
                  value={newSupp.addressVillage}
                  onChange={(e) => setNewSupp({ ...newSupp, addressVillage: e.target.value })}
                />
              </div>
              <div className="form-grid">
                <div className="field">
                  <label>Opening Payable Balance (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newSupp.openingBalance}
                    onChange={(e) => setNewSupp({ ...newSupp, openingBalance: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Opening Date</label>
                  <input
                    type="date"
                    value={newSupp.openingDate}
                    onChange={(e) => setNewSupp({ ...newSupp, openingDate: e.target.value })}
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Saving...' : 'Create Supplier'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function SupplierPayModal({
  suppliers,
  supplierId,
  setSupplierId,
  date,
  setDate,
  amount,
  setAmount,
  account,
  setAccount,
  notes,
  setNotes,
  busy,
  onClose,
  onSubmit,
}) {
  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div className="card-header">
          <h3 className="card-title">Record Supplier Payment</h3>
          <button className="btn btn-sm btn-outline" onClick={onClose}>
            Close
          </button>
        </div>
        <form onSubmit={onSubmit} className="stack">
          <div className="field">
            <label>Supplier</label>
            <select required value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">-- Select supplier --</option>
              {suppliers.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}{s.mobile ? ` (${s.mobile})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="form-grid">
            <div className="field">
              <label>Payment Date</label>
              <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="field">
              <label>Amount Paid (₹)</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Account</label>
              <select value={account} onChange={(e) => setAccount(e.target.value)}>
                <option value="Cash">Cash</option>
                <option value="Bank">Bank</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label>Notes (Optional)</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Recording...' : 'Save Payment'}
          </button>
        </form>
      </div>
    </div>
  );
}
