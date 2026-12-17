// src/pages/CalendarManagementPage.jsx
// Exported as default ClientManagementPage (also named CalendarManagementPage) so it plugs directly into your existing router.
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Search,
  Plus,
  Filter,
  RefreshCw,
  Calendar as CalendarIcon,
  Clock,
  MapPin,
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
  Bell,
  Flag,
  ListChecks,
  LayoutGrid,
  Sparkles,
  RotateCcw,
  UserCheck,
  Building2,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const EVENT_TYPE_OPTIONS = [
  { value: 'MEETING', label: 'Meeting', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  { value: 'FOLLOW_UP', label: 'Follow-Up', bg: '#F0F9FF', color: '#0369A1', border: '#BAE6FD' },
  { value: 'SITE_VISIT', label: 'Site Visit', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
  { value: 'DEADLINE', label: 'Deadline', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
  { value: 'REMINDER', label: 'Reminder', bg: '#FEFCE8', color: '#A16207', border: '#FEF08A' },
  { value: 'TASK', label: 'Task', bg: '#F5F3FF', color: '#6D28D9', border: '#DDD6FE' },
  { value: 'OTHER', label: 'Other', bg: '#F1F5F9', color: '#475569', border: '#CBD5E1' },
];

const EVENT_STATUS_OPTIONS = [
  { value: 'SCHEDULED', label: 'Scheduled', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  { value: 'COMPLETED', label: 'Completed', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
  { value: 'CANCELLED', label: 'Cancelled', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
];

const PRIORITY_OPTIONS = [
  { value: 'LOW', label: 'Low', bg: '#F1F5F9', color: '#475569', border: '#CBD5E1' },
  { value: 'MEDIUM', label: 'Medium', bg: '#FEFCE8', color: '#A16207', border: '#FEF08A' },
  { value: 'HIGH', label: 'High', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
];

const SORT_FIELDS = [
  { value: 'startAt', label: 'Start Date & Time' },
  { value: 'createdAt', label: 'Created Date' },
  { value: 'updatedAt', label: 'Last Updated' },
  { value: 'title', label: 'Event Title' },
  { value: 'priority', label: 'Priority' },
  { value: 'status', label: 'Status' },
];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const QUICK_TIME_PRESETS = [
  { label: '09:30 AM', hour12: 9, minute: 30, period: 'AM' },
  { label: '11:00 AM', hour12: 11, minute: 0, period: 'AM' },
  { label: '02:00 PM', hour12: 2, minute: 0, period: 'PM' },
  { label: '04:30 PM', hour12: 4, minute: 30, period: 'PM' },
  { label: '06:00 PM', hour12: 6, minute: 0, period: 'PM' },
];

function createEmptyEventForm() {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const end = new Date(start.getTime() + 60 * 60 * 1000);

  return {
    title: '',
    description: '',
    eventType: 'MEETING',
    startAt: start.toISOString(),
    endAt: end.toISOString(),
    isAllDay: false,
    priority: 'MEDIUM',
    location: '',
    leadId: '',
    clientId: '',
    assignedTo: '',
    reminderAt: '',
  };
}

function getTypeMeta(type) {
  return (
    EVENT_TYPE_OPTIONS.find((t) => t.value === type) || {
      value: type || 'OTHER',
      label: type || 'Other',
      bg: '#F1F5F9',
      color: '#475569',
      border: '#CBD5E1',
    }
  );
}

function getStatusMeta(status) {
  return (
    EVENT_STATUS_OPTIONS.find((s) => s.value === status) || {
      value: status || 'SCHEDULED',
      label: status || 'Scheduled',
      bg: '#EFF6FF',
      color: '#1D4ED8',
      border: '#BFDBFE',
    }
  );
}

function getPriorityMeta(priority) {
  return (
    PRIORITY_OPTIONS.find((p) => p.value === priority) || {
      value: priority || 'MEDIUM',
      label: priority || 'Medium',
      bg: '#FEFCE8',
      color: '#A16207',
      border: '#FEF08A',
    }
  );
}

function formatDateTime(iso, isAllDay = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  if (isAllDay) {
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatTimeOnly(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatPrettyDateKey(ymd) {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function toYMD(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

export function CalendarManagementPage({
  authBasePath = '/auth',
  calendarBasePath = '/calendar',
  clientsBasePath = '/clients',
  leadsBasePath = '/leads',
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

  // Full Calendar rendered by default ('month' | 'schedule')
  const [viewMode, setViewMode] = useState('month');

  // Summary KPI State (GET /api/calendar/summary)
  const [summary, setSummary] = useState({
    totalEvents: 0,
    scheduledEvents: 0,
    completedEvents: 0,
    cancelledEvents: 0,
    overdueEvents: 0,
    upcomingEvents: 0,
  });

  // Upcoming Events State (GET /api/calendar/upcoming)
  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const [loadingUpcoming, setLoadingUpcoming] = useState(false);

  // Lookup Lists for Client / Lead Dropdowns
  const [clientOptions, setClientOptions] = useState([]);
  const [leadOptions, setLeadOptions] = useState([]);

  // Schedule List State (GET /api/calendar)
  const [events, setEvents] = useState([]);
  const [pagination, setPagination] = useState({
    page: 0,
    size: 25,
    total: 0,
    totalPages: 0,
  });
  const [loadingList, setLoadingList] = useState(false);

  // Full Month Calendar State
  const [calendarCursor, setCalendarCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDayKey, setSelectedDayKey] = useState(() => toYMD(new Date()));
  const [monthEvents, setMonthEvents] = useState([]);
  const [loadingMonth, setLoadingMonth] = useState(false);

  // Filter & Sort State
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [clientIdFilter, setClientIdFilter] = useState('');
  const [fromFilter, setFromFilter] = useState('');
  const [toFilter, setToFilter] = useState('');
  const [sortBy, setSortBy] = useState('startAt');
  const [direction, setDirection] = useState('ASC');

  // Toast Notification
  const [toast, setToast] = useState(null);

  // Create / Edit Event Modal
  const [formModal, setFormModal] = useState({
    open: false,
    mode: 'create',
    eventId: null,
    data: createEmptyEventForm(),
    submitting: false,
  });

  // Event Detail Modal (GET /api/calendar/:id)
  const [detailModal, setDetailModal] = useState({
    open: false,
    loading: false,
    event: null,
    updatingStatus: false,
  });

  // Delete Confirmation Modal (DELETE /api/calendar/:id)
  const [deleteModal, setDeleteModal] = useState({
    open: false,
    event: null,
    submitting: false,
  });

  // Custom Date & Time Picker Modal (for startAt, endAt, reminderAt)
  const [dateTimeModal, setDateTimeModal] = useState({
    open: false,
    fieldKey: 'startAt',
    label: 'Start Date & Time',
    allowClear: false,
    viewYear: new Date().getFullYear(),
    viewMonth: new Date().getMonth(),
    selectedYear: new Date().getFullYear(),
    selectedMonth: new Date().getMonth(),
    selectedDay: new Date().getDate(),
    hour12: 10,
    minute: 0,
    period: 'AM',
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

    const eventsList = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    eventsList.forEach((evt) => window.addEventListener(evt, sendHeartbeat, { passive: true }));
    return () => {
      eventsList.forEach((evt) => window.removeEventListener(evt, sendHeartbeat));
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

  // Fetch optional client/lead lookups for associating calendar events
  const fetchAssociations = useCallback(async () => {
    try {
      const [clientsRes, leadsRes] = await Promise.allSettled([
        api.get(clientsBasePath, {
          headers: getAuthHeaders(),
          params: { page: 0, size: 100, sortBy: 'name', direction: 'ASC' },
        }),
        api.get(leadsBasePath, {
          headers: getAuthHeaders(),
          params: { page: 0, size: 100, sortBy: 'name', direction: 'ASC' },
        }),
      ]);

      if (clientsRes.status === 'fulfilled' && clientsRes.value.data?.success) {
        setClientOptions(clientsRes.value.data.data || []);
      }
      if (leadsRes.status === 'fulfilled' && leadsRes.value.data?.success) {
        setLeadOptions(leadsRes.value.data.leads || leadsRes.value.data.data || []);
      }
    } catch {
      // Non-blocking optional lookups
    }
  }, [clientsBasePath, leadsBasePath, getAuthHeaders]);

  // 3. Fetch Summary KPIs -> GET /api/calendar/summary
  const fetchSummary = useCallback(async () => {
    try {
      const res = await api.get(`${calendarBasePath}/summary`, {
        headers: getAuthHeaders(),
      });
      if (res.data?.success && res.data?.data) {
        setSummary(res.data.data);
      }
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
    }
  }, [calendarBasePath, getAuthHeaders, handleUnauthorized]);

  // 4. Fetch Upcoming Events -> GET /api/calendar/upcoming?limit=6
  const fetchUpcoming = useCallback(async () => {
    setLoadingUpcoming(true);
    try {
      const res = await api.get(`${calendarBasePath}/upcoming`, {
        headers: getAuthHeaders(),
        params: { limit: 6 },
      });
      if (res.data?.success) {
        setUpcomingEvents(res.data.data || []);
      }
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
    } finally {
      setLoadingUpcoming(false);
    }
  }, [calendarBasePath, getAuthHeaders, handleUnauthorized]);

  // 5. Fetch Paginated Schedule Events -> GET /api/calendar
  const fetchEventsList = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = {
        page: pagination.page,
        size: pagination.size,
        sortBy,
        direction,
      };
      if (debouncedSearch) params.search = debouncedSearch;
      if (typeFilter) params.type = typeFilter;
      if (statusFilter) params.status = statusFilter;
      if (priorityFilter) params.priority = priorityFilter;
      if (clientIdFilter) params.clientId = clientIdFilter;
      if (fromFilter) params.from = fromFilter;
      if (toFilter) params.to = toFilter;

      const res = await api.get(calendarBasePath, {
        headers: getAuthHeaders(),
        params,
      });

      if (res.data?.success) {
        setEvents(res.data.data || []);
        if (res.data.pagination) {
          setPagination((prev) => ({ ...prev, ...res.data.pagination }));
        }
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load calendar events');
      }
    } finally {
      setLoadingList(false);
    }
  }, [
    calendarBasePath,
    getAuthHeaders,
    pagination.page,
    pagination.size,
    sortBy,
    direction,
    debouncedSearch,
    typeFilter,
    statusFilter,
    priorityFilter,
    clientIdFilter,
    fromFilter,
    toFilter,
    handleUnauthorized,
    showToast,
  ]);

  // 6. Fetch Full Month Events -> GET /api/calendar?from=...&to=...
  const fetchMonthEvents = useCallback(async () => {
    setLoadingMonth(true);
    try {
      const firstDay = new Date(calendarCursor.year, calendarCursor.month, 1);
      const lastDay = new Date(calendarCursor.year, calendarCursor.month + 1, 0);
      const params = {
        from: toYMD(firstDay),
        to: toYMD(lastDay),
        page: 0,
        size: 100,
        sortBy: 'startAt',
        direction: 'ASC',
      };
      if (debouncedSearch) params.search = debouncedSearch;
      if (typeFilter) params.type = typeFilter;
      if (statusFilter) params.status = statusFilter;
      if (priorityFilter) params.priority = priorityFilter;
      if (clientIdFilter) params.clientId = clientIdFilter;

      const res = await api.get(calendarBasePath, {
        headers: getAuthHeaders(),
        params,
      });

      if (res.data?.success) {
        setMonthEvents(res.data.data || []);
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load monthly calendar');
      }
    } finally {
      setLoadingMonth(false);
    }
  }, [
    calendarBasePath,
    getAuthHeaders,
    calendarCursor.year,
    calendarCursor.month,
    debouncedSearch,
    typeFilter,
    statusFilter,
    priorityFilter,
    clientIdFilter,
    handleUnauthorized,
    showToast,
  ]);

  useEffect(() => {
    if (!verifying) {
      fetchSummary();
      fetchUpcoming();
      fetchAssociations();
    }
  }, [verifying, fetchSummary, fetchUpcoming, fetchAssociations]);

  useEffect(() => {
    if (!verifying) {
      fetchMonthEvents();
      fetchEventsList();
    }
  }, [verifying, fetchMonthEvents, fetchEventsList]);

  const refreshAll = () => {
    fetchSummary();
    fetchUpcoming();
    fetchMonthEvents();
    fetchEventsList();
  };

  const clientMap = useMemo(() => {
    const map = {};
    clientOptions.forEach((c) => {
      map[c.id] = c;
    });
    return map;
  }, [clientOptions]);

  const leadMap = useMemo(() => {
    const map = {};
    leadOptions.forEach((l) => {
      map[l.id] = l;
    });
    return map;
  }, [leadOptions]);

  const handleSidebarSelect = (item) => {
    if (item.id === 'calendar' || item.id === 'clients') return;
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
  // CUSTOM DATE & TIME MODAL HANDLERS
  // =========================================================

  const openDateTimeModal = ({ fieldKey, label, initialIso, allowClear = false }) => {
    const parts = parseDateParts(initialIso);
    setDateTimeModal({
      open: true,
      fieldKey,
      label,
      allowClear,
      viewYear: parts.year,
      viewMonth: parts.month,
      selectedYear: parts.year,
      selectedMonth: parts.month,
      selectedDay: parts.day,
      hour12: parts.hour12,
      minute: parts.minute,
      period: parts.period,
    });
  };

  const handleShiftPickerMonth = (delta) => {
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

  const handleConfirmDateTime = (clearField = false) => {
    const isoString = clearField
      ? ''
      : buildIsoFromParts({
          year: dateTimeModal.selectedYear,
          month: dateTimeModal.selectedMonth,
          day: dateTimeModal.selectedDay,
          hour12: dateTimeModal.hour12,
          minute: dateTimeModal.minute,
          period: dateTimeModal.period,
        });

    setFormModal((prev) => {
      const nextData = { ...prev.data, [dateTimeModal.fieldKey]: isoString };
      if (
        dateTimeModal.fieldKey === 'startAt' &&
        isoString &&
        nextData.endAt &&
        new Date(nextData.endAt) <= new Date(isoString)
      ) {
        nextData.endAt = new Date(new Date(isoString).getTime() + 60 * 60 * 1000).toISOString();
      }
      return { ...prev, data: nextData };
    });

    setDateTimeModal((prev) => ({ ...prev, open: false }));
  };

  // =========================================================
  // CRUD & STATUS HANDLERS
  // =========================================================

  const openCreateModal = (presetDateStr = null) => {
    const baseForm = createEmptyEventForm();
    if (presetDateStr) {
      const [y, m, d] = presetDateStr.split('-').map(Number);
      if (y && m && d) {
        const s = new Date(y, m - 1, d, 10, 0, 0, 0);
        const e = new Date(y, m - 1, d, 11, 0, 0, 0);
        baseForm.startAt = s.toISOString();
        baseForm.endAt = e.toISOString();
      }
    }
    if (clientIdFilter) {
      baseForm.clientId = clientIdFilter;
    }

    setFormModal({
      open: true,
      mode: 'create',
      eventId: null,
      data: baseForm,
      submitting: false,
    });
  };

  const openEditModal = async (evt) => {
    setFormModal({
      open: true,
      mode: 'edit',
      eventId: evt.id,
      data: {
        title: evt.title || '',
        description: evt.description || '',
        eventType: evt.eventType || 'MEETING',
        startAt: evt.startAt || '',
        endAt: evt.endAt || '',
        isAllDay: Boolean(evt.isAllDay),
        priority: evt.priority || 'MEDIUM',
        location: evt.location || '',
        leadId: evt.leadId || '',
        clientId: evt.clientId || '',
        assignedTo:
          evt.assignedTo !== null && evt.assignedTo !== undefined ? String(evt.assignedTo) : '',
        reminderAt: evt.reminderAt || '',
      },
      submitting: false,
    });

    try {
      const res = await api.get(`${calendarBasePath}/${evt.id}`, {
        headers: getAuthHeaders(),
      });
      const full = res.data?.data;
      if (full && full.id) {
        setFormModal((prev) => ({
          ...prev,
          data: {
            title: full.title || '',
            description: full.description || '',
            eventType: full.eventType || 'MEETING',
            startAt: full.startAt || '',
            endAt: full.endAt || '',
            isAllDay: Boolean(full.isAllDay),
            priority: full.priority || 'MEDIUM',
            location: full.location || '',
            leadId: full.leadId || '',
            clientId: full.clientId || '',
            assignedTo:
              full.assignedTo !== null && full.assignedTo !== undefined
                ? String(full.assignedTo)
                : '',
            reminderAt: full.reminderAt || '',
          },
        }));
      }
    } catch {
      // Keep pre-populated row values if single fetch fails
    }
  };

  // POST /api/calendar or PUT /api/calendar/:id
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const { mode, eventId, data } = formModal;

    if (!data.title.trim()) {
      showToast('error', 'Event title is required.');
      return;
    }
    if (!data.startAt) {
      showToast('error', 'Start date and time are required.');
      return;
    }
    if (data.endAt && new Date(data.endAt) < new Date(data.startAt)) {
      showToast('error', 'End time cannot be earlier than start time.');
      return;
    }

    setFormModal((prev) => ({ ...prev, submitting: true }));

    const payload = {
      title: data.title.trim(),
      description: data.description.trim() || null,
      eventType: data.eventType || 'MEETING',
      startAt: data.startAt,
      endAt: data.endAt || null,
      isAllDay: Boolean(data.isAllDay),
      priority: data.priority || 'MEDIUM',
      location: data.location.trim() || null,
      leadId: data.leadId || null,
      clientId: data.clientId || null,
      assignedTo: data.assignedTo !== '' ? Number(data.assignedTo) : null,
      reminderAt: data.reminderAt || null,
    };

    try {
      if (mode === 'create') {
        const res = await api.post(calendarBasePath, payload, {
          headers: getAuthHeaders(),
        });
        showToast('success', res.data?.message || 'Calendar event created successfully');
      } else {
        const res = await api.put(`${calendarBasePath}/${eventId}`, payload, {
          headers: getAuthHeaders(),
        });
        showToast('success', res.data?.message || 'Calendar event updated successfully');
      }

      setFormModal((prev) => ({ ...prev, open: false, submitting: false }));
      refreshAll();
    } catch (err) {
      setFormModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to save calendar event');
    }
  };

  // GET /api/calendar/:id
  const openDetailModal = async (evt) => {
    setDetailModal({ open: true, loading: true, event: evt, updatingStatus: false });
    try {
      const res = await api.get(`${calendarBasePath}/${evt.id}`, {
        headers: getAuthHeaders(),
      });
      setDetailModal({
        open: true,
        loading: false,
        event: res.data?.data || evt,
        updatingStatus: false,
      });
    } catch (err) {
      setDetailModal({ open: true, loading: false, event: evt, updatingStatus: false });
      showToast('error', err?.response?.data?.message || 'Could not refresh event details');
    }
  };

  // PATCH /api/calendar/:id/status
  const handleStatusChange = async (evt, newStatus, closeDetailAfter = false) => {
    if (!evt || evt.status === newStatus) return;

    if (closeDetailAfter) {
      setDetailModal((prev) => ({ ...prev, updatingStatus: true }));
    }

    try {
      const res = await api.patch(
        `${calendarBasePath}/${evt.id}/status`,
        { status: newStatus },
        { headers: getAuthHeaders() }
      );
      showToast('success', res.data?.message || `Event marked as ${newStatus}`);

      if (closeDetailAfter) {
        setDetailModal((prev) => ({
          ...prev,
          updatingStatus: false,
          event: res.data?.data
            ? { ...prev.event, ...res.data.data }
            : { ...prev.event, status: newStatus },
        }));
      }
      refreshAll();
    } catch (err) {
      if (closeDetailAfter) {
        setDetailModal((prev) => ({ ...prev, updatingStatus: false }));
      }
      showToast('error', err?.response?.data?.message || 'Failed to update event status');
    }
  };

  // DELETE /api/calendar/:id
  const handleDeleteConfirm = async () => {
    const { event } = deleteModal;
    if (!event) return;

    setDeleteModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await api.delete(`${calendarBasePath}/${event.id}`, {
        headers: getAuthHeaders(),
      });
      showToast('success', res.data?.message || 'Calendar event deleted successfully');
      setDeleteModal({ open: false, event: null, submitting: false });
      if (detailModal.open && detailModal.event?.id === event.id) {
        setDetailModal({ open: false, loading: false, event: null, updatingStatus: false });
      }
      refreshAll();
    } catch (err) {
      setDeleteModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to delete event');
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setTypeFilter('');
    setStatusFilter('');
    setPriorityFilter('');
    setClientIdFilter('');
    setFromFilter('');
    setToFilter('');
    setSortBy('startAt');
    setDirection('ASC');
    setPagination((prev) => ({ ...prev, page: 0 }));
  };

  // Month View Grid Computations (supports multi-day overlap: startAt <= dayEnd && (endAt || startAt) >= dayStart)
  const firstWeekdayOfMonth = new Date(calendarCursor.year, calendarCursor.month, 1).getDay();
  const totalDaysInMonth = new Date(calendarCursor.year, calendarCursor.month + 1, 0).getDate();
  const todayYMD = toYMD(new Date());

  const eventsByDayMap = useMemo(() => {
    const grouped = {};
    for (let dayNum = 1; dayNum <= totalDaysInMonth; dayNum += 1) {
      const dayStart = new Date(calendarCursor.year, calendarCursor.month, dayNum, 0, 0, 0, 0);
      const dayEnd = new Date(calendarCursor.year, calendarCursor.month, dayNum, 23, 59, 59, 999);
      const key = toYMD(dayStart);

      const matching = monthEvents.filter((ev) => {
        if (!ev.startAt) return false;
        const s = new Date(ev.startAt);
        const e = ev.endAt ? new Date(ev.endAt) : s;
        return s <= dayEnd && e >= dayStart;
      });

      if (matching.length > 0) {
        grouped[key] = matching;
      }
    }
    return grouped;
  }, [monthEvents, calendarCursor.year, calendarCursor.month, totalDaysInMonth]);

  const selectedDayEvents = eventsByDayMap[selectedDayKey] || [];

  // Date-Time Picker Grid Computations
  const pickerFirstWeekday = new Date(
    dateTimeModal.viewYear,
    dateTimeModal.viewMonth,
    1
  ).getDay();
  const pickerTotalDays = new Date(
    dateTimeModal.viewYear,
    dateTimeModal.viewMonth + 1,
    0
  ).getDate();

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
          Loading Calendar & Client Schedule...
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

        .sf-emerald-btn {
          height: 38px;
          padding: 0 14px;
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
        }

        .sf-emerald-btn:disabled {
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

        /* CONTENT AREA — block layout with explicit vertical spacing so sections never overlap */
        .sf-content-area {
          display: flex;
          flex-direction: column;
          width: 100%;
          min-width: 0;
          flex: 1 0 auto;
          padding: clamp(16px, 2.4vw, 26px) clamp(16px, 3vw, 32px);
          gap: 20px;
        }

        /* 6 SUMMARY KPI CARDS (GET /api/calendar/summary) */
        .sf-kpi-grid {
          display: grid;
          grid-template-columns: repeat(6, minmax(0, 1fr));
          gap: 12px;
          width: 100%;
          flex-shrink: 0;
        }

        .sf-kpi-card {
          background: #FFFFFF;
          border-radius: 16px;
          padding: 15px 16px;
          border: 1px solid #E2E8F0;
          box-shadow: 0 6px 20px -10px rgba(15, 23, 42, 0.06);
          display: flex;
          flex-direction: column;
          gap: 7px;
          cursor: pointer;
          min-width: 0;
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
          gap: 6px;
          font-size: 12px;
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
          font-size: 11px;
          color: #64748B;
        }

        /* UPCOMING EVENTS STRIP (GET /api/calendar/upcoming) */
        .sf-upcoming-strip {
          position: relative;
          width: 100%;
          min-width: 0;
          flex-shrink: 0;
          background: #FFFFFF;
          border-radius: 18px;
          border: 1px solid #E2E8F0;
          padding: 16px 20px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          box-shadow: 0 10px 26px -14px rgba(15, 23, 42, 0.07);
          overflow: hidden;
        }

        .sf-upcoming-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 8px;
          width: 100%;
        }

        .sf-upcoming-cards {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
          width: 100%;
        }

        .sf-up-card {
          min-width: 0;
          width: 100%;
          padding: 12px 14px;
          border-radius: 13px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
          display: flex;
          flex-direction: column;
          gap: 7px;
          cursor: pointer;
          transition: all 0.16s ease;
        }

        .sf-up-card:hover {
          background: #FFFFFF;
          border-color: #93C5FD;
          transform: translateY(-1px);
          box-shadow: 0 8px 18px -8px rgba(37, 99, 235, 0.18);
        }

        .sf-up-meta-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 6px;
          font-size: 12px;
          color: #64748B;
          min-width: 0;
        }

        /* MAIN WORKSPACE PANEL */
        .sf-panel {
          position: relative;
          width: 100%;
          min-width: 0;
          flex-shrink: 0;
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

        /* TOOLBAR */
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
          grid-template-columns: 1.8fr 1fr 1fr 0.95fr 1.1fr 0.95fr 0.95fr 1fr 0.75fr auto;
          gap: 8px;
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
          height: 38px;
          padding: 0 11px;
          border-radius: 10px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
          font-size: 12.5px;
          font-weight: 500;
          color: #0F172A;
          transition: all 0.18s ease;
        }

        .sf-control.has-icon {
          padding-left: 33px;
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

        /* FULL MONTH CALENDAR VIEW */
        .sf-month-layout {
          display: grid;
          grid-template-columns: 1fr 350px;
          gap: 0;
          width: 100%;
          min-width: 0;
        }

        .sf-month-main {
          padding: 18px 22px;
          border-right: 1px solid #E2E8F0;
          display: flex;
          flex-direction: column;
          gap: 14px;
          min-width: 0;
        }

        .sf-month-nav {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
        }

        .sf-month-grid-head {
          display: grid;
          grid-template-columns: repeat(7, minmax(0, 1fr));
          text-align: center;
          font-size: 11.5px;
          font-weight: 800;
          color: #64748B;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }

        .sf-month-grid {
          display: grid;
          grid-template-columns: repeat(7, minmax(0, 1fr));
          gap: 6px;
          width: 100%;
        }

        .sf-day-cell {
          min-height: 96px;
          min-width: 0;
          padding: 8px;
          border-radius: 12px;
          border: 1px solid #E2E8F0;
          background: #FFFFFF;
          display: flex;
          flex-direction: column;
          gap: 4px;
          cursor: pointer;
          transition: all 0.15s ease;
          text-align: left;
          overflow: hidden;
        }

        .sf-day-cell:hover {
          border-color: #93C5FD;
          background: #F8FAFC;
        }

        .sf-day-cell.is-today {
          border-color: #3B82F6;
          background: #EFF6FF;
        }

        .sf-day-cell.is-selected {
          border-color: #1D4ED8;
          box-shadow: 0 0 0 2px rgba(29, 78, 216, 0.22);
        }

        .sf-day-cell.is-empty {
          background: #F8FAFC;
          border-color: #F1F5F9;
          cursor: default;
        }

        .sf-event-chip {
          width: 100%;
          padding: 2px 6px;
          border-radius: 6px;
          font-size: 10.5px;
          font-weight: 700;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .sf-day-dots {
          display: none;
        }

        .sf-day-inspector {
          padding: 18px 20px;
          background: #F8FAFC;
          display: flex;
          flex-direction: column;
          gap: 12px;
          min-width: 0;
        }

        /* TABLE (SCHEDULE LIST VIEW) */
        .sf-table-wrap {
          width: 100%;
          overflow-x: auto;
        }

        .sf-table {
          width: 100%;
          border-collapse: collapse;
          text-align: left;
          min-width: 1020px;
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

        .sf-act-btn.is-complete:hover:not(:disabled) {
          background: #ECFDF5;
          border-color: #6EE7B7;
          color: #047857;
        }

        .sf-act-btn.is-danger:hover:not(:disabled) {
          background: #FEF2F2;
          border-color: #FECACA;
          color: #DC2626;
        }

        .sf-act-btn:disabled {
          opacity: 0.4;
          cursor: not-allowed;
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
          max-width: 450px;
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
          display: inline-flex;
          align-items: center;
          gap: 6px;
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

        @media (max-width: 1380px) {
          .sf-kpi-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
          .sf-filters-grid {
            grid-template-columns: repeat(4, minmax(0, 1fr));
          }
        }

        @media (max-width: 1060px) {
          .sf-month-layout {
            grid-template-columns: 1fr;
          }
          .sf-month-main {
            border-right: none;
            border-bottom: 1px solid #E2E8F0;
          }
          .sf-upcoming-cards {
            grid-template-columns: repeat(2, minmax(0, 1fr));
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

          /* Hide desktop topbar Refresh & New Event buttons on mobile */
          .sf-topbar-right {
            display: none !important;
          }

          .sf-page-sub {
            font-size: 12px;
          }

          .sf-content-area {
            padding: 14px 14px 104px 14px;
            gap: 16px;
          }

          /* Ensure Upcoming Scheduled Events stacks cleanly with zero overlap */
          .sf-upcoming-strip {
            padding: 14px;
            gap: 10px;
          }

          .sf-upcoming-cards {
            grid-template-columns: 1fr;
            gap: 10px;
          }

          .sf-up-card {
            padding: 11px 12px;
          }

          /* Compact responsive full calendar grid on mobile */
          .sf-toolbar {
            padding: 14px;
          }

          .sf-month-main {
            padding: 14px 12px;
            gap: 10px;
          }

          .sf-month-grid {
            gap: 4px;
          }

          .sf-day-cell {
            min-height: 54px;
            padding: 6px 4px;
            border-radius: 10px;
            align-items: center;
            justify-content: space-between;
          }

          /* Hide text event chips inside tiny mobile day boxes, show colored dot indicators instead */
          .sf-event-chip,
          .sf-day-more-label {
            display: none !important;
          }

          .sf-day-dots {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 3px;
            flex-wrap: wrap;
            min-height: 8px;
          }

          .sf-day-inspector {
            padding: 14px;
          }

          /* Attractive bottom-right floating New Event button on mobile */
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

          .sf-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 10px;
          }

          .sf-filters-grid,
          .sf-form-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>

      {/* SIDEBAR */}
      <Sidebar
        items={DEFAULT_SIDEBAR_ITEMS}
        activeId="calendar"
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
              <h1 className="sf-page-title">Calendar & Client Schedule</h1>
              <p className="sf-page-sub">
                Schedule client meetings, site visits, follow-ups, deadlines, and project tasks.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button type="button" onClick={refreshAll} className="sf-icon-btn" title="Refresh">
              <RefreshCw size={16} />
              <span>Refresh</span>
            </button>
            <button type="button" onClick={() => openCreateModal()} className="sf-primary-btn">
              <Plus size={17} strokeWidth={2.5} />
              <span>New Event</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* 6 SUMMARY KPI CARDS (GET /api/calendar/summary) */}
          <section className="sf-kpi-grid">
            <div
              className="sf-kpi-card"
              onClick={() => {
                setStatusFilter('');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Show all events"
            >
              <div className="sf-kpi-head">
                <span>Total Events</span>
                <CalendarIcon size={15} color="#2563EB" />
              </div>
              <div className="sf-kpi-val">{summary.totalEvents ?? 0}</div>
              <div className="sf-kpi-sub">All calendar records</div>
            </div>

            <div
              className="sf-kpi-card"
              onClick={() => {
                setStatusFilter('SCHEDULED');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Filter Scheduled events"
            >
              <div className="sf-kpi-head">
                <span>Scheduled</span>
                <Clock size={15} color="#1D4ED8" />
              </div>
              <div className="sf-kpi-val">{summary.scheduledEvents ?? 0}</div>
              <div className="sf-kpi-sub">Active planned items</div>
            </div>

            <div
              className="sf-kpi-card"
              onClick={() => {
                setStatusFilter('COMPLETED');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Filter Completed events"
            >
              <div className="sf-kpi-head">
                <span>Completed</span>
                <CheckCircle2 size={15} color="#059669" />
              </div>
              <div className="sf-kpi-val">{summary.completedEvents ?? 0}</div>
              <div className="sf-kpi-sub">Finished commitments</div>
            </div>

            <div
              className="sf-kpi-card"
              onClick={() => {
                setStatusFilter('CANCELLED');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Filter Cancelled events"
            >
              <div className="sf-kpi-head">
                <span>Cancelled</span>
                <XCircle size={15} color="#64748B" />
              </div>
              <div className="sf-kpi-val">{summary.cancelledEvents ?? 0}</div>
              <div className="sf-kpi-sub">Called-off events</div>
            </div>

            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Overdue</span>
                <AlertTriangle size={15} color="#DC2626" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#DC2626' }}>
                {summary.overdueEvents ?? 0}
              </div>
              <div className="sf-kpi-sub">Past due & still open</div>
            </div>

            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Upcoming This Week</span>
                <Sparkles size={15} color="#D97706" />
              </div>
              <div className="sf-kpi-val">{summary.upcomingEvents ?? 0}</div>
              <div className="sf-kpi-sub">Next 7 days agenda</div>
            </div>
          </section>

          {/* FULL INTERACTIVE CALENDAR & SCHEDULE WORKSPACE PANEL */}
          <section className="sf-panel">
            <div className="sf-panel-top-bar" />

            {/* TOOLBAR */}
            <div className="sf-toolbar">
              <div className="sf-toolbar-row">
                <div className="sf-tabs">
                  <button
                    type="button"
                    className={`sf-tab-btn ${viewMode === 'month' ? 'is-active' : ''}`}
                    onClick={() => setViewMode('month')}
                  >
                    <LayoutGrid size={15} />
                    <span>Month Calendar</span>
                  </button>
                  <button
                    type="button"
                    className={`sf-tab-btn ${viewMode === 'schedule' ? 'is-active' : ''}`}
                    onClick={() => setViewMode('schedule')}
                  >
                    <ListChecks size={15} />
                    <span>Schedule List</span>
                  </button>
                </div>

                <button type="button" onClick={resetFilters} className="sf-icon-btn">
                  <Filter size={14} />
                  <span>Reset Filters</span>
                </button>
              </div>

              <div className="sf-filters-grid">
                <div className="sf-input-wrap">
                  <Search size={14} className="sf-input-icon" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search title, description, location..."
                    className="sf-control has-icon"
                  />
                </div>

                <select
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 0 }));
                  }}
                  className="sf-control"
                >
                  <option value="">All Event Types</option>
                  {EVENT_TYPE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 0 }));
                  }}
                  className="sf-control"
                >
                  <option value="">All Statuses</option>
                  {EVENT_STATUS_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>

                <select
                  value={priorityFilter}
                  onChange={(e) => {
                    setPriorityFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 0 }));
                  }}
                  className="sf-control"
                >
                  <option value="">All Priorities</option>
                  {PRIORITY_OPTIONS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>

                <select
                  value={clientIdFilter}
                  onChange={(e) => {
                    setClientIdFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 0 }));
                  }}
                  className="sf-control"
                >
                  <option value="">All Clients</option>
                  {clientOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.clientCode ? `(${c.clientCode})` : ''}
                    </option>
                  ))}
                </select>

                <input
                  type="date"
                  value={fromFilter}
                  onChange={(e) => {
                    setFromFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 0 }));
                  }}
                  className="sf-control"
                  title="From date"
                />

                <input
                  type="date"
                  value={toFilter}
                  onChange={(e) => {
                    setToFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 0 }));
                  }}
                  className="sf-control"
                  title="To date"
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
                  <option value="ASC">ASC</option>
                  <option value="DESC">DESC</option>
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
                  <option value={10}>10 / pg</option>
                  <option value={25}>25 / pg</option>
                  <option value={50}>50 / pg</option>
                  <option value={100}>100 / pg</option>
                </select>
              </div>
            </div>

            {/* VIEW 1: FULL MONTH CALENDAR GRID + SELECTED DATE AGENDA */}
            {viewMode === 'month' ? (
              <div className="sf-month-layout">
                <div className="sf-month-main">
                  <div className="sf-month-nav">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() =>
                          setCalendarCursor((prev) => {
                            const m = prev.month - 1;
                            return m < 0
                              ? { year: prev.year - 1, month: 11 }
                              : { year: prev.year, month: m };
                          })
                        }
                        className="sf-act-btn"
                        aria-label="Previous month"
                      >
                        <ChevronLeft size={16} />
                      </button>
                      <span style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                        {MONTH_NAMES[calendarCursor.month]} {calendarCursor.year}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCalendarCursor((prev) => {
                            const m = prev.month + 1;
                            return m > 11
                              ? { year: prev.year + 1, month: 0 }
                              : { year: prev.year, month: m };
                          })
                        }
                        className="sf-act-btn"
                        aria-label="Next month"
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {loadingMonth && (
                        <Loader2
                          size={16}
                          color="#2563EB"
                          style={{ animation: 'spin 0.85s linear infinite' }}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const now = new Date();
                          setCalendarCursor({ year: now.getFullYear(), month: now.getMonth() });
                          setSelectedDayKey(toYMD(now));
                        }}
                        className="sf-icon-btn"
                        style={{ height: '32px', fontSize: '12px' }}
                      >
                        Today
                      </button>
                    </div>
                  </div>

                  <div className="sf-month-grid-head">
                    {WEEKDAY_LABELS.map((wd) => (
                      <span key={wd}>{wd}</span>
                    ))}
                  </div>

                  <div className="sf-month-grid">
                    {Array.from({ length: firstWeekdayOfMonth }).map((_, i) => (
                      <div key={`empty-${i}`} className="sf-day-cell is-empty" />
                    ))}

                    {Array.from({ length: totalDaysInMonth }).map((_, idx) => {
                      const dayNum = idx + 1;
                      const dateKey = `${calendarCursor.year}-${String(
                        calendarCursor.month + 1
                      ).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                      const dayEvents = eventsByDayMap[dateKey] || [];
                      const isToday = dateKey === todayYMD;
                      const isSelected = dateKey === selectedDayKey;

                      return (
                        <button
                          key={dateKey}
                          type="button"
                          onClick={() => setSelectedDayKey(dateKey)}
                          className={`sf-day-cell ${isToday ? 'is-today' : ''} ${
                            isSelected ? 'is-selected' : ''
                          }`}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              width: '100%',
                            }}
                          >
                            <span
                              style={{
                                fontSize: '12.5px',
                                fontWeight: 800,
                                color: isToday ? '#1D4ED8' : '#0F172A',
                              }}
                            >
                              {dayNum}
                            </span>
                            {dayEvents.length > 0 && (
                              <span
                                style={{
                                  fontSize: '10px',
                                  fontWeight: 800,
                                  color: '#1D4ED8',
                                  background: '#DBEAFE',
                                  padding: '1px 5px',
                                  borderRadius: '999px',
                                }}
                              >
                                {dayEvents.length}
                              </span>
                            )}
                          </div>

                          {/* Desktop event title pills */}
                          {dayEvents.slice(0, 2).map((ev) => {
                            const tp = getTypeMeta(ev.eventType);
                            return (
                              <div
                                key={ev.id}
                                className="sf-event-chip"
                                style={{ backgroundColor: tp.bg, color: tp.color }}
                                title={ev.title}
                              >
                                {ev.isAllDay ? '' : `${formatTimeOnly(ev.startAt)} `}
                                {ev.title}
                              </div>
                            );
                          })}
                          {dayEvents.length > 2 && (
                            <div
                              className="sf-day-more-label"
                              style={{ fontSize: '10.5px', fontWeight: 700, color: '#64748B' }}
                            >
                              +{dayEvents.length - 2} more
                            </div>
                          )}

                          {/* Mobile color dots for clean compact calendar cells */}
                          <div className="sf-day-dots">
                            {dayEvents.slice(0, 4).map((ev) => {
                              const tp = getTypeMeta(ev.eventType);
                              return (
                                <span
                                  key={ev.id}
                                  style={{
                                    width: '6px',
                                    height: '6px',
                                    borderRadius: '999px',
                                    backgroundColor: tp.color,
                                  }}
                                />
                              );
                            })}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* SELECTED DATE AGENDA PANEL */}
                <aside className="sf-day-inspector">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B' }}>
                        SCHEDULED ON SELECTED DATE
                      </div>
                      <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                        {formatPrettyDateKey(selectedDayKey)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openCreateModal(selectedDayKey)}
                      className="sf-primary-btn"
                      style={{ height: '34px', padding: '0 12px', fontSize: '12px' }}
                    >
                      <Plus size={14} />
                      <span>Add Event</span>
                    </button>
                  </div>

                  {selectedDayEvents.length === 0 ? (
                    <div
                      style={{
                        padding: '26px 14px',
                        borderRadius: '14px',
                        border: '1px dashed #CBD5E1',
                        background: '#FFFFFF',
                        textAlign: 'center',
                        fontSize: '13px',
                        color: '#64748B',
                      }}
                    >
                      No events scheduled for this date. Tap <strong>Add Event</strong> to create
                      one.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {selectedDayEvents.map((ev) => {
                        const tp = getTypeMeta(ev.eventType);
                        const st = getStatusMeta(ev.status);
                        const linkedClient = ev.clientId ? clientMap[ev.clientId] : null;
                        return (
                          <div
                            key={ev.id}
                            onClick={() => openDetailModal(ev)}
                            style={{
                              padding: '12px 14px',
                              borderRadius: '13px',
                              background: '#FFFFFF',
                              border: '1px solid #E2E8F0',
                              cursor: 'pointer',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '6px',
                              boxShadow: '0 4px 12px -6px rgba(15, 23, 42, 0.08)',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: '6px',
                              }}
                            >
                              <span
                                className="sf-badge-pill"
                                style={{
                                  backgroundColor: tp.bg,
                                  color: tp.color,
                                  borderColor: tp.border,
                                  fontSize: '10.5px',
                                  padding: '2px 8px',
                                }}
                              >
                                {tp.label}
                              </span>
                              <span
                                className="sf-badge-pill"
                                style={{
                                  backgroundColor: st.bg,
                                  color: st.color,
                                  borderColor: st.border,
                                  fontSize: '10.5px',
                                  padding: '2px 8px',
                                }}
                              >
                                {st.label}
                              </span>
                            </div>

                            <div style={{ fontWeight: 700, fontSize: '14px', color: '#0F172A' }}>
                              {ev.title}
                            </div>

                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: '6px',
                                fontSize: '12px',
                                color: '#64748B',
                              }}
                            >
                              <span
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                              >
                                <Clock size={12} color="#2563EB" />
                                {ev.isAllDay
                                  ? 'All-Day Event'
                                  : `${formatTimeOnly(ev.startAt)}${
                                      ev.endAt ? ` – ${formatTimeOnly(ev.endAt)}` : ''
                                    }`}
                              </span>

                              {linkedClient && (
                                <span style={{ fontWeight: 600, color: '#1D4ED8' }}>
                                  {linkedClient.name}
                                </span>
                              )}
                            </div>

                            {ev.location && (
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  fontSize: '11.5px',
                                  color: '#64748B',
                                }}
                              >
                                <MapPin size={12} />
                                <span>{ev.location}</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </aside>
              </div>
            ) : (
              /* VIEW 2: SCHEDULE TABLE (GET /api/calendar) */
              <>
                <div className="sf-table-wrap">
                  <table className="sf-table">
                    <thead>
                      <tr>
                        <th>Event & Description</th>
                        <th>Type</th>
                        <th>Start & End</th>
                        <th>Client / Lead</th>
                        <th>Location</th>
                        <th>Priority</th>
                        <th>Status</th>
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
                              Fetching calendar events...
                            </div>
                          </td>
                        </tr>
                      ) : events.length === 0 ? (
                        <tr>
                          <td colSpan={8} style={{ textAlign: 'center', padding: '48px 16px' }}>
                            <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '15px' }}>
                              No calendar events found
                            </div>
                            <div style={{ color: '#64748B', fontSize: '13px', marginTop: '4px' }}>
                              Adjust your filters or click New Event to schedule an appointment.
                            </div>
                          </td>
                        </tr>
                      ) : (
                        events.map((evt) => {
                          const tp = getTypeMeta(evt.eventType);
                          const st = getStatusMeta(evt.status);
                          const pr = getPriorityMeta(evt.priority);
                          const linkedClient = evt.clientId ? clientMap[evt.clientId] : null;
                          const linkedLead = evt.leadId ? leadMap[evt.leadId] : null;

                          return (
                            <tr key={evt.id}>
                              <td>
                                <div style={{ fontWeight: 700, color: '#0F172A' }}>{evt.title}</div>
                                {evt.description && (
                                  <div
                                    style={{
                                      fontSize: '12px',
                                      color: '#64748B',
                                      maxWidth: '230px',
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      marginTop: '2px',
                                    }}
                                    title={evt.description}
                                  >
                                    {evt.description}
                                  </div>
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
                                  {tp.label}
                                </span>
                              </td>

                              <td>
                                <div style={{ fontWeight: 600, fontSize: '13px', color: '#0F172A' }}>
                                  {formatDateTime(evt.startAt, evt.isAllDay)}
                                </div>
                                {evt.endAt && !evt.isAllDay && (
                                  <div
                                    style={{
                                      fontSize: '11.5px',
                                      color: '#64748B',
                                      marginTop: '2px',
                                    }}
                                  >
                                    Ends: {formatDateTime(evt.endAt, false)}
                                  </div>
                                )}
                                {evt.isAllDay && (
                                  <div
                                    style={{ fontSize: '11px', color: '#1D4ED8', fontWeight: 700 }}
                                  >
                                    All-Day Event
                                  </div>
                                )}
                              </td>

                              <td>
                                {linkedClient ? (
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                      fontWeight: 600,
                                      color: '#1D4ED8',
                                      fontSize: '12.5px',
                                    }}
                                  >
                                    <UserCheck size={13} />
                                    <span>{linkedClient.name}</span>
                                  </div>
                                ) : linkedLead ? (
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                      fontWeight: 600,
                                      color: '#6D28D9',
                                      fontSize: '12.5px',
                                    }}
                                  >
                                    <Building2 size={13} />
                                    <span>{linkedLead.name}</span>
                                  </div>
                                ) : (
                                  <span style={{ color: '#94A3B8', fontSize: '12.5px' }}>—</span>
                                )}
                              </td>

                              <td>
                                {evt.location ? (
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                      fontSize: '12.5px',
                                      color: '#334155',
                                    }}
                                  >
                                    <MapPin size={13} color="#64748B" />
                                    <span>{evt.location}</span>
                                  </div>
                                ) : (
                                  <span style={{ color: '#94A3B8' }}>—</span>
                                )}
                              </td>

                              <td>
                                <span
                                  className="sf-badge-pill"
                                  style={{
                                    backgroundColor: pr.bg,
                                    color: pr.color,
                                    borderColor: pr.border,
                                  }}
                                >
                                  <Flag size={11} />
                                  <span>{pr.label}</span>
                                </span>
                              </td>

                              <td>
                                <span
                                  className="sf-badge-pill"
                                  style={{
                                    backgroundColor: st.bg,
                                    color: st.color,
                                    borderColor: st.border,
                                  }}
                                >
                                  {st.label}
                                </span>
                              </td>

                              <td>
                                <div className="sf-row-actions" style={{ justifyContent: 'flex-end' }}>
                                  <button
                                    type="button"
                                    onClick={() => openDetailModal(evt)}
                                    className="sf-act-btn"
                                    title="View Event Details"
                                  >
                                    <Eye size={15} />
                                  </button>

                                  {evt.status !== 'COMPLETED' && (
                                    <button
                                      type="button"
                                      onClick={() => handleStatusChange(evt, 'COMPLETED')}
                                      className="sf-act-btn is-complete"
                                      title="Mark Completed"
                                    >
                                      <CheckCircle2 size={15} />
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => openEditModal(evt)}
                                    className="sf-act-btn"
                                    title="Edit Event"
                                  >
                                    <Edit3 size={15} />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteModal({ open: true, event: evt, submitting: false })
                                    }
                                    className="sf-act-btn is-danger"
                                    title="Delete Event"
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
                    <strong>{Math.max(pagination.totalPages ?? 1, 1)}</strong> (
                    {pagination.total ?? 0} total events)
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
              </>
            )}
          </section>

          {/* UPCOMING SCHEDULED EVENTS SECTION (GET /api/calendar/upcoming) — placed cleanly below calendar with zero overlap */}
          <section className="sf-upcoming-strip">
            <div className="sf-upcoming-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Bell size={16} color="#2563EB" />
                <span style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A' }}>
                  Upcoming Scheduled Events
                </span>
              </div>
              <span style={{ fontSize: '12px', color: '#64748B', fontWeight: 600 }}>
                Next {upcomingEvents.length} items
              </span>
            </div>

            {loadingUpcoming ? (
              <div style={{ fontSize: '13px', color: '#64748B', padding: '6px 0' }}>
                Loading upcoming schedule...
              </div>
            ) : upcomingEvents.length === 0 ? (
              <div style={{ fontSize: '13px', color: '#64748B', padding: '4px 0' }}>
                No upcoming scheduled events found.
              </div>
            ) : (
              <div className="sf-upcoming-cards">
                {upcomingEvents.map((up) => {
                  const tp = getTypeMeta(up.eventType);
                  const pr = getPriorityMeta(up.priority);
                  const linkedClient = up.clientId ? clientMap[up.clientId] : null;
                  return (
                    <div
                      key={up.id}
                      className="sf-up-card"
                      onClick={() => openDetailModal(up)}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '6px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <span
                          className="sf-badge-pill"
                          style={{
                            backgroundColor: tp.bg,
                            color: tp.color,
                            borderColor: tp.border,
                            fontSize: '10.5px',
                            padding: '2px 8px',
                          }}
                        >
                          {tp.label}
                        </span>
                        <span
                          className="sf-badge-pill"
                          style={{
                            backgroundColor: pr.bg,
                            color: pr.color,
                            borderColor: pr.border,
                            fontSize: '10.5px',
                            padding: '2px 8px',
                          }}
                        >
                          {pr.label}
                        </span>
                      </div>

                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: '13.5px',
                          color: '#0F172A',
                          wordBreak: 'break-word',
                        }}
                      >
                        {up.title}
                      </div>

                      <div className="sf-up-meta-row">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Clock size={12} color="#2563EB" />
                          {formatDateTime(up.startAt, up.isAllDay)}
                        </span>
                        {linkedClient && (
                          <span style={{ fontWeight: 600, color: '#1D4ED8' }}>
                            {linkedClient.name}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* MOBILE BOTTOM-RIGHT FLOATING NEW EVENT BUTTON */}
      <button
        type="button"
        onClick={() => openCreateModal()}
        className="sf-mobile-fab"
        aria-label="Create New Calendar Event"
      >
        <span className="sf-mobile-fab-icon">
          <Plus size={18} strokeWidth={2.75} />
        </span>
        <span>New Event</span>
      </button>

      {/* =========================================================
          1. CREATE / EDIT CALENDAR EVENT MODAL (POST / PUT /api/calendar)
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
                {formModal.mode === 'create' ? 'Schedule Calendar Event' : 'Edit Calendar Event'}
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
                  <div className="sf-field is-full">
                    <label>Event Title *</label>
                    <input
                      type="text"
                      required
                      value={formModal.data.title}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, title: e.target.value },
                        }))
                      }
                      placeholder="Meeting with Rahul — Interior Design Consultation"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Event Type</label>
                    <select
                      value={formModal.data.eventType}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, eventType: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      {EVENT_TYPE_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>Priority</label>
                    <select
                      value={formModal.data.priority}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, priority: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      {PRIORITY_OPTIONS.map((pr) => (
                        <option key={pr.value} value={pr.value}>
                          {pr.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>Start Date & Time *</label>
                    <button
                      type="button"
                      onClick={() =>
                        openDateTimeModal({
                          fieldKey: 'startAt',
                          label: 'Start Date & Time',
                          initialIso: formModal.data.startAt,
                          allowClear: false,
                        })
                      }
                      className="sf-picker-trigger"
                    >
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formModal.data.startAt
                          ? formatDateTime(formModal.data.startAt, formModal.data.isAllDay)
                          : 'Select start date & time...'}
                      </span>
                      <CalendarIcon size={15} color="#2563EB" style={{ flexShrink: 0 }} />
                    </button>
                  </div>

                  <div className="sf-field">
                    <label>End Date & Time</label>
                    <button
                      type="button"
                      onClick={() =>
                        openDateTimeModal({
                          fieldKey: 'endAt',
                          label: 'End Date & Time',
                          initialIso: formModal.data.endAt || formModal.data.startAt,
                          allowClear: true,
                        })
                      }
                      className="sf-picker-trigger"
                    >
                      <span
                        style={{
                          color: formModal.data.endAt ? '#0F172A' : '#64748B',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formModal.data.endAt
                          ? formatDateTime(formModal.data.endAt, formModal.data.isAllDay)
                          : 'Optional end time...'}
                      </span>
                      <Clock size={15} color="#2563EB" style={{ flexShrink: 0 }} />
                    </button>
                  </div>

                  <div className="sf-field is-full">
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '8px',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={formModal.data.isAllDay}
                        onChange={(e) =>
                          setFormModal((p) => ({
                            ...p,
                            data: { ...p.data, isAllDay: e.target.checked },
                          }))
                        }
                      />
                      <span>All-Day Event</span>
                    </label>
                  </div>

                  <div className="sf-field">
                    <label>Associated Client</label>
                    <select
                      value={formModal.data.clientId}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, clientId: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      <option value="">None</option>
                      {clientOptions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.clientCode ? `(${c.clientCode})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>Associated Lead</label>
                    <select
                      value={formModal.data.leadId}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, leadId: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      <option value="">None</option>
                      {leadOptions.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name} {l.leadCode ? `(${l.leadCode})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>Location</label>
                    <input
                      type="text"
                      value={formModal.data.location}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, location: e.target.value },
                        }))
                      }
                      placeholder="Client Office / Spacedesire Studio"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Reminder Date & Time</label>
                    <button
                      type="button"
                      onClick={() =>
                        openDateTimeModal({
                          fieldKey: 'reminderAt',
                          label: 'Reminder Date & Time',
                          initialIso: formModal.data.reminderAt || formModal.data.startAt,
                          allowClear: true,
                        })
                      }
                      className="sf-picker-trigger"
                    >
                      <span
                        style={{
                          color: formModal.data.reminderAt ? '#0F172A' : '#64748B',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formModal.data.reminderAt
                          ? formatDateTime(formModal.data.reminderAt, false)
                          : 'Set optional reminder...'}
                      </span>
                      <Bell size={15} color="#2563EB" style={{ flexShrink: 0 }} />
                    </button>
                  </div>

                  <div className="sf-field">
                    <label>Assigned Employee ID</label>
                    <input
                      type="number"
                      min="1"
                      value={formModal.data.assignedTo}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, assignedTo: e.target.value },
                        }))
                      }
                      placeholder={user?.id ? `Default: ${user.id}` : 'e.g. 1'}
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field is-full">
                    <label>Description & Agenda</label>
                    <textarea
                      value={formModal.data.description}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, description: e.target.value },
                        }))
                      }
                      placeholder="Discuss interior design requirements, measurements, and budget..."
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
                    ? 'Create Event'
                    : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          2. EVENT DETAILS MODAL (GET /api/calendar/:id + PATCH /status)
         ========================================================= */}
      {detailModal.open && detailModal.event && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            setDetailModal({ open: false, loading: false, event: null, updatingStatus: false })
          }
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <div>
                <h3 className="sf-modal-title">{detailModal.event.title}</h3>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                    marginTop: '5px',
                  }}
                >
                  {(() => {
                    const tp = getTypeMeta(detailModal.event.eventType);
                    const st = getStatusMeta(detailModal.event.status);
                    const pr = getPriorityMeta(detailModal.event.priority);
                    return (
                      <>
                        <span
                          className="sf-badge-pill"
                          style={{
                            backgroundColor: tp.bg,
                            color: tp.color,
                            borderColor: tp.border,
                          }}
                        >
                          {tp.label}
                        </span>
                        <span
                          className="sf-badge-pill"
                          style={{
                            backgroundColor: st.bg,
                            color: st.color,
                            borderColor: st.border,
                          }}
                        >
                          {st.label}
                        </span>
                        <span
                          className="sf-badge-pill"
                          style={{
                            backgroundColor: pr.bg,
                            color: pr.color,
                            borderColor: pr.border,
                          }}
                        >
                          {pr.label} Priority
                        </span>
                      </>
                    );
                  })()}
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
                onClick={() =>
                  setDetailModal({
                    open: false,
                    loading: false,
                    event: null,
                    updatingStatus: false,
                  })
                }
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <div className="sf-form-grid">
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    START DATE & TIME
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>
                    {formatDateTime(detailModal.event.startAt, detailModal.event.isAllDay)}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    END DATE & TIME
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>
                    {detailModal.event.endAt
                      ? formatDateTime(detailModal.event.endAt, detailModal.event.isAllDay)
                      : '—'}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    LOCATION
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>
                    {detailModal.event.location || '—'}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    REMINDER
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px' }}>
                    {detailModal.event.reminderAt
                      ? formatDateTime(detailModal.event.reminderAt, false)
                      : 'None'}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    ASSOCIATED CLIENT
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px', color: '#1D4ED8' }}>
                    {detailModal.event.clientId
                      ? clientMap[detailModal.event.clientId]?.name || detailModal.event.clientId
                      : '—'}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    ASSOCIATED LEAD
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px', color: '#6D28D9' }}>
                    {detailModal.event.leadId
                      ? leadMap[detailModal.event.leadId]?.name || detailModal.event.leadId
                      : '—'}
                  </div>
                </div>

                <div className="sf-field is-full">
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    DESCRIPTION
                  </div>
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
                    {detailModal.event.description || 'No description provided.'}
                  </div>
                </div>
              </div>
            </div>

            <div className="sf-modal-foot" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {detailModal.event.status !== 'COMPLETED' && (
                  <button
                    type="button"
                    disabled={detailModal.updatingStatus}
                    onClick={() => handleStatusChange(detailModal.event, 'COMPLETED', true)}
                    className="sf-emerald-btn"
                  >
                    <CheckCircle2 size={15} />
                    <span>Complete</span>
                  </button>
                )}

                {detailModal.event.status !== 'CANCELLED' && (
                  <button
                    type="button"
                    disabled={detailModal.updatingStatus}
                    onClick={() => handleStatusChange(detailModal.event, 'CANCELLED', true)}
                    className="sf-btn-danger"
                  >
                    <XCircle size={15} />
                    <span>Cancel Event</span>
                  </button>
                )}

                {detailModal.event.status !== 'SCHEDULED' && (
                  <button
                    type="button"
                    disabled={detailModal.updatingStatus}
                    onClick={() => handleStatusChange(detailModal.event, 'SCHEDULED', true)}
                    className="sf-btn-secondary"
                  >
                    <RotateCcw size={14} />
                    <span>Reopen</span>
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => {
                    const target = detailModal.event;
                    setDetailModal({
                      open: false,
                      loading: false,
                      event: null,
                      updatingStatus: false,
                    });
                    openEditModal(target);
                  }}
                  className="sf-btn-secondary"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDetailModal({
                      open: false,
                      loading: false,
                      event: null,
                      updatingStatus: false,
                    })
                  }
                  className="sf-primary-btn"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          3. CUSTOM DATE & TIME MODAL BOX
         ========================================================= */}
      {dateTimeModal.open && (
        <div
          className="sf-modal-backdrop is-top"
          onClick={() => setDateTimeModal((p) => ({ ...p, open: false }))}
        >
          <div className="sf-modal-card is-dt" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <h3 className="sf-modal-title">{dateTimeModal.label}</h3>
              <button
                type="button"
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
                    onClick={() => handleShiftPickerMonth(-1)}
                    className="sf-act-btn"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="sf-dt-month-title">
                    {MONTH_NAMES[dateTimeModal.viewMonth]} {dateTimeModal.viewYear}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleShiftPickerMonth(1)}
                    className="sf-act-btn"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>

                <div className="sf-dt-weekdays">
                  {SHORT_WEEKDAY_LABELS.map((wd) => (
                    <span key={wd}>{wd}</span>
                  ))}
                </div>

                <div className="sf-dt-days-grid">
                  {Array.from({ length: pickerFirstWeekday }).map((_, idx) => (
                    <span key={`empty-${idx}`} />
                  ))}

                  {Array.from({ length: pickerTotalDays }).map((_, idx) => {
                    const dayNum = idx + 1;
                    const isSelected =
                      dateTimeModal.selectedYear === dateTimeModal.viewYear &&
                      dateTimeModal.selectedMonth === dateTimeModal.viewMonth &&
                      dateTimeModal.selectedDay === dayNum;
                    const today = new Date();
                    const isToday =
                      today.getFullYear() === dateTimeModal.viewYear &&
                      today.getMonth() === dateTimeModal.viewMonth &&
                      today.getDate() === dayNum;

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
                <CalendarIcon size={15} />
                <span>
                  {formatDateTime(
                    buildIsoFromParts({
                      year: dateTimeModal.selectedYear,
                      month: dateTimeModal.selectedMonth,
                      day: dateTimeModal.selectedDay,
                      hour12: dateTimeModal.hour12,
                      minute: dateTimeModal.minute,
                      period: dateTimeModal.period,
                    }),
                    false
                  )}
                </span>
              </div>
            </div>

            <div className="sf-modal-foot" style={{ justifyContent: 'space-between' }}>
              {dateTimeModal.allowClear ? (
                <button
                  type="button"
                  onClick={() => handleConfirmDateTime(true)}
                  className="sf-btn-secondary"
                  style={{ color: '#DC2626', borderColor: '#FECACA' }}
                >
                  Clear
                </button>
              ) : (
                <span />
              )}

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setDateTimeModal((p) => ({ ...p, open: false }))}
                  className="sf-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmDateTime(false)}
                  className="sf-primary-btn"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          4. DELETE EVENT CONFIRMATION MODAL (DELETE /api/calendar/:id)
         ========================================================= */}
      {deleteModal.open && deleteModal.event && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !deleteModal.submitting &&
            setDeleteModal({ open: false, event: null, submitting: false })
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
                <span>Delete Calendar Event</span>
              </h3>
              <button
                type="button"
                onClick={() => setDeleteModal({ open: false, event: null, submitting: false })}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>
            <div className="sf-modal-body">
              <p style={{ margin: 0, fontSize: '14px', color: '#334155', lineHeight: 1.55 }}>
                Are you sure you want to permanently delete{' '}
                <strong>{deleteModal.event.title}</strong>? This action cannot be undone.
              </p>
            </div>
            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={deleteModal.submitting}
                onClick={() => setDeleteModal({ open: false, event: null, submitting: false })}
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

export default CalendarManagementPage;