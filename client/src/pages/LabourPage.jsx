import React, { useEffect, useState } from 'react';
import { ArrowLeft, Hammer, Plus, Trash2 } from 'lucide-react';
import { api, formatINR, getTodayLocalIso } from '../api/client';

export function LabourPage() {
  const [listData, setListData] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);

  const [newName, setNewName] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newNotes, setNewNotes] = useState('');

  const [txLabourerId, setTxLabourerId] = useState('');
  const [txType, setTxType] = useState('ADVANCE');
  const [txDate, setTxDate] = useState(getTodayLocalIso());
  const [txAmount, setTxAmount] = useState('');
  const [txAccount, setTxAccount] = useState('Cash');
  const [txNotes, setTxNotes] = useState('');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadList() {
    const res = await api.get('/labour');
    setListData(res);
    if (!txLabourerId && res.labourers.length > 0) {
      setTxLabourerId(res.labourers[0]._id);
    }
  }

  async function loadDetail(id) {
    const res = await api.get(`/labour/${id}`);
    setDetail(res);
  }

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId).catch((e) => setError(e.message));
    } else {
      loadList().catch((e) => setError(e.message));
    }
  }, [selectedId]);

  async function handleAddLabourer(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await api.post('/labour', {
        name: newName,
        mobile: newMobile,
        notes: newNotes,
      });
      setNewName('');
      setNewMobile('');
      setNewNotes('');
      setTxLabourerId(res.labourer._id);
      setSuccess('Labourer added to master.');
      await loadList();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleTxSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await api.post('/labour/transactions', {
        labourerId: selectedId || txLabourerId,
        type: txType,
        transactionDate: txDate,
        amount: txAmount,
        account: txAccount,
        notes: txNotes,
      });
      setTxAmount('');
      setTxNotes('');
      setSuccess(
        txType === 'ADVANCE'
          ? 'Labour advance recorded (linked Business Expense automatically created).'
          : 'Labour payment/settlement recorded (outstanding reduced without duplicate expense).'
      );
      if (selectedId) await loadDetail(selectedId);
      else await loadList();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTx(txId) {
    if (!window.confirm('Delete this labour transaction?')) return;
    setError('');
    try {
      await api.del(`/labour/transactions/${txId}`);
      setSuccess('Labour transaction deleted.');
      if (selectedId) await loadDetail(selectedId);
    } catch (err) {
      setError(err.message);
    }
  }

  if (selectedId && detail) {
    return (
      <div className="stack">
        <div className="row-between">
          <button className="btn btn-outline btn-sm" onClick={() => setSelectedId(null)}>
            <ArrowLeft size={15} /> Back to Labour Ledger
          </button>
        </div>

        {error && <div className="alert-banner alert-error">{error}</div>}
        {success && <div className="alert-banner alert-success">{success}</div>}

        <div className="card">
          <div className="grid grid-4">
            <div>
              <div className="stat-label">Labourer</div>
              <div className="stat-value" style={{ fontSize: 19 }}>{detail.labourer.name}</div>
              <div className="stat-sub">{detail.labourer.mobile || 'No mobile'}</div>
            </div>
            <div>
              <div className="stat-label">Advance Taken</div>
              <div className="stat-value">{formatINR(detail.totalAdvance)}</div>
            </div>
            <div>
              <div className="stat-label">Payments Made</div>
              <div className="stat-value text-green">{formatINR(detail.totalPayment)}</div>
            </div>
            <div>
              <div className="stat-label">Current Outstanding</div>
              <div className="stat-value text-amber">{formatINR(detail.outstanding)}</div>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Record Advance or Payment for {detail.labourer.name}</h3>
          </div>
          <form onSubmit={handleTxSubmit} className="form-grid" style={{ alignItems: 'end' }}>
            <div className="field">
              <label>Transaction Type</label>
              <select value={txType} onChange={(e) => setTxType(e.target.value)}>
                <option value="ADVANCE">Advance Taken (Increases Outstanding)</option>
                <option value="PAYMENT">Payment Made (Reduces Outstanding)</option>
              </select>
            </div>
            <div className="field">
              <label>Date</label>
              <input type="date" required value={txDate} onChange={(e) => setTxDate(e.target.value)} />
            </div>
            <div className="field">
              <label>Amount (₹)</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Account</label>
              <select value={txAccount} onChange={(e) => setTxAccount(e.target.value)}>
                <option value="Cash">Cash</option>
                <option value="Bank">Bank</option>
              </select>
            </div>
            <div className="field">
              <label>Notes</label>
              <input value={txNotes} onChange={(e) => setTxNotes(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Plus size={15} /> Save
            </button>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Transaction History</h3>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th className="num">Advance Taken</th>
                  <th className="num">Payment Made</th>
                  <th>Account</th>
                  <th>Notes</th>
                  <th className="num">Outstanding</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {detail.history.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-muted">No transactions recorded.</td>
                  </tr>
                ) : (
                  detail.history.map((h) => (
                    <tr key={h._id}>
                      <td>{h.transactionDate}</td>
                      <td>
                        <span className={`badge ${h.type === 'ADVANCE' ? 'badge-amber' : 'badge-green'}`}>
                          {h.type}
                        </span>
                      </td>
                      <td className="num">{formatINR(h.advanceTaken)}</td>
                      <td className="num text-green">{formatINR(h.paymentMade)}</td>
                      <td>{h.account}</td>
                      <td>{h.notes || '-'}</td>
                      <td className="num"><strong>{formatINR(h.outstandingAfter)}</strong></td>
                      <td>
                        <button
                          className="btn btn-sm btn-danger"
                          onClick={() => handleDeleteTx(h._id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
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

  return (
    <div className="stack">
      <div className="alert-banner alert-warning">
        Labour Advances automatically create a linked Business Expense (so you must NOT re-enter them manually in Expenses). No wage/attendance/hours calculations are performed.
      </div>

      {error && <div className="alert-banner alert-error">{error}</div>}
      {success && <div className="alert-banner alert-success">{success}</div>}

      <div className="grid grid-2">
        {/* Add Labourer */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title"><Hammer size={16} /> Add New Labourer</h3>
          </div>
          <form onSubmit={handleAddLabourer} className="stack">
            <div className="form-grid">
              <div className="field">
                <label>Labourer Name</label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Ramesh"
                />
              </div>
              <div className="field">
                <label>Mobile (Optional)</label>
                <input
                  value={newMobile}
                  onChange={(e) => setNewMobile(e.target.value)}
                  placeholder="10-digit mobile"
                />
              </div>
            </div>
            <div className="field">
              <label>Notes (Optional)</label>
              <input value={newNotes} onChange={(e) => setNewNotes(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-dark" disabled={busy}>
              <Plus size={15} /> Add Labourer
            </button>
          </form>
        </div>

        {/* Record Advance / Payment */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Record Labour Advance / Payment</h3>
          </div>
          <form onSubmit={handleTxSubmit} className="stack">
            <div className="form-grid">
              <div className="field">
                <label>Labourer</label>
                <select
                  required
                  value={txLabourerId}
                  onChange={(e) => setTxLabourerId(e.target.value)}
                >
                  <option value="">-- Select labourer --</option>
                  {listData?.labourers.map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.name} (Out: {formatINR(l.outstanding)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Type</label>
                <select value={txType} onChange={(e) => setTxType(e.target.value)}>
                  <option value="ADVANCE">Advance Taken</option>
                  <option value="PAYMENT">Payment Made</option>
                </select>
              </div>
              <div className="field">
                <label>Date</label>
                <input type="date" required value={txDate} onChange={(e) => setTxDate(e.target.value)} />
              </div>
              <div className="field">
                <label>Amount (₹)</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Account</label>
                <select value={txAccount} onChange={(e) => setTxAccount(e.target.value)}>
                  <option value="Cash">Cash</option>
                  <option value="Bank">Bank</option>
                </select>
              </div>
              <div className="field">
                <label>Notes</label>
                <input value={txNotes} onChange={(e) => setTxNotes(e.target.value)} />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Plus size={15} /> Save Transaction
            </button>
          </form>
        </div>
      </div>

      {/* Labour List */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Labour Ledger Summary</h3>
          {listData && (
            <span className="badge badge-amber">
              Total Outstanding: {formatINR(listData.totalLabourOutstanding)} ({listData.labourersWithOutstandingCount} labourer(s))
            </span>
          )}
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Labourer</th>
                <th>Mobile</th>
                <th className="num">Total Advances</th>
                <th className="num">Payments Made</th>
                <th className="num">Outstanding</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {!listData ? (
                <tr>
                  <td colSpan={6}>Loading...</td>
                </tr>
              ) : listData.labourers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-muted">No labourers added yet.</td>
                </tr>
              ) : (
                listData.labourers.map((l) => (
                  <tr key={l._id}>
                    <td><strong>{l.name}</strong></td>
                    <td>{l.mobile || '-'}</td>
                    <td className="num">{formatINR(l.totalAdvance)}</td>
                    <td className="num text-green">{formatINR(l.totalPayment)}</td>
                    <td className="num text-amber"><strong>{formatINR(l.outstanding)}</strong></td>
                    <td>
                      <button
                        className="btn btn-sm btn-outline"
                        onClick={() => setSelectedId(l._id)}
                      >
                        View History
                      </button>
                    </td>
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
