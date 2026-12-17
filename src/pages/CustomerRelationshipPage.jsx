// src/pages/CustomerRelationshipPage.jsx
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  RefreshCw,
  Users,
  UserCheck,
  FileSpreadsheet,
  IndianRupee,
  AlertTriangle,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  TrendingUp,
  PhoneCall,
  Building2,
  Calendar,
  Sparkles,
  AlertCircle,
  Layers,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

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

function formatDateDisplay(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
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

function formatLabel(val = '') {
  return String(val || 'UNKNOWN')
    .replace(/_/g, ' ')
    .toUpperCase();
}

function getStatusPillStyle(status = '') {
  const s = String(status || '').toUpperCase();
  if (['CONVERTED', 'ACTIVE', 'ACCEPTED', 'APPROVED', 'WON'].includes(s)) {
    return { bg: '#ECFDF5', color: '#047857', border: '#A7F3D0', bar: '#10B981' };
  }
  if (['CONTACTED', 'SENT', 'QUALIFIED', 'PROPOSAL_SENT', 'IN_PROGRESS'].includes(s)) {
    return { bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE', bar: '#2563EB' };
  }
  if (['NEW', 'DRAFT', 'PENDING', 'FOLLOW_UP', 'ON_HOLD'].includes(s)) {
    return { bg: '#FFFBEB', color: '#B45309', border: '#FDE68A', bar: '#F59E0B' };
  }
  if (['LOST', 'REJECTED', 'DECLINED', 'EXPIRED', 'INACTIVE', 'CANCELLED'].includes(s)) {
    return { bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA', bar: '#EF4444' };
  }
  return { bg: '#F1F5F9', color: '#475569', border: '#CBD5E1', bar: '#64748B' };
}

function normalizeBreakdownArray(rawList, keyField) {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((item) => ({
    label: String(
      item[keyField] ??
        item.status ??
        item.source ??
        item.type ??
        item.clientType ??
        item.client_type ??
        item.name ??
        'UNKNOWN'
    ),
    count: Number(item.count ?? item.total ?? 0),
    amount: Number(item.amount ?? item.totalAmount ?? item.total_amount ?? 0),
  }));
}

function normalizeCRMSummary(payload = {}, rootGeneratedAt = '') {
  const overviewRaw = payload.overview || {};
  const leadsRaw = payload.leads || {};
  const clientsRaw = payload.clients || {};
  const quotationsRaw = payload.quotations || {};

  const leadsSummary = leadsRaw.summary || {};
  const leadsFollowUps = leadsRaw.followUps || leadsRaw.follow_ups || {};
  const clientsSummary = clientsRaw.summary || {};
  const quotationsSummary = quotationsRaw.summary || {};

  return {
    overview: {
      totalLeads: Number(overviewRaw.totalLeads ?? overviewRaw.total_leads ?? 0),
      totalClients: Number(overviewRaw.totalClients ?? overviewRaw.total_clients ?? 0),
      totalQuotations: Number(overviewRaw.totalQuotations ?? overviewRaw.total_quotations ?? 0),
      acceptedQuotationValue: Number(
        overviewRaw.acceptedQuotationValue ?? overviewRaw.accepted_quotation_value ?? 0
      ),
      activeQuotedValue: Number(
        overviewRaw.activeQuotedValue ?? overviewRaw.active_quoted_value ?? 0
      ),
      overdueFollowUps: Number(
        overviewRaw.overdueFollowUps ?? overviewRaw.overdue_follow_ups ?? 0
      ),
    },
    leads: {
      summary: {
        total: Number(leadsSummary.total ?? overviewRaw.totalLeads ?? 0),
        newCount: Number(leadsSummary.new ?? leadsSummary.newLeads ?? leadsSummary.new_leads ?? 0),
        contactedCount: Number(
          leadsSummary.contacted ?? leadsSummary.contactedLeads ?? leadsSummary.contacted_leads ?? 0
        ),
        qualifiedCount: Number(
          leadsSummary.qualified ?? leadsSummary.qualifiedLeads ?? leadsSummary.qualified_leads ?? 0
        ),
        convertedCount: Number(
          leadsSummary.converted ?? leadsSummary.convertedLeads ?? leadsSummary.converted_leads ?? 0
        ),
        lostCount: Number(
          leadsSummary.lost ?? leadsSummary.lostLeads ?? leadsSummary.lost_leads ?? 0
        ),
        conversionRate:
          leadsSummary.conversionRate ?? leadsSummary.conversion_rate ?? null,
      },
      byStatus: normalizeBreakdownArray(leadsRaw.byStatus || leadsRaw.by_status, 'status'),
      bySource: normalizeBreakdownArray(leadsRaw.bySource || leadsRaw.by_source, 'source'),
      followUps: {
        overdue: Number(
          leadsFollowUps.overdue ??
            leadsFollowUps.overdueCount ??
            leadsFollowUps.overdue_count ??
            overviewRaw.overdueFollowUps ??
            0
        ),
        today: Number(
          leadsFollowUps.today ??
            leadsFollowUps.dueToday ??
            leadsFollowUps.due_today ??
            0
        ),
        upcoming: Number(
          leadsFollowUps.upcoming ??
            leadsFollowUps.upcomingCount ??
            leadsFollowUps.upcoming_count ??
            0
        ),
        scheduled: Number(
          leadsFollowUps.scheduled ??
            leadsFollowUps.totalScheduled ??
            leadsFollowUps.total_scheduled ??
            0
        ),
      },
      recent: Array.isArray(leadsRaw.recent)
        ? leadsRaw.recent.map((l, idx) => ({
            id: l.id || `lead-${idx}`,
            code: l.lead_code ?? l.leadCode ?? '',
            name: l.full_name ?? l.fullName ?? l.name ?? l.company_name ?? 'Unnamed Lead',
            company: l.company_name ?? l.companyName ?? '',
            phone: l.phone ?? l.mobile ?? '',
            source: l.source ?? l.lead_source ?? l.leadSource ?? '—',
            status: String(l.status ?? 'NEW').toUpperCase(),
            followUpDate:
              l.next_follow_up_date ??
              l.nextFollowUpDate ??
              l.follow_up_date ??
              l.followUpDate ??
              '',
            createdAt: l.created_at ?? l.createdAt ?? '',
          }))
        : [],
    },
    clients: {
      summary: {
        total: Number(clientsSummary.total ?? overviewRaw.totalClients ?? 0),
        active: Number(
          clientsSummary.active ??
            clientsSummary.activeClients ??
            clientsSummary.active_clients ??
            0
        ),
        inactive: Number(
          clientsSummary.inactive ??
            clientsSummary.inactiveClients ??
            clientsSummary.inactive_clients ??
            0
        ),
      },
      byStatus: normalizeBreakdownArray(clientsRaw.byStatus || clientsRaw.by_status, 'status'),
      byType: normalizeBreakdownArray(
        clientsRaw.byType || clientsRaw.by_type,
        'type'
      ),
      recent: Array.isArray(clientsRaw.recent)
        ? clientsRaw.recent.map((c, idx) => ({
            id: c.id || `client-${idx}`,
            code: c.client_code ?? c.clientCode ?? '',
            name: c.client_name ?? c.clientName ?? c.full_name ?? c.name ?? 'Unnamed Client',
            company: c.company_name ?? c.companyName ?? '',
            type: c.client_type ?? c.clientType ?? c.type ?? '—',
            city: c.city ?? '',
            status: String(c.status ?? 'ACTIVE').toUpperCase(),
            createdAt: c.created_at ?? c.createdAt ?? '',
          }))
        : [],
    },
    quotations: {
      summary: {
        total: Number(quotationsSummary.total ?? overviewRaw.totalQuotations ?? 0),
        draft: Number(quotationsSummary.draft ?? quotationsSummary.draftCount ?? 0),
        sent: Number(quotationsSummary.sent ?? quotationsSummary.sentCount ?? 0),
        accepted: Number(quotationsSummary.accepted ?? quotationsSummary.acceptedCount ?? 0),
        rejected: Number(quotationsSummary.rejected ?? quotationsSummary.rejectedCount ?? 0),
        totalValue: Number(
          quotationsSummary.totalValue ?? quotationsSummary.total_value ?? 0
        ),
        acceptedValue: Number(
          quotationsSummary.acceptedValue ??
            quotationsSummary.accepted_value ??
            overviewRaw.acceptedQuotationValue ??
            0
        ),
        activeValue: Number(
          quotationsSummary.activeValue ??
            quotationsSummary.active_value ??
            overviewRaw.activeQuotedValue ??
            0
        ),
      },
      byStatus: normalizeBreakdownArray(
        quotationsRaw.byStatus || quotationsRaw.by_status,
        'status'
      ),
      recent: Array.isArray(quotationsRaw.recent)
        ? quotationsRaw.recent.map((q, idx) => ({
            id: q.id || `quote-${idx}`,
            number:
              q.quotation_number ?? q.quotationNumber ?? q.quote_number ?? '—',
            title: q.title ?? q.subject ?? q.project_name ?? q.projectName ?? '',
            partyName:
              q.client_name ??
              q.clientName ??
              q.lead_name ??
              q.leadName ??
              '—',
            amount: Number(q.total_amount ?? q.totalAmount ?? q.grand_total ?? 0),
            status: String(q.status ?? 'DRAFT').toUpperCase(),
            date: q.quotation_date ?? q.quotationDate ?? q.created_at ?? q.createdAt ?? '',
          }))
        : [],
    },
    generatedAt:
      rootGeneratedAt || payload.generatedAt || payload.generated_at || '',
  };
}

export function CustomerRelationshipPage({
  authBasePath = '/auth',
  crmBasePath = '/customer-relationship',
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

  // CRM Summary State -> GET /api/customer-relationship/summary
  const [crmData, setCrmData] = useState(null);
  const [loadingCRM, setLoadingCRM] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeTab, setActiveTab] = useState('ALL'); // ALL | LEADS | CLIENTS | QUOTATIONS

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
  // API #1: GET /api/customer-relationship/summary (Read-Only)
  // =========================================================
  const loadCRMSummary = useCallback(
    async (manualRefresh = false) => {
      setLoadingCRM(true);
      setLoadError('');

      try {
        const res = await api.get(`${crmBasePath}/summary`, {
          headers: getAuthHeaders(),
        });

        if (res.data?.success && res.data?.data) {
          setCrmData(normalizeCRMSummary(res.data.data, res.data.generatedAt));
          if (manualRefresh) {
            showToast('success', 'Customer Relationship summary updated');
          }
        } else {
          const msg = res.data?.message || 'Unable to load CRM summary';
          setLoadError(msg);
          if (manualRefresh) showToast('error', msg);
        }
      } catch (err) {
        if (err?.response?.status === 401) {
          handleUnauthorized();
          return;
        }
        const msg =
          err?.response?.data?.message || 'Failed to load Customer Relationship summary.';
        setLoadError(msg);
        if (manualRefresh) showToast('error', msg);
      } finally {
        setLoadingCRM(false);
      }
    },
    [crmBasePath, getAuthHeaders, handleUnauthorized, showToast]
  );

  useEffect(() => {
    if (!verifying) {
      loadCRMSummary(false);
    }
  }, [verifying, loadCRMSummary]);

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
          Loading Customer Relationship Workspace...
        </span>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  const overview = crmData?.overview || {
    totalLeads: 0,
    totalClients: 0,
    totalQuotations: 0,
    acceptedQuotationValue: 0,
    activeQuotedValue: 0,
    overdueFollowUps: 0,
  };

  const leads = crmData?.leads || {
    summary: {},
    byStatus: [],
    bySource: [],
    followUps: { overdue: 0, today: 0, upcoming: 0, scheduled: 0 },
    recent: [],
  };

  const clients = crmData?.clients || {
    summary: {},
    byStatus: [],
    byType: [],
    recent: [],
  };

  const quotations = crmData?.quotations || {
    summary: {},
    byStatus: [],
    recent: [],
  };

  const quoteWinRate =
    overview.activeQuotedValue > 0
      ? Math.min(
          100,
          Math.round((overview.acceptedQuotationValue / overview.activeQuotedValue) * 100)
        )
      : 0;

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
          gap: 10px;
          flex-shrink: 0;
        }

        .sf-code-badge {
          display: inline-flex;
          align-items: center;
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

        /* OVERVIEW KPI STRIP (6 CARDS) */
        .sf-kpi-grid {
          display: grid;
          grid-template-columns: repeat(6, minmax(0, 1fr));
          gap: 12px;
        }

        .sf-kpi-card {
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 16px;
          padding: 15px 16px;
          box-shadow: 0 10px 26px -16px rgba(15, 23, 42, 0.08);
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 10px;
          cursor: pointer;
          text-align: left;
          transition: all 0.18s ease;
          min-width: 0;
        }

        .sf-kpi-card:hover {
          border-color: #93C5FD;
          transform: translateY(-2px);
          box-shadow: 0 16px 30px -16px rgba(29, 78, 216, 0.2);
        }

        .sf-kpi-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }

        .sf-kpi-icon {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .sf-kpi-val {
          font-size: 21px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
          line-height: 1.15;
          word-break: break-word;
        }

        .sf-kpi-val.is-money {
          font-size: 17px;
        }

        .sf-kpi-label {
          font-size: 11.5px;
          font-weight: 700;
          color: #64748B;
          margin-top: 3px;
        }

        /* FILTER TABS & QUICK NAVIGATION */
        .sf-nav-strip {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }

        .sf-tab-group {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 12px;
          padding: 4px;
        }

        .sf-tab-btn {
          height: 33px;
          padding: 0 13px;
          border-radius: 9px;
          border: none;
          background: transparent;
          font-size: 12.5px;
          font-weight: 700;
          color: #64748B;
          cursor: pointer;
          transition: all 0.15s ease;
        }

        .sf-tab-btn.is-active {
          background: #EFF6FF;
          color: #1D4ED8;
        }

        .sf-quick-links {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        /* MODULE PANEL */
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

        .sf-panel-accent {
          height: 4px;
          width: 100%;
        }

        .sf-panel-head {
          padding: 18px 22px;
          border-bottom: 1px solid #F1F5F9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }

        .sf-panel-title {
          margin: 0;
          font-size: 16px;
          font-weight: 800;
          color: #0F172A;
          display: flex;
          align-items: center;
          gap: 9px;
        }

        .sf-panel-sub {
          margin: 2px 0 0 0;
          font-size: 12.5px;
          color: #64748B;
        }

        .sf-panel-body {
          padding: 20px 22px;
          display: flex;
          flex-direction: column;
          gap: 18px;
        }

        /* MINI SUMMARY STRIP INSIDE MODULE */
        .sf-mini-metrics {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 11px;
        }

        .sf-mini-box {
          padding: 12px 14px;
          border-radius: 13px;
          background: #F8FAFC;
          border: 1px solid #E2E8F0;
        }

        .sf-mini-k {
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          color: #64748B;
        }

        .sf-mini-v {
          font-size: 18px;
          font-weight: 800;
          color: #0F172A;
          margin-top: 3px;
        }

        /* BREAKDOWN + RECENT TWO-COLUMN GRID */
        .sf-split-grid {
          display: grid;
          grid-template-columns: minmax(280px, 1fr) minmax(360px, 1.4fr);
          gap: 16px;
          align-items: start;
        }

        .sf-sub-card {
          border: 1px solid #E2E8F0;
          border-radius: 15px;
          padding: 15px 16px;
          background: #FFFFFF;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .sf-sub-title {
          margin: 0;
          font-size: 12px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #475569;
          padding-bottom: 8px;
          border-bottom: 1px solid #F1F5F9;
        }

        .sf-bar-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .sf-bar-row {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .sf-bar-row-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 12px;
        }

        .sf-pill {
          display: inline-flex;
          align-items: center;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 800;
          letter-spacing: 0.02em;
          border: 1px solid transparent;
          white-space: nowrap;
        }

        .sf-track {
          width: 100%;
          height: 6px;
          border-radius: 999px;
          background: #F1F5F9;
          overflow: hidden;
        }

        .sf-fill {
          height: 100%;
          border-radius: 999px;
          transition: width 0.35s ease;
        }

        /* RECENT TABLE */
        .sf-table-wrap {
          width: 100%;
          overflow-x: auto;
        }

        .sf-table {
          width: 100%;
          border-collapse: collapse;
          min-width: 480px;
        }

        .sf-table th {
          text-align: left;
          padding: 9px 11px;
          font-size: 11px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #64748B;
          background: #F8FAFC;
          border-bottom: 1px solid #E2E8F0;
          white-space: nowrap;
        }

        .sf-table td {
          padding: 10px 11px;
          font-size: 12.5px;
          color: #1E293B;
          border-bottom: 1px solid #F1F5F9;
          vertical-align: middle;
        }

        .sf-table tbody tr:last-child td {
          border-bottom: none;
        }

        .sf-table tbody tr:hover {
          background: #F8FAFC;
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

        @media (max-width: 1280px) {
          .sf-kpi-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }

        @media (max-width: 1024px) {
          .sf-split-grid {
            grid-template-columns: 1fr;
          }
          .sf-mini-metrics {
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
          .sf-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .sf-mini-metrics {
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
        activeId="customer-relationship"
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
                <h1 className="sf-page-title">Customer Relationship Management</h1>
                <span className="sf-code-badge">CRM OVERVIEW</span>
              </div>
              <p className="sf-page-sub">
                Unified analytics across leads, client accounts, follow-ups, and commercial quotations.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            {crmData?.generatedAt && (
              <div className="sf-timestamp-pill" title="Snapshot generated timestamp">
                <Clock size={14} color="#2563EB" />
                <span>Updated: {formatTimestamp(crmData.generatedAt)}</span>
              </div>
            )}

            <button
              type="button"
              disabled={loadingCRM}
              onClick={() => loadCRMSummary(true)}
              className="sf-icon-btn"
              title="Refresh CRM summary"
            >
              <RefreshCw
                size={15}
                style={loadingCRM ? { animation: 'spin 0.85s linear infinite' } : undefined}
              />
              <span>{loadingCRM ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* ERROR BANNER */}
          {loadError && !loadingCRM && (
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
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  fontSize: '13.5px',
                  fontWeight: 600,
                }}
              >
                <AlertCircle size={18} />
                <span>{loadError}</span>
              </div>
              <button
                type="button"
                onClick={() => loadCRMSummary(true)}
                className="sf-icon-btn"
                style={{ height: '34px', borderColor: '#FCA5A5', color: '#B91C1C' }}
              >
                Retry
              </button>
            </div>
          )}

          {/* INITIAL LOADING STATE */}
          {loadingCRM && !crmData ? (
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
                Loading Customer Relationship Summary...
              </div>
              <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                Aggregating leads, clients, follow-up metrics, and quotation values
              </div>
            </div>
          ) : (
            <>
              {/* =========================================================
                  1. OVERVIEW KPIS (data.overview)
                 ========================================================= */}
              <section className="sf-kpi-grid">
                <button
                  type="button"
                  onClick={() => navigate('/leads')}
                  className="sf-kpi-card"
                >
                  <div className="sf-kpi-top">
                    <span
                      className="sf-kpi-icon"
                      style={{ backgroundColor: '#EFF6FF', color: '#2563EB' }}
                    >
                      <Users size={17} />
                    </span>
                    <ArrowUpRight size={15} color="#94A3B8" />
                  </div>
                  <div>
                    <div className="sf-kpi-val">
                      {overview.totalLeads.toLocaleString('en-IN')}
                    </div>
                    <div className="sf-kpi-label">Total Leads</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/clients')}
                  className="sf-kpi-card"
                >
                  <div className="sf-kpi-top">
                    <span
                      className="sf-kpi-icon"
                      style={{ backgroundColor: '#ECFDF5', color: '#059669' }}
                    >
                      <UserCheck size={17} />
                    </span>
                    <ArrowUpRight size={15} color="#94A3B8" />
                  </div>
                  <div>
                    <div className="sf-kpi-val">
                      {overview.totalClients.toLocaleString('en-IN')}
                    </div>
                    <div className="sf-kpi-label">Total Clients</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/quotations')}
                  className="sf-kpi-card"
                >
                  <div className="sf-kpi-top">
                    <span
                      className="sf-kpi-icon"
                      style={{ backgroundColor: '#FFFBEB', color: '#D97706' }}
                    >
                      <FileSpreadsheet size={17} />
                    </span>
                    <ArrowUpRight size={15} color="#94A3B8" />
                  </div>
                  <div>
                    <div className="sf-kpi-val">
                      {overview.totalQuotations.toLocaleString('en-IN')}
                    </div>
                    <div className="sf-kpi-label">Total Quotations</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/quotations')}
                  className="sf-kpi-card"
                >
                  <div className="sf-kpi-top">
                    <span
                      className="sf-kpi-icon"
                      style={{ backgroundColor: '#ECFDF5', color: '#047857' }}
                    >
                      <IndianRupee size={17} />
                    </span>
                    <TrendingUp size={15} color="#10B981" />
                  </div>
                  <div>
                    <div className="sf-kpi-val is-money" style={{ color: '#047857' }}>
                      {formatCompactCurrency(overview.acceptedQuotationValue)}
                    </div>
                    <div className="sf-kpi-label">Accepted Quote Value</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/quotations')}
                  className="sf-kpi-card"
                >
                  <div className="sf-kpi-top">
                    <span
                      className="sf-kpi-icon"
                      style={{ backgroundColor: '#EEF2FF', color: '#4338CA' }}
                    >
                      <Sparkles size={17} />
                    </span>
                    <ArrowUpRight size={15} color="#94A3B8" />
                  </div>
                  <div>
                    <div className="sf-kpi-val is-money" style={{ color: '#1E3A8A' }}>
                      {formatCompactCurrency(overview.activeQuotedValue)}
                    </div>
                    <div className="sf-kpi-label">Active Quoted Value</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/leads')}
                  className="sf-kpi-card"
                >
                  <div className="sf-kpi-top">
                    <span
                      className="sf-kpi-icon"
                      style={{
                        backgroundColor: overview.overdueFollowUps > 0 ? '#FEF2F2' : '#F1F5F9',
                        color: overview.overdueFollowUps > 0 ? '#DC2626' : '#64748B',
                      }}
                    >
                      <AlertTriangle size={17} />
                    </span>
                    <PhoneCall
                      size={15}
                      color={overview.overdueFollowUps > 0 ? '#DC2626' : '#94A3B8'}
                    />
                  </div>
                  <div>
                    <div
                      className="sf-kpi-val"
                      style={{
                        color: overview.overdueFollowUps > 0 ? '#B91C1C' : '#0F172A',
                      }}
                    >
                      {overview.overdueFollowUps.toLocaleString('en-IN')}
                    </div>
                    <div className="sf-kpi-label">Overdue Follow-Ups</div>
                  </div>
                </button>
              </section>

              {/* SECTION FILTER & WORKSPACE SHORTCUTS */}
              <div className="sf-nav-strip">
                <div className="sf-tab-group" role="tablist" aria-label="CRM section filter">
                  {[
                    { id: 'ALL', label: 'All CRM Modules' },
                    { id: 'LEADS', label: `Leads (${overview.totalLeads})` },
                    { id: 'CLIENTS', label: `Clients (${overview.totalClients})` },
                    { id: 'QUOTATIONS', label: `Quotations (${overview.totalQuotations})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`sf-tab-btn ${activeTab === tab.id ? 'is-active' : ''}`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="sf-quick-links">
                  <button
                    type="button"
                    onClick={() => navigate('/leads')}
                    className="sf-icon-btn"
                    style={{ height: '36px', fontSize: '12.5px' }}
                  >
                    <span>Manage Leads</span>
                    <ArrowUpRight size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/clients')}
                    className="sf-icon-btn"
                    style={{ height: '36px', fontSize: '12.5px' }}
                  >
                    <span>Manage Clients</span>
                    <ArrowUpRight size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/quotations')}
                    className="sf-icon-btn"
                    style={{ height: '36px', fontSize: '12.5px' }}
                  >
                    <span>Manage Quotations</span>
                    <ArrowUpRight size={14} />
                  </button>
                </div>
              </div>

              {/* =========================================================
                  2. LEADS SECTION (data.leads)
                 ========================================================= */}
              {(activeTab === 'ALL' || activeTab === 'LEADS') && (
                <section className="sf-panel">
                  <div
                    className="sf-panel-accent"
                    style={{ background: 'linear-gradient(90deg, #1D4ED8 0%, #38BDF8 100%)' }}
                  />
                  <div className="sf-panel-head">
                    <div>
                      <h2 className="sf-panel-title">
                        <Users size={18} color="#2563EB" />
                        <span>Leads Pipeline & Follow-Ups</span>
                      </h2>
                      <p className="sf-panel-sub">
                        Lead status distribution, acquisition sources, follow-up queue, and latest inquiries.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/leads')}
                      className="sf-icon-btn"
                      style={{ height: '35px', fontSize: '12.5px' }}
                    >
                      <span>Open Leads Workspace</span>
                      <ArrowUpRight size={14} />
                    </button>
                  </div>

                  <div className="sf-panel-body">
                    {/* Follow-Ups & Summary Strip */}
                    <div className="sf-mini-metrics">
                      <div className="sf-mini-box">
                        <div className="sf-mini-k">Total Leads</div>
                        <div className="sf-mini-v">{leads.summary.total ?? overview.totalLeads}</div>
                      </div>
                      <div className="sf-mini-box">
                        <div className="sf-mini-k">Overdue Follow-Ups</div>
                        <div
                          className="sf-mini-v"
                          style={{
                            color: leads.followUps.overdue > 0 ? '#B91C1C' : '#0F172A',
                          }}
                        >
                          {leads.followUps.overdue}
                        </div>
                      </div>
                      <div className="sf-mini-box">
                        <div className="sf-mini-k">Due Today</div>
                        <div className="sf-mini-v" style={{ color: '#B45309' }}>
                          {leads.followUps.today}
                        </div>
                      </div>
                      <div className="sf-mini-box">
                        <div className="sf-mini-k">Upcoming Follow-Ups</div>
                        <div className="sf-mini-v" style={{ color: '#1D4ED8' }}>
                          {leads.followUps.upcoming || leads.followUps.scheduled}
                        </div>
                      </div>
                    </div>

                    <div className="sf-split-grid">
                      {/* Breakdowns: By Status & By Source */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                        <div className="sf-sub-card">
                          <h3 className="sf-sub-title">Leads by Status</h3>
                          {leads.byStatus.length === 0 ? (
                            <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                              No lead status breakdown available.
                            </div>
                          ) : (
                            <div className="sf-bar-list">
                              {leads.byStatus.map((row, idx) => {
                                const totalBase = leads.summary.total || overview.totalLeads || 1;
                                const pct = Math.min(100, Math.round((row.count / totalBase) * 100));
                                const st = getStatusPillStyle(row.label);
                                return (
                                  <div key={`${row.label}-${idx}`} className="sf-bar-row">
                                    <div className="sf-bar-row-top">
                                      <span
                                        className="sf-pill"
                                        style={{
                                          backgroundColor: st.bg,
                                          color: st.color,
                                          borderColor: st.border,
                                        }}
                                      >
                                        {formatLabel(row.label)}
                                      </span>
                                      <span style={{ fontWeight: 700, color: '#0F172A' }}>
                                        {row.count}{' '}
                                        <span style={{ fontWeight: 500, color: '#64748B' }}>
                                          ({pct}%)
                                        </span>
                                      </span>
                                    </div>
                                    <div className="sf-track">
                                      <div
                                        className="sf-fill"
                                        style={{ width: `${pct}%`, backgroundColor: st.bar }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <div className="sf-sub-card">
                          <h3 className="sf-sub-title">Leads by Source</h3>
                          {leads.bySource.length === 0 ? (
                            <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                              No lead source data recorded yet.
                            </div>
                          ) : (
                            <div className="sf-bar-list">
                              {leads.bySource.map((row, idx) => {
                                const totalBase = leads.summary.total || overview.totalLeads || 1;
                                const pct = Math.min(100, Math.round((row.count / totalBase) * 100));
                                return (
                                  <div key={`${row.label}-${idx}`} className="sf-bar-row">
                                    <div className="sf-bar-row-top">
                                      <span style={{ fontWeight: 700, color: '#334155' }}>
                                        {formatLabel(row.label)}
                                      </span>
                                      <span style={{ fontWeight: 700, color: '#0F172A' }}>
                                        {row.count}{' '}
                                        <span style={{ fontWeight: 500, color: '#64748B' }}>
                                          ({pct}%)
                                        </span>
                                      </span>
                                    </div>
                                    <div className="sf-track">
                                      <div
                                        className="sf-fill"
                                        style={{ width: `${pct}%`, backgroundColor: '#3B82F6' }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Recent Leads Table */}
                      <div className="sf-sub-card">
                        <h3 className="sf-sub-title">Recent Leads ({leads.recent.length})</h3>
                        {leads.recent.length === 0 ? (
                          <div
                            style={{
                              padding: '24px 12px',
                              textAlign: 'center',
                              fontSize: '12.5px',
                              color: '#64748B',
                            }}
                          >
                            No recent leads found.
                          </div>
                        ) : (
                          <div className="sf-table-wrap">
                            <table className="sf-table">
                              <thead>
                                <tr>
                                  <th>Lead</th>
                                  <th>Source</th>
                                  <th>Next Follow-Up</th>
                                  <th>Status</th>
                                </tr>
                              </thead>
                              <tbody>
                                {leads.recent.map((lead) => {
                                  const st = getStatusPillStyle(lead.status);
                                  return (
                                    <tr key={lead.id}>
                                      <td>
                                        <div style={{ fontWeight: 700, color: '#0F172A' }}>
                                          {lead.name}
                                        </div>
                                        <div style={{ fontSize: '11.5px', color: '#64748B' }}>
                                          {[lead.code, lead.company, lead.phone]
                                            .filter(Boolean)
                                            .join(' · ') || formatDateDisplay(lead.createdAt)}
                                        </div>
                                      </td>
                                      <td style={{ fontWeight: 600, color: '#475569' }}>
                                        {formatLabel(lead.source)}
                                      </td>
                                      <td style={{ whiteSpace: 'nowrap', color: '#334155' }}>
                                        {formatDateDisplay(lead.followUpDate)}
                                      </td>
                                      <td>
                                        <span
                                          className="sf-pill"
                                          style={{
                                            backgroundColor: st.bg,
                                            color: st.color,
                                            borderColor: st.border,
                                          }}
                                        >
                                          {formatLabel(lead.status)}
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* =========================================================
                  3. CLIENTS SECTION (data.clients)
                 ========================================================= */}
              {(activeTab === 'ALL' || activeTab === 'CLIENTS') && (
                <section className="sf-panel">
                  <div
                    className="sf-panel-accent"
                    style={{ background: 'linear-gradient(90deg, #059669 0%, #34D399 100%)' }}
                  />
                  <div className="sf-panel-head">
                    <div>
                      <h2 className="sf-panel-title">
                        <UserCheck size={18} color="#059669" />
                        <span>Clients Directory & Segmentation</span>
                      </h2>
                      <p className="sf-panel-sub">
                        Client account activity status, residential vs commercial type split, and recently onboarded clients.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/clients')}
                      className="sf-icon-btn"
                      style={{ height: '35px', fontSize: '12.5px' }}
                    >
                      <span>Open Clients Workspace</span>
                      <ArrowUpRight size={14} />
                    </button>
                  </div>

                  <div className="sf-panel-body">
                    <div className="sf-mini-metrics" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                      <div className="sf-mini-box">
                        <div className="sf-mini-k">Total Clients</div>
                        <div className="sf-mini-v">
                          {clients.summary.total ?? overview.totalClients}
                        </div>
                      </div>
                      <div className="sf-mini-box">
                        <div className="sf-mini-k">Active Clients</div>
                        <div className="sf-mini-v" style={{ color: '#047857' }}>
                          {clients.summary.active}
                        </div>
                      </div>
                      <div className="sf-mini-box">
                        <div className="sf-mini-k">Inactive / Archived</div>
                        <div className="sf-mini-v" style={{ color: '#64748B' }}>
                          {clients.summary.inactive}
                        </div>
                      </div>
                    </div>

                    <div className="sf-split-grid">
                      {/* By Status & By Type */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                        <div className="sf-sub-card">
                          <h3 className="sf-sub-title">Clients by Status</h3>
                          {clients.byStatus.length === 0 ? (
                            <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                              No client status breakdown available.
                            </div>
                          ) : (
                            <div className="sf-bar-list">
                              {clients.byStatus.map((row, idx) => {
                                const totalBase = clients.summary.total || overview.totalClients || 1;
                                const pct = Math.min(100, Math.round((row.count / totalBase) * 100));
                                const st = getStatusPillStyle(row.label);
                                return (
                                  <div key={`${row.label}-${idx}`} className="sf-bar-row">
                                    <div className="sf-bar-row-top">
                                      <span
                                        className="sf-pill"
                                        style={{
                                          backgroundColor: st.bg,
                                          color: st.color,
                                          borderColor: st.border,
                                        }}
                                      >
                                        {formatLabel(row.label)}
                                      </span>
                                      <span style={{ fontWeight: 700, color: '#0F172A' }}>
                                        {row.count}{' '}
                                        <span style={{ fontWeight: 500, color: '#64748B' }}>
                                          ({pct}%)
                                        </span>
                                      </span>
                                    </div>
                                    <div className="sf-track">
                                      <div
                                        className="sf-fill"
                                        style={{ width: `${pct}%`, backgroundColor: st.bar }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <div className="sf-sub-card">
                          <h3 className="sf-sub-title">Clients by Type</h3>
                          {clients.byType.length === 0 ? (
                            <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                              No client type segmentation recorded yet.
                            </div>
                          ) : (
                            <div className="sf-bar-list">
                              {clients.byType.map((row, idx) => {
                                const totalBase = clients.summary.total || overview.totalClients || 1;
                                const pct = Math.min(100, Math.round((row.count / totalBase) * 100));
                                return (
                                  <div key={`${row.label}-${idx}`} className="sf-bar-row">
                                    <div className="sf-bar-row-top">
                                      <span style={{ fontWeight: 700, color: '#334155' }}>
                                        {formatLabel(row.label)}
                                      </span>
                                      <span style={{ fontWeight: 700, color: '#0F172A' }}>
                                        {row.count}{' '}
                                        <span style={{ fontWeight: 500, color: '#64748B' }}>
                                          ({pct}%)
                                        </span>
                                      </span>
                                    </div>
                                    <div className="sf-track">
                                      <div
                                        className="sf-fill"
                                        style={{ width: `${pct}%`, backgroundColor: '#10B981' }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Recent Clients Table */}
                      <div className="sf-sub-card">
                        <h3 className="sf-sub-title">Recent Clients ({clients.recent.length})</h3>
                        {clients.recent.length === 0 ? (
                          <div
                            style={{
                              padding: '24px 12px',
                              textAlign: 'center',
                              fontSize: '12.5px',
                              color: '#64748B',
                            }}
                          >
                            No recent clients found.
                          </div>
                        ) : (
                          <div className="sf-table-wrap">
                            <table className="sf-table">
                              <thead>
                                <tr>
                                  <th>Client</th>
                                  <th>Type</th>
                                  <th>Location</th>
                                  <th>Status</th>
                                </tr>
                              </thead>
                              <tbody>
                                {clients.recent.map((client) => {
                                  const st = getStatusPillStyle(client.status);
                                  return (
                                    <tr key={client.id}>
                                      <td>
                                        <div style={{ fontWeight: 700, color: '#0F172A' }}>
                                          {client.name}
                                        </div>
                                        <div style={{ fontSize: '11.5px', color: '#64748B' }}>
                                          {[client.code, client.company].filter(Boolean).join(' · ') ||
                                            formatDateDisplay(client.createdAt)}
                                        </div>
                                      </td>
                                      <td style={{ fontWeight: 600, color: '#475569' }}>
                                        {formatLabel(client.type)}
                                      </td>
                                      <td style={{ color: '#334155' }}>{client.city || '—'}</td>
                                      <td>
                                        <span
                                          className="sf-pill"
                                          style={{
                                            backgroundColor: st.bg,
                                            color: st.color,
                                            borderColor: st.border,
                                          }}
                                        >
                                          {formatLabel(client.status)}
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* =========================================================
                  4. QUOTATIONS SECTION (data.quotations)
                 ========================================================= */}
              {(activeTab === 'ALL' || activeTab === 'QUOTATIONS') && (
                <section className="sf-panel">
                  <div
                    className="sf-panel-accent"
                    style={{ background: 'linear-gradient(90deg, #D97706 0%, #FBBF24 100%)' }}
                  />
                  <div className="sf-panel-head">
                    <div>
                      <h2 className="sf-panel-title">
                        <FileSpreadsheet size={18} color="#D97706" />
                        <span>Quotations & Commercial Proposals</span>
                      </h2>
                      <p className="sf-panel-sub">
                        Proposal conversion performance, status breakdown, and latest BOQ quotations.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/quotations')}
                      className="sf-icon-btn"
                      style={{ height: '35px', fontSize: '12.5px' }}
                    >
                      <span>Open Quotations Workspace</span>
                      <ArrowUpRight size={14} />
                    </button>
                  </div>

                  <div className="sf-panel-body">
                    <div className="sf-mini-metrics">
                      <div className="sf-mini-box">
                        <div className="sf-mini-k">Total Quotations</div>
                        <div className="sf-mini-v">
                          {quotations.summary.total ?? overview.totalQuotations}
                        </div>
                      </div>
                      <div className="sf-mini-box">
                        <div className="sf-mini-k">Accepted Value</div>
                        <div className="sf-mini-v" style={{ color: '#047857', fontSize: '16px' }}>
                          {formatCurrency(overview.acceptedQuotationValue)}
                        </div>
                      </div>
                      <div className="sf-mini-box">
                        <div className="sf-mini-k">Active Quoted Value</div>
                        <div className="sf-mini-v" style={{ color: '#1E3A8A', fontSize: '16px' }}>
                          {formatCurrency(overview.activeQuotedValue)}
                        </div>
                      </div>
                      <div className="sf-mini-box">
                        <div className="sf-mini-k">Accepted / Active Ratio</div>
                        <div className="sf-mini-v" style={{ color: '#B45309' }}>
                          {quoteWinRate}%
                        </div>
                      </div>
                    </div>

                    <div className="sf-split-grid">
                      {/* Quotations By Status */}
                      <div className="sf-sub-card">
                        <h3 className="sf-sub-title">Quotations by Status</h3>
                        {quotations.byStatus.length === 0 ? (
                          <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                            No quotation status breakdown available.
                          </div>
                        ) : (
                          <div className="sf-bar-list">
                            {quotations.byStatus.map((row, idx) => {
                              const totalBase =
                                quotations.summary.total || overview.totalQuotations || 1;
                              const pct = Math.min(100, Math.round((row.count / totalBase) * 100));
                              const st = getStatusPillStyle(row.label);
                              return (
                                <div key={`${row.label}-${idx}`} className="sf-bar-row">
                                  <div className="sf-bar-row-top">
                                    <span
                                      className="sf-pill"
                                      style={{
                                        backgroundColor: st.bg,
                                        color: st.color,
                                        borderColor: st.border,
                                      }}
                                    >
                                      {formatLabel(row.label)}
                                    </span>
                                    <span style={{ fontWeight: 700, color: '#0F172A' }}>
                                      {row.count}{' '}
                                      {row.amount > 0 && (
                                        <span style={{ color: '#475569' }}>
                                          · {formatCompactCurrency(row.amount)}
                                        </span>
                                      )}{' '}
                                      <span style={{ fontWeight: 500, color: '#64748B' }}>
                                        ({pct}%)
                                      </span>
                                    </span>
                                  </div>
                                  <div className="sf-track">
                                    <div
                                      className="sf-fill"
                                      style={{ width: `${pct}%`, backgroundColor: st.bar }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Recent Quotations Table */}
                      <div className="sf-sub-card">
                        <h3 className="sf-sub-title">
                          Recent Quotations ({quotations.recent.length})
                        </h3>
                        {quotations.recent.length === 0 ? (
                          <div
                            style={{
                              padding: '24px 12px',
                              textAlign: 'center',
                              fontSize: '12.5px',
                              color: '#64748B',
                            }}
                          >
                            No recent quotations found.
                          </div>
                        ) : (
                          <div className="sf-table-wrap">
                            <table className="sf-table">
                              <thead>
                                <tr>
                                  <th>Quotation</th>
                                  <th>Client / Lead</th>
                                  <th>Amount</th>
                                  <th>Status</th>
                                </tr>
                              </thead>
                              <tbody>
                                {quotations.recent.map((quote) => {
                                  const st = getStatusPillStyle(quote.status);
                                  return (
                                    <tr key={quote.id}>
                                      <td>
                                        <span className="sf-code-badge">{quote.number}</span>
                                        {quote.title && (
                                          <div
                                            style={{
                                              fontSize: '11.5px',
                                              color: '#64748B',
                                              marginTop: '3px',
                                            }}
                                          >
                                            {quote.title}
                                          </div>
                                        )}
                                      </td>
                                      <td>
                                        <div style={{ fontWeight: 700, color: '#0F172A' }}>
                                          {quote.partyName}
                                        </div>
                                        <div style={{ fontSize: '11.5px', color: '#64748B' }}>
                                          {formatDateDisplay(quote.date)}
                                        </div>
                                      </td>
                                      <td style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>
                                        {formatCurrency(quote.amount)}
                                      </td>
                                      <td>
                                        <span
                                          className="sf-pill"
                                          style={{
                                            backgroundColor: st.bg,
                                            color: st.color,
                                            borderColor: st.border,
                                          }}
                                        >
                                          {formatLabel(quote.status)}
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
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

export default CustomerRelationshipPage;
