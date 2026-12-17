// src/pages/WorkspaceManagementPage.jsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  RefreshCw,
  Users,
  UserCheck,
  UserPlus,
  AlertCircle,
  ShieldCheck,
  Shield,
  Lock,
  Sliders,
  KeyRound,
  CheckCircle2,
  XCircle,
  Loader2,
  ArrowUpRight,
  BarChart3,
  Clock,
  Mail,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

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

function normalizeDashboardData(raw = {}) {
  const users = raw.users || {};
  const roles = raw.roles || {};
  const permissions = raw.permissions || {};

  const roleDistribution = Array.isArray(raw.roleDistribution)
    ? raw.roleDistribution.map((item, idx) => ({
        roleId: item.roleId ?? item.role_id ?? item.id ?? `role-${idx}`,
        roleName: String(
          item.roleName ?? item.role_name ?? item.name ?? 'UNASSIGNED'
        ).toUpperCase(),
        totalUsers: Number(
          item.totalUsers ?? item.total_users ?? item.userCount ?? item.count ?? 0
        ),
        isSystem: Boolean(item.isSystem ?? item.is_system ?? false),
        isActive:
          item.isActive !== undefined
            ? Boolean(item.isActive)
            : item.is_active !== undefined
            ? Boolean(item.is_active)
            : true,
      }))
    : [];

  const recentUsers = Array.isArray(raw.recentUsers)
    ? raw.recentUsers.map((u, idx) => ({
        id: u.id ?? u.userId ?? u.user_id ?? `user-${idx}`,
        name: u.name ?? 'Unnamed User',
        email: u.email ?? '',
        role: String(
          u.role ?? u.roleName ?? u.role_name ?? 'UNASSIGNED'
        ).toUpperCase(),
        isActive:
          u.isActive !== undefined
            ? Boolean(u.isActive)
            : u.is_active !== undefined
            ? Boolean(u.is_active)
            : true,
        createdAt: u.createdAt ?? u.created_at ?? '',
      }))
    : [];

  return {
    users: {
      total: Number(users.total ?? 0),
      active: Number(users.active ?? 0),
      inactive: Number(users.inactive ?? 0),
      addedLast30Days: Number(
        users.addedLast30Days ?? users.added_last_30_days ?? 0
      ),
      withoutRole: Number(users.withoutRole ?? users.without_role ?? 0),
    },
    roles: {
      total: Number(roles.total ?? 0),
      active: Number(roles.active ?? 0),
      inactive: Number(roles.inactive ?? 0),
      system: Number(roles.system ?? 0),
      custom: Number(roles.custom ?? 0),
    },
    permissions: {
      total: Number(permissions.total ?? 0),
      assigned: Number(permissions.assigned ?? 0),
      rolesWithPermissions: Number(
        permissions.rolesWithPermissions ?? permissions.roles_with_permissions ?? 0
      ),
    },
    roleDistribution,
    recentUsers,
  };
}

