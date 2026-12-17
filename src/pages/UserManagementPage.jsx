// src/pages/UserManagementPage.jsx
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  RefreshCw,
  UserPlus,
  Search,
  Users,
  UserCheck,
  UserX,
  MonitorSmartphone,
  ShieldCheck,
  Shield,
  UserCog,
  Mail,
  KeyRound,
  Edit3,
  Power,
  Eye,
  EyeOff,
  CheckCircle2,
  XCircle,
  Loader2,
  X,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  LogOut,
  Globe,
  Clock,
  Lock,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const STATUS_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];

function createEmptyUserForm() {
  return {
    name: '',
    email: '',
    password: '',
    role: '',
    isActive: true,
  };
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

function normalizeUserRecord(raw = {}) {
  return {
    id: raw.id ?? raw.userId ?? raw.user_id,
    name: raw.name ?? raw.fullName ?? raw.full_name ?? 'Unnamed User',
    email: raw.email ?? '',
    role: String(raw.role ?? raw.role_name ?? '').toUpperCase(),
    isActive:
      raw.isActive !== undefined
        ? Boolean(raw.isActive)
        : raw.is_active !== undefined
        ? Boolean(raw.is_active)
        : true,
    createdAt: raw.createdAt ?? raw.created_at ?? '',
    updatedAt: raw.updatedAt ?? raw.updated_at ?? '',
    activeSessions: Number(raw.activeSessions ?? raw.active_sessions ?? 0),
  };
}

function normalizeSessionRecord(raw = {}) {
  return {
    id: raw.id || '',
    createdAt: raw.createdAt ?? raw.created_at ?? '',
    expiresAt: raw.expiresAt ?? raw.expires_at ?? '',
    ipAddress: raw.ipAddress ?? raw.ip_address ?? '—',
    userAgent: raw.userAgent ?? raw.user_agent ?? 'Unknown Client',
    revokedAt: raw.revokedAt ?? raw.revoked_at ?? null,
    isActive:
      raw.isActive !== undefined
        ? Boolean(raw.isActive)
        : raw.is_active !== undefined
        ? Boolean(raw.is_active)
        : !raw.revokedAt && !raw.revoked_at,
  };
}

function getRoleBadgeStyle(role = '') {
  const normalized = String(role || '').toUpperCase();
  if (normalized === 'ADMIN') {
    return { label: normalized, bg: '#EEF2FF', color: '#3730A3', border: '#C7D2FE', icon: ShieldCheck };
  }
  return {
    label: normalized ? normalized.replace(/[_-]+/g, ' ') : 'UNASSIGNED',
    bg: '#F1F5F9',
    color: '#334155',
    border: '#CBD5E1',
    icon: Shield,
  };
}

export function UserManagementPage({
  authBasePath = '/auth',
  usersBasePath = '/users',
}) {
  const navigate = useNavigate();

  // Authenticated Admin User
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

  // A. User Summary -> GET /api/users/summary
  const [summary, setSummary] = useState({
    totalUsers: 0,
    activeUsers: 0,
    inactiveUsers: 0,
    activeSessions: 0,
  });
  const [loadingSummary, setLoadingSummary] = useState(false);

  // Roles are loaded from the tenant's active roles in the database.
  const [roleOptions, setRoleOptions] = useState([]);
  const [rolesLoading, setRolesLoading] = useState(false);

  // B. Users List, Pagination & Filters -> GET /api/users (0-indexed page)
  const [users, setUsers] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [page, setPage] = useState(0); // 0-indexed per UsersManagement.js API spec
  const [size, setSize] = useState(10);
  const [totalRecords, setTotalRecords] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [hasPreviousPage, setHasPreviousPage] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');

  // C, D, E. Create / Edit User Modal -> GET /api/users/:id, POST /api/users, PUT /api/users/:id
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState(null);
  const [loadingSingleUser, setLoadingSingleUser] = useState(false);
  const [formData, setFormData] = useState(createEmptyUserForm);
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [submittingForm, setSubmittingForm] = useState(false);

  // F. Activate / Deactivate Confirmation & Busy State -> PATCH /api/users/:id/status
  const [statusConfirmUser, setStatusConfirmUser] = useState(null);
  const [updatingStatusId, setUpdatingStatusId] = useState(null);

  // G. Reset / Change Password Modal -> PATCH /api/users/:id/password
  const [passwordModalUser, setPasswordModalUser] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [submittingPassword, setSubmittingPassword] = useState(false);

  // H, I, J. User Sessions Drawer/Modal -> GET, DELETE /api/users/:id/sessions & /:sessionId
  const [sessionsUser, setSessionsUser] = useState(null);
  const [sessionsList, setSessionsList] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [revokingSessionId, setRevokingSessionId] = useState(null);
  const [revokingAllSessions, setRevokingAllSessions] = useState(false);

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

  // Load active roles from GET /api/roles; never use a hardcoded role list.
  const fetchRoleOptions = useCallback(async () => {
    setRolesLoading(true);
    try {
      const response = await api.get('/roles', {
        params: { status: 'ACTIVE', page: 1, size: 200 },
        headers: getAuthHeaders(),
      });
      const rows = Array.isArray(response.data?.data) ? response.data.data : [];
      const options = rows
        .filter((row) => row?.is_active !== false && row?.isActive !== false)
        .map((row) => {
          const name = String(row.name ?? row.role_name ?? '').trim().toUpperCase();
          return {
            value: name,
            label: name.replace(/[_-]+/g, ' '),
            id: row.id,
          };
        })
        .filter((row) => row.value);
      setRoleOptions(options);
      setFormData((previous) => ({
        ...previous,
        role: previous.role && options.some((option) => option.value === previous.role)
          ? previous.role
          : (options[0]?.value || ''),
      }));
    } catch (error) {
      if (error?.response?.status === 401) {
        handleUnauthorized();
      } else {
        console.error('Failed to load active roles:', error);
        setRoleOptions([]);
        showToast('error', error?.response?.data?.message || 'Failed to load available roles.');
      }
    } finally {
      setRolesLoading(false);
    }
  }, [getAuthHeaders, handleUnauthorized, showToast]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(0);
    }, 320);
    return () => clearTimeout(timer);
  }, [searchInput]);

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

  // Fetch roles only after the authentication check has completed.
  useEffect(() => {
    if (!verifying) fetchRoleOptions();
  }, [verifying, fetchRoleOptions]);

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
  // API A: GET /api/users/summary
  // =========================================================
  const fetchUsersSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      const res = await api.get(`${usersBasePath}/summary`, {
        headers: getAuthHeaders(),
      });
      const d = res.data?.data || res.data || {};
      setSummary({
        totalUsers: Number(d.totalUsers ?? d.total_users ?? 0),
        activeUsers: Number(d.activeUsers ?? d.active_users ?? 0),
        inactiveUsers: Number(d.inactiveUsers ?? d.inactive_users ?? 0),
        activeSessions: Number(d.activeSessions ?? d.active_sessions ?? 0),
      });
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else if (err?.response?.status === 403) {
        showToast('error', err?.response?.data?.message || 'Admin access is required.');
      }
    } finally {
      setLoadingSummary(false);
    }
  }, [usersBasePath, getAuthHeaders, handleUnauthorized, showToast]);

  // =========================================================
  // API B: GET /api/users (page starts at 0)
  // =========================================================
  const fetchUsersList = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = {
        page,
        size,
        search: debouncedSearch,
        status: statusFilter,
        role: roleFilter,
      };

      const res = await api.get(usersBasePath, {
        headers: getAuthHeaders(),
        params,
      });

      if (res.data?.success !== false) {
        const rawItems = Array.isArray(res.data?.data) ? res.data.data : [];
        const pagination = res.data?.pagination || {};

        const normalized = rawItems.map(normalizeUserRecord);
        setUsers(normalized);

        const totalCount = Number(pagination.total ?? normalized.length);
        const calcPages = Math.max(1, Number(pagination.totalPages ?? Math.ceil(totalCount / size)));

        setTotalRecords(totalCount);
        setTotalPages(calcPages);
        setHasNextPage(
          pagination.hasNextPage !== undefined
            ? Boolean(pagination.hasNextPage)
            : page + 1 < calcPages
        );
        setHasPreviousPage(
          pagination.hasPreviousPage !== undefined
            ? Boolean(pagination.hasPreviousPage)
            : page > 0
        );
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load users list');
      }
    } finally {
      setLoadingList(false);
    }
  }, [
    page,
    size,
    debouncedSearch,
    statusFilter,
    roleFilter,
    usersBasePath,
    getAuthHeaders,
    handleUnauthorized,
    showToast,
  ]);

  useEffect(() => {
    if (!verifying) {
      fetchUsersSummary();
    }
  }, [verifying, fetchUsersSummary]);

  useEffect(() => {
    if (!verifying) {
      fetchUsersList();
    }
  }, [verifying, fetchUsersList]);

  const refreshWorkspace = useCallback(() => {
    fetchUsersSummary();
    fetchUsersList();
  }, [fetchUsersSummary, fetchUsersList]);

  // Open Create User Modal
  const openCreateModal = () => {
    setEditingUserId(null);
    setFormData({ ...createEmptyUserForm(), role: roleOptions[0]?.value || '' });
    setShowCreatePassword(false);
    setFormModalOpen(true);
  };

  // =========================================================
  // API C: GET /api/users/:id -> Hydrate Edit User Modal
  // =========================================================
  const openEditModal = async (userRow) => {
    if (!userRow?.id) return;
    const initial = normalizeUserRecord(userRow);

    setEditingUserId(initial.id);
    setFormData({
      name: initial.name,
      email: initial.email,
      password: '',
      role: initial.role,
      isActive: initial.isActive,
    });
    setFormModalOpen(true);
    setLoadingSingleUser(true);

    try {
      const res = await api.get(`${usersBasePath}/${initial.id}`, {
        headers: getAuthHeaders(),
      });
      if (res.data?.success && res.data?.data) {
        const fresh = normalizeUserRecord(res.data.data);
        setFormData({
          name: fresh.name,
          email: fresh.email,
          password: '',
          role: fresh.role,
          isActive: fresh.isActive,
        });
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to fetch latest user details');
      }
    } finally {
      setLoadingSingleUser(false);
    }
  };

  // =========================================================
  // API D & E: POST /api/users & PUT /api/users/:id
  // =========================================================
  const handleSubmitUserForm = async (e) => {
    e.preventDefault();
    if (submittingForm) return;

    const trimmedName = formData.name.trim();
    const trimmedEmail = formData.email.trim();

    if (!trimmedName || !trimmedEmail) {
      showToast('error', 'Name and email address are required.');
      return;
    }

    if (!formData.role) {
      showToast('error', 'Select an active access role before saving the user.');
      return;
    }

    if (!editingUserId && formData.password.length < 8) {
      showToast('error', 'Password must contain at least 8 characters.');
      return;
    }

    setSubmittingForm(true);
    try {
      if (editingUserId) {
        const updatePayload = {
          name: trimmedName,
          email: trimmedEmail,
          role: formData.role,
          isActive: Boolean(formData.isActive),
        };

        const res = await api.put(`${usersBasePath}/${editingUserId}`, updatePayload, {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
        });

        showToast('success', res.data?.message || 'User updated successfully.');
      } else {
        const createPayload = {
          name: trimmedName,
          email: trimmedEmail,
          password: formData.password,
          role: formData.role,
          isActive: Boolean(formData.isActive),
        };

        const res = await api.post(usersBasePath, createPayload, {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
        });

        showToast('success', res.data?.message || 'User created successfully.');
      }

      setFormModalOpen(false);
      setEditingUserId(null);
      refreshWorkspace();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast(
          'error',
          err?.response?.data?.message ||
            (editingUserId ? 'Failed to update user account' : 'Failed to create user account')
        );
      }
    } finally {
      setSubmittingForm(false);
    }
  };

  // =========================================================
  // API F: PATCH /api/users/:id/status
  // =========================================================
  const handleConfirmToggleStatus = async () => {
    if (!statusConfirmUser?.id || updatingStatusId) return;

    const targetId = statusConfirmUser.id;
    const nextIsActive = !statusConfirmUser.isActive;

    setUpdatingStatusId(targetId);
    try {
      const res = await api.patch(
        `${usersBasePath}/${targetId}/status`,
        { isActive: nextIsActive },
        {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
        }
      );

      showToast(
        'success',
        res.data?.message ||
          (nextIsActive
            ? 'User account activated.'
            : 'User deactivated and sessions revoked.')
      );

      setStatusConfirmUser(null);
      refreshWorkspace();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast(
          'error',
          err?.response?.data?.message || 'Unable to update user active status'
        );
      }
    } finally {
      setUpdatingStatusId(null);
    }
  };

  // =========================================================
  // API G: PATCH /api/users/:id/password
  // =========================================================
  const openResetPasswordModal = (userRow) => {
    setPasswordModalUser(normalizeUserRecord(userRow));
    setNewPassword('');
    setConfirmNewPassword('');
    setShowResetPassword(false);
  };

  const handleSubmitResetPassword = async (e) => {
    e.preventDefault();
    if (!passwordModalUser?.id || submittingPassword) return;

    if (newPassword.length < 8) {
      showToast('error', 'New password must contain at least 8 characters.');
      return;
    }

    if (newPassword !== confirmNewPassword) {
      showToast('error', 'Passwords do not match.');
      return;
    }

    setSubmittingPassword(true);
    try {
      const res = await api.patch(
        `${usersBasePath}/${passwordModalUser.id}/password`,
        { newPassword },
        {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
        }
      );

      showToast(
        'success',
        res.data?.message || 'Password changed. All user sessions have been revoked.'
      );

      setPasswordModalUser(null);
      setNewPassword('');
      setConfirmNewPassword('');
      refreshWorkspace();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to reset user password');
      }
    } finally {
      setSubmittingPassword(false);
    }
  };

  // =========================================================
  // API H: GET /api/users/:id/sessions
  // =========================================================
  const loadUserSessions = useCallback(
    async (targetUser) => {
      if (!targetUser?.id) return;
      setLoadingSessions(true);
      try {
        const res = await api.get(`${usersBasePath}/${targetUser.id}/sessions`, {
          headers: getAuthHeaders(),
        });
        const list = Array.isArray(res.data?.data) ? res.data.data : [];
        setSessionsList(list.map(normalizeSessionRecord));
      } catch (err) {
        if (err?.response?.status === 401) {
          handleUnauthorized();
        } else {
          showToast('error', err?.response?.data?.message || 'Failed to load login sessions');
        }
      } finally {
        setLoadingSessions(false);
      }
    },
    [usersBasePath, getAuthHeaders, handleUnauthorized, showToast]
  );

  const openSessionsModal = (userRow) => {
    const normalized = normalizeUserRecord(userRow);
    setSessionsUser(normalized);
    setSessionsList([]);
    loadUserSessions(normalized);
  };

  // =========================================================
  // API I: DELETE /api/users/:id/sessions/:sessionId
  // =========================================================
  const handleRevokeSingleSession = async (sessionId) => {
    if (!sessionsUser?.id || !sessionId || revokingSessionId) return;

    setRevokingSessionId(sessionId);
    try {
      const res = await api.delete(
        `${usersBasePath}/${sessionsUser.id}/sessions/${encodeURIComponent(sessionId)}`,
        { headers: getAuthHeaders() }
      );

      showToast('success', res.data?.message || 'Session revoked successfully.');
      await loadUserSessions(sessionsUser);
      refreshWorkspace();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to revoke session');
      }
    } finally {
      setRevokingSessionId(null);
    }
  };

  // =========================================================
  // API J: DELETE /api/users/:id/sessions (Revoke all sessions)
  // =========================================================
  const handleRevokeAllUserSessions = async () => {
    if (!sessionsUser?.id || revokingAllSessions) return;

    setRevokingAllSessions(true);
    try {
      const res = await api.delete(`${usersBasePath}/${sessionsUser.id}/sessions`, {
        headers: getAuthHeaders(),
      });

      const count = res.data?.revokedCount;
      showToast(
        'success',
        res.data?.message ||
          (typeof count === 'number'
            ? `Revoked ${count} active session(s).`
            : 'All active sessions revoked successfully.')
      );

      await loadUserSessions(sessionsUser);
      refreshWorkspace();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to revoke all sessions');
      }
    } finally {
      setRevokingAllSessions(false);
    }
  };

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('ALL');
    setRoleFilter('ALL');
    setPage(0);
  };

  const hasActiveFilters = Boolean(
    debouncedSearch || statusFilter !== 'ALL' || roleFilter !== 'ALL'
  );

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
          Loading User & Access Management...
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

        .sf-primary-btn:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        .sf-danger-btn {
          height: 38px;
          padding: 0 15px;
          border-radius: 10px;
          border: none;
          background: #DC2626;
          color: #FFFFFF;
          font-size: 13px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
          transition: background-color 0.15s ease;
          white-space: nowrap;
        }

        .sf-danger-btn:hover:not(:disabled) {
          background: #B91C1C;
        }

        .sf-danger-btn:disabled {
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
          gap: 18px;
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
          padding: 15px 18px;
          box-shadow: 0 10px 26px -16px rgba(15, 23, 42, 0.08);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          cursor: pointer;
          text-align: left;
          transition: all 0.18s ease;
        }

        .sf-kpi-card:hover {
          border-color: #93C5FD;
          transform: translateY(-1px);
        }

        .sf-kpi-card.is-selected {
          border-color: #2563EB;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
        }

        .sf-kpi-card.is-static {
          cursor: default;
        }

        .sf-kpi-card.is-static:hover {
          transform: none;
          border-color: #E2E8F0;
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
          margin-top: 3px;
          line-height: 1.1;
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

        /* MAIN PANEL */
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

        .sf-filter-bar {
          padding: 16px 20px;
          border-bottom: 1px solid #F1F5F9;
          display: grid;
          grid-template-columns: minmax(220px, 2fr) repeat(2, minmax(150px, 1fr)) auto;
          gap: 10px;
          align-items: center;
        }

        .sf-input-wrap {
          position: relative;
          display: flex;
          align-items: center;
        }

        .sf-input-icon {
          position: absolute;
          left: 11px;
          color: #94A3B8;
          pointer-events: none;
        }

        .sf-control {
          width: 100%;
          height: 40px;
          padding: 0 12px;
          border-radius: 10px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
          font-size: 13px;
          font-weight: 500;
          color: #0F172A;
          transition: all 0.18s ease;
        }

        .sf-control.has-icon {
          padding-left: 34px;
        }

        .sf-control:focus {
          outline: none;
          background: #FFFFFF;
          border-color: #2563EB;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
        }

        /* TABLE */
        .sf-table-wrap {
          width: 100%;
          overflow-x: auto;
        }

        .sf-table {
          width: 100%;
          border-collapse: collapse;
          min-width: 920px;
        }

        .sf-table th {
          text-align: left;
          padding: 12px 16px;
          font-size: 11.5px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #64748B;
          background: #F8FAFC;
          border-bottom: 1px solid #E2E8F0;
          white-space: nowrap;
        }

        .sf-table td {
          padding: 13px 16px;
          font-size: 13.5px;
          color: #1E293B;
          border-bottom: 1px solid #F1F5F9;
          vertical-align: middle;
        }

        .sf-table tbody tr:hover {
          background: #F8FAFC;
        }

        .sf-avatar {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          background: linear-gradient(135deg, #DBEAFE 0%, #EFF6FF 100%);
          border: 1px solid #BFDBFE;
          color: #1D4ED8;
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
          padding: 3px 9px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.02em;
          border: 1px solid transparent;
          white-space: nowrap;
        }

        .sf-session-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          height: 30px;
          padding: 0 10px;
          border-radius: 8px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
          font-size: 12px;
          font-weight: 700;
          color: #1E293B;
          cursor: pointer;
          transition: all 0.15s ease;
        }

        .sf-session-btn:hover {
          background: #EFF6FF;
          border-color: #93C5FD;
          color: #1D4ED8;
        }

        .sf-act-group {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 6px;
        }

        .sf-act-btn {
          width: 32px;
          height: 32px;
          border-radius: 8px;
          border: 1px solid #E2E8F0;
          background: #FFFFFF;
          color: #475569;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.15s ease;
        }

        .sf-act-btn:hover:not(:disabled) {
          background: #EFF6FF;
          border-color: #93C5FD;
          color: #1D4ED8;
        }

        .sf-act-btn.is-danger:hover:not(:disabled) {
          background: #FEF2F2;
          border-color: #FECACA;
          color: #B91C1C;
        }

        .sf-act-btn.is-success:hover:not(:disabled) {
          background: #ECFDF5;
          border-color: #A7F3D0;
          color: #047857;
        }

        .sf-act-btn:disabled {
          opacity: 0.4;
          cursor: not-allowed;
        }

        /* PAGINATION */
        .sf-pagination-bar {
          padding: 13px 20px;
          background: #F8FAFC;
          border-top: 1px solid #F1F5F9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
          font-size: 12.5px;
          color: #64748B;
        }

        /* MODAL */
        .sf-modal-backdrop {
          position: fixed;
          inset: 0;
          z-index: 1000;
          background: rgba(15, 23, 42, 0.54);
          backdrop-filter: blur(4px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }

        .sf-modal-card {
          width: 100%;
          max-width: 560px;
          max-height: 92dvh;
          background: #FFFFFF;
          border-radius: 20px;
          border: 1px solid #E2E8F0;
          box-shadow: 0 24px 60px -12px rgba(15, 23, 42, 0.35);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        .sf-modal-head {
          padding: 18px 22px;
          border-bottom: 1px solid #F1F5F9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .sf-modal-body {
          padding: 20px 22px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .sf-modal-foot {
          padding: 14px 22px;
          border-top: 1px solid #F1F5F9;
          background: #F8FAFC;
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 10px;
          flex-wrap: wrap;
        }

        .sf-field {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }

        .sf-field label {
          font-size: 12px;
          font-weight: 700;
          color: #334155;
        }

        .sf-pass-wrap {
          position: relative;
          display: flex;
          align-items: center;
        }

        .sf-pass-toggle {
          position: absolute;
          right: 10px;
          background: none;
          border: none;
          color: #64748B;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          padding: 4px;
        }

        .sf-session-card {
          padding: 13px 15px;
          border-radius: 13px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
        }

        /* MOBILE FAB */
        .sf-mobile-fab {
          display: none;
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
          .sf-filter-bar {
            grid-template-columns: 1fr 1fr;
          }
        }

        @media (max-width: 960px) {
          .sf-mobile-menu-btn {
            display: flex;
          }
        }

        @media (max-width: 640px) {
          .sf-topbar-right {
            display: none !important;
          }
          .sf-kpi-grid {
            grid-template-columns: 1fr;
          }
          .sf-filter-bar {
            grid-template-columns: 1fr;
          }
          .sf-content-area {
            padding: 14px 14px 104px 14px;
          }
          .sf-mobile-fab {
            position: fixed;
            right: 18px;
            bottom: calc(20px + env(safe-area-inset-bottom, 0px));
            z-index: 42;
            height: 52px;
            padding: 0 20px;
            border-radius: 999px;
            border: 1px solid rgba(255, 255, 255, 0.28);
            background: linear-gradient(135deg, #2563EB 0%, #1E3A8A 100%);
            color: #FFFFFF;
            font-size: 14px;
            font-weight: 800;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            cursor: pointer;
            box-shadow: 0 16px 32px -6px rgba(29, 78, 216, 0.55);
          }
          .sf-toast {
            right: 16px;
            left: 16px;
            bottom: calc(84px + env(safe-area-inset-bottom, 0px));
          }
        }
      `}</style>

      {/* SIDEBAR */}
      <Sidebar
        items={DEFAULT_SIDEBAR_ITEMS}
        activeId="users"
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
                <h1 className="sf-page-title">User & Access Management</h1>
                <span className="sf-code-badge">ADMIN CONSOLE</span>
              </div>
              <p className="sf-page-sub">
                Create staff accounts, assign roles, reset passwords, and audit or revoke active login sessions.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button
              type="button"
              disabled={loadingList || loadingSummary}
              onClick={refreshWorkspace}
              className="sf-icon-btn"
              title="Refresh users & sessions"
            >
              <RefreshCw
                size={15}
                style={
                  loadingList || loadingSummary
                    ? { animation: 'spin 0.85s linear infinite' }
                    : undefined
                }
              />
              <span>Refresh</span>
            </button>

            <button type="button" onClick={openCreateModal} className="sf-primary-btn">
              <UserPlus size={16} />
              <span>Add User</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* A. USER SUMMARY KPIS -> GET /api/users/summary */}
          <section className="sf-kpi-grid">
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setPage(0);
              }}
              className={`sf-kpi-card ${statusFilter === 'ALL' ? 'is-selected' : ''}`}
            >
              <div>
                <div className="sf-kpi-label">Total Users</div>
                <div className="sf-kpi-val">{summary.totalUsers}</div>
              </div>
              <span
                className="sf-kpi-icon"
                style={{ backgroundColor: '#EFF6FF', color: '#1D4ED8' }}
              >
                <Users size={20} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setStatusFilter('ACTIVE');
                setPage(0);
              }}
              className={`sf-kpi-card ${statusFilter === 'ACTIVE' ? 'is-selected' : ''}`}
            >
              <div>
                <div className="sf-kpi-label">Active Users</div>
                <div className="sf-kpi-val" style={{ color: '#047857' }}>
                  {summary.activeUsers}
                </div>
              </div>
              <span
                className="sf-kpi-icon"
                style={{ backgroundColor: '#ECFDF5', color: '#059669' }}
              >
                <UserCheck size={20} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setStatusFilter('INACTIVE');
                setPage(0);
              }}
              className={`sf-kpi-card ${statusFilter === 'INACTIVE' ? 'is-selected' : ''}`}
            >
              <div>
                <div className="sf-kpi-label">Inactive Users</div>
                <div className="sf-kpi-val" style={{ color: '#B91C1C' }}>
                  {summary.inactiveUsers}
                </div>
              </div>
              <span
                className="sf-kpi-icon"
                style={{ backgroundColor: '#FEF2F2', color: '#DC2626' }}
              >
                <UserX size={20} />
              </span>
            </button>

            <div className="sf-kpi-card is-static">
              <div>
                <div className="sf-kpi-label">Active Sessions</div>
                <div className="sf-kpi-val" style={{ color: '#4338CA' }}>
                  {summary.activeSessions}
                </div>
              </div>
              <span
                className="sf-kpi-icon"
                style={{ backgroundColor: '#EEF2FF', color: '#4338CA' }}
              >
                <MonitorSmartphone size={20} />
              </span>
            </div>
          </section>

          {/* B. USERS DIRECTORY TABLE -> GET /api/users */}
          <section className="sf-panel">
            <div className="sf-panel-top-bar" />

            {/* SEARCH & FILTER BAR */}
            <div className="sf-filter-bar">
              <div className="sf-input-wrap">
                <Search size={15} className="sf-input-icon" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search by name, email, or role..."
                  className="sf-control has-icon"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(0);
                }}
                className="sf-control"
                aria-label="Filter by account status"
              >
                {STATUS_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(0);
                }}
                className="sf-control"
                aria-label="Filter by role"
              >
                {[{ value: 'ALL', label: 'All Roles' }, ...roleOptions].map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="sf-icon-btn"
                  style={{ height: '40px' }}
                >
                  <X size={14} />
                  <span>Clear</span>
                </button>
              ) : (
                <div />
              )}
            </div>

            {/* DATA TABLE */}
            <div className="sf-table-wrap">
              <table className="sf-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Active Sessions</th>
                    <th>Created</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {loadingList ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '48px 16px' }}>
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '10px',
                            color: '#64748B',
                            fontWeight: 600,
                          }}
                        >
                          <Loader2
                            size={20}
                            color="#1D4ED8"
                            style={{ animation: 'spin 0.85s linear infinite' }}
                          />
                          <span>Loading user accounts...</span>
                        </div>
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '52px 16px' }}>
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '8px',
                          }}
                        >
                          <Users size={28} color="#94A3B8" />
                          <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#0F172A' }}>
                            No user accounts found
                          </div>
                          <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                            {hasActiveFilters
                              ? 'Try adjusting or clearing your search and role filters.'
                              : 'Create your first team account to grant SiteFlow access.'}
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => {
                      const roleMeta = getRoleBadgeStyle(u.role);
                      const RoleIcon = roleMeta.icon;
                      const isSelf =
                        currentUser &&
                        (String(currentUser.id) === String(u.id) ||
                          (currentUser.email &&
                            currentUser.email.toLowerCase() === u.email.toLowerCase()));
                      const initials = (u.name || 'U')
                        .split(' ')
                        .map((part) => part[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase();

                      return (
                        <tr key={u.id}>
                          {/* User Name & Email */}
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
                              <span className="sf-avatar">{initials}</span>
                              <div style={{ minWidth: 0 }}>
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '7px',
                                    fontWeight: 800,
                                    color: '#0F172A',
                                  }}
                                >
                                  <span>{u.name}</span>
                                  {isSelf && <span className="sf-code-badge">YOU</span>}
                                </div>
                                <div
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    fontSize: '12px',
                                    color: '#64748B',
                                    marginTop: '2px',
                                  }}
                                >
                                  <Mail size={12} color="#94A3B8" />
                                  <span>{u.email}</span>
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Role */}
                          <td>
                            <span
                              className="sf-badge"
                              style={{
                                backgroundColor: roleMeta.bg,
                                color: roleMeta.color,
                                borderColor: roleMeta.border,
                              }}
                            >
                              <RoleIcon size={12} />
                              <span>{roleMeta.label}</span>
                            </span>
                          </td>

                          {/* Active Status */}
                          <td>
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
                              <span
                                style={{
                                  width: '6px',
                                  height: '6px',
                                  borderRadius: '999px',
                                  backgroundColor: u.isActive ? '#10B981' : '#EF4444',
                                }}
                              />
                              <span>{u.isActive ? 'ACTIVE' : 'INACTIVE'}</span>
                            </span>
                          </td>

                          {/* Active Sessions Trigger -> GET /api/users/:id/sessions */}
                          <td>
                            <button
                              type="button"
                              onClick={() => openSessionsModal(u)}
                              className="sf-session-btn"
                              title="View and manage user login sessions"
                            >
                              <MonitorSmartphone size={14} color="#2563EB" />
                              <span>
                                {u.activeSessions}{' '}
                                {u.activeSessions === 1 ? 'session' : 'sessions'}
                              </span>
                            </button>
                          </td>

                          {/* Created Date */}
                          <td style={{ fontSize: '12.5px', color: '#475569', whiteSpace: 'nowrap' }}>
                            {formatDateTime(u.createdAt)}
                          </td>

                          {/* Actions */}
                          <td>
                            <div className="sf-act-group">
                              {/* View Login Sessions -> GET /api/users/:id/sessions */}
                              <button
                                type="button"
                                onClick={() => openSessionsModal(u)}
                                className="sf-act-btn"
                                title="Inspect & revoke login sessions"
                              >
                                <MonitorSmartphone size={14} />
                              </button>

                              {/* Reset / Change Password -> PATCH /api/users/:id/password */}
                              <button
                                type="button"
                                onClick={() => openResetPasswordModal(u)}
                                className="sf-act-btn"
                                title="Reset password (revokes all sessions)"
                              >
                                <KeyRound size={14} />
                              </button>

                              {/* Edit User -> GET /api/users/:id & PUT /api/users/:id */}
                              <button
                                type="button"
                                onClick={() => openEditModal(u)}
                                className="sf-act-btn"
                                title="Edit user details & role"
                              >
                                <Edit3 size={14} />
                              </button>

                              {/* Activate / Deactivate -> PATCH /api/users/:id/status */}
                              <button
                                type="button"
                                disabled={isSelf && u.isActive}
                                onClick={() => setStatusConfirmUser(u)}
                                className={`sf-act-btn ${
                                  u.isActive ? 'is-danger' : 'is-success'
                                }`}
                                title={
                                  isSelf && u.isActive
                                    ? 'You cannot deactivate your own account'
                                    : u.isActive
                                    ? 'Deactivate user & revoke sessions'
                                    : 'Activate user account'
                                }
                              >
                                <Power size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* PAGINATION FOOTER (0-indexed page displayed as page + 1) */}
            <div className="sf-pagination-bar">
              <div>
                Showing <strong>{users.length}</strong> of <strong>{totalRecords}</strong> users ·
                Page <strong>{page + 1}</strong> of <strong>{totalPages}</strong>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <select
                  value={size}
                  onChange={(e) => {
                    setSize(Number(e.target.value));
                    setPage(0);
                  }}
                  className="sf-control"
                  style={{ width: '104px', height: '34px', fontSize: '12px' }}
                  aria-label="Rows per page"
                >
                  <option value={10}>10 / page</option>
                  <option value={20}>20 / page</option>
                  <option value={50}>50 / page</option>
                </select>

                <button
                  type="button"
                  disabled={!hasPreviousPage || page <= 0 || loadingList}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="sf-icon-btn"
                  style={{ height: '34px', padding: '0 10px' }}
                >
                  <ChevronLeft size={15} />
                  <span>Prev</span>
                </button>

                <button
                  type="button"
                  disabled={!hasNextPage || loadingList}
                  onClick={() => setPage((p) => p + 1)}
                  className="sf-icon-btn"
                  style={{ height: '34px', padding: '0 10px' }}
                >
                  <span>Next</span>
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </section>
        </main>
      </div>

      {/* MOBILE FLOATING ADD BUTTON */}
      <button type="button" onClick={openCreateModal} className="sf-mobile-fab">
        <UserPlus size={18} />
        <span>Add User</span>
      </button>

      {/* =========================================================
          CREATE / EDIT USER MODAL (POST /api/users & PUT /api/users/:id)
         ========================================================= */}
      {formModalOpen && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingForm) setFormModalOpen(false);
          }}
        >
          <form className="sf-modal-card" onSubmit={handleSubmitUserForm}>
            <div className="sf-modal-head">
              <div>
                <h2 style={{ margin: 0, fontSize: '16.5px', fontWeight: 800, color: '#0F172A' }}>
                  {editingUserId ? 'Edit User Account' : 'Create New User Account'}
                </h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748B' }}>
                  {editingUserId
                    ? 'Update profile details, access role, or account status.'
                    : 'Assign a role and set an initial password (minimum 8 characters).'}
                </p>
              </div>

              <button
                type="button"
                disabled={submittingForm}
                onClick={() => setFormModalOpen(false)}
                className="sf-act-btn"
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              {loadingSingleUser && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '12.5px',
                    color: '#1D4ED8',
                    fontWeight: 600,
                  }}
                >
                  <Loader2 size={15} style={{ animation: 'spin 0.85s linear infinite' }} />
                  <span>Loading latest user record...</span>
                </div>
              )}

              <div className="sf-field">
                <label>Full Name *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Rahul Kumar"
                  className="sf-control"
                />
              </div>

              <div className="sf-field">
                <label>Email Address *</label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
                  placeholder="rahul@example.com"
                  className="sf-control"
                />
              </div>

              {!editingUserId && (
                <div className="sf-field">
                  <label>Initial Password * (Min 8 characters)</label>
                  <div className="sf-pass-wrap">
                    <input
                      type={showCreatePassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={formData.password}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, password: e.target.value }))
                      }
                      placeholder="Enter strong password"
                      className="sf-control"
                      style={{ paddingRight: '38px' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowCreatePassword((s) => !s)}
                      className="sf-pass-toggle"
                      aria-label={showCreatePassword ? 'Hide password' : 'Show password'}
                    >
                      {showCreatePassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="sf-field">
                  <label>Access Role *</label>
                  <select
                    value={formData.role}
                    onChange={(e) => setFormData((p) => ({ ...p, role: e.target.value }))}
                    disabled={rolesLoading || roleOptions.length === 0}
                    className="sf-control"
                  >
                    {rolesLoading ? (
                      <option value="">Loading roles...</option>
                    ) : roleOptions.length === 0 ? (
                      <option value="">No active roles available</option>
                    ) : (
                      roleOptions.map((r) => (
                        <option key={r.id || r.value} value={r.value}>
                          {r.label} ({r.value})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="sf-field">
                  <label>Account Status</label>
                  <select
                    value={formData.isActive ? 'true' : 'false'}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, isActive: e.target.value === 'true' }))
                    }
                    className="sf-control"
                  >
                    <option value="true">Active (Can Login)</option>
                    <option value="false">Inactive (Disabled)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={submittingForm}
                onClick={() => setFormModalOpen(false)}
                className="sf-icon-btn"
              >
                Cancel
              </button>
              <button type="submit" disabled={submittingForm} className="sf-primary-btn">
                {submittingForm ? (
                  <Loader2 size={15} style={{ animation: 'spin 0.85s linear infinite' }} />
                ) : (
                  <CheckCircle2 size={15} />
                )}
                <span>
                  {submittingForm
                    ? 'Saving...'
                    : editingUserId
                    ? 'Save User Changes'
                    : 'Create User'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =========================================================
          RESET / CHANGE PASSWORD MODAL (PATCH /api/users/:id/password)
         ========================================================= */}
      {passwordModalUser && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingPassword) {
              setPasswordModalUser(null);
            }
          }}
        >
          <form
            className="sf-modal-card"
            style={{ maxWidth: '470px' }}
            onSubmit={handleSubmitResetPassword}
          >
            <div className="sf-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '10px',
                    background: '#EFF6FF',
                    color: '#1D4ED8',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Lock size={17} />
                </span>
                <div>
                  <h2 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                    Reset User Password
                  </h2>
                  <p style={{ margin: '1px 0 0 0', fontSize: '12px', color: '#64748B' }}>
                    {passwordModalUser.name} ({passwordModalUser.email})
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={submittingPassword}
                onClick={() => setPasswordModalUser(null)}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <div
                style={{
                  padding: '10px 13px',
                  borderRadius: '11px',
                  background: '#FFFBEB',
                  border: '1px solid #FDE68A',
                  fontSize: '12px',
                  color: '#92400E',
                  lineHeight: 1.45,
                }}
              >
                Changing a password automatically revokes all existing sessions for this user,
                requiring them to log in again.
              </div>

              <div className="sf-field">
                <label>New Password * (Min 8 characters)</label>
                <div className="sf-pass-wrap">
                  <input
                    type={showResetPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="NewPassword@123"
                    className="sf-control"
                    style={{ paddingRight: '38px' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword((s) => !s)}
                    className="sf-pass-toggle"
                    aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                  >
                    {showResetPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="sf-field">
                <label>Confirm New Password *</label>
                <input
                  type={showResetPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="sf-control"
                />
              </div>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={submittingPassword}
                onClick={() => setPasswordModalUser(null)}
                className="sf-icon-btn"
              >
                Cancel
              </button>
              <button type="submit" disabled={submittingPassword} className="sf-primary-btn">
                {submittingPassword ? (
                  <Loader2 size={15} style={{ animation: 'spin 0.85s linear infinite' }} />
                ) : (
                  <KeyRound size={15} />
                )}
                <span>{submittingPassword ? 'Updating...' : 'Reset Password'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =========================================================
          ACTIVATE / DEACTIVATE CONFIRMATION MODAL (PATCH /api/users/:id/status)
         ========================================================= */}
      {statusConfirmUser && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !updatingStatusId) {
              setStatusConfirmUser(null);
            }
          }}
        >
          <div className="sf-modal-card" style={{ maxWidth: '460px' }}>
            <div className="sf-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '10px',
                    background: statusConfirmUser.isActive ? '#FEF2F2' : '#ECFDF5',
                    color: statusConfirmUser.isActive ? '#DC2626' : '#059669',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AlertTriangle size={18} />
                </span>
                <h2 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                  {statusConfirmUser.isActive ? 'Deactivate User Account' : 'Activate User Account'}
                </h2>
              </div>

              <button
                type="button"
                disabled={Boolean(updatingStatusId)}
                onClick={() => setStatusConfirmUser(null)}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <p style={{ margin: 0, fontSize: '13.5px', color: '#334155', lineHeight: 1.55 }}>
                {statusConfirmUser.isActive ? (
                  <>
                    Are you sure you want to deactivate <strong>{statusConfirmUser.name}</strong> (
                    {statusConfirmUser.email})? All active login sessions for this user will be
                    revoked immediately.
                  </>
                ) : (
                  <>
                    Re-enable SiteFlow access for <strong>{statusConfirmUser.name}</strong> (
                    {statusConfirmUser.email})?
                  </>
                )}
              </p>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={Boolean(updatingStatusId)}
                onClick={() => setStatusConfirmUser(null)}
                className="sf-icon-btn"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(updatingStatusId)}
                onClick={handleConfirmToggleStatus}
                className={statusConfirmUser.isActive ? 'sf-danger-btn' : 'sf-primary-btn'}
              >
                {updatingStatusId ? (
                  <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                ) : (
                  <Power size={14} />
                )}
                <span>
                  {updatingStatusId
                    ? 'Updating...'
                    : statusConfirmUser.isActive
                    ? 'Deactivate & Revoke Sessions'
                    : 'Activate Account'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          USER SESSIONS MODAL (GET & DELETE /api/users/:id/sessions)
         ========================================================= */}
      {sessionsUser && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSessionsUser(null);
          }}
        >
          <div className="sf-modal-card" style={{ maxWidth: '680px' }}>
            <div className="sf-modal-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                    Login Sessions — {sessionsUser.name}
                  </h2>
                </div>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748B' }}>
                  {sessionsUser.email} · Inspect devices and revoke individual or all active sessions
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSessionsUser(null)}
                className="sf-act-btn"
                aria-label="Close sessions modal"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              {loadingSessions ? (
                <div
                  style={{
                    padding: '36px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    color: '#64748B',
                    fontWeight: 600,
                  }}
                >
                  <Loader2
                    size={20}
                    color="#1D4ED8"
                    style={{ animation: 'spin 0.85s linear infinite' }}
                  />
                  <span>Loading login sessions...</span>
                </div>
              ) : sessionsList.length === 0 ? (
                <div
                  style={{
                    padding: '36px 16px',
                    textAlign: 'center',
                    color: '#64748B',
                    fontSize: '13.5px',
                  }}
                >
                  No login sessions found for this user.
                </div>
              ) : (
                sessionsList.map((sess) => {
                  const isBusy = revokingSessionId === sess.id;
                  return (
                    <div key={sess.id} className="sf-session-card">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span
                            className="sf-badge"
                            style={
                              sess.isActive
                                ? {
                                    backgroundColor: '#ECFDF5',
                                    color: '#047857',
                                    borderColor: '#A7F3D0',
                                  }
                                : {
                                    backgroundColor: '#F1F5F9',
                                    color: '#64748B',
                                    borderColor: '#CBD5E1',
                                  }
                            }
                          >
                            {sess.isActive ? 'ACTIVE SESSION' : 'REVOKED / EXPIRED'}
                          </span>
                          <span className="sf-code-badge">{sess.id}</span>
                        </div>

                        <div
                          style={{
                            fontSize: '13px',
                            fontWeight: 700,
                            color: '#0F172A',
                            wordBreak: 'break-word',
                          }}
                        >
                          {sess.userAgent}
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '14px',
                            flexWrap: 'wrap',
                            fontSize: '12px',
                            color: '#64748B',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Globe size={12} />
                            <span>IP: {sess.ipAddress}</span>
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Clock size={12} />
                            <span>Created: {formatDateTime(sess.createdAt)}</span>
                          </span>
                          <span>Expires: {formatDateTime(sess.expiresAt)}</span>
                        </div>

                        {sess.revokedAt && (
                          <div style={{ fontSize: '11.5px', color: '#B91C1C', fontWeight: 600 }}>
                            Revoked at: {formatDateTime(sess.revokedAt)}
                          </div>
                        )}
                      </div>

                      {sess.isActive && (
                        <button
                          type="button"
                          disabled={isBusy || revokingAllSessions}
                          onClick={() => handleRevokeSingleSession(sess.id)}
                          className="sf-danger-btn"
                          style={{ height: '34px', padding: '0 12px', fontSize: '12px' }}
                        >
                          {isBusy ? (
                            <Loader2
                              size={13}
                              style={{ animation: 'spin 0.85s linear infinite' }}
                            />
                          ) : (
                            <LogOut size={13} />
                          )}
                          <span>{isBusy ? 'Revoking...' : 'Revoke'}</span>
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="sf-modal-foot" style={{ justifyContent: 'space-between' }}>
              <button
                type="button"
                disabled={
                  revokingAllSessions ||
                  loadingSessions ||
                  !sessionsList.some((s) => s.isActive)
                }
                onClick={handleRevokeAllUserSessions}
                className="sf-danger-btn"
              >
                {revokingAllSessions ? (
                  <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                ) : (
                  <LogOut size={14} />
                )}
                <span>
                  {revokingAllSessions ? 'Revoking All...' : 'Revoke All Active Sessions'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSessionsUser(null)}
                className="sf-primary-btn"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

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

export default UserManagementPage;