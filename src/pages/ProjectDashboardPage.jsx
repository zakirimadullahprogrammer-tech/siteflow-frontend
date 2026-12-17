// src/pages/ProjectDashboard.jsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  RefreshCw,
  FolderKanban,
  FolderOpen,
  FileText,
  Receipt,
  RotateCcw,
  Wallet,
  TrendingUp,
  ArrowUpRight,
  AlertCircle,
  Lock,
  CheckCircle2,
  XCircle,
  Loader2,
  Landmark,
  IndianRupee,
  BarChart3,
  Clock,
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

function normalizeProjectDashboardData(raw = {}) {
  const overview = raw.overview || {};
  const modules = raw.modules || {};
  const finance = raw.finance || {};

  const invoices = finance.invoices || {};
  const receipts = finance.receipts || {};
  const refunds = finance.refunds || {};
  const budgets = finance.budgets || {};
  const expenses = finance.expenses || {};

  return {
    overview: {
      totalProjects: Number(overview.totalProjects ?? overview.total_projects ?? 0),
    },
    modules: {
      projects: modules.projects || {},
      invoices: modules.invoices || {},
      paymentReceipts: modules.paymentReceipts || modules.payment_receipts || {},
      refunds: modules.refunds || {},
      projectBudgets: modules.projectBudgets || modules.project_budgets || {},
      projectExpenses: modules.projectExpenses || modules.project_expenses || {},
    },
    finance: {
      invoices: {
        count: Number(invoices.count ?? 0),
        invoicedAmount: Number(invoices.invoicedAmount ?? invoices.invoiced_amount ?? 0),
        outstandingAmount: Number(
          invoices.outstandingAmount ?? invoices.outstanding_amount ?? 0
        ),
      },
      receipts: {
        count: Number(receipts.count ?? 0),
        receivedAmount: Number(receipts.receivedAmount ?? receipts.received_amount ?? 0),
      },
      refunds: {
        count: Number(refunds.count ?? 0),
        pendingCount: Number(refunds.pendingCount ?? refunds.pending_count ?? 0),
        refundedAmount: Number(refunds.refundedAmount ?? refunds.refunded_amount ?? 0),
      },
      budgets: {
        count: Number(budgets.count ?? 0),
        totalBudget: Number(budgets.totalBudget ?? budgets.total_budget ?? 0),
      },
      expenses: {
        count: Number(expenses.count ?? 0),
        totalExpenses: Number(expenses.totalExpenses ?? expenses.total_expenses ?? 0),
      },
      netCashReceived: Number(finance.netCashReceived ?? finance.net_cash_received ?? 0),
    },
  };
}

function extractModuleStatusEntries(moduleObj) {
  if (!moduleObj || typeof moduleObj !== 'object' || Array.isArray(moduleObj)) {
    return [];
  }

  const ignoredKeys = new Set(['data', 'items', 'list', 'records', 'rows', 'recent']);
  const entries = [];

  Object.entries(moduleObj).forEach(([key, value]) => {
    if (ignoredKeys.has(key)) return;
    if (typeof value === 'number' && !Number.isNaN(value)) {
      entries.push({
        key,
        label: key
          .replace(/([a-z])([A-Z])/g, '$1 $2')
          .replace(/[_-]+/g, ' ')
          .replace(/\b\w/g, (ch) => ch.toUpperCase()),
        value,
      });
    }
  });

  return entries;
}

