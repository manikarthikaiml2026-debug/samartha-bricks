import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  Boxes,
  CalendarDays,
  Factory,
  Hammer,
  LayoutDashboard,
  LogOut,
  Menu,
  PackagePlus,
  Receipt,
  Settings as SettingsIcon,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/authStore';

const NAV_ITEMS = [
  { section: 'Overview' },
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/daily', label: "Today's Details", icon: CalendarDays },

  { section: 'Operations' },
  { to: '/sales', label: 'Sales', icon: ShoppingCart },
  { to: '/production', label: 'Production', icon: Factory },
  { to: '/procurement', label: 'Procurement / Purchases', icon: PackagePlus },
  { to: '/inventory', label: 'Stock / Inventory', icon: Boxes },

  { section: 'Ledgers' },
  { to: '/customers', label: 'Customer Outstanding', icon: Users },
  { to: '/suppliers', label: 'Supplier Outstanding', icon: Truck },
  { to: '/labour', label: 'Labour Ledger', icon: Hammer },

  { section: 'Finance & Reports' },
  { to: '/expenses', label: 'Expenses', icon: Receipt },
  { to: '/cashbook', label: 'Cash Book', icon: Wallet },
  { to: '/reports', label: 'Reports / P&L', icon: BarChart3 },
  { to: '/settings', label: 'Settings & Opening', icon: SettingsIcon },
];

const TITLES = {
  '/': 'Dashboard',
  '/daily': "Today's Details — Daily Business Summary",
  '/sales': 'Sales Module',
  '/production': 'Production Module',
  '/procurement': 'Procurement / Material Purchases',
  '/inventory': 'Stock / Inventory',
  '/customers': 'Customer Outstanding Ledger',
  '/suppliers': 'Supplier Outstanding Ledger',
  '/labour': 'Labour Ledger',
  '/expenses': 'Expenses Module',
  '/cashbook': 'Cash Book (Cash & Bank)',
  '/reports': 'Business & Transport P&L Reports',
  '/settings': 'Settings & Opening Balances',
};

export function Layout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, logout, branding } = useAuth();
  const location = useLocation();
  const pageTitle = TITLES[location.pathname] || branding.businessName;
  const servingLabel = branding.servingSince
    ? `Serving Since ${branding.servingSince}`
    : 'Serving Quality Bricks';

  return (
    <div className="erp-shell">
      {sidebarOpen && (
        <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />
      )}

      <aside className={`erp-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="erp-brand">
          <img src="/logo.png" alt={branding.businessName} className="brand-logo-img" />
          <div className="erp-brand-text" style={{ flex: 1 }}>
            <h1>{branding.businessName}</h1>
            <span>{servingLabel}</span>
          </div>
          {sidebarOpen && (
            <button
              className="btn btn-sm btn-outline"
              style={{ padding: 4, color: '#fff', borderColor: '#475569', background: 'transparent' }}
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <nav className="erp-nav">
          {NAV_ITEMS.map((item, idx) => {
            if (item.section) {
              return (
                <div key={`sec-${idx}`} className="erp-nav-section">
                  {item.section}
                </div>
              );
            }
            const Icon = item.icon || BookOpen;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) => `erp-nav-link ${isActive ? 'active' : ''}`}
                onClick={() => setSidebarOpen(false)}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div style={{ padding: '12px 14px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 8 }}>
            Signed in as <strong style={{ color: '#fff' }}>{user?.name || 'Admin'}</strong>
          </div>
          <button
            className="btn btn-sm btn-outline"
            style={{ width: '100%', background: 'rgba(255,255,255,0.06)', color: '#fff', borderColor: '#334155' }}
            onClick={logout}
          >
            <LogOut size={14} /> Logout
          </button>
        </div>
      </aside>

      <div className="erp-main-wrap">
        <header className="erp-topbar">
          <div className="erp-topbar-left">
            <button
              className="erp-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>
            <h2 className="erp-page-title">{pageTitle}</h2>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <span className="serving-pill hide-xs">{servingLabel}</span>
            <span className="badge badge-slate">Admin</span>
          </div>
        </header>

        <main key={location.pathname} className="erp-content page-enter">
          {children}
        </main>

        <nav className="mobile-bottom-nav" aria-label="Mobile quick navigation">
          <NavLink to="/" end className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
            <LayoutDashboard size={18} />
            <span>Dashboard</span>
          </NavLink>
          <NavLink to="/sales" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
            <ShoppingCart size={18} />
            <span>Sales</span>
          </NavLink>
          <NavLink to="/production" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
            <Factory size={18} />
            <span>Production</span>
          </NavLink>
          <NavLink to="/daily" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
            <CalendarDays size={18} />
            <span>Daily</span>
          </NavLink>
          <button
            type="button"
            className="mobile-nav-item"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={18} />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
