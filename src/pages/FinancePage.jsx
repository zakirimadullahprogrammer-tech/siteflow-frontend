// src/pages/FinancePage.jsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  RefreshCw,
  FileText,
  Receipt,
  RotateCcw,
  Wallet,
  CreditCard,
  IndianRupee,
  ArrowUpRight,
  ArrowDownRight,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  PieChart,
  BarChart3,
  Activity,
  ChevronRight,
  Layers,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const TREND_MONTH_OPTIONS = [3, 6, 12, 18, 24];
const ACTIVITY_LIMIT_OPTIONS = [10, 20, 35, 50];

const ROUTE_PATHS = {
  invoices: '/finance/invoices',
  paymentReceipts: '/finance/payment-receipts',
  refunds: '/finance/refunds',
  budgetAndExpenses: '/finance/budget-and-expenses',
};

const INVOICE_STATUS_META = {
  DRAFT: { label: 'Draft', color: '#64748B', bg: '#F1F5F9', border: '#CBD5E1' },
  SENT: { label: 'Sent', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  PARTIALLY_PAID: { label: 'Partially Paid', color: '#B45309', bg: '#FFFBEB', border: '#FDE68A' },
  PAID: { label: 'Paid', color: '#047857', bg: '#ECFDF5', border: '#A7F3D0' },
  OVERDUE: { label: 'Overdue', color: '#B91C1C', bg: '#FEF2F2', border: '#FECACA' },
  CANCELLED: { label: 'Cancelled', color: '#475569', bg: '#F8FAFC', border: '#CBD5E1' },
};

const REFUND_STATUS_META = {
  REQUESTED: { label: 'Requested', color: '#A16207', bg: '#FEFCE8', border: '#FEF08A' },
  APPROVED: { label: 'Approved', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  PROCESSED: { label: 'Processed', color: '#047857', bg: '#ECFDF5', border: '#A7F3D0' },
  REJECTED: { label: 'Rejected', color: '#B91C1C', bg: '#FEF2F2', border: '#FECACA' },
  CANCELLED: { label: 'Cancelled', color: '#475569', bg: '#F8FAFC', border: '#CBD5E1' },
};

const RECEIPT_STATUS_META = {
  SUCCESS: { label: 'Success', color: '#047857', bg: '#ECFDF5', border: '#A7F3D0' },
  PENDING: { label: 'Pending', color: '#B45309', bg: '#FFFBEB', border: '#FDE68A' },
  FAILED: { label: 'Failed', color: '#B91C1C', bg: '#FEF2F2', border: '#FECACA' },
  REVERSED: { label: 'Reversed', color: '#475569', bg: '#F8FAFC', border: '#CBD5E1' },
};

const EXPENSE_CATEGORY_COLORS = [
  '#2563EB',
  '#059669',
  '#D97706',
  '#7C3AED',
  '#0891B2',
  '#DC2626',
  '#4F46E5',
  '#0D9488',
];

const EMPTY_SUMMARY = {
  invoices: {
    count: 0,
    totalAmount: 0,
    netPaid: 0,
    outstandingAmount: 0,
    byStatus: [],
  },
  paymentReceipts: {
    count: 0,
    successfulCount: 0,
    totalReceived: 0,
    byStatus: [],
  },
  refunds: {
    count: 0,
    pendingCount: 0,
    totalRefunded: 0,
    netReceived: 0,
    byStatus: [],
  },
  budgets: {
    projectsWithBudget: 0,
    totalBudget: 0,
    totalExpenses: 0,
    availableBudget: 0,
    utilizationPercentage: 0,
  },
  expenses: {
    count: 0,
    subtotal: 0,
    tax: 0,
    total: 0,
    byCategory: [],
  },
};

function formatINR(amount, compact = false) {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return '₹0';
  if (compact && Math.abs(num) >= 10000000) {
    return `₹${(num / 10000000).toFixed(2)}Cr`;
  }
  if (compact && Math.abs(num) >= 100000) {
    return `₹${(num / 100000).toFixed(2)}L`;
  }
  if (compact && Math.abs(num) >= 1000) {
    return `₹${(num / 1000).toFixed(1)}K`;
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

function formatMonthLabel(monthStr) {
  if (!monthStr) return '—';
  const [year, month] = String(monthStr).split('-');
  if (!year || !month) return monthStr;
  const date = new Date(Number(year), Number(month) - 1, 1);
  if (Number.isNaN(date.getTime())) return monthStr;
  return date.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

function formatDateTime(dateStr) {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function humanizeEnum(val) {
  if (!val) return 'Other';
  return String(val)
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function getActivityTypeMeta(type) {
  switch (type) {
    case 'INVOICE':
      return {
        label: 'Invoice',
        icon: FileText,
        color: '#1D4ED8',
        bg: '#EFF6FF',
        border: '#BFDBFE',
        route: ROUTE_PATHS.invoices,
      };
    case 'PAYMENT_RECEIPT':
      return {
        label: 'Payment Receipt',
        icon: Receipt,
        color: '#047857',
        bg: '#ECFDF5',
        border: '#A7F3D0',
        route: ROUTE_PATHS.paymentReceipts,
      };
    case 'REFUND':
      return {
        label: 'Refund',
        icon: RotateCcw,
        color: '#B45309',
        bg: '#FFFBEB',
        border: '#FDE68A',
        route: ROUTE_PATHS.refunds,
      };
    case 'EXPENSE':
      return {
        label: 'Expense',
        icon: CreditCard,
        color: '#B91C1C',
        bg: '#FEF2F2',
        border: '#FECACA',
        route: ROUTE_PATHS.budgetAndExpenses,
      };
    default:
      return {
        label: humanizeEnum(type),
        icon: Activity,
        color: '#475569',
        bg: '#F8FAFC',
        border: '#CBD5E1',
        route: '/finance',
      };
  }
}

function getGenericStatusBadge(type, status) {
  if (type === 'INVOICE' && INVOICE_STATUS_META[status]) return INVOICE_STATUS_META[status];
  if (type === 'REFUND' && REFUND_STATUS_META[status]) return REFUND_STATUS_META[status];
  if (type === 'PAYMENT_RECEIPT' && RECEIPT_STATUS_META[status]) {
    return RECEIPT_STATUS_META[status];
  }
  return {
    label: humanizeEnum(status || 'ACTIVE'),
    color: '#334155',
    bg: '#F1F5F9',
    border: '#CBD5E1',
  };
}

export function FinancePage({
  authBasePath = '/auth',
  financeBasePath = '/finance',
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

  // 1. GET /api/finance/dashboard/summary
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [loadingSummary, setLoadingSummary] = useState(false);

  // 2. GET /api/finance/dashboard/trends?months=...
  const [trendMonths, setTrendMonths] = useState(6);
  const [trends, setTrends] = useState([]);
  const [loadingTrends, setLoadingTrends] = useState(false);
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState(null);

  // 3. GET /api/finance/dashboard/recent-activity?limit=...
  const [activityLimit, setActivityLimit] = useState(10);
  const [activityTypeFilter, setActivityTypeFilter] = useState('ALL');
  const [recentActivity, setRecentActivity] = useState([]);
  const [loadingActivity, setLoadingActivity] = useState(false);

  // Toast Notification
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

  // Fetch Dashboard Summary -> GET /api/finance/dashboard/summary
  const fetchDashboardSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      const res = await api.get(`${financeBasePath}/dashboard/summary`, {
        headers: getAuthHeaders(),
      });
      if (res.data?.success && res.data?.data) {
        setSummary({
          invoices: { ...EMPTY_SUMMARY.invoices, ...(res.data.data.invoices || {}) },
          paymentReceipts: {
            ...EMPTY_SUMMARY.paymentReceipts,
            ...(res.data.data.paymentReceipts || {}),
          },
          refunds: { ...EMPTY_SUMMARY.refunds, ...(res.data.data.refunds || {}) },
          budgets: { ...EMPTY_SUMMARY.budgets, ...(res.data.data.budgets || {}) },
          expenses: { ...EMPTY_SUMMARY.expenses, ...(res.data.data.expenses || {}) },
        });
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load finance summary');
      }
    } finally {
      setLoadingSummary(false);
    }
  }, [financeBasePath, getAuthHeaders, handleUnauthorized, showToast]);

  // Fetch Monthly Finance Trends -> GET /api/finance/dashboard/trends?months=...
  const fetchDashboardTrends = useCallback(async () => {
    setLoadingTrends(true);
    try {
      const clampedMonths = Math.min(24, Math.max(3, Number(trendMonths) || 6));
      const res = await api.get(`${financeBasePath}/dashboard/trends`, {
        headers: getAuthHeaders(),
        params: { months: clampedMonths },
      });
      if (res.data?.success) {
        setTrends(Array.isArray(res.data.data) ? res.data.data : []);
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load monthly trends');
      }
    } finally {
      setLoadingTrends(false);
    }
  }, [financeBasePath, getAuthHeaders, trendMonths, handleUnauthorized, showToast]);

  // Fetch Recent Finance Activity -> GET /api/finance/dashboard/recent-activity?limit=...
  const fetchRecentActivity = useCallback(async () => {
    setLoadingActivity(true);
    try {
      const clampedLimit = Math.min(50, Math.max(1, Number(activityLimit) || 10));
      const res = await api.get(`${financeBasePath}/dashboard/recent-activity`, {
        headers: getAuthHeaders(),
        params: { limit: clampedLimit },
      });
      if (res.data?.success) {
        setRecentActivity(Array.isArray(res.data.data) ? res.data.data : []);
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load recent transactions');
      }
    } finally {
      setLoadingActivity(false);
    }
  }, [financeBasePath, getAuthHeaders, activityLimit, handleUnauthorized, showToast]);

  useEffect(() => {
    if (!verifying) {
      fetchDashboardSummary();
    }
  }, [verifying, fetchDashboardSummary]);

  useEffect(() => {
    if (!verifying) {
      fetchDashboardTrends();
    }
  }, [verifying, fetchDashboardTrends]);

  useEffect(() => {
    if (!verifying) {
      fetchRecentActivity();
    }
  }, [verifying, fetchRecentActivity]);

  const refreshAll = () => {
    fetchDashboardSummary();
    fetchDashboardTrends();
    fetchRecentActivity();
  };

  // Derived Financial Metrics
  const collectionRate = useMemo(() => {
    const total = Number(summary.invoices.totalAmount || 0);
    const paid = Number(summary.invoices.netPaid || 0);
    if (total <= 0) return 0;
    return Math.min(100, Math.round((paid / total) * 1000) / 10);
  }, [summary.invoices]);

  const netOperatingCashflow = useMemo(() => {
    const netRec = Number(
      summary.refunds.netReceived ??
        Number(summary.paymentReceipts.totalReceived || 0) -
          Number(summary.refunds.totalRefunded || 0)
    );
    const totalExp = Number(summary.expenses.total || 0);
    return netRec - totalExp;
  }, [summary.refunds, summary.paymentReceipts, summary.expenses]);

  const utilizationPct = useMemo(() => {
    const raw = Number(summary.budgets.utilizationPercentage ?? 0);
    return Number.isNaN(raw) ? 0 : Math.max(0, raw);
  }, [summary.budgets.utilizationPercentage]);

  // Max value across trend series for proportional bar heights
  const maxTrendValue = useMemo(() => {
    let maxVal = 0;
    trends.forEach((row) => {
      maxVal = Math.max(
        maxVal,
        Number(row.invoiced || 0),
        Number(row.received || 0),
        Number(row.refunded || 0),
        Number(row.expenses || 0)
      );
    });
    return maxVal > 0 ? maxVal : 1;
  }, [trends]);

  const trendTotals = useMemo(() => {
    return trends.reduce(
      (acc, cur) => ({
        invoiced: acc.invoiced + Number(cur.invoiced || 0),
        received: acc.received + Number(cur.received || 0),
        refunded: acc.refunded + Number(cur.refunded || 0),
        expenses: acc.expenses + Number(cur.expenses || 0),
      }),
      { invoiced: 0, received: 0, refunded: 0, expenses: 0 }
    );
  }, [trends]);

  // Filtered recent activity by type pill
  const filteredActivity = useMemo(() => {
    if (activityTypeFilter === 'ALL') return recentActivity;
    return recentActivity.filter((item) => item.type === activityTypeFilter);
  }, [recentActivity, activityTypeFilter]);

  const handleSidebarSelect = (item) => {
    if (item.id === 'finance') return;
    if (item.path) {
      navigate(item.path);
    }
  };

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
          Loading Finance Overview...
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
          height: auto;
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
          font-size: clamp(1.05rem, 1.8vw, 1.35rem);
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
          word-break: break-word;
          overflow-wrap: anywhere;
        }

        .sf-topbar-right {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-shrink: 0;
          flex-wrap: wrap;
        }

        .sf-icon-btn {
          height: 38px;
          padding: 0 12px;
          border-radius: 10px;
          border: 1px solid #E2E8F0;
          background: #FFFFFF;
          color: #334155;
          font-size: 12.5px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
          transition: all 0.18s ease;
          white-space: nowrap;
        }

        .sf-icon-btn:hover {
          background: #F8FAFC;
          border-color: #93C5FD;
          color: #1D4ED8;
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

        /* MODULE QUICK NAV STRIP (4 ROUTES) */
        .sf-module-strip {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px;
        }

        .sf-mod-link {
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 14px;
          padding: 13px 15px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          cursor: pointer;
          text-align: left;
          transition: all 0.16s ease;
        }

        .sf-mod-link:hover {
          border-color: #93C5FD;
          transform: translateY(-1px);
          box-shadow: 0 10px 22px -12px rgba(29, 78, 216, 0.25);
        }

        /* PRIMARY 6 KPI CARDS */
        .sf-kpi-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 14px;
          width: 100%;
        }

        .sf-kpi-card {
          background: #FFFFFF;
          border-radius: 18px;
          padding: 18px 20px;
          border: 1px solid #E2E8F0;
          box-shadow: 0 8px 24px -12px rgba(15, 23, 42, 0.07);
          display: flex;
          flex-direction: column;
          gap: 8px;
          cursor: pointer;
          min-width: 0;
          transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
        }

        .sf-kpi-card:hover {
          transform: translateY(-2px);
          border-color: #93C5FD;
          box-shadow: 0 14px 28px -12px rgba(29, 78, 216, 0.14);
        }

        .sf-kpi-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 12.5px;
          font-weight: 700;
          color: #64748B;
        }

        .sf-kpi-icon-box {
          width: 32px;
          height: 32px;
          border-radius: 10px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .sf-kpi-val {
          font-size: 24px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
          word-break: break-word;
        }

        .sf-kpi-foot {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 12px;
          color: #64748B;
        }

        /* PANELS */
        .sf-panel {
          position: relative;
          width: 100%;
          min-width: 0;
          background: #FFFFFF;
          border-radius: 20px;
          border: 1px solid #E2E8F0;
          box-shadow: 0 16px 36px -16px rgba(15, 23, 42, 0.07);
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
          padding: 18px 22px;
          border-bottom: 1px solid #F1F5F9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
        }

        .sf-panel-title {
          font-size: 15px;
          font-weight: 800;
          color: #0F172A;
          margin: 0;
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .sf-panel-sub {
          font-size: 12px;
          color: #64748B;
          margin: 2px 0 0 0;
        }

        .sf-panel-body {
          padding: 20px 22px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        /* BUDGET UTILIZATION + CASHFLOW ROW */
        .sf-two-col-grid {
          display: grid;
          grid-template-columns: 1.25fr 1fr;
          gap: 18px;
          width: 100%;
        }

        .sf-three-col-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 18px;
          width: 100%;
        }

        /* PROGRESS METERS */
        .sf-meter-track {
          width: 100%;
          height: 12px;
          border-radius: 999px;
          background: #F1F5F9;
          overflow: hidden;
          border: 1px solid #E2E8F0;
        }

        .sf-meter-fill {
          height: 100%;
          border-radius: 999px;
          transition: width 0.35s ease;
        }

        .sf-mini-bar-track {
          width: 100%;
          height: 8px;
          border-radius: 999px;
          background: #F1F5F9;
          overflow: hidden;
        }

        .sf-mini-bar-fill {
          height: 100%;
          border-radius: 999px;
          transition: width 0.3s ease;
        }

        /* MONTHLY TRENDS GROUPED BAR CHART */
        .sf-chart-legend {
          display: flex;
          align-items: center;
          gap: 14px;
          flex-wrap: wrap;
        }

        .sf-legend-item {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 700;
          color: #475569;
        }

        .sf-legend-dot {
          width: 10px;
          height: 10px;
          border-radius: 3px;
          flex-shrink: 0;
        }

        .sf-chart-scroll {
          width: 100%;
          overflow-x: auto;
          padding-bottom: 4px;
        }

        .sf-bars-stage {
          min-width: 580px;
          height: 230px;
          padding: 16px 12px 0 12px;
          border-bottom: 1px solid #CBD5E1;
          background-image: linear-gradient(to top, #F1F5F9 1px, transparent 1px);
          background-size: 100% 25%;
          display: flex;
          align-items: flex-end;
          justify-content: space-around;
          gap: 12px;
        }

        .sf-month-col {
          flex: 1;
          min-width: 64px;
          height: 100%;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: flex-end;
          cursor: pointer;
          padding: 0 4px;
          border-radius: 10px 10px 0 0;
          transition: background-color 0.15s ease;
        }

        .sf-month-col:hover,
        .sf-month-col.is-hovered {
          background-color: rgba(239, 246, 255, 0.85);
        }

        .sf-bar-cluster {
          width: 100%;
          height: 196px;
          display: flex;
          align-items: flex-end;
          justify-content: center;
          gap: 4px;
        }

        .sf-bar-stick {
          width: 12px;
          min-height: 3px;
          border-radius: 5px 5px 0 0;
          transition: height 0.3s ease, opacity 0.15s ease;
        }

        .sf-month-axis-row {
          min-width: 580px;
          padding: 8px 12px 0 12px;
          display: flex;
          align-items: center;
          justify-content: space-around;
          gap: 12px;
        }

        .sf-month-label {
          flex: 1;
          min-width: 64px;
          text-align: center;
          font-size: 11.5px;
          font-weight: 700;
          color: #64748B;
        }

        /* FILTER PILLS */
        .sf-pill-row {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }

        .sf-filter-pill {
          height: 30px;
          padding: 0 11px;
          border-radius: 999px;
          border: 1px solid #E2E8F0;
          background: #FFFFFF;
          color: #475569;
          font-size: 11.5px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.14s ease;
        }

        .sf-filter-pill:hover {
          border-color: #93C5FD;
          color: #1D4ED8;
        }

        .sf-filter-pill.is-active {
          background: #1E3A8A;
          border-color: #1E3A8A;
          color: #FFFFFF;
        }

        .sf-control-sm {
          height: 32px;
          padding: 0 10px;
          border-radius: 9px;
          border: 1px solid #CBD5E1;
          background: #F8FAFC;
          font-size: 12px;
          font-weight: 600;
          color: #0F172A;
          cursor: pointer;
        }

        /* RECENT ACTIVITY TABLE */
        .sf-table-wrap {
          width: 100%;
          overflow-x: auto;
        }

        .sf-table {
          width: 100%;
          border-collapse: collapse;
          text-align: left;
          min-width: 780px;
        }

        .sf-table th {
          padding: 12px 18px;
          font-size: 11.5px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: #64748B;
          background: #F8FAFC;
          border-bottom: 1px solid #E2E8F0;
          white-space: nowrap;
        }

        .sf-table td {
          padding: 13px 18px;
          font-size: 13.5px;
          color: #1E293B;
          border-bottom: 1px solid #F1F5F9;
          vertical-align: middle;
        }

        .sf-table tbody tr {
          cursor: pointer;
          transition: background-color 0.15s ease;
        }

        .sf-table tbody tr:hover {
          background-color: #F8FAFC;
        }

        .sf-code-badge {
          display: inline-block;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 11.5px;
          font-weight: 700;
          color: #1D4ED8;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
          padding: 2px 8px;
          border-radius: 6px;
        }

        .sf-badge-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 700;
          border: 1px solid transparent;
          white-space: nowrap;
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
          .sf-module-strip {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .sf-three-col-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 960px) {
          .sf-mobile-menu-btn {
            display: flex;
          }
          .sf-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .sf-two-col-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 640px) {
          .sf-topbar-right {
            display: none !important;
          }
          .sf-content-area {
            padding: 14px 14px 32px 14px;
            gap: 16px;
          }
          .sf-kpi-grid,
          .sf-module-strip {
            grid-template-columns: 1fr;
          }
          .sf-kpi-val {
            font-size: 20px;
          }
          .sf-panel-head,
          .sf-panel-body {
            padding: 14px 16px;
          }
        }
      `}</style>

      {/* SIDEBAR */}
      <Sidebar
        items={DEFAULT_SIDEBAR_ITEMS}
        activeId="finance"
        onSelect={handleSidebarSelect}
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
              <h1 className="sf-page-title">Finance Command Center</h1>
              <p className="sf-page-sub">
                Consolidated overview of invoices, payment receipts, refunds, project budgets, and
                operating expenses.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button
              type="button"
              onClick={() => navigate(ROUTE_PATHS.invoices)}
              className="sf-icon-btn"
            >
              <FileText size={14} />
              <span>Invoices</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(ROUTE_PATHS.paymentReceipts)}
              className="sf-icon-btn"
            >
              <Receipt size={14} />
              <span>Payment Receipts</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(ROUTE_PATHS.refunds)}
              className="sf-icon-btn"
            >
              <RotateCcw size={14} />
              <span>Refunds</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(ROUTE_PATHS.budgetAndExpenses)}
              className="sf-icon-btn"
            >
              <Wallet size={14} />
              <span>Budget & Expenses</span>
            </button>
            <button
              type="button"
              onClick={refreshAll}
              className="sf-icon-btn"
              title="Refresh all financial metrics"
            >
              <RefreshCw
                size={14}
                style={
                  loadingSummary || loadingTrends || loadingActivity
                    ? { animation: 'spin 0.85s linear infinite' }
                    : undefined
                }
              />
              <span>Refresh</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* QUICK FINANCE MODULE LAUNCHER (4 ROUTES) */}
          <section className="sf-module-strip" aria-label="Finance sub-modules">
            <button
              type="button"
              onClick={() => navigate(ROUTE_PATHS.invoices)}
              className="sf-mod-link"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <span
                  className="sf-kpi-icon-box"
                  style={{ background: '#EFF6FF', color: '#1D4ED8' }}
                >
                  <FileText size={16} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                    Invoices ({summary.invoices.count ?? 0})
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748B' }}>Billing & GST</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94A3B8" />
            </button>

            <button
              type="button"
              onClick={() => navigate(ROUTE_PATHS.paymentReceipts)}
              className="sf-mod-link"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <span
                  className="sf-kpi-icon-box"
                  style={{ background: '#ECFDF5', color: '#047857' }}
                >
                  <Receipt size={16} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                    Payment Receipts ({summary.paymentReceipts.count ?? 0})
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748B' }}>
                    {summary.paymentReceipts.successfulCount ?? 0} verified
                  </div>
                </div>
              </div>
              <ChevronRight size={16} color="#94A3B8" />
            </button>

            <button
              type="button"
              onClick={() => navigate(ROUTE_PATHS.refunds)}
              className="sf-mod-link"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <span
                  className="sf-kpi-icon-box"
                  style={{ background: '#FFFBEB', color: '#B45309' }}
                >
                  <RotateCcw size={16} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                    Refunds ({summary.refunds.count ?? 0})
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748B' }}>
                    {summary.refunds.pendingCount ?? 0} pending
                  </div>
                </div>
              </div>
              <ChevronRight size={16} color="#94A3B8" />
            </button>

            <button
              type="button"
              onClick={() => navigate(ROUTE_PATHS.budgetAndExpenses)}
              className="sf-mod-link"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <span
                  className="sf-kpi-icon-box"
                  style={{ background: '#F5F3FF', color: '#6D28D9' }}
                >
                  <Wallet size={16} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                    Budget & Expenses
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748B' }}>
                    {utilizationPct.toFixed(1)}% utilized · {summary.expenses.count ?? 0} expenses
                  </div>
                </div>
              </div>
              <ChevronRight size={16} color="#94A3B8" />
            </button>
          </section>

          {/* 6 CORE SUMMARY KPI CARDS (GET /api/finance/dashboard/summary) */}
          <section className="sf-kpi-grid" aria-label="Financial summary KPIs">
            {/* 1. Total Invoiced -> invoices.totalAmount */}
            <div
              className="sf-kpi-card"
              onClick={() => navigate(ROUTE_PATHS.invoices)}
            >
              <div className="sf-kpi-head">
                <span>Total Invoiced</span>
                <span
                  className="sf-kpi-icon-box"
                  style={{ background: '#EFF6FF', color: '#1D4ED8' }}
                >
                  <FileText size={16} />
                </span>
              </div>
              <div className="sf-kpi-val" style={{ color: '#1E3A8A' }}>
                {formatINR(summary.invoices.totalAmount)}
              </div>
              <div className="sf-kpi-foot">
                <span>
                  Across <strong>{summary.invoices.count ?? 0}</strong> invoices
                </span>
                <span style={{ color: '#1D4ED8', fontWeight: 700 }}>
                  Net Paid: {formatINR(summary.invoices.netPaid, true)}
                </span>
              </div>
            </div>

            {/* 2. Total Received -> paymentReceipts.totalReceived */}
            <div
              className="sf-kpi-card"
              onClick={() => navigate(ROUTE_PATHS.paymentReceipts)}
            >
              <div className="sf-kpi-head">
                <span>Total Received</span>
                <span
                  className="sf-kpi-icon-box"
                  style={{ background: '#ECFDF5', color: '#047857' }}
                >
                  <ArrowDownRight size={16} />
                </span>
              </div>
              <div className="sf-kpi-val" style={{ color: '#047857' }}>
                {formatINR(summary.paymentReceipts.totalReceived)}
              </div>
              <div className="sf-kpi-foot">
                <span>
                  <strong>{summary.paymentReceipts.successfulCount ?? 0}</strong> /{' '}
                  {summary.paymentReceipts.count ?? 0} successful receipts
                </span>
                <span style={{ color: '#047857', fontWeight: 700 }}>{collectionRate}% billed</span>
              </div>
            </div>

            {/* 3. Outstanding Receivables -> invoices.outstandingAmount */}
            <div
              className="sf-kpi-card"
              onClick={() => navigate(ROUTE_PATHS.invoices)}
            >
              <div className="sf-kpi-head">
                <span>Outstanding Amount</span>
                <span
                  className="sf-kpi-icon-box"
                  style={{ background: '#FFFBEB', color: '#B45309' }}
                >
                  <Clock size={16} />
                </span>
              </div>
              <div className="sf-kpi-val" style={{ color: '#B45309' }}>
                {formatINR(summary.invoices.outstandingAmount)}
              </div>
              <div className="sf-kpi-foot">
                <span>Pending client collections</span>
                <span style={{ color: '#B45309', fontWeight: 700 }}>View Invoices →</span>
              </div>
            </div>

            {/* 4. Total Refunded -> refunds.totalRefunded */}
            <div
              className="sf-kpi-card"
              onClick={() => navigate(ROUTE_PATHS.refunds)}
            >
              <div className="sf-kpi-head">
                <span>Total Refunded</span>
                <span
                  className="sf-kpi-icon-box"
                  style={{ background: '#FEF2F2', color: '#B91C1C' }}
                >
                  <RotateCcw size={16} />
                </span>
              </div>
              <div className="sf-kpi-val" style={{ color: '#B91C1C' }}>
                {formatINR(summary.refunds.totalRefunded)}
              </div>
              <div className="sf-kpi-foot">
                <span>
                  Net Received: <strong>{formatINR(summary.refunds.netReceived, true)}</strong>
                </span>
                <span style={{ color: '#B45309', fontWeight: 700 }}>
                  {summary.refunds.pendingCount ?? 0} pending
                </span>
              </div>
            </div>

            {/* 5. Total Budget -> budgets.totalBudget */}
            <div
              className="sf-kpi-card"
              onClick={() => navigate(ROUTE_PATHS.budgetAndExpenses)}
            >
              <div className="sf-kpi-head">
                <span>Total Allocated Budget</span>
                <span
                  className="sf-kpi-icon-box"
                  style={{ background: '#F5F3FF', color: '#6D28D9' }}
                >
                  <Wallet size={16} />
                </span>
              </div>
              <div className="sf-kpi-val" style={{ color: '#5B21B6' }}>
                {formatINR(summary.budgets.totalBudget)}
              </div>
              <div className="sf-kpi-foot">
                <span>
                  <strong>{summary.budgets.projectsWithBudget ?? 0}</strong> active budgeted projects
                </span>
                <span style={{ color: '#047857', fontWeight: 700 }}>
                  Avail: {formatINR(summary.budgets.availableBudget, true)}
                </span>
              </div>
            </div>

            {/* 6. Total Expenses -> expenses.total */}
            <div
              className="sf-kpi-card"
              onClick={() => navigate(ROUTE_PATHS.budgetAndExpenses)}
            >
              <div className="sf-kpi-head">
                <span>Total Expenses</span>
                <span
                  className="sf-kpi-icon-box"
                  style={{ background: '#FEF2F2', color: '#DC2626' }}
                >
                  <ArrowUpRight size={16} />
                </span>
              </div>
              <div className="sf-kpi-val" style={{ color: '#991B1B' }}>
                {formatINR(summary.expenses.total)}
              </div>
              <div className="sf-kpi-foot">
                <span>
                  {summary.expenses.count ?? 0} entries · Sub:{' '}
                  {formatINR(summary.expenses.subtotal, true)}
                </span>
                <span style={{ color: '#64748B', fontWeight: 700 }}>
                  Tax: {formatINR(summary.expenses.tax, true)}
                </span>
              </div>
            </div>
          </section>

          {/* BUDGET UTILIZATION & NET CASHFLOW HEALTH */}
          <section className="sf-two-col-grid">
            {/* Budget Utilization Card -> budgets.utilizationPercentage */}
            <div className="sf-panel">
              <div
                className="sf-panel-top-bar"
                style={{ background: 'linear-gradient(90deg, #6D28D9 0%, #2563EB 100%)' }}
              />
              <div className="sf-panel-head">
                <div>
                  <h2 className="sf-panel-title">
                    <Wallet size={16} color="#6D28D9" />
                    <span>Project Budget Utilization</span>
                  </h2>
                  <p className="sf-panel-sub">
                    Approved project budgets vs cumulative project expenses
                  </p>
                </div>
                <span
                  className="sf-badge-pill"
                  style={{
                    backgroundColor:
                      utilizationPct >= 90
                        ? '#FEF2F2'
                        : utilizationPct >= 75
                        ? '#FFFBEB'
                        : '#ECFDF5',
                    color:
                      utilizationPct >= 90
                        ? '#B91C1C'
                        : utilizationPct >= 75
                        ? '#B45309'
                        : '#047857',
                    borderColor:
                      utilizationPct >= 90
                        ? '#FECACA'
                        : utilizationPct >= 75
                        ? '#FDE68A'
                        : '#A7F3D0',
                  }}
                >
                  {utilizationPct.toFixed(2)}% Utilized
                </span>
              </div>

              <div className="sf-panel-body">
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      marginBottom: '8px',
                    }}
                  >
                    <span style={{ color: '#475569' }}>
                      Spent: {formatINR(summary.budgets.totalExpenses)}
                    </span>
                    <span style={{ color: '#0F172A' }}>
                      Cap: {formatINR(summary.budgets.totalBudget)}
                    </span>
                  </div>
                  <div className="sf-meter-track">
                    <div
                      className="sf-meter-fill"
                      style={{
                        width: `${Math.min(100, utilizationPct)}%`,
                        background:
                          utilizationPct >= 90
                            ? 'linear-gradient(90deg, #DC2626 0%, #EF4444 100%)'
                            : utilizationPct >= 75
                            ? 'linear-gradient(90deg, #D97706 0%, #F59E0B 100%)'
                            : 'linear-gradient(90deg, #6D28D9 0%, #2563EB 100%)',
                      }}
                    />
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: '10px',
                    paddingTop: '4px',
                  }}
                >
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: '12px',
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                    }}
                  >
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B' }}>
                      TOTAL BUDGET
                    </div>
                    <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A', marginTop: '2px' }}>
                      {formatINR(summary.budgets.totalBudget)}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: '12px',
                      background: '#FEF2F2',
                      border: '1px solid #FECACA',
                    }}
                  >
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#B91C1C' }}>
                      BUDGET SPENT
                    </div>
                    <div style={{ fontSize: '15px', fontWeight: 800, color: '#991B1B', marginTop: '2px' }}>
                      {formatINR(summary.budgets.totalExpenses)}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: '12px',
                      background: '#ECFDF5',
                      border: '1px solid #A7F3D0',
                    }}
                  >
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#047857' }}>
                      AVAILABLE
                    </div>
                    <div style={{ fontSize: '15px', fontWeight: 800, color: '#065F46', marginTop: '2px' }}>
                      {formatINR(summary.budgets.availableBudget)}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Cashflow & Collection Efficiency Card */}
            <div className="sf-panel">
              <div
                className="sf-panel-top-bar"
                style={{ background: 'linear-gradient(90deg, #059669 0%, #0EA5E9 100%)' }}
              />
              <div className="sf-panel-head">
                <div>
                  <h2 className="sf-panel-title">
                    <IndianRupee size={16} color="#059669" />
                    <span>Cashflow & Collection Snapshot</span>
                  </h2>
                  <p className="sf-panel-sub">
                    Net collections after refunds minus total recorded expenses
                  </p>
                </div>
                <span
                  className="sf-badge-pill"
                  style={{
                    backgroundColor: netOperatingCashflow >= 0 ? '#ECFDF5' : '#FEF2F2',
                    color: netOperatingCashflow >= 0 ? '#047857' : '#B91C1C',
                    borderColor: netOperatingCashflow >= 0 ? '#A7F3D0' : '#FECACA',
                  }}
                >
                  {netOperatingCashflow >= 0 ? 'Positive Cashflow' : 'Net Outflow'}
                </span>
              </div>

              <div className="sf-panel-body">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    justifyContent: 'space-between',
                    gap: '12px',
                    padding: '12px 14px',
                    borderRadius: '13px',
                    background: netOperatingCashflow >= 0 ? '#F0FDF4' : '#FEF2F2',
                    border: `1px solid ${netOperatingCashflow >= 0 ? '#BBF7D0' : '#FECACA'}`,
                  }}
                >
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
                      NET CASH POSITION (NET RECEIVED − EXPENSES)
                    </div>
                    <div
                      style={{
                        fontSize: '21px',
                        fontWeight: 800,
                        color: netOperatingCashflow >= 0 ? '#047857' : '#B91C1C',
                        marginTop: '2px',
                      }}
                    >
                      {formatINR(netOperatingCashflow)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B' }}>
                      COLLECTION RATE
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: '#1E3A8A' }}>
                      {collectionRate}%
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    fontSize: '12.5px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>Gross Receipts Collected</span>
                    <strong style={{ color: '#047857' }}>
                      +{formatINR(summary.paymentReceipts.totalReceived)}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>Processed Client Refunds</span>
                    <strong style={{ color: '#B45309' }}>
                      −{formatINR(summary.refunds.totalRefunded)}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>
                      Expenses (Sub {formatINR(summary.expenses.subtotal)} + Tax{' '}
                      {formatINR(summary.expenses.tax)})
                    </span>
                    <strong style={{ color: '#B91C1C' }}>
                      −{formatINR(summary.expenses.total)}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* MONTHLY FINANCE TRENDS CHART (GET /api/finance/dashboard/trends?months=...) */}
          <section className="sf-panel">
            <div className="sf-panel-top-bar" />
            <div className="sf-panel-head">
              <div>
                <h2 className="sf-panel-title">
                  <BarChart3 size={16} color="#2563EB" />
                  <span>Monthly Financial Performance</span>
                </h2>
                <p className="sf-panel-sub">
                  Compare monthly invoiced revenue, receipts collected, refunds issued, and
                  expenses
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <div className="sf-chart-legend">
                  <span className="sf-legend-item">
                    <span className="sf-legend-dot" style={{ background: '#2563EB' }} />
                    Invoiced
                  </span>
                  <span className="sf-legend-item">
                    <span className="sf-legend-dot" style={{ background: '#059669' }} />
                    Received
                  </span>
                  <span className="sf-legend-item">
                    <span className="sf-legend-dot" style={{ background: '#D97706' }} />
                    Refunded
                  </span>
                  <span className="sf-legend-item">
                    <span className="sf-legend-dot" style={{ background: '#DC2626' }} />
                    Expenses
                  </span>
                </div>

                <select
                  value={trendMonths}
                  onChange={(e) => setTrendMonths(Number(e.target.value))}
                  className="sf-control-sm"
                  aria-label="Select trend window in months"
                >
                  {TREND_MONTH_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      Last {m} Months
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="sf-panel-body">
              {loadingTrends ? (
                <div style={{ textAlign: 'center', padding: '44px 16px' }}>
                  <Loader2
                    size={24}
                    color="#1D4ED8"
                    style={{ animation: 'spin 0.85s linear infinite' }}
                  />
                  <div style={{ marginTop: '8px', fontSize: '13px', color: '#64748B' }}>
                    Loading {trendMonths}-month trends...
                  </div>
                </div>
              ) : trends.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 16px', color: '#64748B' }}>
                  No monthly trend data recorded for this period yet.
                </div>
              ) : (
                <>
                  {/* Active / Period Summary Strip */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                      gap: '10px',
                      padding: '10px 14px',
                      borderRadius: '12px',
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B' }}>
                        {hoveredMonthIdx !== null && trends[hoveredMonthIdx]
                          ? `${formatMonthLabel(trends[hoveredMonthIdx].month)} INVOICED`
                          : `${trends.length}-MO INVOICED`}
                      </div>
                      <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#1D4ED8' }}>
                        {formatINR(
                          hoveredMonthIdx !== null && trends[hoveredMonthIdx]
                            ? trends[hoveredMonthIdx].invoiced
                            : trendTotals.invoiced
                        )}
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B' }}>
                        {hoveredMonthIdx !== null && trends[hoveredMonthIdx]
                          ? `${formatMonthLabel(trends[hoveredMonthIdx].month)} RECEIVED`
                          : `${trends.length}-MO RECEIVED`}
                      </div>
                      <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#047857' }}>
                        {formatINR(
                          hoveredMonthIdx !== null && trends[hoveredMonthIdx]
                            ? trends[hoveredMonthIdx].received
                            : trendTotals.received
                        )}
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B' }}>
                        {hoveredMonthIdx !== null && trends[hoveredMonthIdx]
                          ? `${formatMonthLabel(trends[hoveredMonthIdx].month)} REFUNDED`
                          : `${trends.length}-MO REFUNDED`}
                      </div>
                      <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#B45309' }}>
                        {formatINR(
                          hoveredMonthIdx !== null && trends[hoveredMonthIdx]
                            ? trends[hoveredMonthIdx].refunded
                            : trendTotals.refunded
                        )}
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B' }}>
                        {hoveredMonthIdx !== null && trends[hoveredMonthIdx]
                          ? `${formatMonthLabel(trends[hoveredMonthIdx].month)} EXPENSES`
                          : `${trends.length}-MO EXPENSES`}
                      </div>
                      <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#B91C1C' }}>
                        {formatINR(
                          hoveredMonthIdx !== null && trends[hoveredMonthIdx]
                            ? trends[hoveredMonthIdx].expenses
                            : trendTotals.expenses
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Grouped Monthly Columns */}
                  <div className="sf-chart-scroll">
                    <div className="sf-bars-stage">
                      {trends.map((item, idx) => {
                        const invPct = Math.round((Number(item.invoiced || 0) / maxTrendValue) * 100);
                        const recPct = Math.round((Number(item.received || 0) / maxTrendValue) * 100);
                        const refPct = Math.round((Number(item.refunded || 0) / maxTrendValue) * 100);
                        const expPct = Math.round((Number(item.expenses || 0) / maxTrendValue) * 100);

                        return (
                          <div
                            key={item.month || idx}
                            className={`sf-month-col ${hoveredMonthIdx === idx ? 'is-hovered' : ''}`}
                            onMouseEnter={() => setHoveredMonthIdx(idx)}
                            onMouseLeave={() => setHoveredMonthIdx(null)}
                            title={`${formatMonthLabel(item.month)} — Invoiced: ${formatINR(
                              item.invoiced
                            )} | Received: ${formatINR(item.received)} | Refunded: ${formatINR(
                              item.refunded
                            )} | Expenses: ${formatINR(item.expenses)}`}
                          >
                            <div className="sf-bar-cluster">
                              <div
                                className="sf-bar-stick"
                                style={{
                                  height: `${Math.max(item.invoiced > 0 ? 4 : 1, invPct)}%`,
                                  backgroundColor: '#2563EB',
                                }}
                              />
                              <div
                                className="sf-bar-stick"
                                style={{
                                  height: `${Math.max(item.received > 0 ? 4 : 1, recPct)}%`,
                                  backgroundColor: '#059669',
                                }}
                              />
                              <div
                                className="sf-bar-stick"
                                style={{
                                  height: `${Math.max(item.refunded > 0 ? 4 : 1, refPct)}%`,
                                  backgroundColor: '#D97706',
                                }}
                              />
                              <div
                                className="sf-bar-stick"
                                style={{
                                  height: `${Math.max(item.expenses > 0 ? 4 : 1, expPct)}%`,
                                  backgroundColor: '#DC2626',
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="sf-month-axis-row">
                      {trends.map((item, idx) => (
                        <div key={item.month || idx} className="sf-month-label">
                          {formatMonthLabel(item.month)}
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* 3 BREAKDOWN CARDS: INVOICE STATUS, REFUND STATUS, EXPENSE CATEGORY */}
          <section className="sf-three-col-grid">
            {/* 1. Invoice Status Breakdown -> invoices.byStatus */}
            <div className="sf-panel">
              <div className="sf-panel-top-bar" />
              <div className="sf-panel-head">
                <div>
                  <h2 className="sf-panel-title">
                    <PieChart size={16} color="#1D4ED8" />
                    <span>Invoices by Status</span>
                  </h2>
                  <p className="sf-panel-sub">Distribution across {summary.invoices.count} invoices</p>
                </div>
              </div>
              <div className="sf-panel-body">
                {!summary.invoices.byStatus || summary.invoices.byStatus.length === 0 ? (
                  <div style={{ fontSize: '13px', color: '#64748B', padding: '16px 0' }}>
                    No invoice status breakdown available.
                  </div>
                ) : (
                  summary.invoices.byStatus.map((row) => {
                    const meta = INVOICE_STATUS_META[row.status] || {
                      label: humanizeEnum(row.status),
                      color: '#2563EB',
                      bg: '#EFF6FF',
                      border: '#BFDBFE',
                    };
                    const denom = Math.max(Number(summary.invoices.totalAmount || 0), 1);
                    const pct = Math.min(100, Math.round((Number(row.amount || 0) / denom) * 100));

                    return (
                      <div key={row.status} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                            <span
                              className="sf-badge-pill"
                              style={{
                                backgroundColor: meta.bg,
                                color: meta.color,
                                borderColor: meta.border,
                                padding: '2px 8px',
                              }}
                            >
                              {meta.label}
                            </span>
                            <span style={{ fontSize: '12px', color: '#64748B', fontWeight: 600 }}>
                              ({row.count ?? 0})
                            </span>
                          </div>
                          <span style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                            {formatINR(row.amount)}
                          </span>
                        </div>
                        <div className="sf-mini-bar-track">
                          <div
                            className="sf-mini-bar-fill"
                            style={{ width: `${pct}%`, backgroundColor: meta.color }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* 2. Refund Status Breakdown -> refunds.byStatus */}
            <div className="sf-panel">
              <div
                className="sf-panel-top-bar"
                style={{ background: 'linear-gradient(90deg, #D97706 0%, #F59E0B 100%)' }}
              />
              <div className="sf-panel-head">
                <div>
                  <h2 className="sf-panel-title">
                    <RotateCcw size={16} color="#D97706" />
                    <span>Refunds by Status</span>
                  </h2>
                  <p className="sf-panel-sub">Distribution across {summary.refunds.count} refunds</p>
                </div>
              </div>
              <div className="sf-panel-body">
                {!summary.refunds.byStatus || summary.refunds.byStatus.length === 0 ? (
                  <div style={{ fontSize: '13px', color: '#64748B', padding: '16px 0' }}>
                    No refund status breakdown available.
                  </div>
                ) : (
                  summary.refunds.byStatus.map((row) => {
                    const meta = REFUND_STATUS_META[row.status] || {
                      label: humanizeEnum(row.status),
                      color: '#D97706',
                      bg: '#FFFBEB',
                      border: '#FDE68A',
                    };
                    const totalRefVolume = summary.refunds.byStatus.reduce(
                      (s, r) => s + Number(r.amount || 0),
                      0
                    );
                    const denom = Math.max(totalRefVolume, 1);
                    const pct = Math.min(100, Math.round((Number(row.amount || 0) / denom) * 100));

                    return (
                      <div key={row.status} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                            <span
                              className="sf-badge-pill"
                              style={{
                                backgroundColor: meta.bg,
                                color: meta.color,
                                borderColor: meta.border,
                                padding: '2px 8px',
                              }}
                            >
                              {meta.label}
                            </span>
                            <span style={{ fontSize: '12px', color: '#64748B', fontWeight: 600 }}>
                              ({row.count ?? 0})
                            </span>
                          </div>
                          <span style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                            {formatINR(row.amount)}
                          </span>
                        </div>
                        <div className="sf-mini-bar-track">
                          <div
                            className="sf-mini-bar-fill"
                            style={{ width: `${pct}%`, backgroundColor: meta.color }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* 3. Expense Category Breakdown -> expenses.byCategory */}
            <div className="sf-panel">
              <div
                className="sf-panel-top-bar"
                style={{ background: 'linear-gradient(90deg, #DC2626 0%, #F97316 100%)' }}
              />
              <div className="sf-panel-head">
                <div>
                  <h2 className="sf-panel-title">
                    <Layers size={16} color="#DC2626" />
                    <span>Expenses by Category</span>
                  </h2>
                  <p className="sf-panel-sub">
                    {summary.expenses.count} expenses totaling {formatINR(summary.expenses.total)}
                  </p>
                </div>
              </div>
              <div className="sf-panel-body">
                {!summary.expenses.byCategory || summary.expenses.byCategory.length === 0 ? (
                  <div style={{ fontSize: '13px', color: '#64748B', padding: '16px 0' }}>
                    No expense categories recorded yet.
                  </div>
                ) : (
                  summary.expenses.byCategory.map((row, idx) => {
                    const barColor =
                      EXPENSE_CATEGORY_COLORS[idx % EXPENSE_CATEGORY_COLORS.length];
                    const denom = Math.max(Number(summary.expenses.total || 0), 1);
                    const pct = Math.min(100, Math.round((Number(row.total || 0) / denom) * 100));

                    return (
                      <div
                        key={row.category || idx}
                        style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                            <span
                              style={{
                                width: '9px',
                                height: '9px',
                                borderRadius: '999px',
                                backgroundColor: barColor,
                                flexShrink: 0,
                              }}
                            />
                            <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#0F172A' }}>
                              {humanizeEnum(row.category)}
                            </span>
                            <span style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 600 }}>
                              ({row.count ?? 0})
                            </span>
                          </div>
                          <span style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                            {formatINR(row.total)}
                          </span>
                        </div>
                        <div className="sf-mini-bar-track">
                          <div
                            className="sf-mini-bar-fill"
                            style={{ width: `${pct}%`, backgroundColor: barColor }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </section>

          {/* RECENT FINANCIAL TRANSACTIONS (GET /api/finance/dashboard/recent-activity?limit=...) */}
          <section className="sf-panel">
            <div className="sf-panel-top-bar" />
            <div className="sf-panel-head">
              <div>
                <h2 className="sf-panel-title">
                  <Activity size={16} color="#2563EB" />
                  <span>Recent Financial Activity</span>
                </h2>
                <p className="sf-panel-sub">
                  Latest invoices, payment receipts, refunds, and expense postings
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <div className="sf-pill-row">
                  {[
                    { id: 'ALL', label: 'All' },
                    { id: 'INVOICE', label: 'Invoices' },
                    { id: 'PAYMENT_RECEIPT', label: 'Payment Receipts' },
                    { id: 'REFUND', label: 'Refunds' },
                    { id: 'EXPENSE', label: 'Expenses' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActivityTypeFilter(tab.id)}
                      className={`sf-filter-pill ${
                        activityTypeFilter === tab.id ? 'is-active' : ''
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <select
                  value={activityLimit}
                  onChange={(e) => setActivityLimit(Number(e.target.value))}
                  className="sf-control-sm"
                  aria-label="Recent activity row limit"
                >
                  {ACTIVITY_LIMIT_OPTIONS.map((lim) => (
                    <option key={lim} value={lim}>
                      Show {lim}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="sf-table-wrap">
              <table className="sf-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Reference</th>
                    <th>Party / Vendor</th>
                    <th>Activity Date</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingActivity ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '40px 16px' }}>
                        <Loader2
                          size={22}
                          color="#1D4ED8"
                          style={{ animation: 'spin 0.85s linear infinite' }}
                        />
                        <div style={{ marginTop: '8px', color: '#64748B', fontWeight: 600 }}>
                          Loading recent transactions...
                        </div>
                      </td>
                    </tr>
                  ) : filteredActivity.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '44px 16px' }}>
                        <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '14.5px' }}>
                          No recent financial transactions found
                        </div>
                        <div style={{ color: '#64748B', fontSize: '12.5px', marginTop: '4px' }}>
                          Try switching the activity type filter or increasing the row limit.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredActivity.map((act, idx) => {
                      const typeMeta = getActivityTypeMeta(act.type);
                      const IconComponent = typeMeta.icon;
                      const stBadge = getGenericStatusBadge(act.type, act.status);
                      const isInflow = act.type === 'PAYMENT_RECEIPT';
                      const isOutflow = act.type === 'REFUND' || act.type === 'EXPENSE';

                      return (
                        <tr
                          key={`${act.type}-${act.id || idx}`}
                          onClick={() => navigate(typeMeta.route)}
                          title={`Open ${typeMeta.label} workspace`}
                        >
                          <td>
                            <span
                              className="sf-badge-pill"
                              style={{
                                backgroundColor: typeMeta.bg,
                                color: typeMeta.color,
                                borderColor: typeMeta.border,
                              }}
                            >
                              <IconComponent size={13} />
                              <span>{typeMeta.label}</span>
                            </span>
                          </td>

                          <td>
                            <span className="sf-code-badge">{act.reference || '—'}</span>
                          </td>

                          <td>
                            <div style={{ fontWeight: 700, color: '#0F172A' }}>
                              {act.partyName || '—'}
                            </div>
                          </td>

                          <td style={{ fontSize: '12.5px', color: '#64748B' }}>
                            {formatDateTime(act.activityDate)}
                          </td>

                          <td>
                            <span
                              className="sf-badge-pill"
                              style={{
                                backgroundColor: stBadge.bg,
                                color: stBadge.color,
                                borderColor: stBadge.border,
                              }}
                            >
                              {stBadge.label}
                            </span>
                          </td>

                          <td style={{ textAlign: 'right' }}>
                            <span
                              style={{
                                fontWeight: 800,
                                fontSize: '14px',
                                color: isInflow
                                  ? '#047857'
                                  : isOutflow
                                  ? '#B91C1C'
                                  : '#0F172A',
                              }}
                            >
                              {isInflow ? '+' : isOutflow ? '−' : ''}
                              {formatINR(act.amount)}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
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

export default FinancePage;