export function WorkspaceManagementPage({
  authBasePath = '/auth',
  dashboardEndpoint = '/administration/dashboard',
  usersRoute = '/administration/users',
  rolesRoute = '/administration/roles',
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

  // Dashboard API State -> GET /api/administration/dashboard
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

  // Ensure Workspace and Administration parent routes are navigable from Sidebar
  const sidebarItems = useMemo(() => {
    return DEFAULT_SIDEBAR_ITEMS.map((section) => {
      if (section.id === 'workspace') {
        return { ...section, path: section.path || '/workspace' };
      }
      if (section.id === 'administration') {
        return { ...section, path: section.path || '/administration' };
      }
      return section;
    });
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
  // API: GET /api/administration/dashboard
  // =========================================================
  const fetchWorkspaceAdminDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    setAccessDenied(false);
    try {
      const res = await api.get(dashboardEndpoint, {
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
      });

      if (res.data?.success) {
        setDashboard(normalizeDashboardData(res.data.data));
      } else {
        showToast(
          'error',
          res.data?.message || 'Unable to load workspace administration dashboard'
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
          err?.response?.data?.message ||
            'Failed to load workspace administration dashboard'
        );
      }
    } finally {
      setLoadingDashboard(false);
    }
  }, [dashboardEndpoint, getAuthHeaders, handleUnauthorized, showToast]);

  useEffect(() => {
    if (!verifying) {
      fetchWorkspaceAdminDashboard();
    }
  }, [verifying, fetchWorkspaceAdminDashboard]);

  const maxDistributionUsers = useMemo(() => {
    if (!dashboard?.roleDistribution?.length) return 1;
    return Math.max(1, ...dashboard.roleDistribution.map((r) => r.totalUsers));
  }, [dashboard]);

  const permissionUtilizationPct = useMemo(() => {
    if (!dashboard?.permissions?.total) return 0;
    return Math.min(
      100,
      Math.round((dashboard.permissions.assigned / dashboard.permissions.total) * 100)
    );
  }, [dashboard]);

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
          Loading Workspace & Administration Console...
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

        /* QUICK NAVIGATION LAUNCHPAD */
        .sf-nav-cards-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
        }

        .sf-module-card {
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

        .sf-module-card:hover {
          border-color: #93C5FD;
          transform: translateY(-2px);
          box-shadow: 0 18px 36px -18px rgba(29, 78, 216, 0.22);
        }

        /* KPI GRID (4 CARDS) */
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
          font-size: 26px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
          margin-top: 4px;
          line-height: 1.1;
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

        /* BREAKDOWN 3-COLUMN GRID */
        .sf-breakdown-grid {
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

        /* SPLIT BOTTOM GRID (ROLE DISTRIBUTION & RECENT USERS) */
        .sf-bottom-grid {
          display: grid;
          grid-template-columns: 1.05fr 1.25fr;
          gap: 16px;
        }

        .sf-dist-row {
          display: flex;
          flex-direction: column;
          gap: 6px;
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

        .sf-recent-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 11px 13px;
          border-radius: 12px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
        }

        .sf-avatar {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          background: linear-gradient(135deg, #2563EB 0%, #1E3A8A 100%);
          color: #FFFFFF;
          font-size: 13px;
          font-weight: 800;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .sf-badge {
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

        @media (max-width: 1120px) {
          .sf-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .sf-breakdown-grid {
            grid-template-columns: 1fr;
          }
          .sf-bottom-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 960px) {
          .sf-mobile-menu-btn {
            display: flex;
          }
        }

        @media (max-width: 640px) {
          .sf-nav-cards-grid {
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
        activeId="workspace"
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
                <h1 className="sf-page-title">Workspace Management</h1>
                <span className="sf-code-badge">ADMINISTRATION OVERVIEW</span>
              </div>
              <p className="sf-page-sub">
                Monitor SiteFlow users, system and custom roles, permission allocations, and recent onboarding activity.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button
              type="button"
              disabled={loadingDashboard}
              onClick={fetchWorkspaceAdminDashboard}
              className="sf-icon-btn"
              title="Refresh workspace administration dashboard"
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
          {/* QUICK MODULE LAUNCHPAD */}
          <section className="sf-nav-cards-grid">
            <button
              type="button"
              onClick={() => navigate(usersRoute)}
              className="sf-module-card"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
                <span
                  className="sf-kpi-icon"
                  style={{
                    width: '48px',
                    height: '48px',
                    backgroundColor: '#EFF6FF',
                    color: '#1D4ED8',
                  }}
                >
                  <Users size={22} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                    Users Management
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#64748B', marginTop: '2px' }}>
                    Create staff accounts, reset passwords, activate/deactivate accounts, and assign roles.
                  </div>
                </div>
              </div>
              <ArrowUpRight size={19} color="#2563EB" style={{ flexShrink: 0 }} />
            </button>

            <button
              type="button"
              onClick={() => navigate(rolesRoute)}
              className="sf-module-card"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
                <span
                  className="sf-kpi-icon"
                  style={{
                    width: '48px',
                    height: '48px',
                    backgroundColor: '#EEF2FF',
                    color: '#3730A3',
                  }}
                >
                  <ShieldCheck size={22} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                    Roles & Permissions Management
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#64748B', marginTop: '2px' }}>
                    Configure built-in and custom roles with granular module-level action permissions.
                  </div>
                </div>
              </div>
              <ArrowUpRight size={19} color="#3730A3" style={{ flexShrink: 0 }} />
            </button>
          </section>

          {/* LOADING / 403 FORBIDDEN / ERROR STATES */}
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
                <span>Fetching administration statistics...</span>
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
                  Administrator Access Required
                </div>
                <div style={{ fontSize: '13px', color: '#64748B', maxWidth: '460px' }}>
                  Your account does not currently have permission to view the Administration
                  Dashboard metrics. Contact an ADMIN to grant access.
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
                  Unable to load administration dashboard
                </div>
                <button
                  type="button"
                  onClick={fetchWorkspaceAdminDashboard}
                  className="sf-primary-btn"
                >
                  <RefreshCw size={14} />
                  <span>Retry</span>
                </button>
              </div>
            </section>
          ) : (
            <>
              {/* PRIMARY KPI CARDS */}
              <section className="sf-kpi-grid">
                <div className="sf-kpi-card">
                  <div>
                    <div className="sf-kpi-label">Total Users</div>
                    <div className="sf-kpi-val">{dashboard.users.total}</div>
                    <div className="sf-kpi-meta">
                      +{dashboard.users.addedLast30Days} added in last 30 days
                    </div>
                  </div>
                  <span
                    className="sf-kpi-icon"
                    style={{ backgroundColor: '#EFF6FF', color: '#1D4ED8' }}
                  >
                    <Users size={20} />
                  </span>
                </div>

                <div className="sf-kpi-card">
                  <div>
                    <div className="sf-kpi-label">Active vs Inactive Users</div>
                    <div className="sf-kpi-val" style={{ color: '#047857' }}>
                      {dashboard.users.active}
                      <span
                        style={{
                          fontSize: '15px',
                          fontWeight: 700,
                          color: '#DC2626',
                          marginLeft: '8px',
                        }}
                      >
                        / {dashboard.users.inactive} inactive
                      </span>
                    </div>
                    <div className="sf-kpi-meta">
                      {dashboard.users.withoutRole} without assigned role
                    </div>
                  </div>
                  <span
                    className="sf-kpi-icon"
                    style={{ backgroundColor: '#ECFDF5', color: '#059669' }}
                  >
                    <UserCheck size={20} />
                  </span>
                </div>

                <div className="sf-kpi-card">
                  <div>
                    <div className="sf-kpi-label">Total Roles</div>
                    <div className="sf-kpi-val" style={{ color: '#3730A3' }}>
                      {dashboard.roles.total}
                    </div>
                    <div className="sf-kpi-meta">
                      {dashboard.roles.active} active · {dashboard.roles.inactive} inactive
                    </div>
                  </div>
                  <span
                    className="sf-kpi-icon"
                    style={{ backgroundColor: '#EEF2FF', color: '#3730A3' }}
                  >
                    <ShieldCheck size={20} />
                  </span>
                </div>

                <div className="sf-kpi-card">
                  <div>
                    <div className="sf-kpi-label">Total Permissions</div>
                    <div className="sf-kpi-val" style={{ color: '#0E7490' }}>
                      {dashboard.permissions.total}
                    </div>
                    <div className="sf-kpi-meta">
                      {dashboard.permissions.assigned} assigned across{' '}
                      {dashboard.permissions.rolesWithPermissions} roles
                    </div>
                  </div>
                  <span
                    className="sf-kpi-icon"
                    style={{ backgroundColor: '#ECFEFF', color: '#0891B2' }}
                  >
                    <KeyRound size={20} />
                  </span>
                </div>
              </section>

              {/* DETAILED BREAKDOWN: USERS, ROLES & PERMISSIONS */}
              <section className="sf-breakdown-grid">
                {/* Users Breakdown Card */}
                <div className="sf-panel">
                  <div className="sf-panel-top-bar" />
                  <div className="sf-panel-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Users size={16} color="#1D4ED8" />
                      <h2 style={{ margin: 0, fontSize: '14.5px', fontWeight: 800 }}>
                        Users Summary
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(usersRoute)}
                      className="sf-icon-btn"
                      style={{ height: '30px', padding: '0 10px', fontSize: '12px' }}
                    >
                      <span>Manage</span>
                    </button>
                  </div>

                  <div className="sf-panel-body">
                    <div className="sf-stat-row">
                      <span style={{ color: '#475569', fontWeight: 600 }}>Total Accounts</span>
                      <strong style={{ color: '#0F172A' }}>{dashboard.users.total}</strong>
                    </div>
                    <div className="sf-stat-row">
                      <span style={{ color: '#047857', fontWeight: 600 }}>Active Users</span>
                      <strong style={{ color: '#047857' }}>{dashboard.users.active}</strong>
                    </div>
                    <div className="sf-stat-row">
                      <span style={{ color: '#B91C1C', fontWeight: 600 }}>Inactive Users</span>
                      <strong style={{ color: '#B91C1C' }}>{dashboard.users.inactive}</strong>
                    </div>
                    <div className="sf-stat-row">
                      <span
                        style={{
                          color: '#1D4ED8',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <UserPlus size={14} />
                        <span>Added Last 30 Days</span>
                      </span>
                      <strong style={{ color: '#1D4ED8' }}>
                        {dashboard.users.addedLast30Days}
                      </strong>
                    </div>
                    <div className="sf-stat-row">
                      <span style={{ color: '#92400E', fontWeight: 600 }}>
                        Users Without Role
                      </span>
                      <strong
                        style={{
                          color: dashboard.users.withoutRole > 0 ? '#B45309' : '#0F172A',
                        }}
                      >
                        {dashboard.users.withoutRole}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Roles Breakdown Card */}
                <div className="sf-panel">
                  <div className="sf-panel-top-bar" />
                  <div className="sf-panel-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Shield size={16} color="#3730A3" />
                      <h2 style={{ margin: 0, fontSize: '14.5px', fontWeight: 800 }}>
                        Roles Summary
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(rolesRoute)}
                      className="sf-icon-btn"
                      style={{ height: '30px', padding: '0 10px', fontSize: '12px' }}
                    >
                      <span>Configure</span>
                    </button>
                  </div>

                  <div className="sf-panel-body">
                    <div className="sf-stat-row">
                      <span style={{ color: '#475569', fontWeight: 600 }}>Total Roles</span>
                      <strong style={{ color: '#0F172A' }}>{dashboard.roles.total}</strong>
                    </div>
                    <div className="sf-stat-row">
                      <span style={{ color: '#047857', fontWeight: 600 }}>Active Roles</span>
                      <strong style={{ color: '#047857' }}>{dashboard.roles.active}</strong>
                    </div>
                    <div className="sf-stat-row">
                      <span style={{ color: '#B91C1C', fontWeight: 600 }}>Inactive Roles</span>
                      <strong style={{ color: '#B91C1C' }}>{dashboard.roles.inactive}</strong>
                    </div>
                    <div className="sf-stat-row">
                      <span
                        style={{
                          color: '#3730A3',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <Lock size={14} />
                        <span>System Built-in Roles</span>
                      </span>
                      <strong style={{ color: '#3730A3' }}>{dashboard.roles.system}</strong>
                    </div>
                    <div className="sf-stat-row">
                      <span
                        style={{
                          color: '#0E7490',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <Sliders size={14} />
                        <span>Custom Roles</span>
                      </span>
                      <strong style={{ color: '#0E7490' }}>{dashboard.roles.custom}</strong>
                    </div>
                  </div>
                </div>

                {/* Permissions Summary Card */}
                <div className="sf-panel">
                  <div className="sf-panel-top-bar" />
                  <div className="sf-panel-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <KeyRound size={16} color="#0891B2" />
                      <h2 style={{ margin: 0, fontSize: '14.5px', fontWeight: 800 }}>
                        Permissions Coverage
                      </h2>
                    </div>
                    <span className="sf-code-badge">{permissionUtilizationPct}% ASSIGNED</span>
                  </div>

                  <div className="sf-panel-body">
                    <div className="sf-stat-row">
                      <span style={{ color: '#475569', fontWeight: 600 }}>
                        Total Available Permissions
                      </span>
                      <strong style={{ color: '#0F172A' }}>{dashboard.permissions.total}</strong>
                    </div>
                    <div className="sf-stat-row">
                      <span style={{ color: '#1D4ED8', fontWeight: 600 }}>
                        Assigned Permission Grants
                      </span>
                      <strong style={{ color: '#1D4ED8' }}>
                        {dashboard.permissions.assigned}
                      </strong>
                    </div>
                    <div className="sf-stat-row">
                      <span style={{ color: '#047857', fontWeight: 600 }}>
                        Roles With Permissions
                      </span>
                      <strong style={{ color: '#047857' }}>
                        {dashboard.permissions.rolesWithPermissions}
                      </strong>
                    </div>

                    <div
                      style={{
                        marginTop: '4px',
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
                        <span>Permission Allocation</span>
                        <span>
                          {dashboard.permissions.assigned} / {dashboard.permissions.total}
                        </span>
                      </div>
                      <div className="sf-progress-track">
                        <div
                          className="sf-progress-fill"
                          style={{ width: `${permissionUtilizationPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* ROLE DISTRIBUTION & RECENTLY ADDED USERS */}
              <section className="sf-bottom-grid">
                {/* Role Distribution */}
                <div className="sf-panel">
                  <div className="sf-panel-top-bar" />
                  <div className="sf-panel-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <BarChart3 size={16} color="#1D4ED8" />
                      <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 800 }}>
                        Role Distribution
                      </h2>
                    </div>
                    <span className="sf-code-badge">
                      {dashboard.roleDistribution.length} ROLES
                    </span>
                  </div>

                  <div className="sf-panel-body">
                    {dashboard.roleDistribution.length === 0 ? (
                      <div
                        style={{
                          padding: '32px 16px',
                          textAlign: 'center',
                          color: '#64748B',
                          fontSize: '13px',
                        }}
                      >
                        No role distribution data available yet.
                      </div>
                    ) : (
                      dashboard.roleDistribution.map((item) => {
                        const widthPct = Math.round(
                          (item.totalUsers / maxDistributionUsers) * 100
                        );
                        return (
                          <div key={item.roleId} className="sf-dist-row">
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
                                    fontSize: '13px',
                                    fontWeight: 800,
                                    color: '#0F172A',
                                  }}
                                >
                                  {item.roleName}
                                </span>
                                {item.isSystem && (
                                  <span
                                    className="sf-badge"
                                    style={{
                                      backgroundColor: '#EEF2FF',
                                      color: '#3730A3',
                                      borderColor: '#C7D2FE',
                                    }}
                                  >
                                    SYSTEM
                                  </span>
                                )}
                              </div>

                              <span
                                style={{
                                  fontSize: '12.5px',
                                  fontWeight: 700,
                                  color: '#1D4ED8',
                                }}
                              >
                                {item.totalUsers} {item.totalUsers === 1 ? 'user' : 'users'}
                              </span>
                            </div>

                            <div className="sf-progress-track">
                              <div
                                className="sf-progress-fill"
                                style={{ width: `${widthPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Recently Added Users */}
                <div className="sf-panel">
                  <div className="sf-panel-top-bar" />
                  <div className="sf-panel-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <UserPlus size={16} color="#059669" />
                      <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 800 }}>
                        Recently Added Users
                      </h2>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate(usersRoute)}
                      className="sf-icon-btn"
                      style={{ height: '30px', padding: '0 10px', fontSize: '12px' }}
                    >
                      <span>View All Users</span>
                    </button>
                  </div>

                  <div className="sf-panel-body">
                    {dashboard.recentUsers.length === 0 ? (
                      <div
                        style={{
                          padding: '32px 16px',
                          textAlign: 'center',
                          color: '#64748B',
                          fontSize: '13px',
                        }}
                      >
                        No recently added users to display.
                      </div>
                    ) : (
                      dashboard.recentUsers.map((u) => (
                        <div key={u.id} className="sf-recent-row">
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '11px',
                              minWidth: 0,
                            }}
                          >
                            <span className="sf-avatar">
                              {(u.name || u.email || 'U').charAt(0).toUpperCase()}
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: '13.5px',
                                  fontWeight: 800,
                                  color: '#0F172A',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {u.name}
                              </div>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '10px',
                                  flexWrap: 'wrap',
                                  fontSize: '11.5px',
                                  color: '#64748B',
                                  marginTop: '2px',
                                }}
                              >
                                {u.email && (
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                    }}
                                  >
                                    <Mail size={11} />
                                    <span>{u.email}</span>
                                  </span>
                                )}
                                {u.createdAt && (
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                    }}
                                  >
                                    <Clock size={11} />
                                    <span>{formatDateTime(u.createdAt)}</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                              flexShrink: 0,
                            }}
                          >
                            <span className="sf-code-badge">{u.role}</span>
                            <span
                              className="sf-badge"
                              style={
                                u.isActive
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
                              {u.isActive ? 'ACTIVE' : 'INACTIVE'}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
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

export default WorkspaceManagementPage;
