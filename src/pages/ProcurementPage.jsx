// src/pages/ProcurementPage.jsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  RefreshCw,
  PackageCheck,
  ShoppingCart,
  Building2,
  UserCheck,
  UserX,
  IndianRupee,
  ArrowUpRight,
  AlertCircle,
  Lock,
  CheckCircle2,
  XCircle,
  Loader2,
  BarChart3,
  Clock,
  Layers,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

function formatCurrency(val) {
  const num = Number(val ?? 0);
  if (Number.isNaN(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

function formatDateTime(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function normalizeStatusBreakdown(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((item, idx) => {
    const rawStatus =
      item.status ?? item.name ?? item.label ?? item.state ?? `STATUS_${idx + 1}`;
    const label = String(rawStatus)
      .replace(/[_-]+/g, ' ')
      .toUpperCase();
    const count = Number(
      item.count ?? item.total ?? item.orders ?? item.vendors ?? item.value ?? 0
    );
    const amount =
      item.totalAmount !== undefined || item.amount !== undefined
        ? Number(item.totalAmount ?? item.amount ?? 0)
        : null;

    return {
      key: `${rawStatus}-${idx}`,
      label,
      count: Number.isNaN(count) ? 0 : count,
      amount: amount !== null && !Number.isNaN(amount) ? amount : null,
    };
  });
}

function normalizeProcurementData(raw = {}) {
  const overview = raw.overview || {};
  const modules = raw.modules || {};

  const poMod = modules.purchaseOrders || modules.purchase_orders || {};
  const vendorMod = modules.vendors || {};

  return {
    overview: {
      totalPurchaseOrders: Number(
        overview.totalPurchaseOrders ?? overview.total_purchase_orders ?? poMod.total ?? 0
      ),
      totalVendors: Number(
        overview.totalVendors ?? overview.total_vendors ?? vendorMod.total ?? 0
      ),
      activeVendors: Number(
        overview.activeVendors ?? overview.active_vendors ?? vendorMod.active ?? 0
      ),
      inactiveVendors: Number(
        overview.inactiveVendors ?? overview.inactive_vendors ?? vendorMod.inactive ?? 0
      ),
    },
    modules: {
      purchaseOrders: {
        available: poMod.available !== undefined ? Boolean(poMod.available) : true,
        total: Number(poMod.total ?? overview.totalPurchaseOrders ?? 0),
        byStatus: normalizeStatusBreakdown(poMod.byStatus ?? poMod.by_status),
        totalAmount: Number(poMod.totalAmount ?? poMod.total_amount ?? 0),
      },
      vendors: {
        available: vendorMod.available !== undefined ? Boolean(vendorMod.available) : true,
        total: Number(vendorMod.total ?? overview.totalVendors ?? 0),
        byStatus: normalizeStatusBreakdown(vendorMod.byStatus ?? vendorMod.by_status),
        active: Number(vendorMod.active ?? overview.activeVendors ?? 0),
        inactive: Number(vendorMod.inactive ?? overview.inactiveVendors ?? 0),
      },
    },
    generatedAt: raw.generatedAt ?? raw.generated_at ?? '',
  };
}

export function ProcurementPage({
  authBasePath = '/auth',
  summaryEndpoint = '/procurement/summary',
  purchaseOrdersRoute = '/procurement/purchase-orders',
  vendorsRoute = '/procurement/vendors',
}) {
  const navigate = useNavigate();

  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const cached = sessionStorage.getItem(USER_STORAGE_KEY);
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });
  const [verifying, setVerifying] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [summary, setSummary] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((type, message) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3800);
  }, []);

  const handleUnauthorized = useCallback(() => {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(USER_STORAGE_KEY);
    delete api.defaults.headers.common.Authorization;
    navigate('/login', { replace: true });
  }, [navigate]);

  const getAuthHeaders = useCallback(() => {
    const token = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const sidebarItems = useMemo(() => {
    return DEFAULT_SIDEBAR_ITEMS.map((section) =>
      section.id === 'procurement'
        ? { ...section, path: section.path || '/procurement' }
        : section
    );
  }, []);

  useEffect(() => {
    let isMounted = true;

    const verifySession = async () => {
      const token = sessionStorage.getItem(TOKEN_STORAGE_KEY);
      if (!token) {
        handleUnauthorized();
        return;
      }

      try {
        const res = await api.get(`${authBasePath}/validate`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (res.data?.success && res.data?.valid && res.data?.user) {
          api.defaults.headers.common.Authorization = `Bearer ${token}`;
          sessionStorage.setItem(USER_STORAGE_KEY, JSON.stringify(res.data.user));
          if (isMounted) setCurrentUser(res.data.user);
        } else {
          handleUnauthorized();
        }
      } catch {
        handleUnauthorized();
      } finally {
        if (isMounted) setVerifying(false);
      }
    };

    verifySession();
    return () => {
      isMounted = false;
    };
  }, [authBasePath, handleUnauthorized]);

  useEffect(() => {
    let lastHeartbeatAt = 0;

    const sendHeartbeat = async () => {
      const token = sessionStorage.getItem(TOKEN_STORAGE_KEY);
      if (!token) return;

      const now = Date.now();
      if (now - lastHeartbeatAt < HEARTBEAT_THROTTLE_MS) return;
      lastHeartbeatAt = now;

      try {
        await api.post(
          `${authBasePath}/heartbeat`,
          {},
          { headers: { Authorization: `Bearer ${token}` } }
        );
      } catch (err) {
        if (err?.response?.status === 401) {
          handleUnauthorized();
        }
      }
    };

    const eventsList = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    eventsList.forEach((evt) =>
      window.addEventListener(evt, sendHeartbeat, { passive: true })
    );
    return () => {
      eventsList.forEach((evt) => window.removeEventListener(evt, sendHeartbeat));
    };
  }, [authBasePath, handleUnauthorized]);

  const fetchProcurementSummary = useCallback(async () => {
    setLoadingSummary(true);
    setAccessDenied(false);
    try {
      const res = await api.get(summaryEndpoint, {
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
      });

      if (res.data?.success) {
        setSummary(normalizeProcurementData(res.data.data));
      } else {
        showToast(
          'error',
          res.data?.message || 'Unable to load procurement dashboard summary'
        );
      }
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401) {
        handleUnauthorized();
      } else if (status === 403) {
        setAccessDenied(true);
      } else {
        showToast(
          'error',
          err?.response?.data?.message || 'Failed to load procurement summary'
        );
      }
    } finally {
      setLoadingSummary(false);
    }
  }, [summaryEndpoint, getAuthHeaders, handleUnauthorized, showToast]);

  useEffect(() => {
    if (!verifying) {
      fetchProcurementSummary();
    }
  }, [verifying, fetchProcurementSummary]);

  const derivedMetrics = useMemo(() => {
    if (!summary) {
      return {
        activeVendorPct: 0,
        avgOrderValue: 0,
        maxPoStatusCount: 1,
        maxVendorStatusCount: 1,
      };
    }

    const totalVendors = summary.overview.totalVendors;
    const activeVendors = summary.overview.activeVendors;
    const totalOrders = summary.overview.totalPurchaseOrders;
    const totalPoAmount = summary.modules.purchaseOrders.totalAmount;

    const activeVendorPct =
      totalVendors > 0 ? Math.min(100, Math.round((activeVendors / totalVendors) * 100)) : 0;

    const avgOrderValue = totalOrders > 0 ? Math.round(totalPoAmount / totalOrders) : 0;

    const poCounts = summary.modules.purchaseOrders.byStatus.map((s) => s.count);
    const maxPoStatusCount = poCounts.length ? Math.max(1, ...poCounts) : 1;

    const vendorCounts = summary.modules.vendors.byStatus.map((s) => s.count);
    const maxVendorStatusCount = vendorCounts.length ? Math.max(1, ...vendorCounts) : 1;

    return {
      activeVendorPct,
      avgOrderValue,
      maxPoStatusCount,
      maxVendorStatusCount,
    };
  }, [summary]);

  const handleLogout = async () => {
    await logoutSession(authBasePath);
    navigate('/login', { replace: true });
  };

  if (verifying) {
    return (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          width: '100vw',
          height: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          backgroundColor: '#F4F7FB',
          fontFamily: "'Plus Jakarta Sans', sans-serif",
          color: '#0F172A',
        }}
      >
        <Loader2
          size={30}
          color="#1D4ED8"
          style={{ animation: 'spin 0.85s linear infinite' }}
        />
        <span style={{ fontSize: '14px', fontWeight: 600, color: '#64748B' }}>
          Loading Procurement Dashboard...
        </span>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <div className="sf-proc-shell">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        .sf-proc-shell {
          position: fixed;
          inset: 0;
          display: flex;
          width: 100vw;
          height: 100dvh;
          margin: 0;
          padding: 0;
          background-color: #F4F7FB;
          background-image:
            radial-gradient(at 92% 6%, rgba(59, 130, 246, 0.08) 0px, transparent 42%),
            radial-gradient(at 18% 94%, rgba(14, 165, 233, 0.07) 0px, transparent 45%);
          font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
          color: #0F172A;
          overflow: hidden;
        }

        .sf-proc-shell *,
        .sf-proc-shell *::before,
        .sf-proc-shell *::after {
          box-sizing: border-box;
          font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
        }

        .sf-proc-main {
          flex: 1;
          min-width: 0;
          height: 100dvh;
          display: flex;
          flex-direction: column;
          overflow-y: auto;
          overflow-x: hidden;
          -webkit-overflow-scrolling: touch;
        }

        /* SCOPED TOP BAR */
        .sf-proc-topbar {
          position: sticky;
          top: 0;
          z-index: 30;
          width: 100%;
          padding: 14px clamp(16px, 3vw, 32px);
          background: rgba(255, 255, 255, 0.94);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border-bottom: 1px solid #E2E8F0;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          flex-wrap: wrap;
          flex-shrink: 0;
        }

        .sf-proc-topbar-left {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          flex: 1 1 280px;
          min-width: 0;
        }

        .sf-proc-title-block {
          flex: 1;
          min-width: 0;
        }

        .sf-proc-title-row {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .sf-proc-mobile-menu-btn {
          display: none;
          width: 40px;
          height: 40px;
          border-radius: 11px;
          border: 1px solid #E2E8F0;
          background: #FFFFFF;
          color: #0F172A;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          flex-shrink: 0;
        }

        .sf-proc-page-title {
          font-size: clamp(1.1rem, 1.8vw, 1.38rem);
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
          margin: 0;
          line-height: 1.25;
        }

        .sf-proc-page-sub {
          font-size: 12.5px;
          color: #64748B;
          margin: 4px 0 0 0;
          line-height: 1.45;
        }

        .sf-proc-topbar-right {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-shrink: 0;
          flex-wrap: wrap;
        }

        .sf-proc-sync-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 6px 10px;
          border-radius: 9px;
          background: #F8FAFC;
          border: 1px solid #E2E8F0;
          font-size: 11.5px;
          font-weight: 600;
          color: #64748B;
          white-space: nowrap;
        }

        .sf-proc-code-badge {
          display: inline-flex;
          align-items: center;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 11px;
          font-weight: 800;
          color: #1D4ED8;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
          padding: 3px 8px;
          border-radius: 6px;
          white-space: nowrap;
        }

        .sf-proc-icon-btn {
          height: 38px;
          padding: 0 13px;
          border-radius: 10px;
          border: 1px solid #E2E8F0;
          background: #FFFFFF;
          color: #334155;
          font-size: 13px;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          cursor: pointer;
          transition: all 0.18s ease;
          white-space: nowrap;
        }

        .sf-proc-icon-btn:hover:not(:disabled) {
          background: #F8FAFC;
          border-color: #CBD5E1;
          color: #1D4ED8;
        }

        .sf-proc-icon-btn:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        .sf-proc-primary-btn {
          height: 40px;
          padding: 0 16px;
          border-radius: 11px;
          border: none;
          background: linear-gradient(135deg, #2563EB 0%, #1E3A8A 100%);
          color: #FFFFFF;
          font-size: 13.5px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          cursor: pointer;
          box-shadow: 0 6px 16px -4px rgba(29, 78, 216, 0.42);
          transition: transform 0.18s ease, box-shadow 0.18s ease;
          white-space: nowrap;
        }

        .sf-proc-primary-btn:hover:not(:disabled) {
          transform: translateY(-1px);
          box-shadow: 0 10px 22px -4px rgba(29, 78, 216, 0.5);
        }

        /* CONTENT AREA */
        .sf-proc-content {
          display: flex;
          flex-direction: column;
          width: 100%;
          min-width: 0;
          flex: 1 0 auto;
          padding: clamp(16px, 2.4vw, 26px) clamp(16px, 3vw, 32px);
          gap: 18px;
        }

        /* QUICK NAVIGATION LAUNCHPAD */
        .sf-proc-nav-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
        }

        .sf-proc-module-card {
          position: relative;
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 18px;
          padding: 18px 20px;
          box-shadow: 0 12px 30px -18px rgba(15, 23, 42, 0.08);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          cursor: pointer;
          text-align: left;
          transition: all 0.2s ease;
        }

        .sf-proc-module-card:hover {
          border-color: #93C5FD;
          transform: translateY(-2px);
          box-shadow: 0 18px 36px -18px rgba(29, 78, 216, 0.22);
        }

        /* KPI GRID (4 CARDS) */
        .sf-proc-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 14px;
        }

        .sf-proc-kpi-card {
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 16px;
          padding: 16px 18px;
          box-shadow: 0 10px 26px -16px rgba(15, 23, 42, 0.08);
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
        }

        .sf-proc-kpi-label {
          font-size: 11.5px;
          font-weight: 700;
          color: #64748B;
          text-transform: uppercase;
          letter-spacing: 0.03em;
        }

        .sf-proc-kpi-val {
          font-size: 24px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
          margin-top: 4px;
          line-height: 1.15;
        }

        .sf-proc-kpi-meta {
          font-size: 11.5px;
          font-weight: 600;
          color: #64748B;
          margin-top: 6px;
        }

        .sf-proc-kpi-icon {
          width: 42px;
          height: 42px;
          border-radius: 12px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        /* PANELS */
        .sf-proc-panel {
          position: relative;
          width: 100%;
          min-width: 0;
          background: #FFFFFF;
          border-radius: 20px;
          border: 1px solid #E2E8F0;
          box-shadow: 0 18px 40px -16px rgba(15, 23, 42, 0.07);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        .sf-proc-panel-top-bar {
          height: 4px;
          width: 100%;
          background: linear-gradient(90deg, #1E3A8A 0%, #2563EB 50%, #38BDF8 100%);
        }

        .sf-proc-panel-head {
          padding: 16px 20px;
          border-bottom: 1px solid #F1F5F9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }

        .sf-proc-panel-body {
          padding: 18px 20px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .sf-proc-split-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
        }

        .sf-proc-stat-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 9px 12px;
          border-radius: 11px;
          background: #F8FAFC;
          border: 1px solid #F1F5F9;
          font-size: 13px;
        }

        .sf-proc-dist-row {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .sf-proc-progress-track {
          width: 100%;
          height: 8px;
          border-radius: 999px;
          background: #F1F5F9;
          overflow: hidden;
        }

        .sf-proc-progress-fill {
          height: 100%;
          border-radius: 999px;
          background: linear-gradient(90deg, #2563EB 0%, #38BDF8 100%);
          transition: width 0.35s ease;
        }

        .sf-proc-badge {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 2.5px 9px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 800;
          letter-spacing: 0.02em;
          border: 1px solid transparent;
          white-space: nowrap;
        }

        .sf-proc-toast {
          position: fixed;
          bottom: 22px;
          right: 22px;
          z-index: 1200;
          padding: 12px 18px;
          border-radius: 14px;
          background: #0F172A;
          color: #FFFFFF;
          font-size: 13.5px;
          font-weight: 600;
          display: flex;
          align-items: center;
          gap: 10px;
          box-shadow: 0 16px 36px rgba(15, 23, 42, 0.28);
          animation: sfToastIn 0.25s ease;
        }

        @keyframes sfToastIn {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }

        @media (max-width: 1120px) {
          .sf-proc-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .sf-proc-split-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 960px) {
          .sf-proc-mobile-menu-btn {
            display: flex;
          }
          .sf-proc-topbar-right {
            width: 100%;
            padding-left: 52px;
            justify-content: space-between;
          }
        }

        @media (max-width: 640px) {
          .sf-proc-nav-grid {
            grid-template-columns: 1fr;
          }
          .sf-proc-kpi-grid {
            grid-template-columns: 1fr;
          }
          .sf-proc-content {
            padding: 14px 14px 40px 14px;
          }
          .sf-proc-topbar-right {
            padding-left: 0;
          }
        }
      `}</style>

      <Sidebar
        items={sidebarItems}
        activeId="procurement"
        onLogout={handleLogout}
        user={currentUser}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="sf-proc-main">
        <header className="sf-proc-topbar">
          <div className="sf-proc-topbar-left">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="sf-proc-mobile-menu-btn"
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <div className="sf-proc-title-block">
              <div className="sf-proc-title-row">
                <h1 className="sf-proc-page-title">Procurement Dashboard</h1>
                <span className="sf-proc-code-badge">SUPPLY & VENDORS</span>
              </div>
              <p className="sf-proc-page-sub">
                Overview of purchase orders, total procurement spend, and active vendor directory health.
              </p>
            </div>
          </div>

          <div className="sf-proc-topbar-right">
            {summary?.generatedAt && (
              <span className="sf-proc-sync-pill">
                <Clock size={13} />
                <span>Synced {formatDateTime(summary.generatedAt)}</span>
              </span>
            )}

            <button
              type="button"
              disabled={loadingSummary}
              onClick={fetchProcurementSummary}
              className="sf-proc-icon-btn"
              title="Refresh procurement summary"
            >
              <RefreshCw
                size={15}
                style={loadingSummary ? { animation: 'spin 0.85s linear infinite' } : undefined}
              />
              <span>Refresh</span>
            </button>
          </div>
        </header>

        <main className="sf-proc-content">
          <section className="sf-proc-nav-grid">
            <button
              type="button"
              onClick={() => navigate(purchaseOrdersRoute)}
              className="sf-proc-module-card"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
                <span
                  className="sf-proc-kpi-icon"
                  style={{
                    width: '48px',
                    height: '48px',
                    backgroundColor: '#EFF6FF',
                    color: '#1D4ED8',
                  }}
                >
                  <ShoppingCart size={22} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                    Purchase Orders
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#64748B', marginTop: '2px' }}>
                    Create supplier POs, track approvals, monitor deliveries, and review order totals.
                  </div>
                </div>
              </div>
              <ArrowUpRight size={19} color="#2563EB" style={{ flexShrink: 0 }} />
            </button>

            <button
              type="button"
              onClick={() => navigate(vendorsRoute)}
              className="sf-proc-module-card"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
                <span
                  className="sf-proc-kpi-icon"
                  style={{
                    width: '48px',
                    height: '48px',
                    backgroundColor: '#ECFDF5',
                    color: '#047857',
                  }}
                >
                  <Building2 size={22} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                    Vendor Management
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#64748B', marginTop: '2px' }}>
                    Maintain approved material suppliers, GST/payment details, and active vendor status.
                  </div>
                </div>
              </div>
              <ArrowUpRight size={19} color="#047857" style={{ flexShrink: 0 }} />
            </button>
          </section>

          {loadingSummary && !summary ? (
            <section className="sf-proc-panel">
              <div className="sf-proc-panel-top-bar" />
              <div
                style={{
                  padding: '64px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '10px',
                  color: '#64748B',
                  fontWeight: 600,
                }}
              >
                <Loader2
                  size={22}
                  color="#1D4ED8"
                  style={{ animation: 'spin 0.85s linear infinite' }}
                />
                <span>Fetching procurement statistics...</span>
              </div>
            </section>
          ) : accessDenied ? (
            <section className="sf-proc-panel">
              <div className="sf-proc-panel-top-bar" />
              <div
                style={{
                  padding: '56px 24px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  gap: '10px',
                }}
              >
                <span
                  className="sf-proc-kpi-icon"
                  style={{ backgroundColor: '#FEF2F2', color: '#DC2626' }}
                >
                  <Lock size={22} />
                </span>
                <div style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                  Procurement Access Required
                </div>
                <div style={{ fontSize: '13px', color: '#64748B', maxWidth: '460px' }}>
                  Your account does not currently have permission to view Procurement Dashboard
                  statistics. Contact an administrator to enable access.
                </div>
              </div>
            </section>
          ) : !summary ? (
            <section className="sf-proc-panel">
              <div className="sf-proc-panel-top-bar" />
              <div
                style={{
                  padding: '56px 24px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  gap: '10px',
                }}
              >
                <AlertCircle size={28} color="#94A3B8" />
                <div style={{ fontSize: '15px', fontWeight: 700, color: '#0F172A' }}>
                  Unable to load procurement dashboard
                </div>
                <button
                  type="button"
                  onClick={fetchProcurementSummary}
                  className="sf-proc-primary-btn"
                >
                  <RefreshCw size={14} />
                  <span>Retry</span>
                </button>
              </div>
            </section>
          ) : (
            <>
              <section className="sf-proc-kpi-grid">
                <div className="sf-proc-kpi-card">
                  <div>
                    <div className="sf-proc-kpi-label">Total Purchase Orders</div>
                    <div className="sf-proc-kpi-val">
                      {summary.overview.totalPurchaseOrders}
                    </div>
                    <div className="sf-proc-kpi-meta">
                      Avg {formatCurrency(derivedMetrics.avgOrderValue)} per order
                    </div>
                  </div>
                  <span
                    className="sf-proc-kpi-icon"
                    style={{ backgroundColor: '#EFF6FF', color: '#1D4ED8' }}
                  >
                    <PackageCheck size={20} />
                  </span>
                </div>

                <div className="sf-proc-kpi-card">
                  <div>
                    <div className="sf-proc-kpi-label">Total PO Spend</div>
                    <div className="sf-proc-kpi-val" style={{ color: '#1E3A8A' }}>
                      {formatCurrency(summary.modules.purchaseOrders.totalAmount)}
                    </div>
                    <div className="sf-proc-kpi-meta">
                      Across {summary.modules.purchaseOrders.total} recorded POs
                    </div>
                  </div>
                  <span
                    className="sf-proc-kpi-icon"
                    style={{ backgroundColor: '#EEF2FF', color: '#3730A3' }}
                  >
                    <IndianRupee size={20} />
                  </span>
                </div>

                <div className="sf-proc-kpi-card">
                  <div>
                    <div className="sf-proc-kpi-label">Total Vendors</div>
                    <div className="sf-proc-kpi-val">{summary.overview.totalVendors}</div>
                    <div className="sf-proc-kpi-meta">
                      {derivedMetrics.activeVendorPct}% active supplier base
                    </div>
                  </div>
                  <span
                    className="sf-proc-kpi-icon"
                    style={{ backgroundColor: '#ECFEFF', color: '#0891B2' }}
                  >
                    <Building2 size={20} />
                  </span>
                </div>

                <div className="sf-proc-kpi-card">
                  <div>
                    <div className="sf-proc-kpi-label">Active vs Inactive Vendors</div>
                    <div className="sf-proc-kpi-val" style={{ color: '#047857' }}>
                      {summary.overview.activeVendors}
                      <span
                        style={{
                          fontSize: '15px',
                          fontWeight: 700,
                          color: '#DC2626',
                          marginLeft: '8px',
                        }}
                      >
                        / {summary.overview.inactiveVendors} inactive
                      </span>
                    </div>
                    <div className="sf-proc-kpi-meta">Supplier onboarding status</div>
                  </div>
                  <span
                    className="sf-proc-kpi-icon"
                    style={{ backgroundColor: '#ECFDF5', color: '#059669' }}
                  >
                    <UserCheck size={20} />
                  </span>
                </div>
              </section>

              <section className="sf-proc-split-grid">
                <div className="sf-proc-panel">
                  <div className="sf-proc-panel-top-bar" />
                  <div className="sf-proc-panel-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <ShoppingCart size={16} color="#1D4ED8" />
                      <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 800 }}>
                        Purchase Orders Summary
                      </h2>
                      <span
                        className="sf-proc-badge"
                        style={
                          summary.modules.purchaseOrders.available
                            ? {
                                backgroundColor: '#ECFDF5',
                                color: '#047857',
                                borderColor: '#A7F3D0',
                              }
                            : {
                                backgroundColor: '#FEF2F2',
                                color: '#B91C1C',
                                borderColor: '#FECACA',
                              }
                        }
                      >
                        {summary.modules.purchaseOrders.available
                          ? 'CONNECTED'
                          : 'TABLE UNAVAILABLE'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate(purchaseOrdersRoute)}
                      className="sf-proc-icon-btn"
                      style={{ height: '30px', padding: '0 10px', fontSize: '12px' }}
                    >
                      <span>Open POs</span>
                    </button>
                  </div>

                  <div className="sf-proc-panel-body">
                    <div className="sf-proc-stat-row">
                      <span style={{ color: '#475569', fontWeight: 600 }}>
                        Total Purchase Orders
                      </span>
                      <strong style={{ color: '#0F172A' }}>
                        {summary.modules.purchaseOrders.total}
                      </strong>
                    </div>

                    <div className="sf-proc-stat-row">
                      <span style={{ color: '#1D4ED8', fontWeight: 600 }}>
                        Total Order Amount
                      </span>
                      <strong style={{ color: '#1D4ED8' }}>
                        {formatCurrency(summary.modules.purchaseOrders.totalAmount)}
                      </strong>
                    </div>

                    <div className="sf-proc-stat-row">
                      <span style={{ color: '#475569', fontWeight: 600 }}>
                        Average Order Value
                      </span>
                      <strong style={{ color: '#0F172A' }}>
                        {formatCurrency(derivedMetrics.avgOrderValue)}
                      </strong>
                    </div>

                    <div
                      style={{
                        marginTop: '4px',
                        paddingTop: '12px',
                        borderTop: '1px solid #F1F5F9',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: '11.5px',
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          color: '#64748B',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <BarChart3 size={13} color="#1D4ED8" />
                          <span>Orders by Status</span>
                        </span>
                        <span>{summary.modules.purchaseOrders.byStatus.length} STATES</span>
                      </div>

                      {summary.modules.purchaseOrders.byStatus.length === 0 ? (
                        <div
                          style={{
                            padding: '16px 12px',
                            borderRadius: '11px',
                            background: '#F8FAFC',
                            border: '1px dashed #CBD5E1',
                            textAlign: 'center',
                            fontSize: '12.5px',
                            color: '#64748B',
                          }}
                        >
                          No status breakdown entries available yet.
                        </div>
                      ) : (
                        summary.modules.purchaseOrders.byStatus.map((st) => {
                          const pct = Math.round(
                            (st.count / derivedMetrics.maxPoStatusCount) * 100
                          );
                          return (
                            <div key={st.key} className="sf-proc-dist-row">
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  fontSize: '12.5px',
                                }}
                              >
                                <strong style={{ color: '#0F172A' }}>{st.label}</strong>
                                <span style={{ fontWeight: 700, color: '#1D4ED8' }}>
                                  {st.count} {st.count === 1 ? 'order' : 'orders'}
                                  {st.amount !== null ? ` · ${formatCurrency(st.amount)}` : ''}
                                </span>
                              </div>
                              <div className="sf-proc-progress-track">
                                <div
                                  className="sf-proc-progress-fill"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>

                <div className="sf-proc-panel">
                  <div className="sf-proc-panel-top-bar" />
                  <div className="sf-proc-panel-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Building2 size={16} color="#047857" />
                      <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 800 }}>
                        Vendors Summary
                      </h2>
                      <span
                        className="sf-proc-badge"
                        style={
                          summary.modules.vendors.available
                            ? {
                                backgroundColor: '#ECFDF5',
                                color: '#047857',
                                borderColor: '#A7F3D0',
                              }
                            : {
                                backgroundColor: '#FEF2F2',
                                color: '#B91C1C',
                                borderColor: '#FECACA',
                              }
                        }
                      >
                        {summary.modules.vendors.available
                          ? 'CONNECTED'
                          : 'TABLE UNAVAILABLE'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate(vendorsRoute)}
                      className="sf-proc-icon-btn"
                      style={{ height: '30px', padding: '0 10px', fontSize: '12px' }}
                    >
                      <span>Open Vendors</span>
                    </button>
                  </div>

                  <div className="sf-proc-panel-body">
                    <div className="sf-proc-stat-row">
                      <span style={{ color: '#475569', fontWeight: 600 }}>
                        Total Registered Vendors
                      </span>
                      <strong style={{ color: '#0F172A' }}>
                        {summary.modules.vendors.total}
                      </strong>
                    </div>

                    <div className="sf-proc-stat-row">
                      <span
                        style={{
                          color: '#047857',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <UserCheck size={14} />
                        <span>Active Vendors</span>
                      </span>
                      <strong style={{ color: '#047857' }}>
                        {summary.modules.vendors.active}
                      </strong>
                    </div>

                    <div className="sf-proc-stat-row">
                      <span
                        style={{
                          color: '#B91C1C',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <UserX size={14} />
                        <span>Inactive Vendors</span>
                      </span>
                      <strong style={{ color: '#B91C1C' }}>
                        {summary.modules.vendors.inactive}
                      </strong>
                    </div>

                    <div
                      style={{
                        padding: '12px',
                        borderRadius: '12px',
                        background: '#F8FAFC',
                        border: '1px solid #E2E8F0',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '12px',
                          fontWeight: 700,
                          color: '#334155',
                        }}
                      >
                        <span>Active Vendor Share</span>
                        <span>
                          {summary.modules.vendors.active} / {summary.modules.vendors.total} (
                          {derivedMetrics.activeVendorPct}%)
                        </span>
                      </div>
                      <div className="sf-proc-progress-track">
                        <div
                          className="sf-proc-progress-fill"
                          style={{
                            width: `${derivedMetrics.activeVendorPct}%`,
                            background: 'linear-gradient(90deg, #059669 0%, #34D399 100%)',
                          }}
                        />
                      </div>
                    </div>

                    {summary.modules.vendors.byStatus.length > 0 && (
                      <div
                        style={{
                          paddingTop: '10px',
                          borderTop: '1px solid #F1F5F9',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            fontSize: '11.5px',
                            fontWeight: 800,
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            color: '#64748B',
                          }}
                        >
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                            }}
                          >
                            <Layers size={13} color="#047857" />
                            <span>Vendors by Status</span>
                          </span>
                          <span>{summary.modules.vendors.byStatus.length} STATES</span>
                        </div>

                        {summary.modules.vendors.byStatus.map((st) => {
                          const pct = Math.round(
                            (st.count / derivedMetrics.maxVendorStatusCount) * 100
                          );
                          return (
                            <div key={st.key} className="sf-proc-dist-row">
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  fontSize: '12.5px',
                                }}
                              >
                                <strong style={{ color: '#0F172A' }}>{st.label}</strong>
                                <span style={{ fontWeight: 700, color: '#047857' }}>
                                  {st.count} {st.count === 1 ? 'vendor' : 'vendors'}
                                </span>
                              </div>
                              <div className="sf-proc-progress-track">
                                <div
                                  className="sf-proc-progress-fill"
                                  style={{
                                    width: `${pct}%`,
                                    background:
                                      'linear-gradient(90deg, #059669 0%, #34D399 100%)',
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </>
          )}
        </main>
      </div>

      {toast && (
        <div className="sf-proc-toast">
          {toast.type === 'success' ? (
            <CheckCircle2 size={18} color="#34D399" />
          ) : (
            <XCircle size={18} color="#F87171" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default ProcurementPage;
