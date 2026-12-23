import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, Users } from 'lucide-react';
import { api, formatINR, formatNum, getTodayLocalIso } from '../api/client';

export function CustomersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('id');

  const [listData, setListData] = useState(null);
  const [includeZero, setIncludeZero] = useState(false);
  const [detail, setDetail] = useState(null);

  // Receive Payment modal/form (no sale selection required per locked FIFO rule)
  const [showPayModal, setShowPayModal] = useState(false);
  const [payCustomerId, setPayCustomerId] = useState('');
  const [payDate, setPayDate] = useState(getTodayLocalIso());
  const [payAmount, setPayAmount] = useState('');
  const [payAccount, setPayAccount] = useState('Cash');
  const [payNotes, setPayNotes] = useState('');

  // New Customer modal
  const [showNewModal, setShowNewModal] = useState(false);
  const [newCust, setNewCust] = useState({
    name: '',
    mobile: '',
    village: '',
    openingBalance: '0',
    openingDate: getTodayLocalIso(),
  });

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadList() {
    const res = await api.get(`/customers?includeZero=${includeZero}`);
    setListData(res);
  }

  async function loadDetail(id) {
    const res = await api.get(`/customers/${id}`);
    setDetail(res);
  }

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId).catch((e) => setError(e.message));
    } else {
      setDetail(null);
      loadList().catch((e) => setError(e.message));
    }
  }, [selectedId, includeZero]);

  async function handleReceivePayment(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await api.post('/customers/payments', {
        customerId: payCustomerId,
        paymentDate: payDate,
        amount: payAmount,
        account: payAccount,
        notes: payNotes,
      });
      setShowPayModal(false);
      setPayAmount('');
      setPayNotes('');
      setSuccess('Customer payment recorded and internally allocated FIFO.');
      if (selectedId) await loadDetail(selectedId);
      else await loadList();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateCustomer(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.post('/customers', newCust);
      setShowNewModal(false);
      setNewCust({
        name: '',
        mobile: '',
        village: '',
        openingBalance: '0',
        openingDate: getTodayLocalIso(),
      });
      setSuccess('Customer created.');
      await loadList();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePayment(paymentId) {
    if (!window.confirm('Delete this customer payment and restore customer outstanding?')) return;
    setError('');
    try {
      await api.del(`/customers/payments/${paymentId}`);
      setSuccess('Customer payment deleted.');
      if (selectedId) await loadDetail(selectedId);
    } catch (err) {
      setError(err.message);
    }
  }

  if (selectedId && detail) {
    return (
      <div className="stack">
        <div className="row-between">
          <button
            className="btn btn-outline btn-sm"
            onClick={() => setSearchParams({})}
          >
            <ArrowLeft size={15} /> Back to Customer Outstanding List
          </button>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => {
              setPayCustomerId(detail.customer._id);
              setShowPayModal(true);
            }}
          >
            <Plus size={15} /> Receive Payment
          </button>
        </div>

        {error && <div className="alert-banner alert-error">{error}</div>}
        {success && <div className="alert-banner alert-success">{success}</div>}

        <div className="card">
          <div className="grid grid-4">
            <div>
              <div className="stat-label">Customer</div>
              <div className="stat-value" style={{ fontSize: 19 }}>{detail.customer.name}</div>
              <div className="stat-sub">
                {detail.customer.mobile ? `${detail.customer.mobile} • ` : ''}{detail.customer.village}
              </div>
            </div>
            <div>
              <div className="stat-label">Current Total Outstanding</div>
              <div className="stat-value text-amber">{formatINR(detail.totalOutstanding)}</div>
              {Number(detail.creditAdvance) > 0 && (
                <div className="stat-sub text-green">
                  Credit Advance: {formatINR(detail.creditAdvance)}
                </div>
              )}
            </div>
            <div>
              <div className="stat-label">Opening + Total Billed</div>
              <div className="stat-value" style={{ fontSize: 18 }}>
                {formatINR(Number(detail.openingBalance) + Number(detail.totalBilledSales))}
              </div>
              <div className="stat-sub">Opening: {formatINR(detail.openingBalance)}</div>
            </div>
            <div>
              <div className="stat-label">Total Paid (At Sale + Later)</div>
              <div className="stat-value text-green" style={{ fontSize: 18 }}>
                {formatINR(Number(detail.totalInitialPaid) + Number(detail.totalStandalonePaid))}
              </div>
            </div>
          </div>
        </div>

        {/* Unpaid Sales & FIFO Due By Days Ageing */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Unpaid Invoices &amp; Due By Days (Internal FIFO)</h3>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Reference</th>
                  <th className="num">Original Bill</th>
                  <th className="num">Remaining Due</th>
                  <th className="num">Due By Days</th>
                </tr>
              </thead>
              <tbody>
                {detail.unpaidBuckets.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-muted">No unpaid balances.</td>
                  </tr>
                ) : (
                  detail.unpaidBuckets.map((b) => (
                    <tr key={b.id}>
                      <td>{b.date}</td>
                      <td>{b.type === 'OPENING' ? 'Opening Receivable' : `Sale #${b.invoiceNo}`}</td>
                      <td className="num">{formatINR(b.totalBill)}</td>
                      <td className="num text-amber"><strong>{formatINR(b.remainingDue)}</strong></td>
                      <td className="num">
                        <span className={`badge ${b.dueByDays >= 30 ? 'badge-red' : 'badge-amber'}`}>
                          {b.dueByDays} days
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Complete Sale & Payment History */}
        <div className="grid grid-2">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Sale History</h3>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Sale</th>
                    <th>Date</th>
                    <th className="num">Total Bill</th>
                    <th className="num">Paid at Sale</th>
                    <th className="num">Remaining Due</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.sales.map((s) => (
                    <tr key={s._id}>
                      <td><strong>#{s.invoiceNo}</strong></td>
                      <td>{s.saleDate}</td>
                      <td className="num">{formatINR(s.totalBill)}</td>
                      <td className="num text-green">{formatINR(s.amountReceived)}</td>
                      <td className="num text-amber">{formatINR(s.remainingDue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Later Payment History</h3>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Account</th>
                    <th className="num">Amount</th>
                    <th>Notes</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {detail.payments.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-muted">No standalone payments recorded.</td>
                    </tr>
                  ) : (
                    detail.payments.map((p) => (
                      <tr key={p._id}>
                        <td>{p.paymentDate}</td>
                        <td><span className="badge badge-slate">{p.account}</span></td>
                        <td className="num text-green"><strong>{formatINR(p.amount)}</strong></td>
                        <td>{p.notes || '-'}</td>
                        <td>
                          <button
                            className="btn btn-sm btn-danger"
                            onClick={() => handleDeletePayment(p._id)}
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

        {/* Chronological Traceability Timeline */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Complete Ledger Timeline</h3>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Event</th>
                  <th className="num">Billed (+)</th>
                  <th className="num">Paid (-)</th>
                  <th className="num">Resulting Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {detail.timeline.map((t) => (
                  <tr key={`${t.type}-${t.id}`}>
                    <td>{t.date}</td>
                    <td>{t.description}</td>
                    <td className="num">{formatINR(t.debit)}</td>
                    <td className="num text-green">{formatINR(t.credit)}</td>
                    <td className="num">
                      <strong>{formatINR(t.resultingOutstanding)}</strong>
                      {Number(t.resultingCredit) > 0 && (
                        <div className="text-green" style={{ fontSize: 11 }}>
                          Credit: {formatINR(t.resultingCredit)}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {showPayModal && (
          <PaymentModal
            customers={[detail.customer]}
            customerId={payCustomerId}
            setCustomerId={setPayCustomerId}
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
            onSubmit={handleReceivePayment}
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
            <h3 className="card-title"><Users size={16} /> Customer Outstanding Ledger</h3>
            <div style={{ fontSize: 12.5, color: 'var(--text-light)' }}>
              Click any customer to view full sale/payment history and FIFO Due By Days ageing.
            </div>
          </div>
          <div className="row">
            <label className="row" style={{ fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={includeZero}
                onChange={(e) => setIncludeZero(e.target.checked)}
              />
              Show settled customers (₹0)
            </label>
            <button className="btn btn-outline btn-sm" onClick={() => setShowNewModal(true)}>
              <Plus size={14} /> Add Customer
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                setPayCustomerId(listData?.customers[0]?._id || '');
                setShowPayModal(true);
              }}
            >
              <Plus size={14} /> Receive Payment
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
                <th>Customer Name</th>
                <th>Phone Number</th>
                <th>Village</th>
                <th className="num">Max Due Days</th>
                <th className="num">Total Outstanding</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {!listData ? (
                <tr>
                  <td colSpan={7}>Loading customer ledger...</td>
                </tr>
              ) : listData.customers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-muted">No customers with outstanding balances.</td>
                </tr>
              ) : (
                <>
                  {listData.customers.map((c, idx) => (
                    <tr key={c._id}>
                      <td>{idx + 1}</td>
                      <td>
                        <button
                          className="btn btn-sm btn-outline"
                          style={{ border: 'none', padding: 0, color: 'var(--blue)', fontWeight: 700 }}
                          onClick={() => setSearchParams({ id: c._id })}
                        >
                          {c.name}
                        </button>
                      </td>
                      <td>{c.mobile || '-'}</td>
                      <td>{c.village}</td>
                      <td className="num">
                        {c.maxDueDays > 0 ? (
                          <span className={`badge ${c.maxDueDays >= 30 ? 'badge-red' : 'badge-amber'}`}>
                            {formatNum(c.maxDueDays)} days
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="num text-amber">
                        <strong>{formatINR(c.totalOutstanding)}</strong>
                        {Number(c.creditAdvance) > 0 && (
                          <div className="text-green" style={{ fontSize: 11.5 }}>
                            Advance Credit: {formatINR(c.creditAdvance)}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="row">
                          <button
                            className="btn btn-sm btn-outline"
                            onClick={() => setSearchParams({ id: c._id })}
                          >
                            Ledger
                          </button>
                          <button
                            className="btn btn-sm btn-primary"
                            onClick={() => {
                              setPayCustomerId(c._id);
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
                    <td colSpan={5}>Total Customer Outstanding</td>
                    <td className="num text-amber">{formatINR(listData.totalCustomerOutstanding)}</td>
                    <td></td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showPayModal && listData && (
        <PaymentModal
          customers={listData.customers}
          customerId={payCustomerId}
          setCustomerId={setPayCustomerId}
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
          onSubmit={handleReceivePayment}
        />
      )}

      {showNewModal && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <div className="card-header">
              <h3 className="card-title">Add New Customer (with Optional Opening Balance)</h3>
              <button className="btn btn-sm btn-outline" onClick={() => setShowNewModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleCreateCustomer} className="stack">
              <div className="field">
                <label>Customer Name</label>
                <input
                  required
                  value={newCust.name}
                  onChange={(e) => setNewCust({ ...newCust, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Mobile Number (Optional, 10 digits)</label>
                <input
                  value={newCust.mobile}
                  onChange={(e) => setNewCust({ ...newCust, mobile: e.target.value })}
                  placeholder="Optional (e.g. 9876543210)"
                />
              </div>
              <div className="field">
                <label>Village</label>
                <input
                  required
                  value={newCust.village}
                  onChange={(e) => setNewCust({ ...newCust, village: e.target.value })}
                />
              </div>
              <div className="form-grid">
                <div className="field">
                  <label>Go-Live Opening Balance (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newCust.openingBalance}
                    onChange={(e) => setNewCust({ ...newCust, openingBalance: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Opening Date</label>
                  <input
                    type="date"
                    value={newCust.openingDate}
                    onChange={(e) => setNewCust({ ...newCust, openingDate: e.target.value })}
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Saving...' : 'Create Customer'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function PaymentModal({
  customers,
  customerId,
  setCustomerId,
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
          <h3 className="card-title">Receive Customer Payment</h3>
          <button className="btn btn-sm btn-outline" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="alert-banner alert-warning" style={{ marginBottom: 12 }}>
          No specific sale selection needed — payment reduces Total Customer Outstanding and allocates oldest bills automatically (FIFO).
        </div>
        <form onSubmit={onSubmit} className="stack">
          <div className="field">
            <label>Customer</label>
            <select required value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">-- Select customer --</option>
              {customers.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}{c.mobile ? ` (${c.mobile})` : ''}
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
              <label>Amount Received (₹)</label>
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
            {busy ? 'Recording...' : 'Record Payment'}
          </button>
        </form>
      </div>
    </div>
  );
}
