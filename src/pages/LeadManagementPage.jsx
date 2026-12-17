// src/pages/LeadManagementPage.jsx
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
  Calendar,
  Clock,
  IndianRupee,
  Edit3,
  Trash2,
  Eye,
  StickyNote,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  X,
  Loader2,
  UserPlus,
  TrendingUp,
  Award,
  Sparkles,
  Building2,
  UserCheck,
  RotateCcw,
  Lock,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const STATUS_OPTIONS = [
  { value: 'NEW', label: 'New', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  { value: 'CONTACTED', label: 'Contacted', bg: '#F0F9FF', color: '#0369A1', border: '#BAE6FD' },
  { value: 'INTERESTED', label: 'Interested', bg: '#FEFCE8', color: '#A16207', border: '#FEF08A' },
  { value: 'CONVERTED', label: 'Converted', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
  { value: 'FINISHED', label: 'Finished', bg: '#F5F3FF', color: '#6D28D9', border: '#DDD6FE' },
  { value: 'LOST', label: 'Lost', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
];

// Statuses allowed in manual status dropdown (CONVERTED must go through the Convert API)
const MANUAL_STATUS_OPTIONS = STATUS_OPTIONS.filter((s) => s.value !== 'CONVERTED');

// Revert status options per PATCH /api/leads/:id/revert-conversion
const REVERT_STATUS_OPTIONS = [
  { value: 'INTERESTED', label: 'Interested — Interested in your services' },
  { value: 'CONTACTED', label: 'Contacted — Contacted but not yet interested' },
  { value: 'NEW', label: 'New — Newly received lead' },
  { value: 'LOST', label: 'Lost — Lead was lost' },
];

const SOURCE_OPTIONS = [
  'WEBSITE',
  'REFERRAL',
  'ADVERTISEMENT',
  'WALK_IN',
  'SOCIAL_MEDIA',
  'OTHER',
];

const SORT_FIELDS = [
  { value: 'created_at', label: 'Created Date' },
  { value: 'updated_at', label: 'Last Updated' },
  { value: 'next_follow_up_at', label: 'Follow-up Date' },
  { value: 'budget', label: 'Budget' },
  { value: 'name', label: 'Customer Name' },
  { value: 'status', label: 'Status' },
  { value: 'lead_code', label: 'Lead Code' },
];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const QUICK_TIME_PRESETS = [
  { label: '09:30 AM', hour12: 9, minute: 30, period: 'AM' },
  { label: '11:00 AM', hour12: 11, minute: 0, period: 'AM' },
  { label: '02:00 PM', hour12: 2, minute: 0, period: 'PM' },
  { label: '04:30 PM', hour12: 4, minute: 30, period: 'PM' },
  { label: '06:00 PM', hour12: 6, minute: 0, period: 'PM' },
];

const EMPTY_FORM = {
  name: '',
  phone: '',
  alternatePhone: '',
  email: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
  source: 'WEBSITE',
  interestedIn: '',
  budget: '',
  status: 'NEW',
  nextFollowUpAt: '',
  lostReason: '',
  notes: '',
};

function formatCurrency(val) {
  const num = Number(val);
  if (Number.isNaN(num) || val === null || val === undefined || val === '') return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

function formatDateTime(iso) {
  if (!iso) return 'Not scheduled';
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
    STATUS_OPTIONS.find((s) => s.value === status) || {
      value: status || 'NEW',
      label: status || 'New',
      bg: '#F1F5F9',
      color: '#475569',
      border: '#CBD5E1',
    }
  );
}

function parseDateParts(isoValue) {
  const base = isoValue ? new Date(isoValue) : new Date();
  const valid = !Number.isNaN(base.getTime()) ? base : new Date();
  if (!isoValue) {
    valid.setHours(10, 0, 0, 0);
  }
  const h24 = valid.getHours();
  const period = h24 >= 12 ? 'PM' : 'AM';
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    year: valid.getFullYear(),
    month: valid.getMonth(),
    day: valid.getDate(),
    hour12,
    minute: valid.getMinutes(),
    period,
  };
}

function buildIsoFromParts({ year, month, day, hour12, minute, period }) {
  let h24 = Number(hour12) % 12;
  if (period === 'PM') h24 += 12;
  const d = new Date(year, month, day, h24, Number(minute), 0, 0);
  return d.toISOString();
}

export default function LeadManagementPage({
  authBasePath = '/auth',
  leadsBasePath = '/leads',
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

  // Active View Tab: 'all' | 'follow-ups'
  const [viewTab, setViewTab] = useState('all');

  // Summary KPI State
  const [summary, setSummary] = useState({
    total_leads: 0,
    new_leads: 0,
    contacted_leads: 0,
    interested_leads: 0,
    lost_leads: 0,
    converted_leads: 0,
    finished_leads: 0,
    total_budget: '0.00',
  });

  // Table Data & Pagination
  const [leads, setLeads] = useState([]);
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
  const [sourceFilter, setSourceFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [sortBy, setSortBy] = useState('created_at');
  const [direction, setDirection] = useState('DESC');

  // Toast Notification
  const [toast, setToast] = useState(null);

  // Modals State
  const [formModal, setFormModal] = useState({
    open: false,
    mode: 'create',
    leadId: null,
    data: { ...EMPTY_FORM },
    submitting: false,
  });

  const [detailModal, setDetailModal] = useState({
    open: false,
    loading: false,
    lead: null,
  });

  const [statusModal, setStatusModal] = useState({
    open: false,
    lead: null,
    status: 'NEW',
    lostReason: '',
    submitting: false,
  });

  // Convert Lead -> Client Modal (POST /api/leads/:id/convert)
  const [convertModal, setConvertModal] = useState({
    open: false,
    lead: null,
    notes: 'Converted successfully',
    checkingDuplicate: false,
    existingClient: null,
    submitting: false,
  });

  // Revert Conversion Modal (PATCH /api/leads/:id/revert-conversion)
  const [revertModal, setRevertModal] = useState({
    open: false,
    lead: null,
    status: 'INTERESTED',
    submitting: false,
  });

  // Custom Date & Time Modal State
  const [dateTimeModal, setDateTimeModal] = useState({
    open: false,
    target: 'api', // 'api' | 'form'
    lead: null,
    viewYear: new Date().getFullYear(),
    viewMonth: new Date().getMonth(),
    selectedYear: new Date().getFullYear(),
    selectedMonth: new Date().getMonth(),
    selectedDay: new Date().getDate(),
    hour12: 10,
    minute: 0,
    period: 'AM',
    submitting: false,
  });

  const [notesModal, setNotesModal] = useState({
    open: false,
    lead: null,
    notes: '',
    submitting: false,
  });

  const [deleteModal, setDeleteModal] = useState({
    open: false,
    lead: null,
    submitting: false,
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

  // 3. Fetch Summary KPIs
  const fetchSummary = useCallback(async () => {
    try {
      const res = await api.get(`${leadsBasePath}/summary`, {
        headers: getAuthHeaders(),
      });
      if (res.data?.success && res.data?.summary) {
        setSummary(res.data.summary);
      }
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
    }
  }, [leadsBasePath, getAuthHeaders, handleUnauthorized]);

  // 4. Fetch Leads or Follow-ups
  const fetchLeads = useCallback(async () => {
    setLoadingList(true);
    try {
      if (viewTab === 'follow-ups') {
        const res = await api.get(`${leadsBasePath}/follow-ups`, {
          headers: getAuthHeaders(),
          params: {
            page: pagination.page,
            size: pagination.size,
          },
        });
        if (res.data?.success) {
          const items = res.data.followUps || res.data.leads || [];
          setLeads(items);
          if (res.data.pagination) {
            setPagination((prev) => ({ ...prev, ...res.data.pagination }));
          }
        }
      } else {
        const params = {
          page: pagination.page,
          size: pagination.size,
          sortBy,
          direction,
        };
        if (debouncedSearch) params.search = debouncedSearch;
        if (statusFilter) params.status = statusFilter;
        if (sourceFilter) params.source = sourceFilter;
        if (cityFilter.trim()) params.city = cityFilter.trim();

        const res = await api.get(leadsBasePath, {
          headers: getAuthHeaders(),
          params,
        });

        if (res.data?.success) {
          setLeads(res.data.leads || []);
          if (res.data.pagination) {
            setPagination((prev) => ({ ...prev, ...res.data.pagination }));
          }
        }
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load leads');
      }
    } finally {
      setLoadingList(false);
    }
  }, [
    viewTab,
    leadsBasePath,
    getAuthHeaders,
    pagination.page,
    pagination.size,
    sortBy,
    direction,
    debouncedSearch,
    statusFilter,
    sourceFilter,
    cityFilter,
    handleUnauthorized,
    showToast,
  ]);

  useEffect(() => {
    if (!verifying) {
      fetchSummary();
      fetchLeads();
    }
  }, [verifying, fetchSummary, fetchLeads]);

  const refreshAll = () => {
    fetchSummary();
    fetchLeads();
  };

  const handleSidebarSelect = (item) => {
    if (item.id === 'leads') return;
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

  // Helper: is lead converted (read-only lock)
  const isLeadConverted = (lead) => lead?.status === 'CONVERTED';

  // =========================================================
  // CONVERT & REVERT CONVERSION HANDLERS
  // =========================================================

  const openConvertModal = async (lead) => {
    if (isLeadConverted(lead)) {
      showToast('error', 'This lead is already converted.');
      return;
    }

    setConvertModal({
      open: true,
      lead,
      notes: lead.notes || 'Converted successfully',
      checkingDuplicate: true,
      existingClient: null,
      submitting: false,
    });

    try {
      let matchedClient = null;

      if (lead.convertedClientId) {
        const resById = await api.get(`${clientsBasePath}/${lead.convertedClientId}`, {
          headers: getAuthHeaders(),
        });
        if (resById.data?.success && resById.data?.data) {
          matchedClient = resById.data.data;
        }
      }

      if (!matchedClient && lead.phone) {
        const resByPhone = await api.get(clientsBasePath, {
          headers: getAuthHeaders(),
          params: { search: lead.phone, size: 10 },
        });
        const list = resByPhone.data?.data || [];
        matchedClient =
          list.find(
            (c) =>
              c.phone === lead.phone ||
              (lead.email && c.email && c.email.toLowerCase() === lead.email.toLowerCase())
          ) || null;
      }

      setConvertModal((prev) => ({
        ...prev,
        checkingDuplicate: false,
        existingClient: matchedClient,
      }));
    } catch {
      setConvertModal((prev) => ({
        ...prev,
        checkingDuplicate: false,
      }));
    }
  };

  const handleConvertSubmit = async (e) => {
    e.preventDefault();
    const { lead, notes } = convertModal;
    if (!lead || isLeadConverted(lead)) return;

    setConvertModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await api.post(
        `${leadsBasePath}/${lead.id}/convert`,
        { notes: notes.trim() || 'Converted successfully' },
        { headers: getAuthHeaders() }
      );
      showToast('success', res.data?.message || 'Lead converted to client successfully');
      setConvertModal({
        open: false,
        lead: null,
        notes: 'Converted successfully',
        checkingDuplicate: false,
        existingClient: null,
        submitting: false,
      });
      refreshAll();
    } catch (err) {
      setConvertModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to convert lead');
    }
  };

  const openRevertModal = (lead) => {
    if (!isLeadConverted(lead)) return;
    setRevertModal({
      open: true,
      lead,
      status: 'INTERESTED',
      submitting: false,
    });
  };

  const handleRevertSubmit = async (e) => {
    e.preventDefault();
    const { lead, status } = revertModal;
    if (!lead) return;

    setRevertModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await api.patch(
        `${leadsBasePath}/${lead.id}/revert-conversion`,
        { status },
        { headers: getAuthHeaders() }
      );
      showToast('success', res.data?.message || `Lead reverted to ${status}`);
      setRevertModal({
        open: false,
        lead: null,
        status: 'INTERESTED',
        submitting: false,
      });
      refreshAll();
    } catch (err) {
      setRevertModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to revert conversion');
    }
  };

  // =========================================================
  // CUSTOM DATE & TIME MODAL HANDLERS
  // =========================================================

  const openCustomDateTimePicker = ({ target, lead = null, initialIso = '' }) => {
    if (target === 'api' && isLeadConverted(lead)) {
      showToast('error', 'Converted leads are read-only. Revert conversion first to edit.');
      return;
    }

    const parts = parseDateParts(initialIso);
    setDateTimeModal({
      open: true,
      target,
      lead,
      viewYear: parts.year,
      viewMonth: parts.month,
      selectedYear: parts.year,
      selectedMonth: parts.month,
      selectedDay: parts.day,
      hour12: parts.hour12,
      minute: parts.minute,
      period: parts.period,
      submitting: false,
    });
  };

  const handleShiftCalendarMonth = (delta) => {
    setDateTimeModal((prev) => {
      let nextMonth = prev.viewMonth + delta;
      let nextYear = prev.viewYear;
      if (nextMonth < 0) {
        nextMonth = 11;
        nextYear -= 1;
      } else if (nextMonth > 11) {
        nextMonth = 0;
        nextYear += 1;
      }
      return { ...prev, viewMonth: nextMonth, viewYear: nextYear };
    });
  };

  const handleConfirmDateTime = async (clearValue = false) => {
    const isoString = clearValue
      ? ''
      : buildIsoFromParts({
          year: dateTimeModal.selectedYear,
          month: dateTimeModal.selectedMonth,
          day: dateTimeModal.selectedDay,
          hour12: dateTimeModal.hour12,
          minute: dateTimeModal.minute,
          period: dateTimeModal.period,
        });

    if (dateTimeModal.target === 'form') {
      setFormModal((prev) => ({
        ...prev,
        data: { ...prev.data, nextFollowUpAt: isoString },
      }));
      setDateTimeModal((prev) => ({ ...prev, open: false }));
      return;
    }

    const { lead } = dateTimeModal;
    if (!lead || isLeadConverted(lead)) return;

    setDateTimeModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await api.patch(
        `${leadsBasePath}/${lead.id}/follow-up`,
        { nextFollowUpAt: clearValue ? null : isoString },
        { headers: getAuthHeaders() }
      );
      showToast(
        'success',
        res.data?.message || (clearValue ? 'Follow-up cleared' : 'Follow-up scheduled')
      );
      setDateTimeModal((prev) => ({ ...prev, open: false, submitting: false, lead: null }));
      refreshAll();
    } catch (err) {
      setDateTimeModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to update follow-up');
    }
  };

  // =========================================================
  // CRUD & PATCH HANDLERS (BLOCKED WHEN CONVERTED)
  // =========================================================

  const openCreateModal = () => {
    setFormModal({
      open: true,
      mode: 'create',
      leadId: null,
      data: { ...EMPTY_FORM },
      submitting: false,
    });
  };

  const openEditModal = async (lead) => {
    if (isLeadConverted(lead)) {
      showToast('error', 'Converted leads are read-only. Revert conversion first to edit.');
      return;
    }

    setFormModal({
      open: true,
      mode: 'edit',
      leadId: lead.id,
      data: {
        name: lead.name || '',
        phone: lead.phone || '',
        alternatePhone: lead.alternatePhone || '',
        email: lead.email || '',
        address: lead.address || '',
        city: lead.city || '',
        state: lead.state || '',
        pincode: lead.pincode || '',
        source: lead.source || 'WEBSITE',
        interestedIn: lead.interestedIn || '',
        budget: lead.budget !== null && lead.budget !== undefined ? String(lead.budget) : '',
        status: lead.status || 'NEW',
        nextFollowUpAt: lead.nextFollowUpAt || '',
        lostReason: lead.lostReason || '',
        notes: lead.notes || '',
      },
      submitting: false,
    });

    try {
      const res = await api.get(`${leadsBasePath}/${lead.id}`, {
        headers: getAuthHeaders(),
      });
      const full = res.data?.lead || res.data;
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
            source: full.source || 'WEBSITE',
            interestedIn: full.interestedIn || '',
            budget: full.budget !== null && full.budget !== undefined ? String(full.budget) : '',
            status: full.status || 'NEW',
            nextFollowUpAt: full.nextFollowUpAt || '',
            lostReason: full.lostReason || '',
            notes: full.notes || '',
          },
        }));
      }
    } catch {
      // Keep pre-populated row data if single fetch fails
    }
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const { mode, leadId, data } = formModal;

    if (data.status === 'LOST' && !data.lostReason.trim()) {
      showToast('error', 'Lost reason is required when status is LOST.');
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
      source: data.source || null,
      interestedIn: data.interestedIn.trim() || null,
      budget: data.budget !== '' ? Number(data.budget) : null,
      status: data.status || 'NEW',
      nextFollowUpAt: data.nextFollowUpAt || null,
      lostReason: data.status === 'LOST' ? data.lostReason.trim() : null,
      notes: data.notes.trim() || null,
    };

    try {
      if (mode === 'create') {
        const res = await api.post(leadsBasePath, payload, {
          headers: getAuthHeaders(),
        });
        showToast('success', res.data?.message || 'Lead created successfully');
      } else {
        const res = await api.put(`${leadsBasePath}/${leadId}`, payload, {
          headers: getAuthHeaders(),
        });
        showToast('success', res.data?.message || 'Lead updated successfully');
      }

      setFormModal((prev) => ({ ...prev, open: false, submitting: false }));
      refreshAll();
    } catch (err) {
      setFormModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to save lead');
    }
  };

  const openDetailModal = async (lead) => {
    setDetailModal({ open: true, loading: true, lead });
    try {
      const res = await api.get(`${leadsBasePath}/${lead.id}`, {
        headers: getAuthHeaders(),
      });
      setDetailModal({
        open: true,
        loading: false,
        lead: res.data?.lead || res.data || lead,
      });
    } catch (err) {
      setDetailModal({ open: true, loading: false, lead });
      showToast('error', err?.response?.data?.message || 'Could not refresh lead details');
    }
  };

  const openStatusModal = (lead) => {
    if (isLeadConverted(lead)) {
      openRevertModal(lead);
      return;
    }

    setStatusModal({
      open: true,
      lead,
      status: lead.status || 'NEW',
      lostReason: lead.lostReason || '',
      submitting: false,
    });
  };

  const handleStatusSubmit = async (e) => {
    e.preventDefault();
    const { lead, status, lostReason } = statusModal;
    if (!lead || isLeadConverted(lead)) return;

    if (status === 'LOST' && !lostReason.trim()) {
      showToast('error', 'Please provide a reason for marking this lead as LOST.');
      return;
    }

    setStatusModal((prev) => ({ ...prev, submitting: true }));
    try {
      const body = { status };
      if (status === 'LOST') {
        body.lostReason = lostReason.trim();
      }
      const res = await api.patch(`${leadsBasePath}/${lead.id}/status`, body, {
        headers: getAuthHeaders(),
      });
      showToast('success', res.data?.message || `Status changed to ${status}`);
      setStatusModal({ open: false, lead: null, status: 'NEW', lostReason: '', submitting: false });
      refreshAll();
    } catch (err) {
      setStatusModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to update status');
    }
  };

  const openNotesModal = (lead) => {
    if (isLeadConverted(lead)) {
      showToast('error', 'Converted leads are read-only. Revert conversion first to edit notes.');
      return;
    }
    setNotesModal({
      open: true,
      lead,
      notes: lead.notes || '',
      submitting: false,
    });
  };

  const handleNotesSubmit = async (e, clearNotes = false) => {
    if (e) e.preventDefault();
    const { lead, notes } = notesModal;
    if (!lead || isLeadConverted(lead)) return;

    setNotesModal((prev) => ({ ...prev, submitting: true }));
    try {
      const payload = {
        notes: clearNotes ? null : notes.trim() || null,
      };
      const res = await api.patch(`${leadsBasePath}/${lead.id}/notes`, payload, {
        headers: getAuthHeaders(),
      });
      showToast('success', res.data?.message || 'Notes updated');
      setNotesModal({ open: false, lead: null, notes: '', submitting: false });
      refreshAll();
    } catch (err) {
      setNotesModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to update notes');
    }
  };

  const openDeleteModal = (lead) => {
    if (isLeadConverted(lead)) {
      showToast('error', 'Converted leads are read-only and cannot be deleted.');
      return;
    }
    setDeleteModal({ open: true, lead, submitting: false });
  };

  const handleDeleteConfirm = async () => {
    const { lead } = deleteModal;
    if (!lead || isLeadConverted(lead)) return;

    setDeleteModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await api.delete(`${leadsBasePath}/${lead.id}`, {
        headers: getAuthHeaders(),
      });
      showToast('success', res.data?.message || 'Lead permanently deleted');
      setDeleteModal({ open: false, lead: null, submitting: false });
      refreshAll();
    } catch (err) {
      setDeleteModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to delete lead');
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setSourceFilter('');
    setCityFilter('');
    setSortBy('created_at');
    setDirection('DESC');
    setPagination((prev) => ({ ...prev, page: 0 }));
  };

  // Calendar grid days computation for Custom Date-Time Modal
  const firstWeekdayOfMonth = new Date(
    dateTimeModal.viewYear,
    dateTimeModal.viewMonth,
    1
  ).getDay();
  const totalDaysInMonth = new Date(
    dateTimeModal.viewYear,
    dateTimeModal.viewMonth + 1,
    0
  ).getDate();
  const todayObj = new Date();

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
          Loading Leads Workspace...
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

        .sf-emerald-btn {
          height: 38px;
          padding: 0 15px;
          border-radius: 10px;
          border: none;
          background: linear-gradient(135deg, #059669 0%, #047857 100%);
          color: #FFFFFF;
          font-size: 13px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
          box-shadow: 0 6px 14px -4px rgba(5, 150, 105, 0.4);
          transition: transform 0.15s ease;
        }

        .sf-emerald-btn:hover:not(:disabled) {
          transform: translateY(-1px);
        }

        .sf-emerald-btn:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        .sf-amber-btn {
          height: 38px;
          padding: 0 15px;
          border-radius: 10px;
          border: none;
          background: linear-gradient(135deg, #D97706 0%, #B45309 100%);
          color: #FFFFFF;
          font-size: 13px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
          box-shadow: 0 6px 14px -4px rgba(217, 119, 6, 0.38);
          transition: transform 0.15s ease;
        }

        .sf-amber-btn:hover:not(:disabled) {
          transform: translateY(-1px);
        }

        .sf-amber-btn:disabled {
          opacity: 0.55;
          cursor: not-allowed;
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

        /* SUMMARY KPI GRID */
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
          font-size: 22px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
        }

        .sf-kpi-sub {
          font-size: 11.5px;
          color: #64748B;
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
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

        /* TABS & FILTER TOOLBAR */
        .sf-toolbar {
          padding: 18px 22px;
          border-bottom: 1px solid #F1F5F9;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .sf-toolbar-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
        }

        .sf-tabs {
          display: inline-flex;
          background: #F1F5F9;
          padding: 4px;
          border-radius: 12px;
          gap: 4px;
        }

        .sf-tab-btn {
          height: 34px;
          padding: 0 14px;
          border-radius: 9px;
          border: none;
          background: transparent;
          font-size: 13px;
          font-weight: 700;
          color: #64748B;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          transition: all 0.18s ease;
        }

        .sf-tab-btn.is-active {
          background: #FFFFFF;
          color: #1D4ED8;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
        }

        .sf-filters-grid {
          display: grid;
          grid-template-columns: 2fr 1fr 1fr 1fr 1.1fr 0.8fr auto;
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

        .sf-picker-trigger {
          width: 100%;
          min-height: 38px;
          padding: 7px 12px;
          border-radius: 10px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
          font-size: 13px;
          font-weight: 600;
          color: #0F172A;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          cursor: pointer;
          text-align: left;
          transition: all 0.18s ease;
        }

        .sf-picker-trigger:hover {
          background: #FFFFFF;
          border-color: #93C5FD;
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
          min-width: 1040px;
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

        .sf-table tbody tr.is-converted-row {
          background-color: rgba(236, 253, 245, 0.36);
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

        .sf-readonly-tag {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          margin-top: 4px;
          padding: 2px 7px;
          border-radius: 6px;
          background: #ECFDF5;
          color: #047857;
          border: 1px solid #A7F3D0;
          font-size: 10.5px;
          font-weight: 700;
        }

        .sf-status-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 700;
          border: 1px solid transparent;
          cursor: pointer;
          transition: transform 0.15s ease, filter 0.15s ease;
          white-space: nowrap;
        }

        .sf-status-pill:hover {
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

        .sf-act-btn:hover:not(:disabled) {
          background: #EFF6FF;
          border-color: #93C5FD;
          color: #1D4ED8;
        }

        .sf-act-btn.is-convert {
          border-color: #A7F3D0;
          background: #ECFDF5;
          color: #047857;
        }

        .sf-act-btn.is-convert:hover:not(:disabled) {
          background: #D1FAE5;
          border-color: #6EE7B7;
          color: #065F46;
        }

        .sf-act-btn.is-revert {
          width: auto;
          padding: 0 9px;
          gap: 5px;
          font-size: 11.5px;
          font-weight: 700;
          border-color: #FDE68A;
          background: #FFFBEB;
          color: #B45309;
        }

        .sf-act-btn.is-revert:hover:not(:disabled) {
          background: #FEF3C7;
          border-color: #FCD34D;
          color: #92400E;
        }

        .sf-act-btn.is-danger:hover:not(:disabled) {
          background: #FEF2F2;
          border-color: #FECACA;
          color: #DC2626;
        }

        .sf-act-btn:disabled {
          opacity: 0.35;
          cursor: not-allowed;
          background: #F8FAFC;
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

        .sf-modal-backdrop.is-top {
          z-index: 1100;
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
          max-width: 460px;
        }

        .sf-modal-card.is-dt {
          max-width: 430px;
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

        .sf-info-banner {
          padding: 12px 14px;
          border-radius: 12px;
          font-size: 13px;
          line-height: 1.5;
        }

        .sf-info-banner.is-emerald {
          background: #ECFDF5;
          border: 1px solid #A7F3D0;
          color: #065F46;
        }

        .sf-info-banner.is-amber {
          background: #FFFBEB;
          border: 1px solid #FDE68A;
          color: #92400E;
        }

        /* CUSTOM CALENDAR & TIME PICKER */
        .sf-dt-cal-box {
          border: 1px solid #E2E8F0;
          border-radius: 14px;
          padding: 14px;
          background: #F8FAFC;
        }

        .sf-dt-cal-nav {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 12px;
        }

        .sf-dt-month-title {
          font-size: 14.5px;
          font-weight: 800;
          color: #0F172A;
        }

        .sf-dt-weekdays {
          display: grid;
          grid-template-columns: repeat(7, minmax(0, 1fr));
          text-align: center;
          font-size: 11px;
          font-weight: 700;
          color: #64748B;
          margin-bottom: 6px;
        }

        .sf-dt-days-grid {
          display: grid;
          grid-template-columns: repeat(7, minmax(0, 1fr));
          gap: 4px;
        }

        .sf-dt-day-btn {
          aspect-ratio: 1 / 1;
          border-radius: 10px;
          border: 1px solid transparent;
          background: transparent;
          font-size: 13px;
          font-weight: 600;
          color: #1E293B;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.15s ease;
        }

        .sf-dt-day-btn:hover {
          background: #E0E7FF;
          color: #1D4ED8;
        }

        .sf-dt-day-btn.is-today {
          border-color: #93C5FD;
          color: #1D4ED8;
          font-weight: 800;
        }

        .sf-dt-day-btn.is-selected {
          background: linear-gradient(135deg, #2563EB 0%, #1E3A8A 100%);
          color: #FFFFFF;
          font-weight: 800;
          box-shadow: 0 4px 12px rgba(37, 99, 235, 0.35);
        }

        .sf-dt-time-box {
          border: 1px solid #E2E8F0;
          border-radius: 14px;
          padding: 14px;
          background: #FFFFFF;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .sf-dt-time-row {
          display: grid;
          grid-template-columns: 1fr auto 1fr 1fr;
          align-items: center;
          gap: 8px;
        }

        .sf-dt-presets {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }

        .sf-dt-preset-chip {
          padding: 5px 10px;
          border-radius: 8px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
          font-size: 11.5px;
          font-weight: 700;
          color: #334155;
          cursor: pointer;
          transition: all 0.15s ease;
        }

        .sf-dt-preset-chip:hover {
          border-color: #93C5FD;
          background: #EFF6FF;
          color: #1D4ED8;
        }

        .sf-dt-preview-banner {
          padding: 10px 12px;
          border-radius: 11px;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
          color: #1E3A8A;
          font-size: 12.5px;
          font-weight: 700;
          display: flex;
          align-items: center;
          gap: 8px;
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

          /* Hide desktop topbar Refresh & New Lead buttons on mobile */
          .sf-topbar-right {
            display: none !important;
          }

          .sf-page-sub {
            font-size: 12px;
          }

          .sf-content-area {
            padding-bottom: 96px;
          }

          /* Attractive bottom-right floating New Lead button on mobile */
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
        activeId="leads"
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
              <h1 className="sf-page-title">Lead Management</h1>
              <p className="sf-page-sub">
                Capture inquiries, track status pipelines, and schedule client follow-ups.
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
              <span>New Lead</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* SUMMARY KPIS */}
          <section className="sf-kpi-grid">
            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Total Leads</span>
                <UserPlus size={16} color="#2563EB" />
              </div>
              <div className="sf-kpi-val">{summary.total_leads ?? 0}</div>
              <div className="sf-kpi-sub">
                <span>New: <strong>{summary.new_leads ?? 0}</strong></span>
                <span>•</span>
                <span>Contacted: <strong>{summary.contacted_leads ?? 0}</strong></span>
              </div>
            </div>

            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Interested Pipeline</span>
                <Sparkles size={16} color="#D97706" />
              </div>
              <div className="sf-kpi-val">{summary.interested_leads ?? 0}</div>
              <div className="sf-kpi-sub">Active prospects under discussion</div>
            </div>

            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Converted & Finished</span>
                <Award size={16} color="#059669" />
              </div>
              <div className="sf-kpi-val">
                {(Number(summary.converted_leads) || 0) + (Number(summary.finished_leads) || 0)}
              </div>
              <div className="sf-kpi-sub">
                <span>Converted: <strong>{summary.converted_leads ?? 0}</strong></span>
                <span>•</span>
                <span>Finished: <strong>{summary.finished_leads ?? 0}</strong></span>
              </div>
            </div>

            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Lost Leads</span>
                <XCircle size={16} color="#DC2626" />
              </div>
              <div className="sf-kpi-val">{summary.lost_leads ?? 0}</div>
              <div className="sf-kpi-sub">Closed without conversion</div>
            </div>

            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Total Pipeline Budget</span>
                <TrendingUp size={16} color="#1D4ED8" />
              </div>
              <div className="sf-kpi-val" style={{ fontSize: '20px' }}>
                {formatCurrency(summary.total_budget)}
              </div>
              <div className="sf-kpi-sub">Estimated value across leads</div>
            </div>
          </section>

          {/* LEADS DIRECTORY PANEL */}
          <section className="sf-panel">
            <div className="sf-panel-top-bar" />

            {/* TOOLBAR */}
            <div className="sf-toolbar">
              <div className="sf-toolbar-row">
                <div className="sf-tabs">
                  <button
                    type="button"
                    className={`sf-tab-btn ${viewTab === 'all' ? 'is-active' : ''}`}
                    onClick={() => {
                      setViewTab('all');
                      setPagination((prev) => ({ ...prev, page: 0 }));
                    }}
                  >
                    <Building2 size={15} />
                    <span>All Leads</span>
                  </button>
                  <button
                    type="button"
                    className={`sf-tab-btn ${viewTab === 'follow-ups' ? 'is-active' : ''}`}
                    onClick={() => {
                      setViewTab('follow-ups');
                      setPagination((prev) => ({ ...prev, page: 0 }));
                    }}
                  >
                    <Calendar size={15} />
                    <span>Scheduled Follow-ups</span>
                  </button>
                </div>

                {viewTab === 'all' && (
                  <button type="button" onClick={resetFilters} className="sf-icon-btn">
                    <Filter size={14} />
                    <span>Reset Filters</span>
                  </button>
                )}
              </div>

              {viewTab === 'all' && (
                <div className="sf-filters-grid">
                  <div className="sf-input-wrap">
                    <Search size={15} className="sf-input-icon" />
                    <input
                      type="text"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Search name, phone, email, or lead code..."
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
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={sourceFilter}
                    onChange={(e) => {
                      setSourceFilter(e.target.value);
                      setPagination((prev) => ({ ...prev, page: 0 }));
                    }}
                    className="sf-control"
                  >
                    <option value="">All Sources</option>
                    {SOURCE_OPTIONS.map((src) => (
                      <option key={src} value={src}>
                        {src.replace('_', ' ')}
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
              )}
            </div>

            {/* DATA TABLE */}
            <div className="sf-table-wrap">
              <table className="sf-table">
                <thead>
                  <tr>
                    <th>Lead Code</th>
                    <th>Customer</th>
                    <th>Contact & Location</th>
                    <th>Interest & Source</th>
                    <th>Budget</th>
                    <th>Status</th>
                    <th>Next Follow-up</th>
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
                          Fetching leads...
                        </div>
                      </td>
                    </tr>
                  ) : leads.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '48px 16px' }}>
                        <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '15px' }}>
                          No leads found
                        </div>
                        <div style={{ color: '#64748B', fontSize: '13px', marginTop: '4px' }}>
                          Try adjusting your filters or create a new lead to get started.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    leads.map((lead) => {
                      const st = getStatusMeta(lead.status);
                      const converted = isLeadConverted(lead);

                      return (
                        <tr key={lead.id} className={converted ? 'is-converted-row' : ''}>
                          <td>
                            <div>
                              <span className="sf-code-pill">{lead.leadCode || '—'}</span>
                            </div>
                            {converted && (
                              <div className="sf-readonly-tag" title="Converted lead is read-only">
                                <Lock size={10} />
                                <span>Read-Only</span>
                              </div>
                            )}
                          </td>

                          <td>
                            <div style={{ fontWeight: 700, color: '#0F172A' }}>{lead.name}</div>
                            {lead.notes && (
                              <div
                                style={{
                                  fontSize: '12px',
                                  color: '#64748B',
                                  maxWidth: '210px',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  marginTop: '2px',
                                }}
                                title={lead.notes}
                              >
                                {lead.notes}
                              </div>
                            )}
                          </td>

                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Phone size={13} color="#64748B" />
                              <span style={{ fontWeight: 600 }}>{lead.phone}</span>
                            </div>
                            {lead.email && (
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
                                <span>{lead.email}</span>
                              </div>
                            )}
                            {lead.city && (
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  fontSize: '12px',
                                  color: '#64748B',
                                  marginTop: '2px',
                                }}
                              >
                                <MapPin size={12} />
                                <span>
                                  {lead.city}
                                  {lead.state ? `, ${lead.state}` : ''}
                                </span>
                              </div>
                            )}
                          </td>

                          <td>
                            <div style={{ fontWeight: 600, color: '#0F172A' }}>
                              {lead.interestedIn || '—'}
                            </div>
                            {lead.source && (
                              <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                                {lead.source.replace('_', ' ')}
                              </div>
                            )}
                          </td>

                          <td style={{ fontWeight: 700, color: '#0F172A' }}>
                            {formatCurrency(lead.budget)}
                          </td>

                          <td>
                            <button
                              type="button"
                              onClick={() => openStatusModal(lead)}
                              className="sf-status-pill"
                              style={{
                                backgroundColor: st.bg,
                                color: st.color,
                                borderColor: st.border,
                              }}
                              title={
                                converted
                                  ? 'Converted (Click to revert conversion)'
                                  : 'Click to change status'
                              }
                            >
                              {st.label}
                            </button>
                          </td>

                          <td>
                            {converted ? (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  fontSize: '12.5px',
                                  fontWeight: 600,
                                  color: '#64748B',
                                }}
                                title="Converted leads are read-only"
                              >
                                <Clock size={13} />
                                <span>{formatDateTime(lead.nextFollowUpAt)}</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  openCustomDateTimePicker({
                                    target: 'api',
                                    lead,
                                    initialIso: lead.nextFollowUpAt || '',
                                  })
                                }
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  fontSize: '12.5px',
                                  fontWeight: 600,
                                  color: lead.nextFollowUpAt ? '#1D4ED8' : '#64748B',
                                }}
                                title="Schedule or update follow-up"
                              >
                                <Clock size={13} />
                                <span>{formatDateTime(lead.nextFollowUpAt)}</span>
                              </button>
                            )}
                          </td>

                          <td>
                            <div className="sf-row-actions" style={{ justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                onClick={() => openDetailModal(lead)}
                                className="sf-act-btn"
                                title="View Details"
                              >
                                <Eye size={15} />
                              </button>

                              {converted ? (
                                <button
                                  type="button"
                                  onClick={() => openRevertModal(lead)}
                                  className="sf-act-btn is-revert"
                                  title="Revert conversion back to Interested / active lead"
                                >
                                  <RotateCcw size={13} />
                                  <span>Revert</span>
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openConvertModal(lead)}
                                    className="sf-act-btn is-convert"
                                    title="Convert Lead to Client"
                                  >
                                    <UserCheck size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(lead)}
                                    className="sf-act-btn"
                                    title="Edit Lead"
                                  >
                                    <Edit3 size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openCustomDateTimePicker({
                                        target: 'api',
                                        lead,
                                        initialIso: lead.nextFollowUpAt || '',
                                      })
                                    }
                                    className="sf-act-btn"
                                    title="Schedule Follow-up"
                                  >
                                    <Calendar size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openNotesModal(lead)}
                                    className="sf-act-btn"
                                    title="Update Notes"
                                  >
                                    <StickyNote size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openDeleteModal(lead)}
                                    className="sf-act-btn is-danger"
                                    title="Delete Lead"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </>
                              )}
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
                total records)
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

      {/* MOBILE BOTTOM-RIGHT FLOATING NEW LEAD BUTTON */}
      <button
        type="button"
        onClick={openCreateModal}
        className="sf-mobile-fab"
        aria-label="Create New Lead"
      >
        <span className="sf-mobile-fab-icon">
          <Plus size={18} strokeWidth={2.75} />
        </span>
        <span>New Lead</span>
      </button>

      {/* =========================================================
          1. CREATE / EDIT LEAD MODAL (POST /api/leads & PUT /:id)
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
                {formModal.mode === 'create' ? 'Create New Lead' : 'Edit Lead Details'}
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
                    <label>Customer Name *</label>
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
                      placeholder="Mohammed Mudassir"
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
                      placeholder="Optional secondary number"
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
                      placeholder="client@example.com"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Lead Source</label>
                    <select
                      value={formModal.data.source}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, source: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      {SOURCE_OPTIONS.map((src) => (
                        <option key={src} value={src}>
                          {src.replace('_', ' ')}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>Status</label>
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
                      {MANUAL_STATUS_OPTIONS.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>Interested In</label>
                    <input
                      type="text"
                      value={formModal.data.interestedIn}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, interestedIn: e.target.value },
                        }))
                      }
                      placeholder="e.g., 3BHK Interior Design"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Expected Budget (INR)</label>
                    <div className="sf-input-wrap">
                      <IndianRupee size={14} className="sf-input-icon" />
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={formModal.data.budget}
                        onChange={(e) =>
                          setFormModal((p) => ({
                            ...p,
                            data: { ...p.data, budget: e.target.value },
                          }))
                        }
                        placeholder="500000"
                        className="sf-control has-icon"
                      />
                    </div>
                  </div>

                  <div className="sf-field">
                    <label>Next Follow-up Date & Time</label>
                    <button
                      type="button"
                      onClick={() =>
                        openCustomDateTimePicker({
                          target: 'form',
                          initialIso: formModal.data.nextFollowUpAt,
                        })
                      }
                      className="sf-picker-trigger"
                    >
                      <span
                        style={{
                          color: formModal.data.nextFollowUpAt ? '#0F172A' : '#64748B',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formModal.data.nextFollowUpAt
                          ? formatDateTime(formModal.data.nextFollowUpAt)
                          : 'Select date & time...'}
                      </span>
                      <Calendar size={15} color="#2563EB" style={{ flexShrink: 0 }} />
                    </button>
                  </div>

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
                      placeholder="Chennai"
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
                      placeholder="Tamil Nadu"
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
                      placeholder="600001"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field is-full">
                    <label>Street Address</label>
                    <input
                      type="text"
                      value={formModal.data.address}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, address: e.target.value },
                        }))
                      }
                      placeholder="Full site or residential address"
                      className="sf-control"
                    />
                  </div>

                  {formModal.data.status === 'LOST' && (
                    <div className="sf-field is-full">
                      <label>Lost Reason *</label>
                      <input
                        type="text"
                        required
                        value={formModal.data.lostReason}
                        onChange={(e) =>
                          setFormModal((p) => ({
                            ...p,
                            data: { ...p.data, lostReason: e.target.value },
                          }))
                        }
                        placeholder="Why was this lead lost?"
                        className="sf-control"
                      />
                    </div>
                  )}

                  <div className="sf-field is-full">
                    <label>Additional Notes</label>
                    <textarea
                      value={formModal.data.notes}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, notes: e.target.value },
                        }))
                      }
                      placeholder="Project requirements, site visit notes, etc."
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
                    ? 'Create Lead'
                    : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          2. VIEW LEAD DETAILS MODAL (READ-ONLY VIEW FOR CONVERTED)
         ========================================================= */}
      {detailModal.open && detailModal.lead && (
        <div
          className="sf-modal-backdrop"
          onClick={() => setDetailModal({ open: false, loading: false, lead: null })}
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <div>
                <h3 className="sf-modal-title">{detailModal.lead.name}</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                  <span className="sf-code-pill">{detailModal.lead.leadCode}</span>
                  {isLeadConverted(detailModal.lead) && (
                    <span className="sf-readonly-tag" style={{ marginTop: 0 }}>
                      <Lock size={10} />
                      <span>Converted — Read Only</span>
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailModal({ open: false, loading: false, lead: null })}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              {isLeadConverted(detailModal.lead) && (
                <div className="sf-info-banner is-emerald">
                  This lead has been converted to a client and is locked in{' '}
                  <strong>read-only mode</strong>. To modify lead details or reconvert, revert its
                  conversion status first.
                </div>
              )}

              <div className="sf-form-grid">
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    PRIMARY PHONE
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>{detailModal.lead.phone}</div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    ALTERNATE PHONE
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>
                    {detailModal.lead.alternatePhone || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>EMAIL</div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>
                    {detailModal.lead.email || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>STATUS</div>
                  <div style={{ fontWeight: 700, marginTop: '3px' }}>
                    {detailModal.lead.status}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>SOURCE</div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>
                    {detailModal.lead.source || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    EXPECTED BUDGET
                  </div>
                  <div style={{ fontWeight: 700, marginTop: '3px' }}>
                    {formatCurrency(detailModal.lead.budget)}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    INTERESTED IN
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>
                    {detailModal.lead.interestedIn || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    NEXT FOLLOW-UP
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>
                    {formatDateTime(detailModal.lead.nextFollowUpAt)}
                  </div>
                </div>
                <div className="sf-field is-full">
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    ADDRESS
                  </div>
                  <div style={{ fontWeight: 500, marginTop: '3px' }}>
                    {[
                      detailModal.lead.address,
                      detailModal.lead.city,
                      detailModal.lead.state,
                      detailModal.lead.pincode,
                    ]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </div>
                </div>
                {detailModal.lead.lostReason && (
                  <div className="sf-field is-full">
                    <div style={{ fontSize: '11.5px', color: '#B91C1C', fontWeight: 700 }}>
                      LOST REASON
                    </div>
                    <div style={{ color: '#B91C1C', marginTop: '3px' }}>
                      {detailModal.lead.lostReason}
                    </div>
                  </div>
                )}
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
                    {detailModal.lead.notes || 'No notes recorded.'}
                  </div>
                </div>
              </div>
            </div>

            <div className="sf-modal-foot">
              {isLeadConverted(detailModal.lead) ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailModal.lead;
                    setDetailModal({ open: false, loading: false, lead: null });
                    openRevertModal(target);
                  }}
                  className="sf-amber-btn"
                >
                  <RotateCcw size={15} />
                  <span>Revert Conversion</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailModal.lead;
                      setDetailModal({ open: false, loading: false, lead: null });
                      openConvertModal(target);
                    }}
                    className="sf-emerald-btn"
                  >
                    <UserCheck size={15} />
                    <span>Convert to Client</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailModal.lead;
                      setDetailModal({ open: false, loading: false, lead: null });
                      openEditModal(target);
                    }}
                    className="sf-btn-secondary"
                  >
                    Edit Lead
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setDetailModal({ open: false, loading: false, lead: null })}
                className="sf-primary-btn"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          3. CONVERT LEAD TO CLIENT MODAL (POST /api/leads/:id/convert)
         ========================================================= */}
      {convertModal.open && convertModal.lead && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !convertModal.submitting && setConvertModal((p) => ({ ...p, open: false }))
          }
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div
              className="sf-panel-top-bar"
              style={{ background: 'linear-gradient(90deg, #065F46 0%, #10B981 100%)' }}
            />
            <div className="sf-modal-head">
              <h3
                className="sf-modal-title"
                style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                <UserCheck size={18} color="#059669" />
                <span>Convert Lead to Client</span>
              </h3>
              <button
                type="button"
                disabled={convertModal.submitting}
                onClick={() => setConvertModal((p) => ({ ...p, open: false }))}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleConvertSubmit} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
                <div style={{ fontSize: '13.5px', color: '#334155', lineHeight: 1.5 }}>
                  Converting <strong>{convertModal.lead.name}</strong> (
                  {convertModal.lead.leadCode}) will create a new client record and lock this lead
                  in read-only mode.
                </div>

                {convertModal.checkingDuplicate && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '12.5px',
                      color: '#64748B',
                    }}
                  >
                    <Loader2
                      size={15}
                      color="#2563EB"
                      style={{ animation: 'spin 0.85s linear infinite' }}
                    />
                    <span>Checking existing client records to prevent duplicates...</span>
                  </div>
                )}

                {!convertModal.checkingDuplicate && convertModal.existingClient && (
                  <div className="sf-info-banner is-amber">
                    <strong>Duplicate Client Warning:</strong> A client matching{' '}
                    <strong>{convertModal.existingClient.name}</strong> (
                    {convertModal.existingClient.clientCode || convertModal.existingClient.phone})
                    already exists (likely from a prior conversion). Converting again will create a
                    duplicate client record unless you use the existing client account.
                  </div>
                )}

                <div className="sf-field">
                  <label>Conversion Notes</label>
                  <textarea
                    value={convertModal.notes}
                    onChange={(e) =>
                      setConvertModal((p) => ({ ...p, notes: e.target.value }))
                    }
                    placeholder="Converted successfully"
                    className="sf-textarea"
                  />
                </div>
              </div>

              <div className="sf-modal-foot">
                <button
                  type="button"
                  disabled={convertModal.submitting}
                  onClick={() => setConvertModal((p) => ({ ...p, open: false }))}
                  className="sf-btn-secondary"
                >
                  Cancel
                </button>
                {convertModal.existingClient && (
                  <button
                    type="button"
                    onClick={() => {
                      setConvertModal((p) => ({ ...p, open: false }));
                      navigate('/clients');
                    }}
                    className="sf-btn-secondary"
                    style={{ borderColor: '#93C5FD', color: '#1D4ED8' }}
                  >
                    Open Clients
                  </button>
                )}
                <button
                  type="submit"
                  disabled={convertModal.submitting || convertModal.checkingDuplicate}
                  className="sf-emerald-btn"
                >
                  <UserCheck size={15} />
                  <span>
                    {convertModal.submitting
                      ? 'Converting...'
                      : convertModal.existingClient
                      ? 'Convert Anyway'
                      : 'Confirm Conversion'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          4. REVERT CONVERSION MODAL (PATCH /api/leads/:id/revert-conversion)
         ========================================================= */}
      {revertModal.open && revertModal.lead && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !revertModal.submitting && setRevertModal((p) => ({ ...p, open: false }))
          }
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div
              className="sf-panel-top-bar"
              style={{ background: 'linear-gradient(90deg, #B45309 0%, #F59E0B 100%)' }}
            />
            <div className="sf-modal-head">
              <h3
                className="sf-modal-title"
                style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                <RotateCcw size={18} color="#D97706" />
                <span>Revert Lead Conversion</span>
              </h3>
              <button
                type="button"
                disabled={revertModal.submitting}
                onClick={() => setRevertModal((p) => ({ ...p, open: false }))}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleRevertSubmit} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
                <div style={{ fontSize: '13.5px', color: '#334155', lineHeight: 1.5 }}>
                  Revert <strong>{revertModal.lead.name}</strong> ({revertModal.lead.leadCode})
                  from <strong>CONVERTED</strong> back to an editable lead status. The existing
                  client record will be retained.
                </div>

                <div className="sf-field">
                  <label>Target Status *</label>
                  <select
                    value={revertModal.status}
                    onChange={(e) =>
                      setRevertModal((p) => ({ ...p, status: e.target.value }))
                    }
                    className="sf-control"
                  >
                    {REVERT_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="sf-modal-foot">
                <button
                  type="button"
                  disabled={revertModal.submitting}
                  onClick={() => setRevertModal((p) => ({ ...p, open: false }))}
                  className="sf-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={revertModal.submitting}
                  className="sf-amber-btn"
                >
                  <RotateCcw size={15} />
                  <span>{revertModal.submitting ? 'Reverting...' : 'Revert Conversion'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          5. CHANGE STATUS MODAL (PATCH /api/leads/:id/status)
         ========================================================= */}
      {statusModal.open && statusModal.lead && (
        <div
          className="sf-modal-backdrop"
          onClick={() => !statusModal.submitting && setStatusModal((p) => ({ ...p, open: false }))}
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <h3 className="sf-modal-title">Update Lead Status</h3>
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
                  Lead: <strong>{statusModal.lead.name}</strong> ({statusModal.lead.leadCode})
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
                    {MANUAL_STATUS_OPTIONS.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>

                {statusModal.status === 'LOST' && (
                  <div className="sf-field">
                    <label>Lost Reason *</label>
                    <textarea
                      required
                      value={statusModal.lostReason}
                      onChange={(e) =>
                        setStatusModal((p) => ({ ...p, lostReason: e.target.value }))
                      }
                      placeholder="Specify reason for losing this lead..."
                      className="sf-textarea"
                    />
                  </div>
                )}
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
          6. CUSTOM DATE & TIME MODAL BOX (FOLLOW-UP & FORM FIELD)
         ========================================================= */}
      {dateTimeModal.open && (
        <div
          className="sf-modal-backdrop is-top"
          onClick={() =>
            !dateTimeModal.submitting && setDateTimeModal((p) => ({ ...p, open: false }))
          }
        >
          <div className="sf-modal-card is-dt" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <div>
                <h3 className="sf-modal-title">Select Date & Time</h3>
                {dateTimeModal.lead && (
                  <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                    Customer: <strong>{dateTimeModal.lead.name}</strong>
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={dateTimeModal.submitting}
                onClick={() => setDateTimeModal((p) => ({ ...p, open: false }))}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <div className="sf-dt-cal-box">
                <div className="sf-dt-cal-nav">
                  <button
                    type="button"
                    onClick={() => handleShiftCalendarMonth(-1)}
                    className="sf-act-btn"
                    aria-label="Previous month"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="sf-dt-month-title">
                    {MONTH_NAMES[dateTimeModal.viewMonth]} {dateTimeModal.viewYear}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleShiftCalendarMonth(1)}
                    className="sf-act-btn"
                    aria-label="Next month"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>

                <div className="sf-dt-weekdays">
                  {WEEKDAY_LABELS.map((wd) => (
                    <span key={wd}>{wd}</span>
                  ))}
                </div>

                <div className="sf-dt-days-grid">
                  {Array.from({ length: firstWeekdayOfMonth }).map((_, idx) => (
                    <span key={`empty-${idx}`} />
                  ))}

                  {Array.from({ length: totalDaysInMonth }).map((_, idx) => {
                    const dayNum = idx + 1;
                    const isSelected =
                      dateTimeModal.selectedYear === dateTimeModal.viewYear &&
                      dateTimeModal.selectedMonth === dateTimeModal.viewMonth &&
                      dateTimeModal.selectedDay === dayNum;
                    const isToday =
                      todayObj.getFullYear() === dateTimeModal.viewYear &&
                      todayObj.getMonth() === dateTimeModal.viewMonth &&
                      todayObj.getDate() === dayNum;

                    return (
                      <button
                        key={dayNum}
                        type="button"
                        onClick={() =>
                          setDateTimeModal((prev) => ({
                            ...prev,
                            selectedYear: prev.viewYear,
                            selectedMonth: prev.viewMonth,
                            selectedDay: dayNum,
                          }))
                        }
                        className={`sf-dt-day-btn ${isToday ? 'is-today' : ''} ${
                          isSelected ? 'is-selected' : ''
                        }`}
                      >
                        {dayNum}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sf-dt-time-box">
                <div
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#475569',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Clock size={14} color="#2563EB" />
                  <span>Select Time</span>
                </div>

                <div className="sf-dt-time-row">
                  <select
                    value={dateTimeModal.hour12}
                    onChange={(e) =>
                      setDateTimeModal((p) => ({ ...p, hour12: Number(e.target.value) }))
                    }
                    className="sf-control"
                    aria-label="Hour"
                  >
                    {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, '0')} hr
                      </option>
                    ))}
                  </select>

                  <span style={{ fontWeight: 800, color: '#64748B' }}>:</span>

                  <select
                    value={dateTimeModal.minute}
                    onChange={(e) =>
                      setDateTimeModal((p) => ({ ...p, minute: Number(e.target.value) }))
                    }
                    className="sf-control"
                    aria-label="Minute"
                  >
                    {Array.from({ length: 12 }).map((_, i) => {
                      const m = i * 5;
                      return (
                        <option key={m} value={m}>
                          {String(m).padStart(2, '0')} min
                        </option>
                      );
                    })}
                  </select>

                  <select
                    value={dateTimeModal.period}
                    onChange={(e) =>
                      setDateTimeModal((p) => ({ ...p, period: e.target.value }))
                    }
                    className="sf-control"
                    aria-label="AM or PM"
                  >
                    <option value="AM">AM</option>
                    <option value="PM">PM</option>
                  </select>
                </div>

                <div className="sf-dt-presets">
                  {QUICK_TIME_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setDateTimeModal((p) => ({
                          ...p,
                          hour12: preset.hour12,
                          minute: preset.minute,
                          period: preset.period,
                        }))
                      }
                      className="sf-dt-preset-chip"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sf-dt-preview-banner">
                <Calendar size={15} />
                <span>
                  {formatDateTime(
                    buildIsoFromParts({
                      year: dateTimeModal.selectedYear,
                      month: dateTimeModal.selectedMonth,
                      day: dateTimeModal.selectedDay,
                      hour12: dateTimeModal.hour12,
                      minute: dateTimeModal.minute,
                      period: dateTimeModal.period,
                    })
                  )}
                </span>
              </div>
            </div>

            <div className="sf-modal-foot" style={{ justifyContent: 'space-between' }}>
              <button
                type="button"
                disabled={dateTimeModal.submitting}
                onClick={() => handleConfirmDateTime(true)}
                className="sf-btn-secondary"
                style={{ color: '#DC2626', borderColor: '#FECACA' }}
              >
                Clear
              </button>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  disabled={dateTimeModal.submitting}
                  onClick={() => setDateTimeModal((p) => ({ ...p, open: false }))}
                  className="sf-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={dateTimeModal.submitting}
                  onClick={() => handleConfirmDateTime(false)}
                  className="sf-primary-btn"
                >
                  {dateTimeModal.submitting ? 'Saving...' : 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          7. UPDATE NOTES MODAL (PATCH /api/leads/:id/notes)
         ========================================================= */}
      {notesModal.open && notesModal.lead && (
        <div
          className="sf-modal-backdrop"
          onClick={() => !notesModal.submitting && setNotesModal((p) => ({ ...p, open: false }))}
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <h3 className="sf-modal-title">Lead Notes</h3>
              <button
                type="button"
                onClick={() => setNotesModal((p) => ({ ...p, open: false }))}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => handleNotesSubmit(e, false)} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
                <div style={{ fontSize: '13.5px', color: '#475569' }}>
                  Customer: <strong>{notesModal.lead.name}</strong>
                </div>

                <div className="sf-field">
                  <label>Notes</label>
                  <textarea
                    value={notesModal.notes}
                    onChange={(e) => setNotesModal((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Customer requested a revised quotation..."
                    className="sf-textarea"
                    style={{ minHeight: '110px' }}
                  />
                </div>
              </div>
              <div className="sf-modal-foot" style={{ justifyContent: 'space-between' }}>
                <button
                  type="button"
                  disabled={notesModal.submitting}
                  onClick={() => handleNotesSubmit(null, true)}
                  className="sf-btn-secondary"
                  style={{ color: '#DC2626', borderColor: '#FECACA' }}
                >
                  Clear Notes
                </button>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setNotesModal((p) => ({ ...p, open: false }))}
                    className="sf-btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={notesModal.submitting}
                    className="sf-primary-btn"
                  >
                    {notesModal.submitting ? 'Saving...' : 'Save Notes'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          8. PERMANENT DELETE CONFIRMATION MODAL (DELETE /api/leads/:id)
         ========================================================= */}
      {deleteModal.open && deleteModal.lead && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !deleteModal.submitting &&
            setDeleteModal({ open: false, lead: null, submitting: false })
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
                <span>Delete Lead Permanently</span>
              </h3>
              <button
                type="button"
                onClick={() => setDeleteModal({ open: false, lead: null, submitting: false })}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>
            <div className="sf-modal-body">
              <p style={{ margin: 0, fontSize: '14px', color: '#334155', lineHeight: 1.55 }}>
                Are you sure you want to permanently delete{' '}
                <strong>{deleteModal.lead.name}</strong> ({deleteModal.lead.leadCode})? This
                action cannot be undone.
              </p>
            </div>
            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={deleteModal.submitting}
                onClick={() => setDeleteModal({ open: false, lead: null, submitting: false })}
                className="sf-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteModal.submitting}
                onClick={handleDeleteConfirm}
                className="sf-btn-danger"
              >
                <Trash2 size={15} />
                <span>{deleteModal.submitting ? 'Deleting...' : 'Delete Permanently'}</span>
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