import React, { useEffect, useState } from 'react';
import { Settings as SettingsIcon } from 'lucide-react';
import { api, getTodayLocalIso } from '../api/client';
import { useAuth } from '../context/authStore';

export function SettingsPage() {
  const { refreshBranding } = useAuth();
  const [settingsForm, setSettingsForm] = useState({
    businessName: 'Samartha Bricks',
    servingSince: '',
    bricksPerPunch4Inch: '8',
    bricksPerPunch6Inch: '5',
    costPerBrick4Inch: '0.00',
    costPerBrick6Inch: '0.00',
  });
  const [openingForm, setOpeningForm] = useState({
    openingDate: getTodayLocalIso(),
    bricks4Inch: '0',
    bricks6Inch: '0',
    cementBags: '0',
    cashBalance: '0.00',
    bankBalance: '0.00',
  });
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get('/settings')
      .then((res) => {
        setSettingsForm({
          businessName: res.settings.businessName || 'Samartha Bricks',
          servingSince: res.settings.servingSince || '',
          bricksPerPunch4Inch: String(res.settings.bricksPerPunch4Inch),
          bricksPerPunch6Inch: String(res.settings.bricksPerPunch6Inch),
          costPerBrick4Inch: String(res.settings.costPerBrick4Inch),
          costPerBrick6Inch: String(res.settings.costPerBrick6Inch),
        });
        setOpeningForm({
          openingDate: res.openingBalances.openingDate,
          bricks4Inch: String(res.openingBalances.bricks4Inch),
          bricks6Inch: String(res.openingBalances.bricks6Inch),
          cementBags: String(res.openingBalances.cementBags),
          cashBalance: String(res.openingBalances.cashBalance),
          bankBalance: String(res.openingBalances.bankBalance),
        });
      })
      .catch((e) => setError(e.message));
  }, []);

  async function saveSettings(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await api.put('/settings', settingsForm);
      await refreshBranding();
      setSuccess('Business, Production & COGS settings updated. Historical records remain unchanged.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveOpening(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await api.put('/settings/opening-balances', openingForm);
      setSuccess('Go-live Opening Balances updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await api.put('/auth/password', pwForm);
      setPwForm({ currentPassword: '', newPassword: '' });
      setSuccess('Admin password updated successfully.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      {error && <div className="alert-banner alert-error">{error}</div>}
      {success && <div className="alert-banner alert-success">{success}</div>}

      <div className="grid grid-2">
        {/* Production & Cost Settings */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title"><SettingsIcon size={16} /> Business, Production &amp; Cost Settings</h3>
          </div>
          <form onSubmit={saveSettings} className="stack">
            <div className="alert-banner alert-warning">
              Changing Bricks per Punch or Standard Cost per Brick applies only to NEW entries; historical production &amp; sales records remain unchanged.
            </div>
            <div className="form-grid">
              <div className="field">
                <label>Business / App Name</label>
                <input
                  type="text"
                  required
                  value={settingsForm.businessName}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, businessName: e.target.value })
                  }
                />
              </div>
              <div className="field">
                <label>Serving Since (Year, e.g. 2018)</label>
                <input
                  type="text"
                  maxLength={40}
                  placeholder="e.g. 2018"
                  value={settingsForm.servingSince}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, servingSince: e.target.value })
                  }
                />
              </div>
              <div className="field">
                <label>4-Inch Bricks per Punch (Default: 8)</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={settingsForm.bricksPerPunch4Inch}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, bricksPerPunch4Inch: e.target.value })
                  }
                />
              </div>
              <div className="field">
                <label>6-Inch Bricks per Punch (Default: 5)</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={settingsForm.bricksPerPunch6Inch}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, bricksPerPunch6Inch: e.target.value })
                  }
                />
              </div>
              <div className="field">
                <label>4-Inch Standard Cost / Brick (₹ for COGS)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={settingsForm.costPerBrick4Inch}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, costPerBrick4Inch: e.target.value })
                  }
                />
              </div>
              <div className="field">
                <label>6-Inch Standard Cost / Brick (₹ for COGS)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={settingsForm.costPerBrick6Inch}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, costPerBrick6Inch: e.target.value })
                  }
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Save Settings
            </button>
          </form>
        </div>

        {/* Go-Live Opening Balances */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Go-Live Opening Balances</h3>
          </div>
          <form onSubmit={saveOpening} className="stack">
            <div className="alert-banner alert-warning">
              Record initial stock at go-live here (not as fake production/purchases). Opening Cash &amp; Bank default to ₹0 per locked rules.
            </div>
            <div className="form-grid">
              <div className="field">
                <label>Opening Date</label>
                <input
                  type="date"
                  required
                  value={openingForm.openingDate}
                  onChange={(e) => setOpeningForm({ ...openingForm, openingDate: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Opening 6-Inch Bricks</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={openingForm.bricks6Inch}
                  onChange={(e) => setOpeningForm({ ...openingForm, bricks6Inch: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Opening 4-Inch Bricks</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={openingForm.bricks4Inch}
                  onChange={(e) => setOpeningForm({ ...openingForm, bricks4Inch: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Opening Cement Bags</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={openingForm.cementBags}
                  onChange={(e) => setOpeningForm({ ...openingForm, cementBags: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Opening Cash Balance (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={openingForm.cashBalance}
                  onChange={(e) => setOpeningForm({ ...openingForm, cashBalance: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Opening Bank Balance (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={openingForm.bankBalance}
                  onChange={(e) => setOpeningForm({ ...openingForm, bankBalance: e.target.value })}
                />
              </div>
            </div>
            <button type="submit" className="btn btn-dark" disabled={busy}>
              Save Opening Balances
            </button>
          </form>
        </div>
      </div>

      {/* Change Admin Password */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Admin Security — Change Password</h3>
        </div>
        <form onSubmit={changePassword} className="form-grid" style={{ alignItems: 'end' }}>
          <div className="field">
            <label>Current Password</label>
            <input
              type="password"
              required
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
            />
          </div>
          <div className="field">
            <label>New Password (min 6 characters)</label>
            <input
              type="password"
              required
              minLength={6}
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
            />
          </div>
          <button type="submit" className="btn btn-outline" disabled={busy}>
            Update Password
          </button>
        </form>
      </div>
    </div>
  );
}
