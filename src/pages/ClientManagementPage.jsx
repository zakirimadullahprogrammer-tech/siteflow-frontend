// src/pages/ClientManagementPage.jsx
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Search,
  Plus,
  Filter,
  RefreshCw,
  Phone,
  Mail,
  MapPin,
  Building2,
  User,
  Users,
  UserCheck,
  UserX,
  Briefcase,
  Edit3,
  Trash2,
  Eye,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  X,
  Loader2,
  Power,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const CLIENT_STATUS_OPTIONS = [
  { value: 'ACTIVE', label: 'Active', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
  { value: 'INACTIVE', label: 'Inactive', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
];

const CLIENT_TYPE_OPTIONS = [
  { value: 'INDIVIDUAL', label: 'Individual', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  { value: 'BUSINESS', label: 'Business', bg: '#F5F3FF', color: '#6D28D9', border: '#DDD6FE' },
];

const SORT_FIELDS = [
  { value: 'createdAt', label: 'Created Date' },
  { value: 'updatedAt', label: 'Last Updated' },
  { value: 'name', label: 'Client Name' },
  { value: 'clientCode', label: 'Client Code' },
  { value: 'status', label: 'Status' },
];

const EMPTY_CLIENT_FORM = {
  name: '',
  phone: '',
  alternatePhone: '',
  email: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
  clientType: 'INDIVIDUAL',
  companyName: '',
  status: 'ACTIVE',
  notes: '',
};

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusMeta(status) {
  return (
    CLIENT_STATUS_OPTIONS.find((s) => s.value === status) || {
      value: status || 'ACTIVE',
      label: status || 'Active',
      bg: '#F1F5F9',
      color: '#475569',
      border: '#CBD5E1',
    }
  );
}

function getTypeMeta(clientType) {
  return (
    CLIENT_TYPE_OPTIONS.find((t) => t.value === clientType) || {
      value: clientType || 'INDIVIDUAL',
      label: clientType || 'Individual',
      bg: '#F1F5F9',
      color: '#475569',
      border: '#CBD5E1',
    }
  );
}

export default function ClientManagementPage({
  authBasePath = '/auth',
  clientsBasePath = '/clients',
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

  // Summary KPI State (GET /api/clients/summary -> data)
  const [summary, setSummary] = useState({
    total_clients: 0,
    active_clients: 0,
    inactive_clients: 0,
    individual_clients: 0,
    business_clients: 0,
  });

  // Table Data & Pagination
  const [clients, setClients] = useState([]);
  const [pagination, setPagination] = useState({
    page: 0,
    size: 25,
    total: 0,
    totalPages: 0,
  });
  const [loadingList, setLoadingList] = useState(false);

  // Filter & Sort State
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [clientTypeFilter, setClientTypeFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [direction, setDirection] = useState('DESC');

  // Toast Notification
  const [toast, setToast] = useState(null);

  // Modals State
  const [formModal, setFormModal] = useState({
    open: false,
    mode: 'create', // 'create' | 'edit'
    clientId: null,
    data: { ...EMPTY_CLIENT_FORM },
    submitting: false,
  });

  const [detailModal, setDetailModal] = useState({
    open: false,
    loading: false,
    client: null,
  });

  const [statusModal, setStatusModal] = useState({
    open: false,
    client: null,
    status: 'ACTIVE',
    submitting: false,
  });

  const [deleteModal, setDeleteModal] = useState({
    open: false,
    client: null,
    submitting: false,
    conflictError: '',
  });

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

  // 1. Validate session on mount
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

  // 2. Rolling session heartbeat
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

    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((evt) => window.addEventListener(evt, sendHeartbeat, { passive: true }));
    return () => {
      events.forEach((evt) => window.removeEventListener(evt, sendHeartbeat));
    };
  }, [authBasePath, handleUnauthorized]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPagination((prev) => ({ ...prev, page: 0 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // 3. Fetch Summary KPIs -> GET /api/clients/summary
  const fetchSummary = useCallback(async () => {
    try {
      const res = await api.get(`${clientsBasePath}/summary`, {
        headers: getAuthHeaders(),
      });
      if (res.data?.success && res.data?.data) {
        setSummary(res.data.data);
      }
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
    }
  }, [clientsBasePath, getAuthHeaders, handleUnauthorized]);

  // 4. Fetch Clients -> GET /api/clients
  const fetchClients = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = {
        page: pagination.page,
        size: pagination.size,
        sortBy,
        direction,
      };
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter) params.status = statusFilter;
      if (clientTypeFilter) params.clientType = clientTypeFilter;
      if (cityFilter.trim()) params.city = cityFilter.trim();

      const res = await api.get(clientsBasePath, {
        headers: getAuthHeaders(),
        params,
      });

      if (res.data?.success) {
        setClients(res.data.data || []);
        if (res.data.pagination) {
          setPagination((prev) => ({ ...prev, ...res.data.pagination }));
        }
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load clients');
      }
    } finally {
      setLoadingList(false);
    }
  }, [
    clientsBasePath,
    getAuthHeaders,
    pagination.page,
    pagination.size,
    sortBy,
    direction,
    debouncedSearch,
    statusFilter,
    clientTypeFilter,
    cityFilter,
    handleUnauthorized,
    showToast,
  ]);

  useEffect(() => {
    if (!verifying) {
      fetchSummary();
      fetchClients();
    }
  }, [verifying, fetchSummary, fetchClients]);

  const refreshAll = () => {
    fetchSummary();
    fetchClients();
  };

  // Sidebar navigation handler
  const handleSidebarSelect = (item) => {
    if (item.id === 'clients') return;
    if (item.id === 'dashboard') {
      navigate('/dashboard');
      return;
    }
    if (item.path) {
      navigate(item.path);
    }
  };

  const handleLogout = async () => {
    await logoutSession(authBasePath);
    navigate('/login', { replace: true });
  };

  // =========================================================
  // CRUD & PATCH HANDLERS
  // =========================================================

  const openCreateModal = () => {
    setFormModal({
      open: true,
      mode: 'create',
      clientId: null,
      data: { ...EMPTY_CLIENT_FORM },
      submitting: false,
    });
  };

  const openEditModal = async (client) => {
    setFormModal({
      open: true,
      mode: 'edit',
      clientId: client.id,
      data: {
        name: client.name || '',
        phone: client.phone || '',
        alternatePhone: client.alternatePhone || '',
        email: client.email || '',
        address: client.address || '',
        city: client.city || '',
        state: client.state || '',
        pincode: client.pincode || '',
        clientType: client.clientType || 'INDIVIDUAL',
        companyName: client.companyName || '',
        status: client.status || 'ACTIVE',
        notes: client.notes || '',
      },
      submitting: false,
    });

    try {
      const res = await api.get(`${clientsBasePath}/${client.id}`, {
        headers: getAuthHeaders(),
      });
      const full = res.data?.data;
      if (full && full.id) {
        setFormModal((prev) => ({
          ...prev,
          data: {
            name: full.name || '',
            phone: full.phone || '',
            alternatePhone: full.alternatePhone || '',
            email: full.email || '',
            address: full.address || '',
            city: full.city || '',
            state: full.state || '',
            pincode: full.pincode || '',
            clientType: full.clientType || 'INDIVIDUAL',
            companyName: full.companyName || '',
            status: full.status || 'ACTIVE',
            notes: full.notes || '',
          },
        }));
      }
    } catch {
      // Retain pre-populated row values if single fetch fails
    }
  };

  // Submit Create (POST /api/clients) or Update (PUT /api/clients/:id)
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const { mode, clientId, data } = formModal;

    if (data.clientType === 'BUSINESS' && !data.companyName.trim()) {
      showToast('error', 'Company Name is required when Client Type is BUSINESS.');
      return;
    }

    setFormModal((prev) => ({ ...prev, submitting: true }));

    const payload = {
      name: data.name.trim(),
      phone: data.phone.trim(),
      alternatePhone: data.alternatePhone.trim() || null,
      email: data.email.trim() || null,
      address: data.address.trim() || null,
      city: data.city.trim() || null,
      state: data.state.trim() || null,
      pincode: data.pincode.trim() || null,
      clientType: data.clientType || 'INDIVIDUAL',
      companyName:
        data.clientType === 'BUSINESS' ? data.companyName.trim() || null : null,
      status: data.status || 'ACTIVE',
      notes: data.notes.trim() || null,
    };

    try {
      if (mode === 'create') {
        const res = await api.post(clientsBasePath, payload, {
          headers: getAuthHeaders(),
        });
        showToast('success', res.data?.message || 'Client created successfully');
      } else {
        const res = await api.put(`${clientsBasePath}/${clientId}`, payload, {
          headers: getAuthHeaders(),
        });
        showToast('success', res.data?.message || 'Client updated successfully');
      }

      setFormModal((prev) => ({ ...prev, open: false, submitting: false }));
      refreshAll();
    } catch (err) {
      setFormModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to save client');
    }
  };

  // View Client Details -> GET /api/clients/:id
  const openDetailModal = async (client) => {
    setDetailModal({ open: true, loading: true, client });
    try {
      const res = await api.get(`${clientsBasePath}/${client.id}`, {
        headers: getAuthHeaders(),
      });
      setDetailModal({
        open: true,
        loading: false,
        client: res.data?.data || client,
      });
    } catch (err) {
      setDetailModal({ open: true, loading: false, client });
      showToast('error', err?.response?.data?.message || 'Could not load complete client details');
    }
  };

  // Change Client Status -> PATCH /api/clients/:id/status
  const openStatusModal = (client) => {
    setStatusModal({
      open: true,
      client,
      status: client.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
      submitting: false,
    });
  };

  const handleStatusSubmit = async (e) => {
    e.preventDefault();
    const { client, status } = statusModal;
    if (!client) return;

    setStatusModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await api.patch(
        `${clientsBasePath}/${client.id}/status`,
        { status },
        { headers: getAuthHeaders() }
      );
      showToast('success', res.data?.message || 'Client status updated successfully');
      setStatusModal({ open: false, client: null, status: 'ACTIVE', submitting: false });
      refreshAll();
    } catch (err) {
      setStatusModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to update client status');
    }
  };

  // Delete Client -> DELETE /api/clients/:id (handles 409 Conflict gracefully)
  const handleDeleteConfirm = async () => {
    const { client } = deleteModal;
    if (!client) return;

    setDeleteModal((prev) => ({ ...prev, submitting: true, conflictError: '' }));
    try {
      const res = await api.delete(`${clientsBasePath}/${client.id}`, {
        headers: getAuthHeaders(),
      });
      showToast('success', res.data?.message || 'Client deleted successfully');
      setDeleteModal({ open: false, client: null, submitting: false, conflictError: '' });
      refreshAll();
    } catch (err) {
      const status = err?.response?.status;
      const msg =
        err?.response?.data?.message ||
        (status === 409
          ? 'Client cannot be deleted because related records exist'
          : 'Failed to delete client');

      if (status === 409) {
        setDeleteModal((prev) => ({
          ...prev,
          submitting: false,
          conflictError: msg,
        }));
      } else {
        setDeleteModal((prev) => ({ ...prev, submitting: false }));
        showToast('error', msg);
      }
    }
  };

  const handleDeactivateInstead = async () => {
    const { client } = deleteModal;
    if (!client) return;

    setDeleteModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await api.patch(
        `${clientsBasePath}/${client.id}/status`,
        { status: 'INACTIVE' },
        { headers: getAuthHeaders() }
      );
      showToast('success', res.data?.message || 'Client deactivated instead');
      setDeleteModal({ open: false, client: null, submitting: false, conflictError: '' });
      refreshAll();
    } catch (err) {
      setDeleteModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to deactivate client');
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setClientTypeFilter('');
    setCityFilter('');
    setSortBy('createdAt');
    setDirection('DESC');
    setPagination((prev) => ({ ...prev, page: 0 }));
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
          Loading Clients Workspace...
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

        .sf-icon-btn:hover {
          background: #F8FAFC;
          border-color: #CBD5E1;
          color: #1D4ED8;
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

        /* FLOATING ACTION BUTTON (MOBILE BOTTOM RIGHT) */
        .sf-mobile-fab {
          display: none;
        }

        @keyframes sfFabFloat {
          0%, 100% {
            transform: translateY(0);
          }
          50% {
            transform: translateY(-4px);
          }
        }

        /* CONTENT AREA */
        .sf-content-area {
          flex: 1;
          width: 100%;
          padding: clamp(16px, 2.4vw, 26px) clamp(16px, 3vw, 32px);
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        /* SUMMARY KPI GRID (5 cards from GET /api/clients/summary) */
        .sf-kpi-grid {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 14px;
          width: 100%;
        }

        .sf-kpi-card {
          background: #FFFFFF;
          border-radius: 16px;
          padding: 16px 18px;
          border: 1px solid #E2E8F0;
          box-shadow: 0 6px 20px -10px rgba(15, 23, 42, 0.06);
          display: flex;
          flex-direction: column;
          gap: 8px;
          cursor: pointer;
          transition: transform 0.16s ease, border-color 0.16s ease;
        }

        .sf-kpi-card:hover {
          transform: translateY(-2px);
          border-color: #93C5FD;
        }

        .sf-kpi-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 12.5px;
          font-weight: 600;
          color: #64748B;
        }

        .sf-kpi-val {
          font-size: 23px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
        }

        .sf-kpi-sub {
          font-size: 11.5px;
          color: #64748B;
        }

        /* MAIN WORKSPACE PANEL */
        .sf-panel {
          flex: 1;
          width: 100%;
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

        /* FILTER TOOLBAR */
        .sf-toolbar {
          padding: 18px 22px;
          border-bottom: 1px solid #F1F5F9;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .sf-toolbar-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
        }

        .sf-filters-grid {
          display: grid;
          grid-template-columns: 2.2fr 1fr 1fr 1fr 1.1fr 0.8fr auto;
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
          left: 12px;
          color: #94A3B8;
          pointer-events: none;
        }

        .sf-control {
          width: 100%;
          height: 38px;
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
          padding-left: 35px;
        }

        .sf-control:focus {
          outline: none;
          background: #FFFFFF;
          border-color: #2563EB;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
        }

        /* TABLE */
        .sf-table-wrap {
          flex: 1;
          width: 100%;
          overflow-x: auto;
        }

        .sf-table {
          width: 100%;
          border-collapse: collapse;
          text-align: left;
          min-width: 960px;
        }

        .sf-table th {
          padding: 13px 16px;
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
          padding: 14px 16px;
          font-size: 13.5px;
          color: #1E293B;
          border-bottom: 1px solid #F1F5F9;
          vertical-align: middle;
        }

        .sf-table tbody tr {
          transition: background-color 0.15s ease;
        }

        .sf-table tbody tr:hover {
          background-color: #F8FAFC;
        }

        .sf-code-pill {
          display: inline-block;
          padding: 3px 8px;
          border-radius: 7px;
          background: #EFF6FF;
          color: #1D4ED8;
          font-size: 11.5px;
          font-weight: 700;
          font-family: monospace;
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

        .sf-badge-pill.is-clickable {
          cursor: pointer;
          transition: transform 0.15s ease, filter 0.15s ease;
        }

        .sf-badge-pill.is-clickable:hover {
          transform: scale(1.03);
          filter: brightness(0.97);
        }

        .sf-row-actions {
          display: flex;
          align-items: center;
          gap: 5px;
        }

        .sf-act-btn {
          width: 31px;
          height: 31px;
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

        .sf-act-btn:hover {
          background: #EFF6FF;
          border-color: #93C5FD;
          color: #1D4ED8;
        }

        .sf-act-btn.is-danger:hover {
          background: #FEF2F2;
          border-color: #FECACA;
          color: #DC2626;
        }

        /* PAGINATION FOOTER */
        .sf-pagination-bar {
          padding: 14px 22px;
          border-top: 1px solid #E2E8F0;
          background: #F8FAFC;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          font-size: 13px;
          color: #64748B;
        }

        .sf-page-controls {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .sf-page-btn {
          height: 34px;
          padding: 0 12px;
          border-radius: 9px;
          border: 1px solid #CBD5E1;
          background: #FFFFFF;
          color: #0F172A;
          font-size: 12.5px;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          cursor: pointer;
        }

        .sf-page-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }

        /* MODALS */
        .sf-modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(5, 8, 22, 0.65);
          backdrop-filter: blur(6px);
          -webkit-backdrop-filter: blur(6px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
          z-index: 999;
          overflow-y: auto;
        }

        .sf-modal-card {
          position: relative;
          width: 100%;
          max-width: 680px;
          max-height: 90dvh;
          background: #FFFFFF;
          border-radius: 22px;
          box-shadow: 0 28px 60px -12px rgba(15, 23, 42, 0.35);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        .sf-modal-card.is-sm {
          max-width: 450px;
        }

        .sf-modal-head {
          padding: 18px 22px;
          border-bottom: 1px solid #F1F5F9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .sf-modal-title {
          font-size: 17px;
          font-weight: 800;
          color: #0F172A;
          margin: 0;
        }

        .sf-modal-body {
          padding: 20px 22px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 16px;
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

        .sf-form-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 14px;
        }

        .sf-field {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }

        .sf-field.is-full {
          grid-column: 1 / -1;
        }

        .sf-field label {
          font-size: 12.5px;
          font-weight: 700;
          color: #334155;
        }

        .sf-textarea {
          width: 100%;
          min-height: 84px;
          padding: 10px 12px;
          border-radius: 10px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
          font-size: 13.5px;
          color: #0F172A;
          resize: vertical;
        }

        .sf-textarea:focus {
          outline: none;
          background: #FFFFFF;
          border-color: #2563EB;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
        }

        .sf-btn-secondary {
          height: 38px;
          padding: 0 14px;
          border-radius: 10px;
          border: 1px solid #CBD5E1;
          background: #FFFFFF;
          color: #334155;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }

        .sf-btn-danger {
          height: 38px;
          padding: 0 14px;
          border-radius: 10px;
          border: none;
          background: linear-gradient(135deg, #EF4444 0%, #B91C1C 100%);
          color: #FFFFFF;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }

        .sf-conflict-box {
          padding: 12px 14px;
          border-radius: 12px;
          background: #FEF2F2;
          border: 1px solid #FECACA;
          color: #991B1B;
          font-size: 13px;
          line-height: 1.45;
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

        @media (max-width: 1240px) {
          .sf-kpi-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
          .sf-filters-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }

        @media (max-width: 960px) {
          .sf-mobile-menu-btn {
            display: flex;
          }
          .sf-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 640px) {
          .sf-topbar {
            padding-top: 12px;
            padding-bottom: 12px;
          }

          .sf-topbar-left {
            width: 100%;
          }

          /* Hide desktop topbar Refresh & New Client buttons on mobile */
          .sf-topbar-right {
            display: none !important;
          }

          .sf-page-sub {
            font-size: 12px;
          }

          .sf-content-area {
            padding-bottom: 96px;
          }

          /* Attractive bottom-right floating New Client button on mobile */
          .sf-mobile-fab {
            position: fixed;
            right: 18px;
            bottom: calc(20px + env(safe-area-inset-bottom, 0px));
            z-index: 42;
            height: 54px;
            padding: 0 20px;
            border-radius: 999px;
            border: 1px solid rgba(255, 255, 255, 0.28);
            background: linear-gradient(135deg, #2563EB 0%, #1D4ED8 52%, #0EA5E9 100%);
            color: #FFFFFF;
            font-size: 14.5px;
            font-weight: 800;
            letter-spacing: -0.01em;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            cursor: pointer;
            box-shadow:
              0 16px 32px -6px rgba(29, 78, 216, 0.55),
              0 6px 14px -2px rgba(14, 165, 233, 0.35),
              inset 0 1px 0 rgba(255, 255, 255, 0.32);
            animation: sfFabFloat 3.2s ease-in-out infinite;
            transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.2s ease;
          }

          .sf-mobile-fab:active {
            transform: scale(0.95);
            animation: none;
          }

          .sf-mobile-fab-icon {
            width: 28px;
            height: 28px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.2);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
          }

          .sf-toast {
            right: 16px;
            left: 16px;
            bottom: calc(86px + env(safe-area-inset-bottom, 0px));
          }

          .sf-kpi-grid,
          .sf-filters-grid,
          .sf-form-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>

      {/* SIDEBAR */}
      <Sidebar
        items={DEFAULT_SIDEBAR_ITEMS}
        activeId="clients"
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
              <h1 className="sf-page-title">Client Management</h1>
              <p className="sf-page-sub">
                Manage residential and commercial client profiles, contacts, and account statuses.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button type="button" onClick={refreshAll} className="sf-icon-btn" title="Refresh">
              <RefreshCw size={16} />
              <span>Refresh</span>
            </button>
            <button type="button" onClick={openCreateModal} className="sf-primary-btn">
              <Plus size={17} strokeWidth={2.5} />
              <span>New Client</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* 5 SUMMARY KPI CARDS (GET /api/clients/summary) */}
          <section className="sf-kpi-grid">
            <div
              className="sf-kpi-card"
              onClick={() => {
                setStatusFilter('');
                setClientTypeFilter('');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Show all clients"
            >
              <div className="sf-kpi-head">
                <span>Total Clients</span>
                <Users size={16} color="#2563EB" />
              </div>
              <div className="sf-kpi-val">{summary.total_clients ?? 0}</div>
              <div className="sf-kpi-sub">All registered accounts</div>
            </div>

            <div
              className="sf-kpi-card"
              onClick={() => {
                setStatusFilter('ACTIVE');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Filter by Active clients"
            >
              <div className="sf-kpi-head">
                <span>Active Clients</span>
                <UserCheck size={16} color="#059669" />
              </div>
              <div className="sf-kpi-val">{summary.active_clients ?? 0}</div>
              <div className="sf-kpi-sub">Currently engaged accounts</div>
            </div>

            <div
              className="sf-kpi-card"
              onClick={() => {
                setStatusFilter('INACTIVE');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Filter by Inactive clients"
            >
              <div className="sf-kpi-head">
                <span>Inactive Clients</span>
                <UserX size={16} color="#DC2626" />
              </div>
              <div className="sf-kpi-val">{summary.inactive_clients ?? 0}</div>
              <div className="sf-kpi-sub">Paused or archived accounts</div>
            </div>

            <div
              className="sf-kpi-card"
              onClick={() => {
                setClientTypeFilter('INDIVIDUAL');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Filter by Individual clients"
            >
              <div className="sf-kpi-head">
                <span>Individual Clients</span>
                <User size={16} color="#1D4ED8" />
              </div>
              <div className="sf-kpi-val">{summary.individual_clients ?? 0}</div>
              <div className="sf-kpi-sub">Homeowners & private clients</div>
            </div>

            <div
              className="sf-kpi-card"
              onClick={() => {
                setClientTypeFilter('BUSINESS');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Filter by Business clients"
            >
              <div className="sf-kpi-head">
                <span>Business Clients</span>
                <Briefcase size={16} color="#6D28D9" />
              </div>
              <div className="sf-kpi-val">{summary.business_clients ?? 0}</div>
              <div className="sf-kpi-sub">Commercial & corporate accounts</div>
            </div>
          </section>

          {/* CLIENTS DIRECTORY PANEL */}
          <section className="sf-panel">
            <div className="sf-panel-top-bar" />

            {/* TOOLBAR */}
            <div className="sf-toolbar">
              <div className="sf-toolbar-row">
                <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A' }}>
                  Client Directory
                </div>

                <button type="button" onClick={resetFilters} className="sf-icon-btn">
                  <Filter size={14} />
                  <span>Reset Filters</span>
                </button>
              </div>

              <div className="sf-filters-grid">
                <div className="sf-input-wrap">
                  <Search size={15} className="sf-input-icon" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search name, phone, email, code, or company..."
                    className="sf-control has-icon"
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 0 }));
                  }}
                  className="sf-control"
                >
                  <option value="">All Statuses</option>
                  {CLIENT_STATUS_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>

                <select
                  value={clientTypeFilter}
                  onChange={(e) => {
                    setClientTypeFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 0 }));
                  }}
                  className="sf-control"
                >
                  <option value="">All Client Types</option>
                  {CLIENT_TYPE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  value={cityFilter}
                  onChange={(e) => {
                    setCityFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 0 }));
                  }}
                  placeholder="Filter by city..."
                  className="sf-control"
                />

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="sf-control"
                >
                  {SORT_FIELDS.map((sf) => (
                    <option key={sf.value} value={sf.value}>
                      Sort: {sf.label}
                    </option>
                  ))}
                </select>

                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value)}
                  className="sf-control"
                >
                  <option value="DESC">DESC</option>
                  <option value="ASC">ASC</option>
                </select>

                <select
                  value={pagination.size}
                  onChange={(e) =>
                    setPagination((prev) => ({
                      ...prev,
                      page: 0,
                      size: Number(e.target.value),
                    }))
                  }
                  className="sf-control"
                  title="Records per page"
                >
                  <option value={10}>10 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>
              </div>
            </div>

            {/* DATA TABLE */}
            <div className="sf-table-wrap">
              <table className="sf-table">
                <thead>
                  <tr>
                    <th>Client Code</th>
                    <th>Client & Company</th>
                    <th>Contact Info</th>
                    <th>Location</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingList ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '44px 16px' }}>
                        <Loader2
                          size={24}
                          color="#1D4ED8"
                          style={{ animation: 'spin 0.85s linear infinite' }}
                        />
                        <div style={{ marginTop: '8px', color: '#64748B', fontWeight: 600 }}>
                          Fetching clients...
                        </div>
                      </td>
                    </tr>
                  ) : clients.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '48px 16px' }}>
                        <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '15px' }}>
                          No clients found
                        </div>
                        <div style={{ color: '#64748B', fontSize: '13px', marginTop: '4px' }}>
                          Try adjusting your filters or create a new client record.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    clients.map((client) => {
                      const st = getStatusMeta(client.status);
                      const tp = getTypeMeta(client.clientType);
                      return (
                        <tr key={client.id}>
                          <td>
                            <span className="sf-code-pill">{client.clientCode || '—'}</span>
                          </td>

                          <td>
                            <div style={{ fontWeight: 700, color: '#0F172A' }}>{client.name}</div>
                            {client.companyName && (
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  fontSize: '12px',
                                  color: '#6D28D9',
                                  fontWeight: 600,
                                  marginTop: '2px',
                                }}
                              >
                                <Building2 size={12} />
                                <span>{client.companyName}</span>
                              </div>
                            )}
                          </td>

                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Phone size={13} color="#64748B" />
                              <span style={{ fontWeight: 600 }}>{client.phone}</span>
                            </div>
                            {client.email && (
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  fontSize: '12px',
                                  color: '#64748B',
                                  marginTop: '2px',
                                }}
                              >
                                <Mail size={12} />
                                <span>{client.email}</span>
                              </div>
                            )}
                          </td>

                          <td>
                            {client.city || client.state ? (
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  fontSize: '13px',
                                  color: '#334155',
                                }}
                              >
                                <MapPin size={13} color="#64748B" />
                                <span>
                                  {[client.city, client.state].filter(Boolean).join(', ')}
                                </span>
                              </div>
                            ) : (
                              <span style={{ color: '#94A3B8' }}>—</span>
                            )}
                          </td>

                          <td>
                            <span
                              className="sf-badge-pill"
                              style={{
                                backgroundColor: tp.bg,
                                color: tp.color,
                                borderColor: tp.border,
                              }}
                            >
                              {tp.value === 'BUSINESS' ? (
                                <Building2 size={12} />
                              ) : (
                                <User size={12} />
                              )}
                              <span>{tp.label}</span>
                            </span>
                          </td>

                          <td>
                            <button
                              type="button"
                              onClick={() => openStatusModal(client)}
                              className="sf-badge-pill is-clickable"
                              style={{
                                backgroundColor: st.bg,
                                color: st.color,
                                borderColor: st.border,
                              }}
                              title="Click to toggle or change client status"
                            >
                              {st.label}
                            </button>
                          </td>

                          <td style={{ fontSize: '12.5px', color: '#64748B', whiteSpace: 'nowrap' }}>
                            {formatDateTime(client.createdAt)}
                          </td>

                          <td>
                            <div className="sf-row-actions" style={{ justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                onClick={() => openDetailModal(client)}
                                className="sf-act-btn"
                                title="View Client Details"
                              >
                                <Eye size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(client)}
                                className="sf-act-btn"
                                title="Edit Client"
                              >
                                <Edit3 size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => openStatusModal(client)}
                                className="sf-act-btn"
                                title="Change Status"
                              >
                                <Power size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteModal({
                                    open: true,
                                    client,
                                    submitting: false,
                                    conflictError: '',
                                  })
                                }
                                className="sf-act-btn is-danger"
                                title="Delete Client"
                              >
                                <Trash2 size={15} />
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

            {/* PAGINATION */}
            <div className="sf-pagination-bar">
              <div>
                Showing page <strong>{(pagination.page ?? 0) + 1}</strong> of{' '}
                <strong>{Math.max(pagination.totalPages ?? 1, 1)}</strong> ({pagination.total ?? 0}{' '}
                total clients)
              </div>

              <div className="sf-page-controls">
                <button
                  type="button"
                  disabled={(pagination.page ?? 0) <= 0 || loadingList}
                  onClick={() =>
                    setPagination((prev) => ({ ...prev, page: Math.max(0, prev.page - 1) }))
                  }
                  className="sf-page-btn"
                >
                  <ChevronLeft size={15} />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={
                    (pagination.page ?? 0) + 1 >= (pagination.totalPages ?? 1) || loadingList
                  }
                  onClick={() => setPagination((prev) => ({ ...prev, page: prev.page + 1 }))}
                  className="sf-page-btn"
                >
                  <span>Next</span>
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </section>
        </main>
      </div>

      {/* MOBILE BOTTOM-RIGHT FLOATING NEW CLIENT BUTTON */}
      <button
        type="button"
        onClick={openCreateModal}
        className="sf-mobile-fab"
        aria-label="Create New Client"
      >
        <span className="sf-mobile-fab-icon">
          <Plus size={18} strokeWidth={2.75} />
        </span>
        <span>New Client</span>
      </button>

      {/* =========================================================
          1. CREATE / EDIT CLIENT MODAL (POST /api/clients & PUT /:id)
         ========================================================= */}
      {formModal.open && (
        <div
          className="sf-modal-backdrop"
          onClick={() => !formModal.submitting && setFormModal((p) => ({ ...p, open: false }))}
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <h3 className="sf-modal-title">
                {formModal.mode === 'create' ? 'Create New Client' : 'Edit Client Details'}
              </h3>
              <button
                type="button"
                onClick={() => setFormModal((p) => ({ ...p, open: false }))}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
                <div className="sf-form-grid">
                  <div className="sf-field">
                    <label>Client Full Name *</label>
                    <input
                      type="text"
                      required
                      value={formModal.data.name}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, name: e.target.value },
                        }))
                      }
                      placeholder="Rahul Sharma"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Primary Phone *</label>
                    <input
                      type="text"
                      required
                      value={formModal.data.phone}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, phone: e.target.value },
                        }))
                      }
                      placeholder="9876543210"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Alternate Phone</label>
                    <input
                      type="text"
                      value={formModal.data.alternatePhone}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, alternatePhone: e.target.value },
                        }))
                      }
                      placeholder="9876501234"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Email Address</label>
                    <input
                      type="email"
                      value={formModal.data.email}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, email: e.target.value },
                        }))
                      }
                      placeholder="rahul.sharma@gmail.com"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Client Type</label>
                    <select
                      value={formModal.data.clientType}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, clientType: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      {CLIENT_TYPE_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>Account Status</label>
                    <select
                      value={formModal.data.status}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, status: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      {CLIENT_STATUS_OPTIONS.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {formModal.data.clientType === 'BUSINESS' && (
                    <div className="sf-field is-full">
                      <label>Company Name *</label>
                      <input
                        type="text"
                        required
                        value={formModal.data.companyName}
                        onChange={(e) =>
                          setFormModal((p) => ({
                            ...p,
                            data: { ...p.data, companyName: e.target.value },
                          }))
                        }
                        placeholder="Enter registered business or company name"
                        className="sf-control"
                      />
                    </div>
                  )}

                  <div className="sf-field">
                    <label>City</label>
                    <input
                      type="text"
                      value={formModal.data.city}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, city: e.target.value },
                        }))
                      }
                      placeholder="Mumbai"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>State</label>
                    <input
                      type="text"
                      value={formModal.data.state}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, state: e.target.value },
                        }))
                      }
                      placeholder="Maharashtra"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Pincode</label>
                    <input
                      type="text"
                      value={formModal.data.pincode}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, pincode: e.target.value },
                        }))
                      }
                      placeholder="400053"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Complete Address</label>
                    <input
                      type="text"
                      value={formModal.data.address}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, address: e.target.value },
                        }))
                      }
                      placeholder="Andheri West, Lokhandwala"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field is-full">
                    <label>Notes</label>
                    <textarea
                      value={formModal.data.notes}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, notes: e.target.value },
                        }))
                      }
                      placeholder="Project preferences, billing instructions, or background notes..."
                      className="sf-textarea"
                    />
                  </div>
                </div>
              </div>

              <div className="sf-modal-foot">
                <button
                  type="button"
                  disabled={formModal.submitting}
                  onClick={() => setFormModal((p) => ({ ...p, open: false }))}
                  className="sf-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formModal.submitting}
                  className="sf-primary-btn"
                >
                  {formModal.submitting
                    ? 'Saving...'
                    : formModal.mode === 'create'
                    ? 'Create Client'
                    : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          2. VIEW CLIENT DETAILS MODAL (GET /api/clients/:id)
         ========================================================= */}
      {detailModal.open && detailModal.client && (
        <div
          className="sf-modal-backdrop"
          onClick={() => setDetailModal({ open: false, loading: false, client: null })}
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <div>
                <h3 className="sf-modal-title">{detailModal.client.name}</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                  <span className="sf-code-pill">{detailModal.client.clientCode}</span>
                  {detailModal.loading && (
                    <Loader2
                      size={14}
                      color="#2563EB"
                      style={{ animation: 'spin 0.85s linear infinite' }}
                    />
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailModal({ open: false, loading: false, client: null })}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <div className="sf-form-grid">
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    PRIMARY PHONE
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>{detailModal.client.phone}</div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    ALTERNATE PHONE
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>
                    {detailModal.client.alternatePhone || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>EMAIL</div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>
                    {detailModal.client.email || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    CLIENT TYPE
                  </div>
                  <div style={{ fontWeight: 700, marginTop: '3px' }}>
                    {detailModal.client.clientType || 'INDIVIDUAL'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    COMPANY NAME
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>
                    {detailModal.client.companyName || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>STATUS</div>
                  <div style={{ fontWeight: 700, marginTop: '3px' }}>
                    {detailModal.client.status}
                  </div>
                </div>
                <div className="sf-field is-full">
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    ADDRESS
                  </div>
                  <div style={{ fontWeight: 500, marginTop: '3px' }}>
                    {[
                      detailModal.client.address,
                      detailModal.client.city,
                      detailModal.client.state,
                      detailModal.client.pincode,
                    ]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    CREATED AT
                  </div>
                  <div style={{ fontSize: '13px', marginTop: '3px' }}>
                    {formatDateTime(detailModal.client.createdAt)}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    LAST UPDATED
                  </div>
                  <div style={{ fontSize: '13px', marginTop: '3px' }}>
                    {formatDateTime(detailModal.client.updatedAt)}
                  </div>
                </div>
                <div className="sf-field is-full">
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>NOTES</div>
                  <div
                    style={{
                      marginTop: '4px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {detailModal.client.notes || 'No notes recorded.'}
                  </div>
                </div>
              </div>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                onClick={() => {
                  const target = detailModal.client;
                  setDetailModal({ open: false, loading: false, client: null });
                  openEditModal(target);
                }}
                className="sf-btn-secondary"
              >
                Edit Client
              </button>
              <button
                type="button"
                onClick={() => setDetailModal({ open: false, loading: false, client: null })}
                className="sf-primary-btn"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          3. CHANGE CLIENT STATUS MODAL (PATCH /api/clients/:id/status)
         ========================================================= */}
      {statusModal.open && statusModal.client && (
        <div
          className="sf-modal-backdrop"
          onClick={() => !statusModal.submitting && setStatusModal((p) => ({ ...p, open: false }))}
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <h3 className="sf-modal-title">Change Client Status</h3>
              <button
                type="button"
                onClick={() => setStatusModal((p) => ({ ...p, open: false }))}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleStatusSubmit} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
                <div style={{ fontSize: '13.5px', color: '#475569' }}>
                  Client: <strong>{statusModal.client.name}</strong> (
                  {statusModal.client.clientCode})
                </div>

                <div className="sf-field">
                  <label>Status *</label>
                  <select
                    value={statusModal.status}
                    onChange={(e) =>
                      setStatusModal((p) => ({ ...p, status: e.target.value }))
                    }
                    className="sf-control"
                  >
                    {CLIENT_STATUS_OPTIONS.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="sf-modal-foot">
                <button
                  type="button"
                  onClick={() => setStatusModal((p) => ({ ...p, open: false }))}
                  className="sf-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={statusModal.submitting}
                  className="sf-primary-btn"
                >
                  {statusModal.submitting ? 'Updating...' : 'Update Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          4. DELETE CLIENT MODAL (DELETE /api/clients/:id + 409 Handling)
         ========================================================= */}
      {deleteModal.open && deleteModal.client && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !deleteModal.submitting &&
            setDeleteModal({ open: false, client: null, submitting: false, conflictError: '' })
          }
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div
              className="sf-panel-top-bar"
              style={{ background: 'linear-gradient(90deg, #991B1B 0%, #EF4444 100%)' }}
            />
            <div className="sf-modal-head">
              <h3
                className="sf-modal-title"
                style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                <AlertTriangle size={18} color="#DC2626" />
                <span>Delete Client</span>
              </h3>
              <button
                type="button"
                onClick={() =>
                  setDeleteModal({
                    open: false,
                    client: null,
                    submitting: false,
                    conflictError: '',
                  })
                }
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>
            <div className="sf-modal-body">
              <p style={{ margin: 0, fontSize: '14px', color: '#334155', lineHeight: 1.55 }}>
                Are you sure you want to permanently delete{' '}
                <strong>{deleteModal.client.name}</strong> ({deleteModal.client.clientCode})? This
                action cannot be undone.
              </p>

              {deleteModal.conflictError && (
                <div className="sf-conflict-box">
                  <strong>Deletion Blocked (409 Conflict):</strong> {deleteModal.conflictError}.
                  You can deactivate this client instead to preserve business history.
                </div>
              )}
            </div>
            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={deleteModal.submitting}
                onClick={() =>
                  setDeleteModal({
                    open: false,
                    client: null,
                    submitting: false,
                    conflictError: '',
                  })
                }
                className="sf-btn-secondary"
              >
                Cancel
              </button>

              {deleteModal.conflictError && deleteModal.client.status === 'ACTIVE' ? (
                <button
                  type="button"
                  disabled={deleteModal.submitting}
                  onClick={handleDeactivateInstead}
                  className="sf-primary-btn"
                >
                  {deleteModal.submitting ? 'Deactivating...' : 'Deactivate Client Instead'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={deleteModal.submitting}
                  onClick={handleDeleteConfirm}
                  className="sf-btn-danger"
                >
                  <Trash2 size={15} />
                  <span>{deleteModal.submitting ? 'Deleting...' : 'Delete Permanently'}</span>
                </button>
              )}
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