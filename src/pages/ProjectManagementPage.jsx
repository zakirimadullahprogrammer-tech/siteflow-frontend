// src/pages/ProjectManagementPage.jsx
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Search,
  Plus,
  Filter,
  RefreshCw,
  FolderKanban,
  Clock,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Phone,
  X,
  Loader2,
  Edit3,
  Eye,
  Trash2,
  IndianRupee,
  UserCheck,
  Layers,
  FileText,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const PROJECT_TYPE_OPTIONS = [
  { value: 'FURNITURE', label: 'Furniture' },
  { value: 'INTERIOR', label: 'Interior Design' },
  { value: 'FURNITURE_AND_INTERIOR', label: 'Furniture & Interior' },
  { value: 'CUSTOM_ORDER', label: 'Custom Order' },
  { value: 'MODULAR_KITCHEN', label: 'Modular Kitchen' },
  { value: 'WARDROBE', label: 'Wardrobe & Storage' },
  { value: 'RENOVATION', label: 'Renovation' },
  { value: 'TURNKEY', label: 'Turnkey Execution' },
  { value: 'CUSTOM', label: 'Custom Project' },
];

const PROJECT_STATUS_OPTIONS = [
  { value: 'PENDING', label: 'Pending', bg: '#F1F5F9', color: '#475569', border: '#CBD5E1' },
  { value: 'CONFIRMED', label: 'Confirmed', bg: '#EEF2FF', color: '#3730A3', border: '#C7D2FE' },
  { value: 'IN_PROGRESS', label: 'In Progress', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  { value: 'READY_FOR_DELIVERY', label: 'Ready for Delivery', bg: '#F0F9FF', color: '#0369A1', border: '#BAE6FD' },
  { value: 'OUT_FOR_DELIVERY', label: 'Out for Delivery', bg: '#ECFEFF', color: '#0E7490', border: '#A5F3FC' },
  { value: 'INSTALLATION', label: 'Installation', bg: '#F5F3FF', color: '#6D28D9', border: '#DDD6FE' },
  { value: 'ON_HOLD', label: 'On Hold', bg: '#FEFCE8', color: '#A16207', border: '#FEF08A' },
  { value: 'COMPLETED', label: 'Completed', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
  { value: 'CANCELLED', label: 'Cancelled', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
];

const PRIORITY_OPTIONS = [
  { value: 'LOW', label: 'Low', bg: '#F8FAFC', color: '#475569', border: '#CBD5E1' },
  { value: 'MEDIUM', label: 'Medium', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  { value: 'HIGH', label: 'High', bg: '#FFF7ED', color: '#C2410C', border: '#FED7AA' },
  { value: 'URGENT', label: 'Urgent', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
];

const PAYMENT_METHOD_OPTIONS = [
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer (NEFT / RTGS / IMPS)' },
  { value: 'CASH', label: 'Cash' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'CARD', label: 'Card' },
  { value: 'OTHER', label: 'Other' },
];

function createEmptyProjectForm() {
  return {
    projectName: '',
    clientId: '',
    quotationId: '',
    projectType: 'FURNITURE',
    status: 'PENDING',
    priority: 'HIGH',
    totalAmount: '',
    advanceAmount: '',
    paymentMethod: 'UPI',
    transactionReference: '',
    description: '',
    notes: '',
  };
}

function getStatusMeta(status) {
  return (
    PROJECT_STATUS_OPTIONS.find((s) => s.value === status) || {
      value: status || 'PENDING',
      label: status || 'Pending',
      bg: '#F1F5F9',
      color: '#475569',
      border: '#CBD5E1',
    }
  );
}

function getPriorityMeta(priority) {
  return (
    PRIORITY_OPTIONS.find((p) => p.value === priority) || {
      value: priority || 'MEDIUM',
      label: priority || 'Medium',
      bg: '#EFF6FF',
      color: '#1D4ED8',
      border: '#BFDBFE',
    }
  );
}

function formatINR(amount) {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

// Helper to read synced paid & pending amounts from backend response
function getProjectFinancials(proj) {
  const totalAmt = Number(proj?.totalAmount ?? 0);
  const advanceAmt = Number(proj?.advanceAmount ?? 0);
  const paidAmt =
    proj?.paidAmount !== undefined && proj?.paidAmount !== null
      ? Number(proj.paidAmount)
      : proj?.amountPaid !== undefined && proj?.amountPaid !== null
      ? Number(proj.amountPaid)
      : advanceAmt;
  const balanceAmt =
    proj?.pendingAmount !== undefined && proj?.pendingAmount !== null
      ? Math.max(0, Number(proj.pendingAmount))
      : proj?.balanceDue !== undefined && proj?.balanceDue !== null
      ? Math.max(0, Number(proj.balanceDue))
      : Math.max(0, totalAmt - paidAmt);

  return { totalAmt, advanceAmt, paidAmt, balanceAmt };
}

export function ProjectManagementPage({
  authBasePath = '/auth',
  projectsBasePath = '/projects',
  clientsBasePath = '/clients',
  quotationsBasePath = '/quotations',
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

  // Active Clients Lookup
  const [clientOptions, setClientOptions] = useState([]);
  const [loadingClients, setLoadingClients] = useState(false);
  const [quotationOptions, setQuotationOptions] = useState([]);
  const [loadingQuotations, setLoadingQuotations] = useState(false);

  // Custom Searchable Active Client Dropdown State
  const [clientDropdownOpen, setClientDropdownOpen] = useState(false);
  const [clientSearchTerm, setClientSearchTerm] = useState('');
  const clientPickerRef = useRef(null);

  // Projects List State
  const [projects, setProjects] = useState([]);
  const [pagination, setPagination] = useState({
    page: 0,
    size: 10,
    total: 0,
    totalPages: 0,
  });
  const [loadingList, setLoadingList] = useState(false);

  // Summary Stats
  const [stats, setStats] = useState({
    totalProjects: 0,
    pendingCount: 0,
    inProgressCount: 0,
    completedCount: 0,
    totalOrderValue: 0,
    totalPaidCollected: 0,
    totalPendingBalance: 0,
  });

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [clientIdFilter, setClientIdFilter] = useState('');

  // Toast Notification
  const [toast, setToast] = useState(null);

  // Create / Edit Project Modal
  const [formModal, setFormModal] = useState({
    open: false,
    mode: 'create',
    projectId: null,
    projectCode: '',
    data: createEmptyProjectForm(),
    submitting: false,
  });

  // View Project Details Modal
  const [detailModal, setDetailModal] = useState({
    open: false,
    loading: false,
    project: null,
  });

  // Delete Confirmation Modal
  const [deleteModal, setDeleteModal] = useState({
    open: false,
    project: null,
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

  // Close custom client dropdown when clicking outside
  useEffect(() => {
    if (!clientDropdownOpen) return;
    const handleOutside = (e) => {
      if (clientPickerRef.current && !clientPickerRef.current.contains(e.target)) {
        setClientDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [clientDropdownOpen]);

  // Load quotations belonging to the currently selected client.
  useEffect(() => {
    const clientId = formModal.data.clientId;
    if (!formModal.open || !clientId) {
      setQuotationOptions([]);
      setLoadingQuotations(false);
      return;
    }

    let cancelled = false;

    const fetchClientQuotations = async () => {
      setLoadingQuotations(true);
      try {
        const res = await api.get(quotationsBasePath, {
          headers: getAuthHeaders(),
          params: { page: 0, size: 200, clientId },
        });

        const responseData = res.data?.data;
        const rows = Array.isArray(responseData)
          ? responseData
          : responseData?.quotations ||
            res.data?.quotations ||
            responseData?.content ||
            [];

        const clientRows = rows.filter((quotation) => {
          const quotationClientId =
            quotation.clientId || quotation.client_id || quotation.client?.id;
          return !quotationClientId || quotationClientId === clientId;
        });

        if (!cancelled) setQuotationOptions(clientRows);
      } catch {
        if (!cancelled) setQuotationOptions([]);
      } finally {
        if (!cancelled) setLoadingQuotations(false);
      }
    };

    fetchClientQuotations();
    return () => {
      cancelled = true;
    };
  }, [
    formModal.open,
    formModal.data.clientId,
    quotationsBasePath,
    getAuthHeaders,
  ]);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPagination((prev) => ({ ...prev, page: 0 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetch Clients for dropdown selector
  const fetchClients = useCallback(async () => {
    setLoadingClients(true);
    try {
      const res = await api.get(clientsBasePath, {
        headers: getAuthHeaders(),
        params: { page: 0, size: 200, sortBy: 'name', direction: 'ASC' },
      });
      if (res.data?.success) {
        setClientOptions(res.data.data || res.data.clients || []);
      }
    } catch {
      // Non-blocking fallback
    } finally {
      setLoadingClients(false);
    }
  }, [clientsBasePath, getAuthHeaders]);

  // Fetch Projects List & Summary
  const fetchProjects = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = {
        page: pagination.page,
        size: pagination.size,
      };
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter) params.status = statusFilter;
      if (typeFilter) params.projectType = typeFilter;
      if (priorityFilter) params.priority = priorityFilter;
      if (clientIdFilter) params.clientId = clientIdFilter;

      const [listRes, summaryRes] = await Promise.all([
        api.get(projectsBasePath, {
          headers: getAuthHeaders(),
          params,
        }),
        api
          .get(`${projectsBasePath}/summary`, {
            headers: getAuthHeaders(),
          })
          .catch(() => null),
      ]);

      if (listRes.data?.success) {
        const list = listRes.data.data || listRes.data.projects || [];
        setProjects(list);
        if (listRes.data.pagination) {
          setPagination((prev) => ({ ...prev, ...listRes.data.pagination }));
        }

        const summaryData = summaryRes?.data?.success ? summaryRes.data.data : null;

        const totalProjects =
          summaryData?.totalProjects ?? listRes.data.pagination?.total ?? list.length;
        const pendingCount =
          summaryData?.pendingProjects ?? list.filter((p) => p.status === 'PENDING').length;
        const inProgressCount =
          summaryData?.inProgressProjects ??
          list.filter((p) => p.status === 'IN_PROGRESS').length;
        const completedCount =
          summaryData?.completedProjects ??
          list.filter((p) => p.status === 'COMPLETED').length;

        const totalOrderValue =
          summaryData?.totalProjectValue ??
          list.reduce((sum, p) => sum + getProjectFinancials(p).totalAmt, 0);

        const totalPaidCollected =
          summaryData?.totalPaidAmount ??
          list.reduce((sum, p) => sum + getProjectFinancials(p).paidAmt, 0);

        const totalPendingBalance =
          summaryData?.totalPendingAmount ??
          summaryData?.totalBalanceDue ??
          list.reduce((sum, p) => sum + getProjectFinancials(p).balanceAmt, 0);

        setStats({
          totalProjects,
          pendingCount,
          inProgressCount,
          completedCount,
          totalOrderValue,
          totalPaidCollected,
          totalPendingBalance,
        });
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load projects');
      }
    } finally {
      setLoadingList(false);
    }
  }, [
    projectsBasePath,
    getAuthHeaders,
    pagination.page,
    pagination.size,
    debouncedSearch,
    statusFilter,
    typeFilter,
    priorityFilter,
    clientIdFilter,
    handleUnauthorized,
    showToast,
  ]);

  useEffect(() => {
    if (!verifying) {
      fetchClients();
    }
  }, [verifying, fetchClients]);

  useEffect(() => {
    if (!verifying) {
      fetchProjects();
    }
  }, [verifying, fetchProjects]);

  const refreshAll = () => {
    fetchClients();
    fetchProjects();
  };

  // Client Lookup Map
  const clientMap = useMemo(() => {
    const map = {};
    clientOptions.forEach((c) => {
      map[c.id] = c;
    });
    return map;
  }, [clientOptions]);

  // Active Clients for Custom Dropdown
  const activeClientOptions = useMemo(() => {
    return clientOptions.filter((c) => {
      if (typeof c.isActive === 'boolean') return c.isActive;
      if (typeof c.status === 'string') {
        const normalized = c.status.trim().toUpperCase();
        return normalized === 'ACTIVE' || normalized === 'CONFIRMED' || normalized === 'ENABLED';
      }
      return true;
    });
  }, [clientOptions]);

  const filteredActiveClients = useMemo(() => {
    const q = clientSearchTerm.trim().toLowerCase();
    if (!q) return activeClientOptions;
    return activeClientOptions.filter((c) => {
      const name = (c.name || '').toLowerCase();
      const phone = (c.phone || '').toLowerCase();
      const email = (c.email || '').toLowerCase();
      const code = (c.clientCode || '').toLowerCase();
      return name.includes(q) || phone.includes(q) || email.includes(q) || code.includes(q);
    });
  }, [activeClientOptions, clientSearchTerm]);

  const selectedFormClient = formModal.data.clientId
    ? clientMap[formModal.data.clientId] || null
    : null;

  // Live Financial Balance Preview for Create/Edit Form
  const computedFinancials = useMemo(() => {
    const total = Math.max(0, Number(formModal.data.totalAmount || 0));
    const advance = Math.max(0, Number(formModal.data.advanceAmount || 0));
    const existingProj =
      formModal.mode === 'edit' && formModal.projectId
        ? projects.find((p) => p.id === formModal.projectId) || detailModal.project
        : null;
    const paid =
      formModal.mode === 'edit' && existingProj
        ? Math.max(advance, getProjectFinancials(existingProj).paidAmt)
        : advance;
    const balance = Math.max(0, total - paid);
    return { total, advance, paid, balance };
  }, [
    formModal.data.totalAmount,
    formModal.data.advanceAmount,
    formModal.mode,
    formModal.projectId,
    projects,
    detailModal.project,
  ]);

  const handleSidebarSelect = (item) => {
    if (item.id === 'projects') return;
    if (item.path) {
      navigate(item.path);
    }
  };

  const handleLogout = async () => {
    await logoutSession(authBasePath);
    navigate('/login', { replace: true });
  };

  // =========================================================
  // PROJECT CRUD HANDLERS
  // =========================================================

  const openCreateModal = () => {
    const base = createEmptyProjectForm();
    if (clientIdFilter && activeClientOptions.some((c) => c.id === clientIdFilter)) {
      base.clientId = clientIdFilter;
    }
    setClientSearchTerm('');
    setClientDropdownOpen(false);
    setFormModal({
      open: true,
      mode: 'create',
      projectId: null,
      projectCode: '',
      data: base,
      submitting: false,
    });
  };

  const openEditModal = async (proj) => {
    setClientSearchTerm('');
    setClientDropdownOpen(false);

    setFormModal({
      open: true,
      mode: 'edit',
      projectId: proj.id,
      projectCode: proj.projectCode || '',
      data: {
        projectName: proj.projectName || '',
        clientId: proj.clientId || '',
        quotationId: proj.quotationId || proj.quotation_id || '',
        projectType: proj.projectType || 'FURNITURE',
        status: proj.status || 'PENDING',
        priority: proj.priority || 'HIGH',
        totalAmount:
          proj.totalAmount !== null && proj.totalAmount !== undefined
            ? String(proj.totalAmount)
            : '',
        advanceAmount:
          proj.advanceAmount !== null && proj.advanceAmount !== undefined
            ? String(proj.advanceAmount)
            : '',
        paymentMethod: proj.paymentMethod || 'UPI',
        transactionReference: proj.transactionReference || '',
        description: proj.description || '',
        notes: proj.notes || '',
      },
      submitting: false,
    });

    try {
      const res = await api.get(`${projectsBasePath}/${proj.id}`, {
        headers: getAuthHeaders(),
      });
      const full = res.data?.data || res.data;
      if (full && full.id) {
        setFormModal((prev) => ({
          ...prev,
          projectCode: full.projectCode || prev.projectCode,
          data: {
            projectName: full.projectName || '',
            clientId: full.clientId || '',
            quotationId: full.quotationId || full.quotation_id || '',
            projectType: full.projectType || 'FURNITURE',
            status: full.status || 'PENDING',
            priority: full.priority || 'HIGH',
            totalAmount:
              full.totalAmount !== null && full.totalAmount !== undefined
                ? String(full.totalAmount)
                : '',
            advanceAmount:
              full.advanceAmount !== null && full.advanceAmount !== undefined
                ? String(full.advanceAmount)
                : '',
            paymentMethod: full.paymentMethod || 'UPI',
            transactionReference: full.transactionReference || '',
            description: full.description || '',
            notes: full.notes || '',
          },
        }));
      }
    } catch {
      // Retain list row values if detail fetch fails
    }
  };

  const handleSelectActiveClient = (client) => {
    setFormModal((prev) => ({
      ...prev,
      data: {
        ...prev.data,
        clientId: client.id,
        quotationId: '',
        totalAmount: '',
      },
    }));
    setClientDropdownOpen(false);
    setClientSearchTerm('');
  };

  const handleSelectQuotation = (quotationId) => {
    const quotation = quotationOptions.find(
      (item) => String(item.id) === String(quotationId)
    );

    setFormModal((prev) => ({
      ...prev,
      data: {
        ...prev.data,
        quotationId,
        totalAmount: quotation
          ? String(
              quotation.totalAmount ??
              quotation.total_amount ??
              quotation.grandTotal ??
              quotation.grand_total ??
              quotation.netAmount ??
              quotation.net_amount ??
              0
            )
          : prev.data.totalAmount,
      },
    }));
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const { mode, projectId, data } = formModal;

    if (!data.projectName.trim()) {
      showToast('error', 'Project name is required.');
      return;
    }
    if (!data.clientId) {
      showToast('error', 'Please select an active client.');
      return;
    }

    const totalAmt = data.totalAmount !== '' ? Number(data.totalAmount) : 0;
    const advanceAmt = data.advanceAmount !== '' ? Number(data.advanceAmount) : 0;

    if (totalAmt < 0 || advanceAmt < 0) {
      showToast('error', 'Amounts cannot be negative.');
      return;
    }
    if (advanceAmt > totalAmt) {
      showToast('error', 'Advance amount cannot exceed total project amount.');
      return;
    }

    setFormModal((prev) => ({ ...prev, submitting: true }));

    const payload = {
      projectName: data.projectName.trim(),
      clientId: data.clientId,
      quotationId: data.quotationId || null,
      projectType: data.projectType,
      status: data.status,
      priority: data.priority,
      totalAmount: totalAmt,
      advanceAmount: advanceAmt,
      paymentMethod: data.paymentMethod,
      transactionReference: data.transactionReference.trim() || null,
      description: data.description.trim() || null,
      notes: data.notes.trim() || null,
    };

    try {
      if (mode === 'create') {
        const res = await api.post(projectsBasePath, payload, {
          headers: getAuthHeaders(),
        });
        showToast(
          'success',
          res.data?.message ||
            `Project ${res.data?.data?.project?.projectCode || res.data?.data?.projectCode || payload.projectName} created successfully`
        );
      } else {
        const res = await api.put(`${projectsBasePath}/${projectId}`, payload, {
          headers: getAuthHeaders(),
        });
        showToast('success', res.data?.message || 'Project updated successfully');
      }

      setFormModal((prev) => ({ ...prev, open: false, submitting: false }));
      refreshAll();
    } catch (err) {
      setFormModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to save project');
    }
  };

  // View Project Details
  const openDetailModal = async (proj) => {
    setDetailModal({
      open: true,
      loading: true,
      project: proj,
    });

    try {
      const res = await api.get(`${projectsBasePath}/${proj.id}`, {
        headers: getAuthHeaders(),
      });
      const full = res.data?.data || res.data || proj;
      setDetailModal({
        open: true,
        loading: false,
        project: full,
      });
    } catch {
      setDetailModal({
        open: true,
        loading: false,
        project: proj,
      });
    }
  };

  // Inline Quick Status Change
  const handleStatusChange = async (proj, newStatus) => {
    if (!proj || proj.status === newStatus) return;

    try {
      const res = await api.patch(
        `${projectsBasePath}/${proj.id}/status`,
        { status: newStatus },
        { headers: getAuthHeaders() }
      );
      showToast(
        'success',
        res.data?.message || `Project status changed to ${getStatusMeta(newStatus).label}`
      );
      refreshAll();
    } catch (err) {
      try {
        await api.put(
          `${projectsBasePath}/${proj.id}`,
          {
            projectName: proj.projectName,
            clientId: proj.clientId,
            projectType: proj.projectType,
            status: newStatus,
            priority: proj.priority,
            totalAmount: Number(proj.totalAmount || 0),
            advanceAmount: Number(proj.advanceAmount || 0),
            paymentMethod: proj.paymentMethod || 'UPI',
            transactionReference: proj.transactionReference || null,
            description: proj.description || null,
            notes: proj.notes || null,
          },
          { headers: getAuthHeaders() }
        );
        showToast('success', `Project status changed to ${getStatusMeta(newStatus).label}`);
        refreshAll();
      } catch (putErr) {
        showToast(
          'error',
          putErr?.response?.data?.message ||
            err?.response?.data?.message ||
            'Failed to update project status'
        );
      }
    }
  };

  // Delete Project
  const handleDeleteProject = async () => {
    const target = deleteModal.project;
    if (!target) return;

    setDeleteModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await api.delete(`${projectsBasePath}/${target.id}`, {
        headers: getAuthHeaders(),
      });
      showToast('success', res.data?.message || 'Project deleted successfully');
      setDeleteModal({ open: false, project: null, submitting: false });
      refreshAll();
    } catch (err) {
      setDeleteModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to delete project');
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setTypeFilter('');
    setPriorityFilter('');
    setClientIdFilter('');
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
          Loading Project Management Workspace...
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

        .sf-mobile-fab {
          display: none;
        }

        @keyframes sfFabFloat {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-4px); }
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

        /* SUMMARY KPI CARDS */
        .sf-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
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
          gap: 6px;
          cursor: pointer;
          min-width: 0;
          transition: transform 0.16s ease, border-color 0.16s ease;
        }

        .sf-kpi-card:hover {
          transform: translateY(-2px);
          border-color: #93C5FD;
        }

        .sf-kpi-card.is-active-filter {
          border-color: #2563EB;
          background: #EFF6FF;
        }

        .sf-kpi-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          font-size: 12px;
          font-weight: 700;
          color: #64748B;
        }

        .sf-kpi-val {
          font-size: 21px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
          word-break: break-word;
        }

        .sf-kpi-sub {
          font-size: 11px;
          color: #64748B;
        }

        /* STATUS QUICK FILTER CHIPS */
        .sf-stage-pills {
          display: flex;
          align-items: center;
          gap: 8px;
          overflow-x: auto;
          padding-bottom: 2px;
          flex-shrink: 0;
        }

        .sf-stage-chip {
          height: 34px;
          padding: 0 13px;
          border-radius: 999px;
          border: 1px solid #E2E8F0;
          background: #FFFFFF;
          font-size: 12px;
          font-weight: 700;
          color: #475569;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
          white-space: nowrap;
          transition: all 0.15s ease;
        }

        .sf-stage-chip:hover {
          border-color: #93C5FD;
          color: #1D4ED8;
        }

        .sf-stage-chip.is-selected {
          background: #1E3A8A;
          border-color: #1E3A8A;
          color: #FFFFFF;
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

        .sf-toolbar-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
        }

        .sf-filters-grid {
          display: grid;
          grid-template-columns: 1.9fr 1fr 1fr 1fr 1.2fr 0.75fr;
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

        /* CUSTOM SEARCHABLE ACTIVE CLIENT DROPDOWN */
        .sf-custom-picker {
          position: relative;
          width: 100%;
        }

        .sf-picker-trigger {
          width: 100%;
          min-height: 44px;
          padding: 8px 12px;
          border-radius: 11px;
          border: 1px solid #CBD5E1;
          background: #F8FAFC;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          cursor: pointer;
          text-align: left;
          transition: all 0.18s ease;
        }

        .sf-picker-trigger:hover {
          background: #FFFFFF;
          border-color: #93C5FD;
        }

        .sf-picker-trigger.is-open {
          background: #FFFFFF;
          border-color: #2563EB;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14);
        }

        .sf-picker-avatar {
          width: 32px;
          height: 32px;
          border-radius: 9px;
          background: linear-gradient(135deg, #DBEAFE 0%, #BFDBFE 100%);
          color: #1D4ED8;
          font-size: 12px;
          font-weight: 800;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .sf-picker-menu {
          position: absolute;
          top: calc(100% + 6px);
          left: 0;
          right: 0;
          z-index: 45;
          background: #FFFFFF;
          border: 1px solid #CBD5E1;
          border-radius: 14px;
          box-shadow: 0 20px 44px -10px rgba(15, 23, 42, 0.24);
          overflow: hidden;
          display: flex;
          flex-direction: column;
        }

        .sf-picker-menu-head {
          padding: 10px;
          border-bottom: 1px solid #F1F5F9;
          background: #F8FAFC;
        }

        .sf-picker-menu-list {
          max-height: 220px;
          overflow-y: auto;
          padding: 6px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .sf-picker-option {
          width: 100%;
          padding: 9px 10px;
          border-radius: 10px;
          border: 1px solid transparent;
          background: transparent;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          text-align: left;
          cursor: pointer;
          transition: all 0.14s ease;
        }

        .sf-picker-option:hover {
          background: #F1F5F9;
        }

        .sf-picker-option.is-selected {
          background: #EFF6FF;
          border-color: #BFDBFE;
        }

        /* TABLE */
        .sf-table-wrap {
          width: 100%;
          overflow-x: auto;
        }

        .sf-table {
          width: 100%;
          border-collapse: collapse;
          text-align: left;
          min-width: 1120px;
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

        .sf-status-select {
          height: 30px;
          padding: 0 9px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 700;
          cursor: pointer;
          outline: none;
          transition: all 0.15s ease;
        }

        .sf-progress-track {
          width: 100%;
          height: 6px;
          border-radius: 999px;
          background: #E2E8F0;
          overflow: hidden;
          margin-top: 5px;
        }

        .sf-progress-fill {
          height: 100%;
          border-radius: 999px;
          background: linear-gradient(90deg, #2563EB 0%, #10B981 100%);
          transition: width 0.25s ease;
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

        .sf-act-btn.is-danger:hover:not(:disabled) {
          background: #FEF2F2;
          border-color: #FECACA;
          color: #DC2626;
        }

        .sf-act-btn:disabled {
          opacity: 0.4;
          cursor: not-allowed;
        }

        /* PAGINATION */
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
          max-width: 720px;
          max-height: 90dvh;
          background: #FFFFFF;
          border-radius: 22px;
          box-shadow: 0 28px 60px -12px rgba(15, 23, 42, 0.35);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        .sf-modal-card.is-sm {
          max-width: 480px;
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
          min-height: 70px;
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

        .sf-finance-preview {
          padding: 13px 15px;
          border-radius: 12px;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
          font-size: 13px;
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
          padding: 0 16px;
          border-radius: 10px;
          border: none;
          background: #DC2626;
          color: #FFFFFF;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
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
          .sf-filters-grid {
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

          .sf-topbar-right {
            display: none !important;
          }

          .sf-content-area {
            padding: 14px 14px 104px 14px;
            gap: 16px;
          }

          .sf-toolbar {
            padding: 14px;
          }

          .sf-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 10px;
          }

          .sf-kpi-val {
            font-size: 17px;
          }

          .sf-filters-grid,
          .sf-form-grid {
            grid-template-columns: 1fr;
          }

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
        }
      `}</style>

      {/* SIDEBAR */}
      <Sidebar
        items={DEFAULT_SIDEBAR_ITEMS}
        activeId="projects"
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
              <h1 className="sf-page-title">Project Management</h1>
              <p className="sf-page-sub">
                Create client orders, track total payments &amp; balance due synced with Finance, and
                monitor project delivery.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button
              type="button"
              onClick={() => navigate('/dashboard/finance/invoices')}
              className="sf-icon-btn"
            >
              <FileText size={15} />
              <span>Invoices</span>
            </button>
            <button type="button" onClick={refreshAll} className="sf-icon-btn" title="Refresh">
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
            <button type="button" onClick={openCreateModal} className="sf-primary-btn">
              <Plus size={17} strokeWidth={2.5} />
              <span>New Project</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* KPI CARDS */}
          <section className="sf-kpi-grid">
            <div
              className={`sf-kpi-card ${statusFilter === '' ? 'is-active-filter' : ''}`}
              onClick={() => {
                setStatusFilter('');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Show all projects"
            >
              <div className="sf-kpi-head">
                <span>Total Projects</span>
                <FolderKanban size={15} color="#2563EB" />
              </div>
              <div className="sf-kpi-val">{stats.totalProjects}</div>
              <div className="sf-kpi-sub">All active &amp; archived orders</div>
            </div>

            <div
              className={`sf-kpi-card ${statusFilter === 'PENDING' ? 'is-active-filter' : ''}`}
              onClick={() => {
                setStatusFilter('PENDING');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Filter Pending projects"
            >
              <div className="sf-kpi-head">
                <span>Pending / Kickoff</span>
                <Clock size={15} color="#64748B" />
              </div>
              <div className="sf-kpi-val">{stats.pendingCount}</div>
              <div className="sf-kpi-sub">In Progress: {stats.inProgressCount}</div>
            </div>

            <div
              className={`sf-kpi-card ${statusFilter === 'COMPLETED' ? 'is-active-filter' : ''}`}
              onClick={() => {
                setStatusFilter('COMPLETED');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Filter Completed projects"
            >
              <div className="sf-kpi-head">
                <span>Completed</span>
                <CheckCircle2 size={15} color="#059669" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#047857' }}>
                {stats.completedCount}
              </div>
              <div className="sf-kpi-sub">Delivered projects</div>
            </div>

            <div className="sf-kpi-card" style={{ cursor: 'default' }}>
              <div className="sf-kpi-head">
                <span>Order Value &amp; Paid</span>
                <IndianRupee size={15} color="#0284C7" />
              </div>
              <div className="sf-kpi-val">{formatINR(stats.totalOrderValue)}</div>
              <div className="sf-kpi-sub">
                Paid: {formatINR(stats.totalPaidCollected)} · Due:{' '}
                {formatINR(stats.totalPendingBalance)}
              </div>
            </div>
          </section>

          {/* STATUS QUICK FILTER CHIPS */}
          <div className="sf-stage-pills">
            <button
              type="button"
              className={`sf-stage-chip ${statusFilter === '' ? 'is-selected' : ''}`}
              onClick={() => {
                setStatusFilter('');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
            >
              <span>All Projects</span>
            </button>
            {PROJECT_STATUS_OPTIONS.map((st) => (
              <button
                key={st.value}
                type="button"
                className={`sf-stage-chip ${statusFilter === st.value ? 'is-selected' : ''}`}
                onClick={() => {
                  setStatusFilter(st.value);
                  setPagination((prev) => ({ ...prev, page: 0 }));
                }}
              >
                <span>{st.label}</span>
              </button>
            ))}
          </div>

          {/* MAIN PROJECTS PANEL */}
          <section className="sf-panel">
            <div className="sf-panel-top-bar" />

            {/* TOOLBAR */}
            <div className="sf-toolbar">
              <div className="sf-toolbar-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Layers size={16} color="#2563EB" />
                  <span style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A' }}>
                    Projects Directory
                  </span>
                  <span
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: '#1D4ED8',
                      background: '#EFF6FF',
                      padding: '2px 9px',
                      borderRadius: '999px',
                    }}
                  >
                    {pagination.total ?? 0} total
                  </span>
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
                    placeholder="Search project name, code, reference, client..."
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
                  {PROJECT_STATUS_OPTIONS.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>

                <select
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 0 }));
                  }}
                  className="sf-control"
                >
                  <option value="">All Types</option>
                  {PROJECT_TYPE_OPTIONS.map((pt) => (
                    <option key={pt.value} value={pt.value}>
                      {pt.label}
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
                  {PRIORITY_OPTIONS.map((pr) => (
                    <option key={pr.value} value={pr.value}>
                      {pr.label}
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
                  title="Rows per page"
                >
                  <option value={10}>10 / pg</option>
                  <option value={25}>25 / pg</option>
                  <option value={50}>50 / pg</option>
                </select>
              </div>
            </div>

            {/* DATA TABLE */}
            <div className="sf-table-wrap">
              <table className="sf-table">
                <thead>
                  <tr>
                    <th>Project &amp; Type</th>
                    <th>Active Client</th>
                    <th>Financials &amp; Payment Ref</th>
                    <th>Priority</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingList ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '44px 16px' }}>
                        <Loader2
                          size={24}
                          color="#1D4ED8"
                          style={{ animation: 'spin 0.85s linear infinite' }}
                        />
                        <div style={{ marginTop: '8px', color: '#64748B', fontWeight: 600 }}>
                          Loading projects...
                        </div>
                      </td>
                    </tr>
                  ) : projects.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '48px 16px' }}>
                        <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '15px' }}>
                          No projects found
                        </div>
                        <div style={{ color: '#64748B', fontSize: '13px', marginTop: '4px' }}>
                          Click New Project to create an order with advance payment details.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    projects.map((proj) => {
                      const st = getStatusMeta(proj.status);
                      const pr = getPriorityMeta(proj.priority);
                      const fallbackClient = proj.clientId ? clientMap[proj.clientId] : null;
                      const displayClientName =
                        proj.clientName || fallbackClient?.name || 'Unknown Client';
                      const displayClientPhone =
                        proj.clientPhone || fallbackClient?.phone || '';

                      const { totalAmt, advanceAmt, paidAmt, balanceAmt } =
                        getProjectFinancials(proj);
                      const paidRatio =
                        totalAmt > 0
                          ? Math.min(100, Math.round((paidAmt / totalAmt) * 100))
                          : 0;

                      return (
                        <tr key={proj.id}>
                          <td>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '7px',
                                flexWrap: 'wrap',
                              }}
                            >
                              {proj.projectCode && (
                                <span className="sf-code-badge">{proj.projectCode}</span>
                              )}
                              <span style={{ fontWeight: 700, color: '#0F172A' }}>
                                {proj.projectName}
                              </span>
                            </div>
                            <div style={{ fontSize: '12px', color: '#64748B', marginTop: '3px' }}>
                              Type:{' '}
                              <strong>
                                {PROJECT_TYPE_OPTIONS.find((t) => t.value === proj.projectType)
                                  ?.label ||
                                  proj.projectType ||
                                  'FURNITURE'}
                              </strong>
                            </div>
                            {proj.description && (
                              <div
                                style={{
                                  fontSize: '12px',
                                  color: '#64748B',
                                  marginTop: '2px',
                                  maxWidth: '250px',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {proj.description}
                              </div>
                            )}
                          </td>

                          <td>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '5px',
                                fontWeight: 700,
                                color: '#1E3A8A',
                                fontSize: '13px',
                              }}
                            >
                              <UserCheck size={13} color="#2563EB" />
                              <span>{displayClientName}</span>
                            </div>
                            {displayClientPhone && (
                              <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                                {displayClientPhone}
                              </div>
                            )}
                          </td>

                          <td style={{ minWidth: '205px' }}>
                            <div style={{ fontWeight: 800, color: '#0F172A', fontSize: '13.5px' }}>
                              {formatINR(totalAmt)}
                            </div>
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                fontSize: '11.5px',
                                marginTop: '2px',
                                gap: '8px',
                              }}
                            >
                              <span style={{ color: '#047857', fontWeight: 700 }}>
                                Paid: {formatINR(paidAmt)}
                              </span>
                              <span style={{ color: '#64748B', fontWeight: 600 }}>
                                Due: {formatINR(balanceAmt)}
                              </span>
                            </div>
                            <div className="sf-progress-track">
                              <div
                                className="sf-progress-fill"
                                style={{ width: `${paidRatio}%` }}
                              />
                            </div>
                            <div
                              style={{
                                fontSize: '11px',
                                color: '#475569',
                                marginTop: '4px',
                                fontWeight: 600,
                              }}
                            >
                              Adv: {formatINR(advanceAmt)}
                              {proj.paymentMethod ? ` · ${proj.paymentMethod}` : ''}
                              {proj.transactionReference ? ` · ${proj.transactionReference}` : ''}
                            </div>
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
                              {pr.label}
                            </span>
                          </td>

                          <td>
                            <select
                              value={proj.status}
                              onChange={(e) => handleStatusChange(proj, e.target.value)}
                              className="sf-status-select"
                              style={{
                                backgroundColor: st.bg,
                                color: st.color,
                                border: `1px solid ${st.border}`,
                              }}
                              title="Change project status"
                            >
                              {PROJECT_STATUS_OPTIONS.map((opt) => (
                                <option
                                  key={opt.value}
                                  value={opt.value}
                                  style={{ background: '#FFFFFF', color: '#0F172A' }}
                                >
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td style={{ fontSize: '12.5px', color: '#475569' }}>
                            {formatDate(proj.createdAt)}
                          </td>

                          <td>
                            <div className="sf-row-actions" style={{ justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                onClick={() => openDetailModal(proj)}
                                className="sf-act-btn"
                                title="View Project Details"
                              >
                                <Eye size={15} />
                              </button>

                              <button
                                type="button"
                                onClick={() => openEditModal(proj)}
                                className="sf-act-btn"
                                title="Edit Project"
                              >
                                <Edit3 size={15} />
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteModal({ open: true, project: proj, submitting: false })
                                }
                                className="sf-act-btn is-danger"
                                title="Delete Project"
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

            {/* PAGINATION FOOTER */}
            <div className="sf-pagination-bar">
              <div>
                Showing page <strong>{(pagination.page ?? 0) + 1}</strong> of{' '}
                <strong>{Math.max(pagination.totalPages ?? 1, 1)}</strong> (
                {pagination.total ?? 0} total projects)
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

      {/* MOBILE BOTTOM-RIGHT FLOATING NEW PROJECT BUTTON */}
      <button
        type="button"
        onClick={openCreateModal}
        className="sf-mobile-fab"
        aria-label="Create New Project"
      >
        <span className="sf-mobile-fab-icon">
          <Plus size={18} strokeWidth={2.75} />
        </span>
        <span>New Project</span>
      </button>

      {/* =========================================================
          1. CREATE / EDIT PROJECT MODAL
         ========================================================= */}
      {formModal.open && (
        <div
          className="sf-modal-backdrop"
          onClick={() => !formModal.submitting && setFormModal((p) => ({ ...p, open: false }))}
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {formModal.mode === 'edit' && formModal.projectCode && (
                  <span className="sf-code-badge">{formModal.projectCode}</span>
                )}
                <h3 className="sf-modal-title">
                  {formModal.mode === 'create' ? 'Create New Project' : 'Edit Project'}
                </h3>
              </div>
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
                  {/* PROJECT NAME */}
                  <div className="sf-field is-full">
                    <label>Project Name *</label>
                    <input
                      type="text"
                      required
                      value={formModal.data.projectName}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, projectName: e.target.value },
                        }))
                      }
                      placeholder="Modern Living Room Furniture"
                      className="sf-control"
                    />
                  </div>

                  {/* CUSTOM SEARCHABLE ACTIVE CLIENT SELECTOR */}
                  <div className="sf-field is-full" ref={clientPickerRef}>
                    <label>Select Active Client *</label>
                    <div className="sf-custom-picker">
                      <button
                        type="button"
                        onClick={() => setClientDropdownOpen((prev) => !prev)}
                        className={`sf-picker-trigger ${clientDropdownOpen ? 'is-open' : ''}`}
                      >
                        {selectedFormClient ? (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              minWidth: 0,
                            }}
                          >
                            <span className="sf-picker-avatar">
                              {(selectedFormClient.name || 'C').slice(0, 2).toUpperCase()}
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontWeight: 700,
                                  fontSize: '13.5px',
                                  color: '#0F172A',
                                }}
                              >
                                {selectedFormClient.name}
                              </div>
                              <div
                                style={{
                                  fontSize: '11.5px',
                                  color: '#64748B',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '8px',
                                }}
                              >
                                {selectedFormClient.phone && (
                                  <span>{selectedFormClient.phone}</span>
                                )}
                                {selectedFormClient.clientCode && (
                                  <span className="sf-code-badge" style={{ padding: '0 5px' }}>
                                    {selectedFormClient.clientCode}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
                            <UserCheck size={16} color="#2563EB" />
                            <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748B' }}>
                              Choose an active client...
                            </span>
                          </div>
                        )}

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              color: '#047857',
                              background: '#ECFDF5',
                              border: '1px solid #A7F3D0',
                              padding: '2px 7px',
                              borderRadius: '999px',
                            }}
                          >
                            {activeClientOptions.length} Active
                          </span>
                          <ChevronDown size={16} color="#64748B" />
                        </div>
                      </button>

                      {clientDropdownOpen && (
                        <div className="sf-picker-menu">
                          <div className="sf-picker-menu-head">
                            <div className="sf-input-wrap">
                              <Search size={14} className="sf-input-icon" />
                              <input
                                type="text"
                                autoFocus
                                value={clientSearchTerm}
                                onChange={(e) => setClientSearchTerm(e.target.value)}
                                placeholder="Search active client by name, phone, or code..."
                                className="sf-control has-icon"
                                style={{ background: '#FFFFFF' }}
                              />
                            </div>
                          </div>

                          <div className="sf-picker-menu-list">
                            {loadingClients ? (
                              <div
                                style={{
                                  padding: '16px',
                                  textAlign: 'center',
                                  fontSize: '13px',
                                  color: '#64748B',
                                }}
                              >
                                Loading active clients...
                              </div>
                            ) : filteredActiveClients.length === 0 ? (
                              <div
                                style={{
                                  padding: '16px',
                                  textAlign: 'center',
                                  fontSize: '13px',
                                  color: '#64748B',
                                }}
                              >
                                No active clients match your search.
                              </div>
                            ) : (
                              filteredActiveClients.map((client) => {
                                const isChosen = formModal.data.clientId === client.id;
                                return (
                                  <button
                                    key={client.id}
                                    type="button"
                                    onClick={() => handleSelectActiveClient(client)}
                                    className={`sf-picker-option ${
                                      isChosen ? 'is-selected' : ''
                                    }`}
                                  >
                                    <div
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '10px',
                                      }}
                                    >
                                      <span className="sf-picker-avatar">
                                        {(client.name || 'C').slice(0, 2).toUpperCase()}
                                      </span>
                                      <div>
                                        <div
                                          style={{
                                            fontWeight: 700,
                                            fontSize: '13px',
                                            color: '#0F172A',
                                          }}
                                        >
                                          {client.name}
                                        </div>
                                        <div
                                          style={{
                                            fontSize: '11.5px',
                                            color: '#64748B',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                          }}
                                        >
                                          {client.phone && (
                                            <span
                                              style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '3px',
                                              }}
                                            >
                                              <Phone size={10} />
                                              {client.phone}
                                            </span>
                                          )}
                                          {client.clientCode && <span>{client.clientCode}</span>}
                                        </div>
                                      </div>
                                    </div>
                                    {isChosen && (
                                      <Check size={16} color="#1D4ED8" strokeWidth={2.75} />
                                    )}
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* CLIENT QUOTATION */}
                  <div className="sf-field is-full">
                    <label>Related Quotation</label>
                    <select
                      value={formModal.data.quotationId || ''}
                      onChange={(e) => handleSelectQuotation(e.target.value)}
                      disabled={!formModal.data.clientId || loadingQuotations}
                      className="sf-control"
                    >
                      <option value="">
                        {!formModal.data.clientId
                          ? 'Select a client first'
                          : loadingQuotations
                          ? 'Loading client quotations...'
                          : quotationOptions.length
                          ? 'Select a quotation (optional)'
                          : 'No quotations found for this client'}
                      </option>
                      {quotationOptions.map((quotation) => {
                        const quotationId = quotation.id;
                        const quotationNumber =
                          quotation.quotationNumber ||
                          quotation.quotation_number ||
                          quotation.referenceNumber ||
                          quotation.reference_number ||
                          `Quotation ${String(quotationId).slice(0, 8)}`;
                        const quotationTotal =
                          quotation.totalAmount ??
                          quotation.total_amount ??
                          quotation.grandTotal ??
                          quotation.grand_total ??
                          quotation.netAmount ??
                          quotation.net_amount ??
                          0;

                        return (
                          <option key={quotationId} value={quotationId}>
                            {quotationNumber} — {formatINR(quotationTotal)}
                          </option>
                        );
                      })}
                    </select>
                    <small style={{ color: '#64748B', fontSize: '11px' }}>
                      Selecting a quotation automatically fills the project total amount.
                    </small>
                  </div>

                  {/* PROJECT TYPE */}
                  <div className="sf-field">
                    <label>Project Type *</label>
                    <select
                      value={formModal.data.projectType}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, projectType: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      {PROJECT_TYPE_OPTIONS.map((pt) => (
                        <option key={pt.value} value={pt.value}>
                          {pt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* PRIORITY */}
                  <div className="sf-field">
                    <label>Priority *</label>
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

                  {/* STATUS */}
                  <div className="sf-field">
                    <label>Status *</label>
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
                      {PROJECT_STATUS_OPTIONS.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* PAYMENT METHOD */}
                  <div className="sf-field">
                    <label>Payment Method *</label>
                    <select
                      value={formModal.data.paymentMethod}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, paymentMethod: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      {PAYMENT_METHOD_OPTIONS.map((pm) => (
                        <option key={pm.value} value={pm.value}>
                          {pm.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* TOTAL AMOUNT */}
                  <div className="sf-field">
                    <label>Total Amount (₹) *</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={formModal.data.totalAmount}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, totalAmount: e.target.value },
                        }))
                      }
                      placeholder="200000"
                      className="sf-control"
                    />
                  </div>

                  {/* ADVANCE AMOUNT */}
                  <div className="sf-field">
                    <label>Advance Amount (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={formModal.data.advanceAmount}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, advanceAmount: e.target.value },
                        }))
                      }
                      placeholder="50000"
                      className="sf-control"
                    />
                  </div>

                  {/* TRANSACTION REFERENCE */}
                  <div className="sf-field is-full">
                    <label>Transaction Reference (UTR / UPI ID / Cheque #)</label>
                    <input
                      type="text"
                      value={formModal.data.transactionReference}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, transactionReference: e.target.value },
                        }))
                      }
                      placeholder="UPI123456789"
                      className="sf-control"
                    />
                  </div>

                  {/* LIVE FINANCIAL PREVIEW */}
                  <div className="sf-field is-full">
                    <div className="sf-finance-preview">
                      <span>
                        <strong>Total Quote:</strong> {formatINR(computedFinancials.total)}
                      </span>
                      <span style={{ color: '#047857' }}>
                        <strong>Total Paid:</strong> {formatINR(computedFinancials.paid)}
                      </span>
                      <span style={{ color: '#1E3A8A' }}>
                        <strong>Balance Due:</strong> {formatINR(computedFinancials.balance)}
                      </span>
                    </div>
                  </div>

                  {/* DESCRIPTION */}
                  <div className="sf-field is-full">
                    <label>Project Description</label>
                    <textarea
                      value={formModal.data.description}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, description: e.target.value },
                        }))
                      }
                      placeholder="Custom living room furniture"
                      className="sf-textarea"
                    />
                  </div>

                  {/* NOTES */}
                  <div className="sf-field is-full">
                    <label>Internal / Payment Notes</label>
                    <textarea
                      value={formModal.data.notes}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, notes: e.target.value },
                        }))
                      }
                      placeholder="Customer paid booking advance"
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
                <button type="submit" disabled={formModal.submitting} className="sf-primary-btn">
                  {formModal.submitting
                    ? 'Saving...'
                    : formModal.mode === 'create'
                    ? 'Create Project'
                    : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          2. VIEW PROJECT DETAILS MODAL
         ========================================================= */}
      {detailModal.open && detailModal.project && (() => {
        const detailFin = getProjectFinancials(detailModal.project);
        return (
          <div
            className="sf-modal-backdrop"
            onClick={() => setDetailModal({ open: false, loading: false, project: null })}
          >
            <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="sf-panel-top-bar" />
              <div className="sf-modal-head">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {detailModal.project.projectCode && (
                      <span className="sf-code-badge">{detailModal.project.projectCode}</span>
                    )}
                    <h3 className="sf-modal-title">{detailModal.project.projectName}</h3>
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
                  onClick={() => setDetailModal({ open: false, loading: false, project: null })}
                  className="sf-act-btn"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="sf-modal-body">
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: '10px',
                  }}
                >
                  <div
                    style={{
                      padding: '12px',
                      borderRadius: '12px',
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                    }}
                  >
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B' }}>
                      TOTAL VALUE
                    </div>
                    <div
                      style={{
                        fontSize: '16px',
                        fontWeight: 800,
                        color: '#0F172A',
                        marginTop: '3px',
                      }}
                    >
                      {formatINR(detailFin.totalAmt)}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '12px',
                      borderRadius: '12px',
                      background: '#ECFDF5',
                      border: '1px solid #A7F3D0',
                    }}
                  >
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#047857' }}>
                      TOTAL PAID (SYNCED)
                    </div>
                    <div
                      style={{
                        fontSize: '16px',
                        fontWeight: 800,
                        color: '#047857',
                        marginTop: '3px',
                      }}
                    >
                      {formatINR(detailFin.paidAmt)}
                    </div>
                    <div style={{ fontSize: '11px', color: '#065F46', marginTop: '2px' }}>
                      Advance: {formatINR(detailFin.advanceAmt)}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '12px',
                      borderRadius: '12px',
                      background: '#EFF6FF',
                      border: '1px solid #BFDBFE',
                    }}
                  >
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#1D4ED8' }}>
                      BALANCE DUE
                    </div>
                    <div
                      style={{
                        fontSize: '16px',
                        fontWeight: 800,
                        color: '#1E3A8A',
                        marginTop: '3px',
                      }}
                    >
                      {formatINR(detailFin.balanceAmt)}
                    </div>
                  </div>
                </div>

                <div className="sf-form-grid">
                  <div>
                    <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                      CLIENT
                    </div>
                    <div style={{ fontWeight: 700, marginTop: '3px', color: '#1D4ED8' }}>
                      {detailModal.project.clientName ||
                        clientMap[detailModal.project.clientId]?.name ||
                        '—'}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                      TYPE / PRIORITY / STATUS
                    </div>
                    <div style={{ fontWeight: 600, marginTop: '3px', fontSize: '13px' }}>
                      {detailModal.project.projectType} · {detailModal.project.priority} ·{' '}
                      {getStatusMeta(detailModal.project.status).label}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                      PAYMENT METHOD
                    </div>
                    <div style={{ fontWeight: 600, marginTop: '3px', fontSize: '13px' }}>
                      {detailModal.project.paymentMethod || '—'}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                      TRANSACTION REFERENCE
                    </div>
                    <div style={{ fontWeight: 700, marginTop: '3px', fontSize: '13px' }}>
                      {detailModal.project.transactionReference || '—'}
                    </div>
                  </div>

                  {detailModal.project.description && (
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
                          fontSize: '13px',
                          color: '#334155',
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {detailModal.project.description}
                      </div>
                    </div>
                  )}

                  {detailModal.project.notes && (
                    <div className="sf-field is-full">
                      <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                        NOTES
                      </div>
                      <div
                        style={{
                          marginTop: '4px',
                          padding: '10px 12px',
                          borderRadius: '10px',
                          background: '#FFFBEB',
                          border: '1px solid #FDE68A',
                          fontSize: '13px',
                          color: '#78350F',
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {detailModal.project.notes}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="sf-modal-foot">
                <button
                  type="button"
                  onClick={() => {
                    const target = detailModal.project;
                    setDetailModal({ open: false, loading: false, project: null });
                    openEditModal(target);
                  }}
                  className="sf-btn-secondary"
                >
                  Edit Project
                </button>
                <button
                  type="button"
                  onClick={() => setDetailModal({ open: false, loading: false, project: null })}
                  className="sf-primary-btn"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* =========================================================
          3. DELETE CONFIRMATION MODAL
         ========================================================= */}
      {deleteModal.open && deleteModal.project && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !deleteModal.submitting &&
            setDeleteModal({ open: false, project: null, submitting: false })
          }
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div className="sf-modal-head">
              <h3 className="sf-modal-title">Delete Project?</h3>
              <button
                type="button"
                onClick={() => setDeleteModal({ open: false, project: null, submitting: false })}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <p style={{ margin: 0, fontSize: '14px', color: '#475569', lineHeight: 1.55 }}>
                Are you sure you want to delete{' '}
                <strong style={{ color: '#0F172A' }}>{deleteModal.project.projectName}</strong>?
                This action cannot be undone.
              </p>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={deleteModal.submitting}
                onClick={() => setDeleteModal({ open: false, project: null, submitting: false })}
                className="sf-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteModal.submitting}
                onClick={handleDeleteProject}
                className="sf-btn-danger"
              >
                {deleteModal.submitting ? 'Deleting...' : 'Delete Project'}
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

export default ProjectManagementPage;