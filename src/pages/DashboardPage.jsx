// src/pages/DashboardPage.jsx
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  RefreshCw,
  LayoutDashboard,
  Users,
  UserCheck,
  Building2,
  FolderOpen,
  FileSpreadsheet,
  ShoppingCart,
  Receipt,
  Calendar,
  IndianRupee,
  Wallet,
  CreditCard,
  RotateCcw,
  PiggyBank,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  Layers,
  AlertCircle,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const OVERVIEW_CARD_CONFIG = [
  {
    key: 'totalLeads',
    label: 'Total Leads',
    route: '/leads',
    icon: Users,
    accent: '#2563EB',
    bg: '#EFF6FF',
  },
  {
    key: 'totalClients',
    label: 'Total Clients',
    route: '/clients',
    icon: UserCheck,
    accent: '#059669',
    bg: '#ECFDF5',
  },
  {
    key: 'totalVendors',
    label: 'Total Vendors',
    route: '/procurement/vendors',
    icon: Building2,
    accent: '#4F46E5',
    bg: '#EEF2FF',
  },
  {
    key: 'totalProjects',
    label: 'Total Projects',
    route: '/projects',
    icon: FolderOpen,
    accent: '#0891B2',
    bg: '#ECFEFF',
  },
  {
    key: 'totalQuotations',
    label: 'Quotations',
    route: '/quotations',
    icon: FileSpreadsheet,
    accent: '#D97706',
    bg: '#FFFBEB',
  },
  {
    key: 'totalPurchaseOrders',
    label: 'Purchase Orders',
    route: '/procurement/purchase-orders',
    icon: ShoppingCart,
    accent: '#7C3AED',
    bg: '#F5F3FF',
  },
  {
    key: 'totalInvoices',
    label: 'Invoices',
    route: '/finance/invoices',
    icon: Receipt,
    accent: '#1E3A8A',
    bg: '#EFF6FF',
  },
  {
    key: 'totalCalendarEvents',
    label: 'Calendar Events',
    route: '/calendar',
    icon: Calendar,
    accent: '#DB2777',
    bg: '#FDF2F8',
  },
];

const MODULE_DISPLAY_META = [
  { key: 'leads', label: 'Leads Pipeline', route: '/leads' },
  { key: 'clients', label: 'Clients Directory', route: '/clients' },
  { key: 'vendors', label: 'Vendors & Suppliers', route: '/procurement/vendors' },
  { key: 'projects', label: 'Interior Projects', route: '/projects' },
  { key: 'quotations', label: 'Quotations', route: '/quotations' },
  { key: 'purchaseOrders', label: 'Purchase Orders', route: '/procurement/purchase-orders' },
  { key: 'invoices', label: 'Client Invoices', route: '/finance/invoices' },
  { key: 'calendar', label: 'Calendar & Site Visits', route: '/calendar' },
];