export function ProjectDashboard({
  authBasePath = '/auth',
  summaryEndpoint = '/project-dashboard/summary',
  projectsRoute = '/projects',
  invoicesRoute = '/finance/invoices',
  receiptsRoute = '/finance/payment-receipts',
  refundsRoute = '/finance/refunds',
  budgetsRoute = '/finance/budget-and-expenses',
}) {
  const navigate = useNavigate();

  // Auth & Navigation State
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

  // Project Dashboard API State -> GET /api/project-dashboard/summary
  const [dashboard, setDashboard] = useState(null);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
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

  // Ensure Project Management parent item in Sidebar is navigable
  const sidebarItems = useMemo(() => {
    return DEFAULT_SIDEBAR_ITEMS.map((section) =>
      section.id === 'project-management'
        ? { ...section, path: section.path || '/project-management' }
        : section
    );
  }, []);

  // 1. Validate Session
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

  // 2. Rolling Session Heartbeat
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

  // =========================================================
  // API: GET /api/project-dashboard/summary
  // =========================================================
  const fetchProjectDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    setAccessDenied(false);
    try {
      const res = await api.get(summaryEndpoint, {
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
      });

      if (res.data?.success) {
        setDashboard(normalizeProjectDashboardData(res.data.data));
      } else {
        showToast(
          'error',
          res.data?.message || 'Unable to load project & finance dashboard'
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
          err?.response?.data?.message || 'Failed to load project dashboard summary'
        );
      }
    } finally {
      setLoadingDashboard(false);
    }
  }, [summaryEndpoint, getAuthHeaders, handleUnauthorized, showToast]);

  useEffect(() => {
    if (!verifying) {
      fetchProjectDashboard();
    }
  }, [verifying, fetchProjectDashboard]);

  // Derived Financial Ratios
  const financialRatios = useMemo(() => {
    if (!dashboard) {
      return {
        collectionRatePct: 0,
        budgetUtilizationPct: 0,
        remainingBudget: 0,
        netCashMarginPct: 0,
      };
    }

    const invoiced = dashboard.finance.invoices.invoicedAmount;
    const received = dashboard.finance.receipts.receivedAmount;
    const totalBudget = dashboard.finance.budgets.totalBudget;
    const totalExpenses = dashboard.finance.expenses.totalExpenses;
    const netCash = dashboard.finance.netCashReceived;

    const collectionRatePct =
      invoiced > 0 ? Math.min(100, Math.round((received / invoiced) * 100)) : 0;

    const budgetUtilizationPct =
      totalBudget > 0 ? Math.min(100, Math.round((totalExpenses / totalBudget) * 100)) : 0;

    const remainingBudget = totalBudget - totalExpenses;

    const netCashMarginPct =
      received > 0 ? Math.round((netCash / received) * 100) : 0;

    return {
      collectionRatePct,
      budgetUtilizationPct,
      remainingBudget,
      netCashMarginPct,
    };
  }, [dashboard]);

  // Dynamic breakdown rows from dashboard.modules
  const moduleSummaries = useMemo(() => {
    if (!dashboard?.modules) return [];

    const defs = [
      {
        key: 'projects',
        title: 'Projects Module',
        route: projectsRoute,
        accent: '#1D4ED8',
        entries: extractModuleStatusEntries(dashboard.modules.projects),
      },
      {
        key: 'invoices',
        title: 'Invoices Module',
        route: invoicesRoute,
        accent: '#0369A1',
        entries: extractModuleStatusEntries(dashboard.modules.invoices),
      },
      {
        key: 'paymentReceipts',
        title: 'Payment Receipts Module',
        route: receiptsRoute,
        accent: '#047857',
        entries: extractModuleStatusEntries(dashboard.modules.paymentReceipts),
      },
      {
        key: 'refunds',
        title: 'Refunds Module',
        route: refundsRoute,
        accent: '#B45309',
        entries: extractModuleStatusEntries(dashboard.modules.refunds),
      },
      {
        key: 'projectBudgets',
        title: 'Project Budgets Module',
        route: budgetsRoute,
        accent: '#4338CA',
        entries: extractModuleStatusEntries(dashboard.modules.projectBudgets),
      },
      {
        key: 'projectExpenses',
        title: 'Project Expenses Module',
        route: budgetsRoute,
        accent: '#BE123C',
        entries: extractModuleStatusEntries(dashboard.modules.projectExpenses),
      },
    ];

    return defs.filter((d) => d.entries.length > 0);
  }, [
    dashboard,
    projectsRoute,
    invoicesRoute,
    receiptsRoute,
    refundsRoute,
    budgetsRoute,
  ]);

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
          Loading Project & Finance Dashboard...
        </span>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <div className="sf-dash-shell">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');

        *, *::before, *::after {
          box-sizing: border-box;
        }

        html, body, #root {
          margin: 0 !important;
          padding: 0 !important;
          width: 100% !important;
          max-width: 100% !important;
          height: 100% !important;
          min-height: 100dvh !important;
          background-color: #F4F7FB;
          overflow-x: hidden;
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        .sf-dash-shell {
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

        .sf-dash-shell * {
          font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
        }

        .sf-dash-main {
          flex: 1;
          min-width: 0;
          height: 100dvh;
          display: flex;
          flex-direction: column;
          overflow-y: auto;
          overflow-x: hidden;
          -webkit-overflow-scrolling: touch;
        }

        /* TOP BAR */
        .sf-topbar {
          position: sticky;
          top: 0;
          z-index: 30;
          min-height: 76px;
          width: 100%;
          padding: 12px clamp(16px, 3vw, 32px);
          background: rgba(255, 255, 255, 0.92);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border-bottom: 1px solid #E2E8F0;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-shrink: 0;
        }

        .sf-topbar-left {
          display: flex;
          align-items: center;
          gap: 12px;
          flex: 1;
          min-width: 0;
        }

        .sf-title-block {
          flex: 1;
          min-width: 0;
        }

        .sf-mobile-menu-btn {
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

        .sf-page-title {
          font-size: clamp(1.05rem, 1.8vw, 1.38rem);
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
          margin: 0;
          line-height: 1.2;
        }

        .sf-page-sub {
          font-size: 12.5px;
          color: #64748B;
          margin: 2px 0 0 0;
          line-height: 1.35;
        }

        .sf-topbar-right {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-shrink: 0;
        }

        .sf-code-badge {
          display: inline-block;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 11px;
          font-weight: 800;
          color: #1D4ED8;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
          padding: 2px 8px;
          border-radius: 6px;
        }

        .sf-icon-btn {
          height: 40px;
          padding: 0 13px;
          border-radius: 11px;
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

        .sf-icon-btn:hover:not(:disabled) {
          background: #F8FAFC;
          border-color: #CBD5E1;
          color: #1D4ED8;
        }

        .sf-icon-btn:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        .sf-primary-btn {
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

        .sf-primary-btn:hover:not(:disabled) {
          transform: translateY(-1px);
          box-shadow: 0 10px 22px -4px rgba(29, 78, 216, 0.5);
        }

        /* CONTENT AREA */
        .sf-content-area {
          display: flex;
          flex-direction: column;
          width: 100%;
          min-width: 0;
          flex: 1 0 auto;
          padding: clamp(16px, 2.4vw, 26px) clamp(16px, 3vw, 32px);
          gap: 18px;
        }

        /* QUICK MODULE STRIP */
        .sf-quick-strip {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 12px;
        }

        .sf-quick-tile {
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 14px;
          padding: 13px 14px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          cursor: pointer;
          text-align: left;
          transition: all 0.18s ease;
        }

        .sf-quick-tile:hover {
          border-color: #93C5FD;
          transform: translateY(-1px);
          box-shadow: 0 12px 24px -16px rgba(29, 78, 216, 0.25);
        }

        /* KPI GRID */
        .sf-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 14px;
        }

        .sf-kpi-card {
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

        .sf-kpi-label {
          font-size: 11.5px;
          font-weight: 700;
          color: #64748B;
          text-transform: uppercase;
          letter-spacing: 0.03em;
        }

        .sf-kpi-val {
          font-size: 24px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
          margin-top: 4px;
          line-height: 1.15;
        }

        .sf-kpi-meta {
          font-size: 11.5px;
          font-weight: 600;
          color: #64748B;
          margin-top: 6px;
        }

        .sf-kpi-icon {
          width: 42px;
          height: 42px;
          border-radius: 12px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        /* PANELS */
        .sf-panel {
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

        .sf-panel-top-bar {
          height: 4px;
          width: 100%;
          background: linear-gradient(90deg, #1E3A8A 0%, #2563EB 50%, #38BDF8 100%);
        }

        .sf-panel-head {
          padding: 16px 20px;
          border-bottom: 1px solid #F1F5F9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }

        .sf-panel-body {
          padding: 18px 20px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        /* FINANCE BREAKDOWN GRID */
        .sf-finance-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
        }

        .sf-stat-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 9px 12px;
          border-radius: 11px;
          background: #F8FAFC;
          border: 1px solid #F1F5F9;
          font-size: 13px;
        }

        .sf-progress-track {
          width: 100%;
          height: 8px;
          border-radius: 999px;
          background: #F1F5F9;
          overflow: hidden;
        }

        .sf-progress-fill {
          height: 100%;
          border-radius: 999px;
          background: linear-gradient(90deg, #2563EB 0%, #38BDF8 100%);
          transition: width 0.35s ease;
        }

        /* MODULE BREAKDOWN GRID */
        .sf-modules-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
        }

        /* TOAST */
        .sf-toast {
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

        @media (max-width: 1220px) {
          .sf-quick-strip {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
          .sf-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .sf-finance-grid,
          .sf-modules-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 960px) {
          .sf-mobile-menu-btn {
            display: flex;
          }
        }

        @media (max-width: 640px) {
          .sf-quick-strip {
            grid-template-columns: 1fr;
          }
          .sf-kpi-grid {
            grid-template-columns: 1fr;
          }
          .sf-content-area {
            padding: 14px 14px 40px 14px;
          }
        }
      `}</style>

      {/* SIDEBAR */}
      <Sidebar
        items={sidebarItems}
        activeId="project-management"
        onLogout={handleLogout}
        user={currentUser}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* MAIN WORKSPACE */}
      <div className="sf-dash-main">
        {/* TOP BAR */}
        <header className="sf-topbar">
          <div className="sf-topbar-left">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="sf-mobile-menu-btn"
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <div className="sf-title-block">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h1 className="sf-page-title">Project & Finance Dashboard</h1>
                <span className="sf-code-badge">OPERATIONS & CASHFLOW</span>
              </div>
              <p className="sf-page-sub">
                Real-time summary of active projects, invoicing, collections, refunds, budgets, and site expenses.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button
              type="button"
              disabled={loadingDashboard}
              onClick={fetchProjectDashboard}
              className="sf-icon-btn"
              title="Refresh project & finance summary"
            >
              <RefreshCw
                size={15}
                style={loadingDashboard ? { animation: 'spin 0.85s linear infinite' } : undefined}
              />
              <span>Refresh</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* QUICK MODULE NAVIGATION STRIP */}
          <section className="sf-quick-strip">
            <button
              type="button"
              onClick={() => navigate(projectsRoute)}
              className="sf-quick-tile"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <span
                  className="sf-kpi-icon"
                  style={{
                    width: '36px',
                    height: '36px',
                    backgroundColor: '#EFF6FF',
                    color: '#1D4ED8',
                  }}
                >
                  <FolderOpen size={17} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                    Projects
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748B' }}>
                    {dashboard ? `${dashboard.overview.totalProjects} total` : 'Manage sites'}
                  </div>
                </div>
              </div>
              <ArrowUpRight size={15} color="#2563EB" />
            </button>

            <button
              type="button"
              onClick={() => navigate(invoicesRoute)}
              className="sf-quick-tile"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <span
                  className="sf-kpi-icon"
                  style={{
                    width: '36px',
                    height: '36px',
                    backgroundColor: '#F0F9FF',
                    color: '#0369A1',
                  }}
                >
                  <FileText size={17} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                    Invoices
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748B' }}>
                    {dashboard ? `${dashboard.finance.invoices.count} issued` : 'Client billing'}
                  </div>
                </div>
              </div>
              <ArrowUpRight size={15} color="#0369A1" />
            </button>

            <button
              type="button"
              onClick={() => navigate(receiptsRoute)}
              className="sf-quick-tile"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <span
                  className="sf-kpi-icon"
                  style={{
                    width: '36px',
                    height: '36px',
                    backgroundColor: '#ECFDF5',
                    color: '#047857',
                  }}
                >
                  <Receipt size={17} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                    Receipts
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748B' }}>
                    {dashboard ? `${dashboard.finance.receipts.count} recorded` : 'Collections'}
                  </div>
                </div>
              </div>
              <ArrowUpRight size={15} color="#047857" />
            </button>

            <button
              type="button"
              onClick={() => navigate(refundsRoute)}
              className="sf-quick-tile"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <span
                  className="sf-kpi-icon"
                  style={{
                    width: '36px',
                    height: '36px',
                    backgroundColor: '#FFFBEB',
                    color: '#B45309',
                  }}
                >
                  <RotateCcw size={17} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                    Refunds
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748B' }}>
                    {dashboard
                      ? `${dashboard.finance.refunds.pendingCount} pending`
                      : 'Adjustments'}
                  </div>
                </div>
              </div>
              <ArrowUpRight size={15} color="#B45309" />
            </button>

            <button
              type="button"
              onClick={() => navigate(budgetsRoute)}
              className="sf-quick-tile"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <span
                  className="sf-kpi-icon"
                  style={{
                    width: '36px',
                    height: '36px',
                    backgroundColor: '#EEF2FF',
                    color: '#3730A3',
                  }}
                >
                  <Wallet size={17} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                    Budgets & Expenses
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748B' }}>
                    {dashboard
                      ? `${dashboard.finance.budgets.count} budgets`
                      : 'Cost tracking'}
                  </div>
                </div>
              </div>
              <ArrowUpRight size={15} color="#3730A3" />
            </button>
          </section>

          {/* LOADING / FORBIDDEN / ERROR / DATA */}
          {loadingDashboard && !dashboard ? (
            <section className="sf-panel">
              <div className="sf-panel-top-bar" />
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
                <span>Fetching project & financial summary...</span>
              </div>
            </section>
          ) : accessDenied ? (
            <section className="sf-panel">
              <div className="sf-panel-top-bar" />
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
                  className="sf-kpi-icon"
                  style={{ backgroundColor: '#FEF2F2', color: '#DC2626' }}
                >
                  <Lock size={22} />
                </span>
                <div style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                  Project Dashboard Permission Required
                </div>
                <div style={{ fontSize: '13px', color: '#64748B', maxWidth: '460px' }}>
                  Your current role does not have permission to view project and finance summary
                  metrics. Contact an administrator to enable access.
                </div>
              </div>
            </section>
          ) : !dashboard ? (
            <section className="sf-panel">
              <div className="sf-panel-top-bar" />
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
                  Unable to load project dashboard
                </div>
                <button
                  type="button"
                  onClick={fetchProjectDashboard}
                  className="sf-primary-btn"
                >
                  <RefreshCw size={14} />
                  <span>Retry</span>
                </button>
              </div>
            </section>
          ) : (
            <>
              {/* PRIMARY EXECUTIVE KPI ROW */}
              <section className="sf-kpi-grid">
                <div className="sf-kpi-card">
                  <div>
                    <div className="sf-kpi-label">Total Projects</div>
                    <div className="sf-kpi-val">{dashboard.overview.totalProjects}</div>
                    <div className="sf-kpi-meta">
                      {dashboard.finance.budgets.count} budgeted ·{' '}
                      {dashboard.finance.expenses.count} expense logs
                    </div>
                  </div>
                  <span
                    className="sf-kpi-icon"
                    style={{ backgroundColor: '#EFF6FF', color: '#1D4ED8' }}
                  >
                    <FolderKanban size={20} />
                  </span>
                </div>

                <div className="sf-kpi-card">
                  <div>
                    <div className="sf-kpi-label">Net Cash Received</div>
                    <div className="sf-kpi-val" style={{ color: '#047857' }}>
                      {formatCurrency(dashboard.finance.netCashReceived)}
                    </div>
                    <div className="sf-kpi-meta">
                      {formatCurrency(dashboard.finance.receipts.receivedAmount)} gross −{' '}
                      {formatCurrency(dashboard.finance.refunds.refundedAmount)} refunded
                    </div>
                  </div>
                  <span
                    className="sf-kpi-icon"
                    style={{ backgroundColor: '#ECFDF5', color: '#059669' }}
                  >
                    <TrendingUp size={20} />
                  </span>
                </div>

                <div className="sf-kpi-card">
                  <div>
                    <div className="sf-kpi-label">Outstanding Receivables</div>
                    <div className="sf-kpi-val" style={{ color: '#B45309' }}>
                      {formatCurrency(dashboard.finance.invoices.outstandingAmount)}
                    </div>
                    <div className="sf-kpi-meta">
                      Out of {formatCurrency(dashboard.finance.invoices.invoicedAmount)} invoiced
                    </div>
                  </div>
                  <span
                    className="sf-kpi-icon"
                    style={{ backgroundColor: '#FFFBEB', color: '#D97706' }}
                  >
                    <Clock size={20} />
                  </span>
                </div>

                <div className="sf-kpi-card">
                  <div>
                    <div className="sf-kpi-label">Total Budget vs Expenses</div>
                    <div className="sf-kpi-val" style={{ color: '#3730A3' }}>
                      {formatCurrency(dashboard.finance.budgets.totalBudget)}
                    </div>
                    <div className="sf-kpi-meta">
                      {formatCurrency(dashboard.finance.expenses.totalExpenses)} spent (
                      {financialRatios.budgetUtilizationPct}%)
                    </div>
                  </div>
                  <span
                    className="sf-kpi-icon"
                    style={{ backgroundColor: '#EEF2FF', color: '#3730A3' }}
                  >
                    <Wallet size={20} />
                  </span>
                </div>
              </section>

              {/* DETAILED FINANCE & COST CONTROL CARDS */}
              <section className="sf-finance-grid">
                {/* 1. Invoicing & Collections */}
                <div className="sf-panel">
                  <div className="sf-panel-top-bar" />
                  <div className="sf-panel-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Landmark size={16} color="#1D4ED8" />
                      <h2 style={{ margin: 0, fontSize: '14.5px', fontWeight: 800 }}>
                        Invoicing & Collections
                      </h2>
                    </div>
                    <span className="sf-code-badge">
                      {financialRatios.collectionRatePct}% COLLECTED
                    </span>
                  </div>

                  <div className="sf-panel-body">
                    <div className="sf-stat-row">
                      <span style={{ color: '#475569', fontWeight: 600 }}>
                        Invoices Issued ({dashboard.finance.invoices.count})
                      </span>
                      <strong style={{ color: '#0F172A' }}>
                        {formatCurrency(dashboard.finance.invoices.invoicedAmount)}
                      </strong>
                    </div>

                    <div className="sf-stat-row">
                      <span style={{ color: '#047857', fontWeight: 600 }}>
                        Payments Received ({dashboard.finance.receipts.count})
                      </span>
                      <strong style={{ color: '#047857' }}>
                        {formatCurrency(dashboard.finance.receipts.receivedAmount)}
                      </strong>
                    </div>

                    <div className="sf-stat-row">
                      <span style={{ color: '#B45309', fontWeight: 600 }}>
                        Outstanding Balance
                      </span>
                      <strong style={{ color: '#B45309' }}>
                        {formatCurrency(dashboard.finance.invoices.outstandingAmount)}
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
                        <span>Collection Progress</span>
                        <span>{financialRatios.collectionRatePct}%</span>
                      </div>
                      <div className="sf-progress-track">
                        <div
                          className="sf-progress-fill"
                          style={{ width: `${financialRatios.collectionRatePct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. Budgets & Project Expenses */}
                <div className="sf-panel">
                  <div className="sf-panel-top-bar" />
                  <div className="sf-panel-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Wallet size={16} color="#3730A3" />
                      <h2 style={{ margin: 0, fontSize: '14.5px', fontWeight: 800 }}>
                        Budgets & Expenses
                      </h2>
                    </div>
                    <span className="sf-code-badge">
                      {financialRatios.budgetUtilizationPct}% UTILIZED
                    </span>
                  </div>

                  <div className="sf-panel-body">
                    <div className="sf-stat-row">
                      <span style={{ color: '#475569', fontWeight: 600 }}>
                        Allocated Budgets ({dashboard.finance.budgets.count})
                      </span>
                      <strong style={{ color: '#0F172A' }}>
                        {formatCurrency(dashboard.finance.budgets.totalBudget)}
                      </strong>
                    </div>

                    <div className="sf-stat-row">
                      <span style={{ color: '#BE123C', fontWeight: 600 }}>
                        Total Expenses ({dashboard.finance.expenses.count})
                      </span>
                      <strong style={{ color: '#BE123C' }}>
                        {formatCurrency(dashboard.finance.expenses.totalExpenses)}
                      </strong>
                    </div>

                    <div className="sf-stat-row">
                      <span style={{ color: '#047857', fontWeight: 600 }}>
                        Remaining Budget Headroom
                      </span>
                      <strong
                        style={{
                          color:
                            financialRatios.remainingBudget >= 0 ? '#047857' : '#DC2626',
                        }}
                      >
                        {formatCurrency(financialRatios.remainingBudget)}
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
                        <span>Budget Burn Rate</span>
                        <span>{financialRatios.budgetUtilizationPct}%</span>
                      </div>
                      <div className="sf-progress-track">
                        <div
                          className="sf-progress-fill"
                          style={{
                            width: `${financialRatios.budgetUtilizationPct}%`,
                            background:
                              financialRatios.budgetUtilizationPct > 90
                                ? 'linear-gradient(90deg, #DC2626 0%, #F97316 100%)'
                                : 'linear-gradient(90deg, #4F46E5 0%, #38BDF8 100%)',
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. Refunds & Net Cash Position */}
                <div className="sf-panel">
                  <div className="sf-panel-top-bar" />
                  <div className="sf-panel-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <IndianRupee size={16} color="#059669" />
                      <h2 style={{ margin: 0, fontSize: '14.5px', fontWeight: 800 }}>
                        Refunds & Net Cash Position
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(refundsRoute)}
                      className="sf-icon-btn"
                      style={{ height: '30px', padding: '0 10px', fontSize: '12px' }}
                    >
                      <span>Refunds</span>
                    </button>
                  </div>

                  <div className="sf-panel-body">
                    <div className="sf-stat-row">
                      <span style={{ color: '#475569', fontWeight: 600 }}>
                        Total Refund Requests
                      </span>
                      <strong style={{ color: '#0F172A' }}>
                        {dashboard.finance.refunds.count}
                      </strong>
                    </div>

                    <div className="sf-stat-row">
                      <span style={{ color: '#B45309', fontWeight: 600 }}>
                        Pending Refund Approvals
                      </span>
                      <strong style={{ color: '#B45309' }}>
                        {dashboard.finance.refunds.pendingCount}
                      </strong>
                    </div>

                    <div className="sf-stat-row">
                      <span style={{ color: '#DC2626', fontWeight: 600 }}>
                        Total Refunded Amount
                      </span>
                      <strong style={{ color: '#DC2626' }}>
                        {formatCurrency(dashboard.finance.refunds.refundedAmount)}
                      </strong>
                    </div>

                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: '12px',
                        background: '#ECFDF5',
                        border: '1px solid #A7F3D0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                      }}
                    >
                      <div>
                        <div
                          style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            textTransform: 'uppercase',
                            color: '#065F46',
                          }}
                        >
                          Net Cash Received
                        </div>
                        <div
                          style={{
                            fontSize: '18px',
                            fontWeight: 800,
                            color: '#047857',
                            marginTop: '2px',
                          }}
                        >
                          {formatCurrency(dashboard.finance.netCashReceived)}
                        </div>
                      </div>
                      <span
                        className="sf-code-badge"
                        style={{
                          backgroundColor: '#FFFFFF',
                          color: '#047857',
                          borderColor: '#A7F3D0',
                        }}
                      >
                        {financialRatios.netCashMarginPct}% RETENTION
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* MODULE-LEVEL BREAKDOWNS (POPULATED FROM dashboard.modules.*) */}
              {moduleSummaries.length > 0 && (
                <section className="sf-modules-grid">
                  {moduleSummaries.map((mod) => (
                    <div key={mod.key} className="sf-panel">
                      <div className="sf-panel-top-bar" />
                      <div className="sf-panel-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <BarChart3 size={15} color={mod.accent} />
                          <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 800 }}>
                            {mod.title}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigate(mod.route)}
                          className="sf-icon-btn"
                          style={{ height: '28px', padding: '0 9px', fontSize: '11.5px' }}
                        >
                          <span>Open</span>
                        </button>
                      </div>

                      <div className="sf-panel-body">
                        {mod.entries.map((entry) => (
                          <div key={entry.key} className="sf-stat-row">
                            <span style={{ color: '#475569', fontWeight: 600 }}>
                              {entry.label}
                            </span>
                            <strong style={{ color: '#0F172A' }}>{entry.value}</strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
        </main>
      </div>

      {/* TOAST FEEDBACK */}
      {toast && (
        <div className="sf-toast">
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

export default ProjectDashboard;
