import React, { useState } from 'react';
import { useAuth } from '../context/authStore';

export function LoginPage() {
  const { login, branding } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err.message || 'Login failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card anim-pop">
        <div className="row" style={{ marginBottom: 18 }}>
          <img src="/logo.png" alt={branding.businessName} className="brand-logo-img brand-logo-lg" />
          <div>
            <h1 style={{ margin: 0, fontSize: 21, letterSpacing: '-0.02em' }}>
              {branding.businessName}
            </h1>
            <div style={{ fontSize: 12.5, color: 'var(--text-light)', marginTop: 2 }}>
              Cement Bricks Factory
            </div>
          </div>
        </div>

        <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-muted)' }}>
          Sign in to manage production, stock, sales, ledgers &amp; accounts from anywhere.
        </p>

        {error && (
          <div className="alert-banner alert-error" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="stack">
          <div className="field">
            <label>Admin Email ID</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter admin email"
            />
          </div>
          <div className="field">
            <label>Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy} style={{ width: '100%', padding: '11px 16px' }}>
            {busy ? 'Signing in...' : 'Sign In to Dashboard'}
          </button>
        </form>
      </div>
    </div>
  );
}
