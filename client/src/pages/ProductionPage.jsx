import React, { useEffect, useState } from 'react';
import { Edit2, Factory, Plus, Trash2 } from 'lucide-react';
import { api, formatNum, getTodayLocalIso } from '../api/client';

export function ProductionPage() {
  const [settings, setSettings] = useState({ bricksPerPunch4Inch: 8, bricksPerPunch6Inch: 5 });
  const [stock, setStock] = useState(null);
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState(null);
  const [period, setPeriod] = useState('monthly');
  const [brickFilter, setBrickFilter] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [productionDate, setProductionDate] = useState(getTodayLocalIso());
  const [brickType, setBrickType] = useState('6-inch');
  const [punches, setPunches] = useState('');
  const [customBpp, setCustomBpp] = useState(null);
  const [customTotalBricks, setCustomTotalBricks] = useState(null);
  const [cementBagsUsed, setCementBagsUsed] = useState('');
  const [totalLabour, setTotalLabour] = useState('');
  const [notes, setNotes] = useState('');
  const [editingHistoricalBpp, setEditingHistoricalBpp] = useState(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function loadAll() {
    const [setRes, stockRes, prodRes] = await Promise.all([
      api.get('/settings'),
      api.get('/reports/stock'),
      api.get(`/production?period=${period}&brickType=${brickFilter}`),
    ]);
    setSettings(setRes.settings);
    setStock(stockRes);
    setEntries(prodRes.entries);
    setSummary(prodRes.summary);
  }

  useEffect(() => {
    loadAll().catch((e) => setError(e.message));
  }, [period, brickFilter]);

  const settingBpp =
    editingId && editingHistoricalBpp
      ? editingHistoricalBpp
      : brickType === '4-inch'
      ? settings.bricksPerPunch4Inch
      : settings.bricksPerPunch6Inch;

  const activeBpp = customBpp !== null ? customBpp : String(settingBpp);
  const calculatedTotal =
    customTotalBricks !== null
      ? customTotalBricks
      : punches
      ? String((Number(punches) || 0) * (Number(activeBpp) || 0))
      : '';

  function resetForm() {
    setEditingId(null);
    setEditingHistoricalBpp(null);
    setProductionDate(getTodayLocalIso());
    setBrickType('6-inch');
    setPunches('');
    setCustomBpp(null);
    setCustomTotalBricks(null);
    setCementBagsUsed('');
    setTotalLabour('');
    setNotes('');
  }

  function startEdit(entry) {
    setEditingId(entry._id);
    setEditingHistoricalBpp(entry.bricksPerPunch);
    setProductionDate(entry.productionDate);
    setBrickType(entry.brickType);
    setPunches(String(entry.punches));
    setCustomBpp(String(entry.bricksPerPunch));
    setCustomTotalBricks(String(entry.totalBricks));
    setCementBagsUsed(String(entry.cementBagsUsed));
    setTotalLabour(String(entry.totalLabour));
    setNotes(entry.notes || '');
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
        productionDate,
        brickType,
        punches: Number(punches),
        bricksPerPunch: Number(activeBpp),
        totalBricks: Number(calculatedTotal),
        cementBagsUsed: Number(cementBagsUsed),
        totalLabour: Number(totalLabour),
        notes,
      };
      if (editingId) {
        await api.put(`/production/${editingId}`, payload);
        setSuccess('Production entry updated and stock recalculated.');
      } else {
        await api.post('/production', payload);
        setSuccess('Production entry saved. Brick stock increased and cement stock deducted.');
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
    if (!window.confirm('Delete this production entry and reverse its brick/cement stock impact?')) return;
    setError('');
    setSuccess('');
    try {
      await api.del(`/production/${id}`);
      setSuccess('Production entry deleted and stock restored.');
      if (editingId === id) resetForm();
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="stack">
      {/* Live Stock Context */}
      {stock && (
        <div className="grid grid-3">
          <div className={`card ${stock.alerts.lowCement ? 'card-alert-red' : ''}`}>
            <div className="stat-label">Available Cement Stock</div>
            <div className={`stat-value ${stock.alerts.lowCement ? 'text-red' : ''}`}>
              {formatNum(stock.cement.bags)} bags
            </div>
            <div className="stat-sub">Production is blocked if cement stock is insufficient</div>
          </div>
          <div className={`card ${stock.alerts.lowBricks6Inch ? 'card-alert-red' : ''}`}>
            <div className="stat-label">6-Inch Brick Stock</div>
            <div className="stat-value">{formatNum(stock.bricks.sixInch)}</div>
            <div className="stat-sub">Setting: {settings.bricksPerPunch6Inch} bricks / punch</div>
          </div>
          <div className={`card ${stock.alerts.lowBricks4Inch ? 'card-alert-red' : ''}`}>
            <div className="stat-label">4-Inch Brick Stock</div>
            <div className="stat-value">{formatNum(stock.bricks.fourInch)}</div>
            <div className="stat-sub">Setting: {settings.bricksPerPunch4Inch} bricks / punch</div>
          </div>
        </div>
      )}

      {/* Production Entry Form */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Factory size={16} /> {editingId ? 'Edit Production Entry' : 'New Production Entry'}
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
          <div className="form-grid">
            <div className="field">
              <label>Production Date</label>
              <input
                type="date"
                required
                value={productionDate}
                onChange={(e) => setProductionDate(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Brick Type (1 type per entry)</label>
              <select
                value={brickType}
                onChange={(e) => {
                  setBrickType(e.target.value);
                  setEditingHistoricalBpp(null);
                  setCustomBpp(null);
                  setCustomTotalBricks(null);
                }}
              >
                <option value="6-inch">6-inch Bricks</option>
                <option value="4-inch">4-inch Bricks</option>
              </select>
            </div>

            <div className="field">
              <label>Bricks per Punch (Editable)</label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={activeBpp}
                onChange={(e) => {
                  setCustomBpp(e.target.value);
                  setCustomTotalBricks(null);
                }}
              />
            </div>

            <div className="field">
              <label>Number of Punches</label>
              <input
                type="number"
                min="1"
                step="1"
                required
                placeholder="e.g. 300"
                value={punches}
                onChange={(e) => {
                  setPunches(e.target.value);
                  setCustomTotalBricks(null);
                }}
              />
            </div>

            <div className="field">
              <label>Total Bricks Produced (Auto / Editable)</label>
              <input
                type="number"
                min="1"
                step="1"
                required
                placeholder="Auto-calculated"
                value={calculatedTotal}
                onChange={(e) => setCustomTotalBricks(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Cement Bags Used</label>
              <input
                type="number"
                min="0"
                step="1"
                required
                placeholder="e.g. 35"
                value={cementBagsUsed}
                onChange={(e) => setCementBagsUsed(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Total Labour Count</label>
              <input
                type="number"
                min="0"
                step="1"
                required
                placeholder="e.g. 9"
                value={totalLabour}
                onChange={(e) => setTotalLabour(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Notes (Optional)</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Shift / remarks"
              />
            </div>
          </div>

          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Plus size={16} /> {busy ? 'Saving...' : editingId ? 'Update Production' : 'Save Production'}
            </button>
          </div>
        </form>
      </div>

      {/* Production History */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Production History</h3>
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
              value={brickFilter}
              onChange={(e) => setBrickFilter(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border-strong)' }}
            >
              <option value="">All Types</option>
              <option value="6-inch">6-inch</option>
              <option value="4-inch">4-inch</option>
            </select>
          </div>
        </div>

        {summary && (
          <div className="row" style={{ marginBottom: 12 }}>
            <span className="badge badge-slate">Entries: {summary.count}</span>
            <span className="badge badge-blue">Total Produced: {formatNum(summary.totalBricks)}</span>
            <span className="badge badge-slate">6-inch: {formatNum(summary.total6Inch)}</span>
            <span className="badge badge-slate">4-inch: {formatNum(summary.total4Inch)}</span>
            <span className="badge badge-amber">Cement Used: {formatNum(summary.totalCementBags)} bags</span>
          </div>
        )}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Brick Type</th>
                <th className="num">Bricks / Punch</th>
                <th className="num">Punches</th>
                <th className="num">Total Production</th>
                <th className="num">Cement Used</th>
                <th className="num">Total Labour</th>
                <th>Notes</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-muted">No production entries found for this filter.</td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry._id}>
                    <td>{entry.productionDate}</td>
                    <td>
                      <span className="badge badge-blue">{entry.brickType}</span>
                    </td>
                    <td className="num">{entry.bricksPerPunch}</td>
                    <td className="num">{formatNum(entry.punches)}</td>
                    <td className="num"><strong>{formatNum(entry.totalBricks)}</strong></td>
                    <td className="num">{formatNum(entry.cementBagsUsed)} bags</td>
                    <td className="num">{formatNum(entry.totalLabour)}</td>
                    <td>{entry.notes || '-'}</td>
                    <td>
                      <div className="row">
                        <button className="btn btn-sm btn-outline" onClick={() => startEdit(entry)}>
                          <Edit2 size={13} />
                        </button>
                        <button className="btn btn-sm btn-danger" onClick={() => handleDelete(entry._id)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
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