function formatCurrency(val) {
  const num = Number(val);
  if (val === '' || val === null || val === undefined || Number.isNaN(num)) {
    return '₹0.00';
  }
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatCompactCurrency(val) {
  const num = Number(val);
  if (val === '' || val === null || val === undefined || Number.isNaN(num)) {
    return '₹0';
  }
  return `₹${num.toLocaleString('en-IN', {
    maximumFractionDigits: 0,
  })}`;
}

function formatTimestamp(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatStatusLabel(status = '') {
  return String(status || 'UNKNOWN')
    .replace(/_/g, ' ')
    .toUpperCase();
}

function getStatusPillStyle(status = '') {
  const s = String(status || '').toUpperCase();
  if (
    ['COMPLETED', 'APPROVED', 'RECEIVED', 'PAID', 'CONVERTED', 'ACTIVE', 'CONFIRMED'].includes(s)
  ) {
    return { bg: '#ECFDF5', color: '#047857', border: '#A7F3D0', bar: '#10B981' };
  }
  if (['IN_PROGRESS', 'SENT', 'CONTACTED', 'PARTIALLY_PAID', 'PARTIALLY_RECEIVED', 'SCHEDULED'].includes(s)) {
    return { bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE', bar: '#2563EB' };
  }
  if (['PENDING', 'PENDING_APPROVAL', 'NEW', 'FOLLOW_UP', 'ON_HOLD'].includes(s)) {
    return { bg: '#FFFBEB', color: '#B45309', border: '#FDE68A', bar: '#F59E0B' };
  }
  if (['CANCELLED', 'REJECTED', 'OVERDUE', 'LOST', 'INACTIVE', 'FAILED'].includes(s)) {
    return { bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA', bar: '#EF4444' };
  }
  return { bg: '#F1F5F9', color: '#475569', border: '#CBD5E1', bar: '#64748B' };
}

function normalizeDashboardSummary(raw = {}) {
  const overviewRaw = raw.overview || {};
  const modulesRaw = raw.modules || {};
  const financeRaw = raw.finance || {};

  // These keys match DashboardManagement.js exactly.
  const normalizeModule = (modKey) => {
    const m = modulesRaw[modKey] || {};
    const list = Array.isArray(m.byStatus)
      ? m.byStatus
      : Array.isArray(m.by_status)
      ? m.by_status
      : [];

    return {
      available: m.available === true,
      total: Number(m.total ?? 0),
      byStatus: list.map((entry) => ({
        status: String(entry.status || 'UNKNOWN'),
        count: Number(entry.count ?? 0),
      })),
    };
  };

  const normalizedModules = {
    leads: normalizeModule('leads'),
    clients: normalizeModule('clients'),
    vendors: normalizeModule('vendors'),
    projects: normalizeModule('projects'),
    quotations: normalizeModule('quotations'),
    purchaseOrders: normalizeModule('purchaseOrders'),
    invoices: normalizeModule('invoices'),
    calendar: normalizeModule('calendar'),
  };

  const overview = {
    totalLeads: Number(overviewRaw.totalLeads ?? overviewRaw.total_leads ?? normalizedModules.leads.total),
    totalClients: Number(overviewRaw.totalClients ?? overviewRaw.total_clients ?? normalizedModules.clients.total),
    totalVendors: Number(overviewRaw.totalVendors ?? overviewRaw.total_vendors ?? normalizedModules.vendors.total),
    totalProjects: Number(overviewRaw.totalProjects ?? overviewRaw.total_projects ?? normalizedModules.projects.total),
    totalQuotations: Number(overviewRaw.totalQuotations ?? overviewRaw.total_quotations ?? normalizedModules.quotations.total),
    totalPurchaseOrders: Number(
      overviewRaw.totalPurchaseOrders ??
      overviewRaw.total_purchase_orders ??
      normalizedModules.purchaseOrders.total
    ),
    totalInvoices: Number(
      overviewRaw.totalInvoices ??
      overviewRaw.total_invoices ??
      financeRaw.invoices?.count ??
      normalizedModules.invoices.total
    ),
    totalCalendarEvents: Number(
      overviewRaw.totalCalendarEvents ??
      overviewRaw.total_calendar_events ??
      normalizedModules.calendar.total
    ),
  };

  // Count only primary CRM/operations records; exclude financial sub-records
  // such as receipts, refunds, budgets and expenses to avoid an inflated total.
  overview.totalRecords =
    overview.totalLeads +
    overview.totalClients +
    overview.totalVendors +
    overview.totalProjects +
    overview.totalQuotations +
    overview.totalPurchaseOrders +
    overview.totalInvoices +
    overview.totalCalendarEvents;

  return {
    overview,
    modules: normalizedModules,
    finance: {
      invoices: {
        count: Number(financeRaw.invoices?.count ?? overview.totalInvoices),
        invoicedAmount: Number(
          financeRaw.invoices?.invoicedAmount ??
          financeRaw.invoices?.invoiced_amount ??
          0
        ),
        outstandingAmount: Number(
          financeRaw.invoices?.outstandingAmount ??
          financeRaw.invoices?.outstanding_amount ??
          0
        ),
      },
      receipts: {
        count: Number(financeRaw.receipts?.count ?? 0),
        receivedAmount: Number(
          financeRaw.receipts?.receivedAmount ??
          financeRaw.receipts?.received_amount ??
          0
        ),
      },
      refunds: {
        count: Number(financeRaw.refunds?.count ?? 0),
        pendingCount: Number(
          financeRaw.refunds?.pendingCount ??
          financeRaw.refunds?.pending_count ??
          0
        ),
        refundedAmount: Number(
          financeRaw.refunds?.refundedAmount ??
          financeRaw.refunds?.refunded_amount ??
          0
        ),
      },
      budgets: {
        count: Number(financeRaw.budgets?.count ?? 0),
        totalBudget: Number(
          financeRaw.budgets?.totalBudget ??
          financeRaw.budgets?.total_budget ??
          0
        ),
      },
      expenses: {
        count: Number(financeRaw.expenses?.count ?? 0),
        totalExpenses: Number(
          financeRaw.expenses?.totalExpenses ??
          financeRaw.expenses?.total_expenses ??
          0
        ),
      },
      netCashReceived: Number(
        financeRaw.netCashReceived ??
        financeRaw.net_cash_received ??
        (
          Number(financeRaw.receipts?.receivedAmount ?? financeRaw.receipts?.received_amount ?? 0) -
          Number(financeRaw.refunds?.refundedAmount ?? financeRaw.refunds?.refunded_amount ?? 0)
        )
      ),
    },
    generatedAt: raw.generatedAt ?? raw.generated_at ?? '',
  };
}
export function DashboardPage({
  authBasePath = '/auth',
  dashboardBasePath = '/dashboard',
}) {
  const navigate = useNavigate();

  // Auth & Navigation State
  const [user, setUser] = useState(() => {
    try {
      const cached = sessionStorage.getItem(USER_STORAGE_KEY);
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });
  const [verifying, setVerifying] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Dashboard Summary State -> GET /api/dashboard/summary
  const [dashboard, setDashboard] = useState(null);
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [moduleVisibilityFilter, setModuleVisibilityFilter] = useState('ALL'); // ALL | AVAILABLE

  // Toast Notification
  const [toast, setToast] = useState(null);

  const showToast = useCallback((type, message) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3500);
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
          if (isMounted) setUser(res.data.user);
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
    eventsList.forEach((evt) => window.addEventListener(evt, sendHeartbeat, { passive: true }));
    return () => {
      eventsList.forEach((evt) => window.removeEventListener(evt, sendHeartbeat));
    };
  }, [authBasePath, handleUnauthorized]);

  // =========================================================
  // API: GET /api/dashboard/summary
  // =========================================================
  const loadDashboardSummary = useCallback(
    async (manualRefresh = false) => {
      setLoadingDashboard(true);
      setLoadError('');

      try {
        const res = await api.get(`${dashboardBasePath}/summary`, {
          headers: getAuthHeaders(),
        });

        if (res.data?.success && res.data?.data) {
          setDashboard(normalizeDashboardSummary(res.data.data));
          if (manualRefresh) {
            showToast('success', 'Dashboard summary refreshed');
          }
        } else {
          const msg = res.data?.message || 'Unable to load dashboard summary';
          setLoadError(msg);
          if (manualRefresh) showToast('error', msg);
        }
      } catch (err) {
        if (err?.response?.status === 401) {
          handleUnauthorized();
          return;
        }
        const msg =
          err?.response?.data?.message || 'Dashboard loading failed. Please try again.';
        setLoadError(msg);
        if (manualRefresh) showToast('error', msg);
      } finally {
        setLoadingDashboard(false);
      }
    },
    [dashboardBasePath, getAuthHeaders, handleUnauthorized, showToast]
  );

  useEffect(() => {
    if (!verifying) {
      loadDashboardSummary(false);
    }
  }, [verifying, loadDashboardSummary]);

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
        <Loader2 size={30} color="#1D4ED8" style={{ animation: 'spin 0.85s linear infinite' }} />
        <span style={{ fontSize: '14px', fontWeight: 600, color: '#64748B' }}>
          Initializing SiteFlow Dashboard...
        </span>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  const overview = dashboard?.overview || {
    totalRecords: 0,
    totalLeads: 0,
    totalClients: 0,
    totalVendors: 0,
    totalProjects: 0,
    totalQuotations: 0,
    totalPurchaseOrders: 0,
    totalInvoices: 0,
    totalCalendarEvents: 0,
  };

  const finance = dashboard?.finance || {
    invoices: { count: 0, invoicedAmount: 0, outstandingAmount: 0 },
    receipts: { count: 0, receivedAmount: 0 },
    refunds: { count: 0, pendingCount: 0, refundedAmount: 0 },
    budgets: { count: 0, totalBudget: 0 },
    expenses: { count: 0, totalExpenses: 0 },
    netCashReceived: 0,
  };

  const collectionRate =
    finance.invoices.invoicedAmount > 0
      ? Math.min(
          100,
          Math.round((finance.receipts.receivedAmount / finance.invoices.invoicedAmount) * 100)
        )
      : 0;

  const budgetUtilizationRate =
    finance.budgets.totalBudget > 0
      ? Math.min(
          100,
          Math.round((finance.expenses.totalExpenses / finance.budgets.totalBudget) * 100)
        )
      : 0;

  const visibleModules = MODULE_DISPLAY_META.filter((m) => {
    if (moduleVisibilityFilter === 'AVAILABLE') {
      return dashboard?.modules?.[m.key]?.available;
    }
    return true;
  });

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
          font-size: clamp(1.08rem, 1.9vw, 1.4rem);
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
          gap: 10px;
          flex-shrink: 0;
        }

        .sf-code-badge {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 11.5px;
          font-weight: 800;
          color: #1D4ED8;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
          padding: 3px 9px;
          border-radius: 7px;
        }

        .sf-timestamp-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          height: 38px;
          padding: 0 12px;
          border-radius: 10px;
          background: #F8FAFC;
          border: 1px solid #E2E8F0;
          font-size: 12px;
          font-weight: 600;
          color: #475569;
          white-space: nowrap;
        }

        .sf-icon-btn {
          height: 38px;
          padding: 0 14px;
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

        .sf-icon-btn:hover:not(:disabled) {
          background: #F8FAFC;
          border-color: #CBD5E1;
          color: #1D4ED8;
        }

        .sf-icon-btn:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        /* CONTENT AREA */
        .sf-content-area {
          display: flex;
          flex-direction: column;
          width: 100%;
          min-width: 0;
          flex: 1 0 auto;
          padding: clamp(16px, 2.4vw, 26px) clamp(16px, 3vw, 32px);
          gap: 20px;
        }

        /* HERO BANNER */
        .sf-hero-banner {
          position: relative;
          border-radius: 20px;
          padding: 20px 24px;
          background: linear-gradient(135deg, #0F172A 0%, #1E3A8A 58%, #2563EB 100%);
          color: #FFFFFF;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 18px;
          flex-wrap: wrap;
          box-shadow: 0 20px 42px -18px rgba(30, 58, 138, 0.45);
          overflow: hidden;
        }

        .sf-hero-stats {
          display: flex;
          align-items: center;
          gap: 14px;
          flex-wrap: wrap;
        }

        .sf-hero-pill {
          padding: 11px 16px;
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.11);
          border: 1px solid rgba(255, 255, 255, 0.18);
          backdrop-filter: blur(8px);
          min-width: 148px;
        }

        .sf-hero-pill-label {
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #BFDBFE;
        }

        .sf-hero-pill-val {
          font-size: 20px;
          font-weight: 800;
          color: #FFFFFF;
          margin-top: 2px;
          letter-spacing: -0.02em;
        }

        /* SECTION HEADER */
        .sf-sec-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }

        .sf-sec-title {
          margin: 0;
          font-size: 15px;
          font-weight: 800;
          color: #0F172A;
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .sf-sec-sub {
          margin: 2px 0 0 0;
          font-size: 12px;
          color: #64748B;
        }

        /* OVERVIEW GRID (8 MODULES) */
        .sf-overview-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 14px;
        }

        .sf-ov-card {
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 16px;
          padding: 16px 18px;
          box-shadow: 0 10px 26px -16px rgba(15, 23, 42, 0.08);
          display: flex;
          flex-direction: column;
          gap: 12px;
          cursor: pointer;
          text-align: left;
          transition: all 0.18s ease;
        }

        .sf-ov-card:hover {
          border-color: #93C5FD;
          transform: translateY(-2px);
          box-shadow: 0 16px 32px -16px rgba(29, 78, 216, 0.22);
        }

        .sf-ov-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }

        .sf-ov-icon {
          width: 38px;
          height: 38px;
          border-radius: 11px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .sf-ov-val {
          font-size: 26px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.03em;
          line-height: 1.1;
        }

        .sf-ov-label {
          font-size: 12.5px;
          font-weight: 700;
          color: #64748B;
          margin-top: 2px;
        }

        /* FINANCE GRID */
        .sf-finance-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 14px;
        }

        .sf-fin-card {
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 18px;
          padding: 18px 20px;
          box-shadow: 0 12px 30px -18px rgba(15, 23, 42, 0.08);
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 12px;
        }

        .sf-fin-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }

        .sf-fin-title {
          font-size: 12px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #64748B;
        }

        .sf-fin-amount {
          font-size: 23px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
          line-height: 1.2;
        }

        .sf-fin-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 12px;
          color: #64748B;
          padding-top: 10px;
          border-top: 1px solid #F1F5F9;
        }

        .sf-progress-track {
          width: 100%;
          height: 7px;
          border-radius: 999px;
          background: #F1F5F9;
          overflow: hidden;
        }

        .sf-progress-fill {
          height: 100%;
          border-radius: 999px;
          transition: width 0.4s ease;
        }

        /* MODULES STATUS BREAKDOWN GRID */
        .sf-modules-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 14px;
        }

        .sf-mod-card {
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 18px;
          padding: 16px 18px;
          box-shadow: 0 12px 28px -18px rgba(15, 23, 42, 0.08);
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .sf-mod-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding-bottom: 10px;
          border-bottom: 1px solid #F1F5F9;
        }

        .sf-mod-title {
          font-size: 14px;
          font-weight: 800;
          color: #0F172A;
          margin: 0;
        }

        .sf-mod-link {
          background: none;
          border: none;
          padding: 0;
          font-size: 12px;
          font-weight: 700;
          color: #1D4ED8;
          display: inline-flex;
          align-items: center;
          gap: 3px;
          cursor: pointer;
        }

        .sf-mod-link:hover {
          text-decoration: underline;
        }

        .sf-status-list {
          display: flex;
          flex-direction: column;
          gap: 9px;
        }

        .sf-status-row {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .sf-status-row-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 12px;
        }

        .sf-status-pill {
          display: inline-flex;
          align-items: center;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 800;
          letter-spacing: 0.02em;
          border: 1px solid transparent;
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

        @media (max-width: 1200px) {
          .sf-overview-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .sf-finance-grid,
          .sf-modules-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 960px) {
          .sf-mobile-menu-btn {
            display: flex;
          }
          .sf-timestamp-pill {
            display: none;
          }
        }

        @media (max-width: 640px) {
          .sf-overview-grid,
          .sf-finance-grid,
          .sf-modules-grid {
            grid-template-columns: 1fr;
          }
          .sf-content-area {
            padding: 14px 14px 42px 14px;
          }
          .sf-toast {
            right: 16px;
            left: 16px;
            bottom: 20px;
          }
        }
      `}</style>

      {/* SIDEBAR */}
      <Sidebar
        items={DEFAULT_SIDEBAR_ITEMS}
        activeId="dashboard"
        onLogout={handleLogout}
        user={user}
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
                <h1 className="sf-page-title">SiteFlow Dashboard</h1>
                <span className="sf-code-badge">LIVE SUMMARY</span>
              </div>
              <p className="sf-page-sub">
                A clear overview of your leads, clients, projects, procurement and finances.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            {dashboard?.generatedAt && (
              <div className="sf-timestamp-pill" title="Snapshot generated timestamp">
                <Clock size={14} color="#2563EB" />
                <span>Updated: {formatTimestamp(dashboard.generatedAt)}</span>
              </div>
            )}

            <button
              type="button"
              disabled={loadingDashboard}
              onClick={() => loadDashboardSummary(true)}
              className="sf-icon-btn"
              title="Refresh dashboard summary"
            >
              <RefreshCw
                size={15}
                style={loadingDashboard ? { animation: 'spin 0.85s linear infinite' } : undefined}
              />
              <span>{loadingDashboard ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* ERROR STATE BANNER */}
          {loadError && !loadingDashboard && (
            <div
              style={{
                padding: '14px 18px',
                borderRadius: '14px',
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#B91C1C',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', fontWeight: 600 }}>
                <AlertCircle size={18} />
                <span>{loadError}</span>
              </div>
              <button
                type="button"
                onClick={() => loadDashboardSummary(true)}
                className="sf-icon-btn"
                style={{ height: '34px', borderColor: '#FCA5A5', color: '#B91C1C' }}
              >
                Retry
              </button>
            </div>
          )}

          {/* INITIAL LOADING STATE */}
          {loadingDashboard && !dashboard ? (
            <div
              style={{
                background: '#FFFFFF',
                borderRadius: '20px',
                border: '1px solid #E2E8F0',
                padding: '64px 20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '12px',
              }}
            >
              <Loader2 size={28} color="#1D4ED8" style={{ animation: 'spin 0.85s linear infinite' }} />
              <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#0F172A' }}>
                Loading SiteFlow Dashboard Summary...
              </div>
              <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                Aggregating overview metrics, module statuses, and financial balances
              </div>
            </div>
          ) : (
            <>
              {/* HERO SUMMARY STRIP */}
              <section className="sf-hero-banner">
                <div style={{ maxWidth: '520px' }}>
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      color: '#93C5FD',
                      marginBottom: '6px',
                    }}
                  >
                    <LayoutDashboard size={14} />
                    <span>Welcome back{user?.fullName ? `, ${user.fullName}` : ''}</span>
                  </div>
                  <h2
                    style={{
                      margin: 0,
                      fontSize: 'clamp(1.15rem, 2vw, 1.5rem)',
                      fontWeight: 800,
                      letterSpacing: '-0.02em',
                    }}
                  >
                    Workspace Command Center
                  </h2>
                  <p
                    style={{
                      margin: '5px 0 0 0',
                      fontSize: '13px',
                      color: '#DBEAFE',
                      lineHeight: 1.45,
                    }}
                  >
                    Tracking <strong>{overview.totalRecords.toLocaleString('en-IN')}</strong> records across CRM, projects, procurement, billing and calendar.
                  </p>
                </div>

                <div className="sf-hero-stats">
                  <div className="sf-hero-pill">
                    <div className="sf-hero-pill-label">Total Records</div>
                    <div className="sf-hero-pill-val">
                      {overview.totalRecords.toLocaleString('en-IN')}
                    </div>
                  </div>

                  <div className="sf-hero-pill">
                    <div className="sf-hero-pill-label">Net Cash Received</div>
                    <div className="sf-hero-pill-val" style={{ color: '#6EE7B7' }}>
                      {formatCompactCurrency(finance.netCashReceived)}
                    </div>
                  </div>

                  <div className="sf-hero-pill">
                    <div className="sf-hero-pill-label">Invoice Outstanding</div>
                    <div className="sf-hero-pill-val" style={{ color: '#FDE68A' }}>
                      {formatCompactCurrency(finance.invoices.outstandingAmount)}
                    </div>
                  </div>
                </div>
              </section>

              {/* =========================================================
                  SECTION A: OVERVIEW (overview.*)
                 ========================================================= */}
              <section style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="sf-sec-head">
                  <div>
                    <h3 className="sf-sec-title">
                      <Layers size={16} color="#1D4ED8" />
                      <span>Operations Overview</span>
                    </h3>
                    <p className="sf-sec-sub">
                      Click any module card to jump directly into its dedicated management workspace.
                    </p>
                  </div>
                </div>

                <div className="sf-overview-grid">
                  {OVERVIEW_CARD_CONFIG.map((item) => {
                    const IconComponent = item.icon;
                    const count = overview[item.key] ?? 0;

                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => navigate(item.route)}
                        className="sf-ov-card"
                      >
                        <div className="sf-ov-top">
                          <span
                            className="sf-ov-icon"
                            style={{ backgroundColor: item.bg, color: item.accent }}
                          >
                            <IconComponent size={19} />
                          </span>
                          <ArrowUpRight size={16} color="#94A3B8" />
                        </div>

                        <div>
                          <div className="sf-ov-val">{count.toLocaleString('en-IN')}</div>
                          <div className="sf-ov-label">{item.label}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* =========================================================
                  SECTION C: FINANCIAL SUMMARY (finance.*)
                 ========================================================= */}
              <section style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="sf-sec-head">
                  <div>
                    <h3 className="sf-sec-title">
                      <IndianRupee size={16} color="#059669" />
                      <span>Financial Snapshot</span>
                    </h3>
                    <p className="sf-sec-sub">
                      Overall cumulative totals across invoices, payment receipts, refunds, budgets, and tax-inclusive expenses.
                    </p>
                  </div>
                </div>

                <div className="sf-finance-grid">
                  {/* 1. Invoiced Amount & Outstanding */}
                  <div className="sf-fin-card">
                    <div className="sf-fin-head">
                      <span className="sf-fin-title">Total Invoiced</span>
                      <span
                        className="sf-ov-icon"
                        style={{ backgroundColor: '#EFF6FF', color: '#1D4ED8', width: '34px', height: '34px' }}
                      >
                        <Receipt size={16} />
                      </span>
                    </div>

                    <div>
                      <div className="sf-fin-amount" style={{ color: '#1E3A8A' }}>
                        {formatCurrency(finance.invoices.invoicedAmount)}
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                        Across <strong>{finance.invoices.count}</strong> invoices
                      </div>
                    </div>

                    <div className="sf-fin-meta">
                      <span>Outstanding Balance</span>
                      <strong style={{ color: '#B45309' }}>
                        {formatCurrency(finance.invoices.outstandingAmount)}
                      </strong>
                    </div>
                  </div>

                  {/* 2. Payment Receipts & Collection Progress */}
                  <div className="sf-fin-card">
                    <div className="sf-fin-head">
                      <span className="sf-fin-title">Total Receipts Collected</span>
                      <span
                        className="sf-ov-icon"
                        style={{ backgroundColor: '#ECFDF5', color: '#059669', width: '34px', height: '34px' }}
                      >
                        <Wallet size={16} />
                      </span>
                    </div>

                    <div>
                      <div className="sf-fin-amount" style={{ color: '#047857' }}>
                        {formatCurrency(finance.receipts.receivedAmount)}
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                        From <strong>{finance.receipts.count}</strong> payment receipts ({collectionRate}% collected)
                      </div>
                    </div>

                    <div className="sf-progress-track" title={`Collection ratio: ${collectionRate}%`}>
                      <div
                        className="sf-progress-fill"
                        style={{ width: `${collectionRate}%`, backgroundColor: '#10B981' }}
                      />
                    </div>
                  </div>

                  {/* 3. Net Cash Received */}
                  <div className="sf-fin-card">
                    <div className="sf-fin-head">
                      <span className="sf-fin-title">Net Cash Received</span>
                      <span
                        className="sf-ov-icon"
                        style={{ backgroundColor: '#EEF2FF', color: '#4338CA', width: '34px', height: '34px' }}
                      >
                        <TrendingUp size={16} />
                      </span>
                    </div>

                    <div>
                      <div className="sf-fin-amount" style={{ color: '#4338CA' }}>
                        {formatCurrency(finance.netCashReceived)}
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                        Receipts minus processed refunds
                      </div>
                    </div>

                    <div className="sf-fin-meta">
                      <span>Total Refunded ({finance.refunds.count})</span>
                      <strong style={{ color: '#B91C1C' }}>
                        -{formatCurrency(finance.refunds.refundedAmount)}
                      </strong>
                    </div>
                  </div>

                  {/* 4. Project Budgets */}
                  <div className="sf-fin-card">
                    <div className="sf-fin-head">
                      <span className="sf-fin-title">Total Project Budgets</span>
                      <span
                        className="sf-ov-icon"
                        style={{ backgroundColor: '#ECFEFF', color: '#0891B2', width: '34px', height: '34px' }}
                      >
                        <PiggyBank size={16} />
                      </span>
                    </div>

                    <div>
                      <div className="sf-fin-amount" style={{ color: '#0E7490' }}>
                        {formatCurrency(finance.budgets.totalBudget)}
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                        Allocated across <strong>{finance.budgets.count}</strong> budgets
                      </div>
                    </div>

                    <div className="sf-fin-meta">
                      <span>Budget Utilization</span>
                      <strong>{budgetUtilizationRate}%</strong>
                    </div>
                  </div>

                  {/* 5. Total Expenses (Tax Inclusive) */}
                  <div className="sf-fin-card">
                    <div className="sf-fin-head">
                      <span className="sf-fin-title">Total Expenses (Incl. Tax)</span>
                      <span
                        className="sf-ov-icon"
                        style={{ backgroundColor: '#FFFBEB', color: '#D97706', width: '34px', height: '34px' }}
                      >
                        <CreditCard size={16} />
                      </span>
                    </div>

                    <div>
                      <div className="sf-fin-amount" style={{ color: '#B45309' }}>
                        {formatCurrency(finance.expenses.totalExpenses)}
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                        Recorded across <strong>{finance.expenses.count}</strong> expense entries
                      </div>
                    </div>

                    <div className="sf-progress-track" title={`Expense vs Budget: ${budgetUtilizationRate}%`}>
                      <div
                        className="sf-progress-fill"
                        style={{
                          width: `${budgetUtilizationRate}%`,
                          backgroundColor: budgetUtilizationRate > 90 ? '#EF4444' : '#F59E0B',
                        }}
                      />
                    </div>
                  </div>

                  {/* 6. Refunds Summary */}
                  <div className="sf-fin-card">
                    <div className="sf-fin-head">
                      <span className="sf-fin-title">Refunds & Adjustments</span>
                      <span
                        className="sf-ov-icon"
                        style={{ backgroundColor: '#FEF2F2', color: '#DC2626', width: '34px', height: '34px' }}
                      >
                        <RotateCcw size={16} />
                      </span>
                    </div>

                    <div>
                      <div className="sf-fin-amount" style={{ color: '#B91C1C' }}>
                        {formatCurrency(finance.refunds.refundedAmount)}
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                        Total of <strong>{finance.refunds.count}</strong> refund records
                      </div>
                    </div>

                    <div className="sf-fin-meta">
                      <span>Pending Refunds</span>
                      <strong
                        style={{
                          color: finance.refunds.pendingCount > 0 ? '#B45309' : '#047857',
                        }}
                      >
                        {finance.refunds.pendingCount} pending
                      </strong>
                    </div>
                  </div>
                </div>
              </section>

              {/* =========================================================
                  SECTION B: MODULE STATUS BREAKDOWNS (modules.*)
                 ========================================================= */}
              <section style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="sf-sec-head">
                  <div>
                    <h3 className="sf-sec-title">
                      <TrendingDown size={16} color="#4F46E5" />
                      <span>Module Status Breakdown</span>
                    </h3>
                    <p className="sf-sec-sub">
                      Status overview for the main CRM and project operations modules.
                    </p>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => setModuleVisibilityFilter('ALL')}
                      className="sf-icon-btn"
                      style={{
                        height: '33px',
                        fontSize: '12px',
                        borderColor: moduleVisibilityFilter === 'ALL' ? '#2563EB' : '#E2E8F0',
                        color: moduleVisibilityFilter === 'ALL' ? '#1D4ED8' : '#475569',
                        background: moduleVisibilityFilter === 'ALL' ? '#EFF6FF' : '#FFFFFF',
                      }}
                    >
                      Core Modules ({MODULE_DISPLAY_META.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setModuleVisibilityFilter('AVAILABLE')}
                      className="sf-icon-btn"
                      style={{
                        height: '33px',
                        fontSize: '12px',
                        borderColor:
                          moduleVisibilityFilter === 'AVAILABLE' ? '#2563EB' : '#E2E8F0',
                        color: moduleVisibilityFilter === 'AVAILABLE' ? '#1D4ED8' : '#475569',
                        background:
                          moduleVisibilityFilter === 'AVAILABLE' ? '#EFF6FF' : '#FFFFFF',
                      }}
                    >
                      Available Only
                    </button>
                  </div>
                </div>

                <div className="sf-modules-grid">
                  {visibleModules.map((meta) => {
                    const mod = dashboard?.modules?.[meta.key] || {
                      available: false,
                      total: 0,
                      byStatus: [],
                    };

                    return (
                      <div key={meta.key} className="sf-mod-card">
                        <div className="sf-mod-head">
                          <div>
                            <h4 className="sf-mod-title">{meta.label}</h4>
                            <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                              Total: <strong>{mod.total.toLocaleString('en-IN')}</strong> records
                            </div>
                          </div>

                          {mod.available ? (
                            <button
                              type="button"
                              onClick={() => navigate(meta.route)}
                              className="sf-mod-link"
                            >
                              <span>Open</span>
                              <ArrowUpRight size={13} />
                            </button>
                          ) : (
                            <span
                              className="sf-status-pill"
                              style={{
                                backgroundColor: '#F1F5F9',
                                color: '#64748B',
                                borderColor: '#CBD5E1',
                              }}
                            >
                              UNAVAILABLE
                            </span>
                          )}
                        </div>

                        {!mod.available ? (
                          <div
                            style={{
                              padding: '16px 10px',
                              textAlign: 'center',
                              fontSize: '12px',
                              color: '#94A3B8',
                            }}
                          >
                            Module table not initialized yet (0 records).
                          </div>
                        ) : mod.byStatus.length === 0 ? (
                          <div
                            style={{
                              padding: '16px 10px',
                              textAlign: 'center',
                              fontSize: '12px',
                              color: '#64748B',
                            }}
                          >
                            No records in this module yet.
                          </div>
                        ) : (
                          <div className="sf-status-list">
                            {mod.byStatus.map((row, idx) => {
                              const st = getStatusPillStyle(row.status);
                              const pct =
                                mod.total > 0
                                  ? Math.min(100, Math.round((row.count / mod.total) * 100))
                                  : 0;

                              return (
                                <div key={`${row.status}-${idx}`} className="sf-status-row">
                                  <div className="sf-status-row-top">
                                    <span
                                      className="sf-status-pill"
                                      style={{
                                        backgroundColor: st.bg,
                                        color: st.color,
                                        borderColor: st.border,
                                      }}
                                    >
                                      {formatStatusLabel(row.status)}
                                    </span>

                                    <span style={{ fontWeight: 700, color: '#0F172A' }}>
                                      {row.count}{' '}
                                      <span style={{ fontWeight: 500, color: '#64748B' }}>
                                        ({pct}%)
                                      </span>
                                    </span>
                                  </div>

                                  <div className="sf-progress-track" style={{ height: '5px' }}>
                                    <div
                                      className="sf-progress-fill"
                                      style={{ width: `${pct}%`, backgroundColor: st.bar }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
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

export default DashboardPage;