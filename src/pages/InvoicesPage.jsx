// src/pages/InvoicesPage.jsx
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Search,
  Plus,
  Filter,
  RefreshCw,
  FileText,
  Clock,
  CheckCircle2,
  XCircle,
  Send,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Phone,
  X,
  Loader2,
  Edit3,
  Eye,
  IndianRupee,
  UserCheck,
  FolderKanban,
  Receipt,
  CreditCard,
  BadgeCheck,
  Layers,
  FileDown,
  FileSpreadsheet,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const INVOICE_STATUS_OPTIONS = [
  { value: 'DRAFT', label: 'Draft', bg: '#F1F5F9', color: '#475569', border: '#CBD5E1' },
  { value: 'SENT', label: 'Sent', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  {
    value: 'PARTIALLY_PAID',
    label: 'Partially Paid',
    bg: '#FEFCE8',
    color: '#A16207',
    border: '#FEF08A',
  },
  { value: 'PAID', label: 'Paid', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
  { value: 'OVERDUE', label: 'Overdue', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
  { value: 'CANCELLED', label: 'Cancelled', bg: '#F8FAFC', color: '#64748B', border: '#E2E8F0' },
];

const PAYMENT_TYPE_OPTIONS = [
  { value: 'ADVANCE', label: 'Advance Payment' },
  { value: 'INSTALLMENT', label: 'Installment' },
  { value: 'FINAL_PAYMENT', label: 'Final Payment' },
  { value: 'OTHER', label: 'Other' },
];

const PAYMENT_METHOD_OPTIONS = [
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer (NEFT / RTGS / IMPS)' },
  { value: 'CASH', label: 'Cash' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'CARD', label: 'Card' },
  { value: 'OTHER', label: 'Other' },
];

function getTodayISO() {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDefaultDueDateISO(daysAhead = 15) {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysAhead);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createEmptyInvoiceForm() {
  return {
    clientId: '',
    projectId: '',
    invoiceDate: getTodayISO(),
    dueDate: getDefaultDueDateISO(15),
    subtotal: '',
    discount: '0',
    taxAmount: '0',
    notes: '',
  };
}

function createEmptyReceiptForm(invoice = null) {
  const balance = invoice
    ? Math.max(
        0,
        Number(
          invoice.balanceDue ??
            invoice.pendingAmount ??
            Number(invoice.totalAmount || 0) - Number(invoice.amountPaid || invoice.paidAmount || 0)
        )
      )
    : 0;

  return {
    invoiceId: invoice?.id || '',
    clientId: invoice?.clientId || '',
    projectId: invoice?.projectId || '',
    paymentType:
      Number(invoice?.amountPaid || invoice?.paidAmount || 0) === 0
        ? 'ADVANCE'
        : 'INSTALLMENT',
    amount: balance > 0 ? String(balance) : '',
    paymentMethod: 'UPI',
    transactionReference: '',
    status: 'SUCCESS',
  };
}

function getInvoiceStatusMeta(status) {
  return (
    INVOICE_STATUS_OPTIONS.find((s) => s.value === status) || {
      value: status || 'DRAFT',
      label: status || 'Draft',
      bg: '#F1F5F9',
      color: '#475569',
      border: '#CBD5E1',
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

function toInputDate(dateStr) {
  if (!dateStr) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return '';
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function extractFilenameFromDisposition(headerValue, fallbackName) {
  if (!headerValue) return fallbackName;
  const utf8Match = headerValue.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].replace(/["']/g, '').trim());
    } catch {
      return utf8Match[1].replace(/["']/g, '').trim();
    }
  }
  const plainMatch = headerValue.match(/filename=([^;]+)/i);
  if (plainMatch?.[1]) {
    return plainMatch[1].replace(/["']/g, '').trim();
  }
  return fallbackName;
}

export function InvoicesPage({
  authBasePath = '/auth',
  financeBasePath = '/finance',
  clientsBasePath = '/clients',
  projectsBasePath = '/projects',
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

  // Finance Summary KPIs -> GET /api/finance/summary
  const [summary, setSummary] = useState({
    totalInvoices: 0,
    invoicedAmount: 0,
    receivedAmount: 0,
    refundedAmount: 0,
    netReceived: 0,
    outstandingInvoices: 0,
    pendingRefunds: 0,
  });

  // Lookup Data (Active Clients & Projects)
  const [clientOptions, setClientOptions] = useState([]);
  const [projectOptions, setProjectOptions] = useState([]);
  const [loadingLookups, setLoadingLookups] = useState(false);

  // Custom Searchable Active Client Dropdown State
  const [clientDropdownOpen, setClientDropdownOpen] = useState(false);
  const [clientSearchTerm, setClientSearchTerm] = useState('');
  const clientPickerRef = useRef(null);

  // Custom Searchable Project Dropdown State
  const [projectDropdownOpen, setProjectDropdownOpen] = useState(false);
  const [projectSearchTerm, setProjectSearchTerm] = useState('');
  const projectPickerRef = useRef(null);

  // Invoices List State -> GET /api/finance/invoices
  const [invoices, setInvoices] = useState([]);
  const [pagination, setPagination] = useState({
    page: 0,
    size: 10,
    total: 0,
    totalPages: 0,
  });
  const [loadingList, setLoadingList] = useState(false);

  // Export Loading State (`{ invoiceId, format: 'pdf' | 'excel' } | null`)
  const [exportingState, setExportingState] = useState(null);

  // Query Filters
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [clientIdFilter, setClientIdFilter] = useState('');
  const [projectIdFilter, setProjectIdFilter] = useState('');

  // Toast Notification
  const [toast, setToast] = useState(null);

  // Create / Edit Invoice Modal -> POST /api/finance/invoices | PUT /api/finance/invoices/:id
  const [formModal, setFormModal] = useState({
    open: false,
    mode: 'create', // 'create' | 'edit'
    invoiceId: null,
    invoiceNumber: '',
    status: 'DRAFT',
    data: createEmptyInvoiceForm(),
    submitting: false,
  });

  // View Invoice Details Modal -> GET /api/finance/invoices/:id + GET /api/finance/receipts?invoiceId=
  const [detailModal, setDetailModal] = useState({
    open: false,
    loading: false,
    invoice: null,
    receipts: [],
    updatingStatus: false,
  });

  // Record Payment Receipt Modal -> POST /api/finance/receipts
  const [receiptModal, setReceiptModal] = useState({
    open: false,
    invoice: null,
    data: createEmptyReceiptForm(),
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

  // Outside click handlers for custom client/project dropdowns
  useEffect(() => {
    if (!clientDropdownOpen && !projectDropdownOpen) return;
    const handleOutside = (e) => {
      if (clientPickerRef.current && !clientPickerRef.current.contains(e.target)) {
        setClientDropdownOpen(false);
      }
      if (projectPickerRef.current && !projectPickerRef.current.contains(e.target)) {
        setProjectDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [clientDropdownOpen, projectDropdownOpen]);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPagination((prev) => ({ ...prev, page: 0 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetch Clients & Projects for dropdown selectors and filters
  const fetchLookups = useCallback(async () => {
    setLoadingLookups(true);
    try {
      const [clientsRes, projectsRes] = await Promise.all([
        api.get(clientsBasePath, {
          headers: getAuthHeaders(),
          params: { page: 0, size: 200, sortBy: 'name', direction: 'ASC' },
        }),
        api.get(projectsBasePath, {
          headers: getAuthHeaders(),
          params: { page: 0, size: 200, sortBy: 'createdAt', direction: 'DESC' },
        }),
      ]);

      if (clientsRes.data?.success) {
        setClientOptions(clientsRes.data.data || clientsRes.data.clients || []);
      }
      if (projectsRes.data?.success) {
        setProjectOptions(projectsRes.data.data || projectsRes.data.projects || []);
      }
    } catch {
      // Non-blocking fallback
    } finally {
      setLoadingLookups(false);
    }
  }, [clientsBasePath, projectsBasePath, getAuthHeaders]);

  // Fetch Finance Summary -> GET /api/finance/summary
  const fetchSummary = useCallback(async () => {
    try {
      const res = await api.get(`${financeBasePath}/summary`, {
        headers: getAuthHeaders(),
      });
      if (res.data?.success && res.data?.data) {
        setSummary(res.data.data);
      } else if (res.data && typeof res.data.totalInvoices !== 'undefined') {
        setSummary(res.data);
      }
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
    }
  }, [financeBasePath, getAuthHeaders, handleUnauthorized]);

  // Fetch Paginated Invoices -> GET /api/finance/invoices
  const fetchInvoices = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = {
        page: pagination.page,
        size: pagination.size,
      };
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter) params.status = statusFilter;
      if (clientIdFilter) params.clientId = clientIdFilter;
      if (projectIdFilter) params.projectId = projectIdFilter;

      const res = await api.get(`${financeBasePath}/invoices`, {
        headers: getAuthHeaders(),
        params,
      });

      if (res.data?.success) {
        setInvoices(res.data.data || res.data.invoices || []);
        if (res.data.pagination) {
          setPagination((prev) => ({ ...prev, ...res.data.pagination }));
        }
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load invoices');
      }
    } finally {
      setLoadingList(false);
    }
  }, [
    financeBasePath,
    getAuthHeaders,
    pagination.page,
    pagination.size,
    debouncedSearch,
    statusFilter,
    clientIdFilter,
    projectIdFilter,
    handleUnauthorized,
    showToast,
  ]);

  useEffect(() => {
    if (!verifying) {
      fetchSummary();
      fetchLookups();
    }
  }, [verifying, fetchSummary, fetchLookups]);

  useEffect(() => {
    if (!verifying) {
      fetchInvoices();
    }
  }, [verifying, fetchInvoices]);

  const refreshAll = () => {
    fetchSummary();
    fetchLookups();
    fetchInvoices();
  };

  // Lookup Maps
  const clientMap = useMemo(() => {
    const map = {};
    clientOptions.forEach((c) => {
      map[c.id] = c;
    });
    return map;
  }, [clientOptions]);

  const projectMap = useMemo(() => {
    const map = {};
    projectOptions.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [projectOptions]);

  // Active clients for custom dropdown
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

  // Projects filtered by selected client (if chosen) & search query
  const filteredProjectsForPicker = useMemo(() => {
    let list = projectOptions;
    if (formModal.data.clientId) {
      const clientSpecific = list.filter((p) => p.clientId === formModal.data.clientId);
      if (clientSpecific.length > 0) {
        list = clientSpecific;
      }
    }
    const q = projectSearchTerm.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) => {
      const name = (p.projectName || '').toLowerCase();
      const code = (p.projectCode || '').toLowerCase();
      const clientName = (p.clientName || '').toLowerCase();
      return name.includes(q) || code.includes(q) || clientName.includes(q);
    });
  }, [projectOptions, formModal.data.clientId, projectSearchTerm]);

  const selectedFormClient = formModal.data.clientId
    ? clientMap[formModal.data.clientId] || null
    : null;

  const selectedFormProject = formModal.data.projectId
    ? projectMap[formModal.data.projectId] || null
    : null;

  // Live Invoice Total Calculation
  const computedInvoiceTotals = useMemo(() => {
    const subtotal = Math.max(0, Number(formModal.data.subtotal || 0));
    const discount = Math.max(0, Number(formModal.data.discount || 0));
    const taxAmount = Math.max(0, Number(formModal.data.taxAmount || 0));
    const totalAmount = Math.max(0, subtotal - discount + taxAmount);
    return { subtotal, discount, taxAmount, totalAmount };
  }, [formModal.data.subtotal, formModal.data.discount, formModal.data.taxAmount]);

  const handleSidebarSelect = (item) => {
    if (item.id === 'invoices') return;
    if (item.path) {
      navigate(item.path);
    }
  };

  const handleLogout = async () => {
    await logoutSession(authBasePath);
    navigate('/login', { replace: true });
  };

  // =========================================================
  // EXPORT INVOICE HANDLERS (PDF & EXCEL)
  // GET /api/finance/invoices/:id/export/pdf
  // GET /api/finance/invoices/:id/export/excel
  // =========================================================

  const handleExportInvoice = async (inv, format) => {
    if (!inv?.id) return;
    if (exportingState) return;

    const isPdf = format === 'pdf';
    const endpoint = isPdf
      ? `${financeBasePath}/invoices/${inv.id}/export/pdf`
      : `${financeBasePath}/invoices/${inv.id}/export/excel`;

    const safeNumber = (inv.invoiceNumber || inv.id).replace(/[^a-zA-Z0-9-_]/g, '_');
    const fallbackFilename = isPdf ? `${safeNumber}.pdf` : `${safeNumber}.xlsx`;

    setExportingState({ invoiceId: inv.id, format });

    try {
      const res = await api.get(endpoint, {
        headers: {
          ...getAuthHeaders(),
          Accept: isPdf
            ? 'application/pdf'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
        responseType: 'blob',
      });

      const contentType =
        res.headers?.['content-type'] ||
        (isPdf
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

      // Handle server JSON error returned inside a blob
      if (contentType.includes('application/json')) {
        const text = await res.data.text();
        let errorMsg = `Failed to export invoice ${isPdf ? 'PDF' : 'Excel'}`;
        try {
          const parsed = JSON.parse(text);
          if (parsed?.message) errorMsg = parsed.message;
        } catch {
          // ignore JSON parse error
        }
        showToast('error', errorMsg);
        return;
      }

      const filename = extractFilenameFromDisposition(
        res.headers?.['content-disposition'],
        fallbackFilename
      );

      const blob = new Blob([res.data], { type: contentType });
      const blobUrl = window.URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => {
        window.URL.revokeObjectURL(blobUrl);
      }, 2000);

      showToast(
        'success',
        `Downloaded ${inv.invoiceNumber || 'Invoice'} as ${isPdf ? 'PDF' : 'Excel'}`
      );
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }

      let errMsg = `Failed to download invoice ${isPdf ? 'PDF' : 'Excel'}`;
      if (err?.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const parsed = JSON.parse(text);
          if (parsed?.message) errMsg = parsed.message;
        } catch {
          // ignore
        }
      } else if (err?.response?.data?.message) {
        errMsg = err.response.data.message;
      }
      showToast('error', errMsg);
    } finally {
      setExportingState(null);
    }
  };

  // =========================================================
  // INVOICE CRUD & WORKFLOW HANDLERS
  // =========================================================

  const openCreateModal = () => {
    const base = createEmptyInvoiceForm();
    if (clientIdFilter && activeClientOptions.some((c) => c.id === clientIdFilter)) {
      base.clientId = clientIdFilter;
    }
    if (projectIdFilter && projectMap[projectIdFilter]) {
      const proj = projectMap[projectIdFilter];
      base.projectId = proj.id;
      if (!base.clientId && proj.clientId) base.clientId = proj.clientId;
      if (proj.totalAmount) base.subtotal = String(proj.totalAmount);
    }
    setClientSearchTerm('');
    setProjectSearchTerm('');
    setClientDropdownOpen(false);
    setProjectDropdownOpen(false);
    setFormModal({
      open: true,
      mode: 'create',
      invoiceId: null,
      invoiceNumber: '',
      status: 'DRAFT',
      data: base,
      submitting: false,
    });
  };

  const openEditModal = async (inv) => {
    setClientSearchTerm('');
    setProjectSearchTerm('');
    setClientDropdownOpen(false);
    setProjectDropdownOpen(false);

    setFormModal({
      open: true,
      mode: 'edit',
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber || '',
      status: inv.status || 'DRAFT',
      data: {
        clientId: inv.clientId || '',
        projectId: inv.projectId || '',
        invoiceDate: toInputDate(inv.invoiceDate) || getTodayISO(),
        dueDate: toInputDate(inv.dueDate) || '',
        subtotal:
          inv.subtotal !== null && inv.subtotal !== undefined ? String(inv.subtotal) : '',
        discount:
          inv.discount !== null && inv.discount !== undefined ? String(inv.discount) : '0',
        taxAmount:
          inv.taxAmount !== null && inv.taxAmount !== undefined ? String(inv.taxAmount) : '0',
        notes: inv.notes || '',
      },
      submitting: false,
    });

    try {
      const res = await api.get(`${financeBasePath}/invoices/${inv.id}`, {
        headers: getAuthHeaders(),
      });
      const full = res.data?.data || res.data;
      if (full && full.id) {
        setFormModal((prev) => ({
          ...prev,
          invoiceNumber: full.invoiceNumber || prev.invoiceNumber,
          status: full.status || prev.status,
          data: {
            clientId: full.clientId || '',
            projectId: full.projectId || '',
            invoiceDate: toInputDate(full.invoiceDate) || getTodayISO(),
            dueDate: toInputDate(full.dueDate) || '',
            subtotal:
              full.subtotal !== null && full.subtotal !== undefined ? String(full.subtotal) : '',
            discount:
              full.discount !== null && full.discount !== undefined ? String(full.discount) : '0',
            taxAmount:
              full.taxAmount !== null && full.taxAmount !== undefined
                ? String(full.taxAmount)
                : '0',
            notes: full.notes || '',
          },
        }));
      }
    } catch {
      // Keep row data if fetch fails
    }
  };

  const handleSelectActiveClient = (client) => {
    setFormModal((prev) => {
      const currentProj = prev.data.projectId ? projectMap[prev.data.projectId] : null;
      const keepProject = currentProj && currentProj.clientId === client.id;
      return {
        ...prev,
        data: {
          ...prev.data,
          clientId: client.id,
          projectId: keepProject ? prev.data.projectId : '',
        },
      };
    });
    setClientDropdownOpen(false);
    setClientSearchTerm('');
  };

  const handleSelectProject = (proj) => {
    setFormModal((prev) => ({
      ...prev,
      data: {
        ...prev.data,
        projectId: proj.id,
        clientId: proj.clientId || prev.data.clientId,
        subtotal:
          prev.data.subtotal === '' && proj.totalAmount
            ? String(proj.totalAmount)
            : prev.data.subtotal,
      },
    }));
    setProjectDropdownOpen(false);
    setProjectSearchTerm('');
  };

  // POST /api/finance/invoices or PUT /api/finance/invoices/:id
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const { mode, invoiceId, data } = formModal;

    if (mode === 'create' && !data.clientId) {
      showToast('error', 'Please select an active client.');
      return;
    }
    if (mode === 'create' && !data.projectId) {
      showToast('error', 'Please select a project for this invoice.');
      return;
    }
    if (data.subtotal === '' || Number(data.subtotal) < 0) {
      showToast('error', 'Please enter a valid subtotal amount.');
      return;
    }
    if (!data.dueDate) {
      showToast('error', 'Due date is required.');
      return;
    }

    const { subtotal, discount, taxAmount, totalAmount } = computedInvoiceTotals;

    setFormModal((prev) => ({ ...prev, submitting: true }));

    try {
      if (mode === 'create') {
        const payload = {
          clientId: data.clientId,
          projectId: data.projectId,
          subtotal,
          discount,
          taxAmount,
          totalAmount,
          dueDate: data.dueDate,
          notes: data.notes.trim() || null,
        };
        const res = await api.post(`${financeBasePath}/invoices`, payload, {
          headers: getAuthHeaders(),
        });
        showToast(
          'success',
          res.data?.message ||
            `Invoice ${res.data?.data?.invoiceNumber || ''} created successfully`
        );
      } else {
        const payload = {
          invoiceDate: data.invoiceDate || getTodayISO(),
          dueDate: data.dueDate,
          subtotal,
          discount,
          taxAmount,
          totalAmount,
          notes: data.notes.trim() || null,
        };
        const res = await api.put(`${financeBasePath}/invoices/${invoiceId}`, payload, {
          headers: getAuthHeaders(),
        });
        showToast('success', res.data?.message || 'Draft invoice updated successfully');
      }

      setFormModal((prev) => ({ ...prev, open: false, submitting: false }));
      refreshAll();
    } catch (err) {
      setFormModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to save invoice');
    }
  };

  // GET /api/finance/invoices/:id + GET /api/finance/receipts?invoiceId=
  const openDetailModal = async (inv) => {
    setDetailModal({
      open: true,
      loading: true,
      invoice: inv,
      receipts: [],
      updatingStatus: false,
    });

    try {
      const [invRes, recRes] = await Promise.all([
        api.get(`${financeBasePath}/invoices/${inv.id}`, {
          headers: getAuthHeaders(),
        }),
        api
          .get(`${financeBasePath}/receipts`, {
            headers: getAuthHeaders(),
            params: { invoiceId: inv.id, page: 0, size: 50 },
          })
          .catch(() => null),
      ]);

      const fullInvoice = invRes.data?.data || invRes.data || inv;
      const linkedReceipts = recRes?.data?.data || recRes?.data?.receipts || [];

      setDetailModal({
        open: true,
        loading: false,
        invoice: fullInvoice,
        receipts: linkedReceipts,
        updatingStatus: false,
      });
    } catch (err) {
      setDetailModal({
        open: true,
        loading: false,
        invoice: inv,
        receipts: [],
        updatingStatus: false,
      });
      showToast('error', err?.response?.data?.message || 'Could not load complete invoice details');
    }
  };

  // PATCH /api/finance/invoices/:id/status
  const handleStatusChange = async (inv, newStatus, inDetailModal = false) => {
    if (!inv || inv.status === newStatus) return;

    if (inDetailModal) {
      setDetailModal((prev) => ({ ...prev, updatingStatus: true }));
    }

    try {
      const res = await api.patch(
        `${financeBasePath}/invoices/${inv.id}/status`,
        { status: newStatus },
        { headers: getAuthHeaders() }
      );
      showToast(
        'success',
        res.data?.message || `Invoice marked as ${getInvoiceStatusMeta(newStatus).label}`
      );

      if (inDetailModal) {
        setDetailModal((prev) => ({
          ...prev,
          updatingStatus: false,
          invoice: res.data?.data
            ? { ...prev.invoice, ...res.data.data }
            : { ...prev.invoice, status: newStatus },
        }));
      }
      refreshAll();
    } catch (err) {
      if (inDetailModal) {
        setDetailModal((prev) => ({ ...prev, updatingStatus: false }));
      }
      showToast('error', err?.response?.data?.message || 'Failed to update invoice status');
    }
  };

  // Open Record Payment Receipt Modal -> POST /api/finance/receipts
  const openReceiptModal = (inv) => {
    setReceiptModal({
      open: true,
      invoice: inv,
      data: createEmptyReceiptForm(inv),
      submitting: false,
    });
  };

  const handleReceiptSubmit = async (e) => {
    e.preventDefault();
    const { invoice, data } = receiptModal;

    const amt = Number(data.amount || 0);
    if (!amt || amt <= 0) {
      showToast('error', 'Please enter a valid payment amount greater than ₹0.');
      return;
    }

    setReceiptModal((prev) => ({ ...prev, submitting: true }));

    const payload = {
      invoiceId: data.invoiceId,
      clientId: data.clientId,
      projectId: data.projectId,
      paymentType: data.paymentType,
      amount: amt,
      paymentMethod: data.paymentMethod,
      transactionReference: data.transactionReference.trim() || null,
      status: 'SUCCESS',
    };

    try {
      const res = await api.post(`${financeBasePath}/receipts`, payload, {
        headers: getAuthHeaders(),
      });
      const generatedReceiptNo = res.data?.data?.receiptNumber;
      showToast(
        'success',
        res.data?.message ||
          `Payment of ${formatINR(amt)} recorded${
            generatedReceiptNo ? ` (${generatedReceiptNo})` : ''
          }`
      );
      setReceiptModal({
        open: false,
        invoice: null,
        data: createEmptyReceiptForm(),
        submitting: false,
      });

      if (detailModal.open && detailModal.invoice?.id === invoice?.id) {
        openDetailModal(invoice);
      }
      refreshAll();
    } catch (err) {
      setReceiptModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to record payment receipt');
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setClientIdFilter('');
    setProjectIdFilter('');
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
          Loading Invoices & Billing Workspace...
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
          white-space: nowrap;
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

        /* FINANCE SUMMARY KPI CARDS (GET /api/finance/summary) */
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
          grid-template-columns: 2fr 1.1fr 1.25fr 1.25fr 0.75fr;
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

        /* CUSTOM SEARCHABLE DROPDOWN PICKER */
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
          min-width: 1180px;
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

        .sf-act-btn.is-pay:hover:not(:disabled) {
          background: #ECFDF5;
          border-color: #6EE7B7;
          color: #047857;
        }

        .sf-act-btn.is-pdf:hover:not(:disabled) {
          background: #FEF2F2;
          border-color: #FECACA;
          color: #B91C1C;
        }

        .sf-act-btn.is-excel:hover:not(:disabled) {
          background: #ECFDF5;
          border-color: #A7F3D0;
          color: #047857;
        }

        .sf-act-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }

        .sf-export-btn {
          height: 36px;
          padding: 0 12px;
          border-radius: 9px;
          font-size: 12.5px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
          transition: all 0.15s ease;
          white-space: nowrap;
        }

        .sf-export-btn.is-pdf {
          border: 1px solid #FECACA;
          background: #FEF2F2;
          color: #B91C1C;
        }

        .sf-export-btn.is-pdf:hover:not(:disabled) {
          background: #FEE2E2;
        }

        .sf-export-btn.is-excel {
          border: 1px solid #A7F3D0;
          background: #ECFDF5;
          color: #047857;
        }

        .sf-export-btn.is-excel:hover:not(:disabled) {
          background: #D1FAE5;
        }

        .sf-export-btn:disabled {
          opacity: 0.55;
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
          max-width: 520px;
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
          min-height: 74px;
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
        activeId="invoices"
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
              <h1 className="sf-page-title">Invoices & Client Billing</h1>
              <p className="sf-page-sub">
                Generate project invoices, export PDF & Excel statements, track balances due, and
                record payment receipts.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button
              type="button"
              onClick={() => navigate('/dashboard/finance/receipts')}
              className="sf-icon-btn"
            >
              <Receipt size={15} />
              <span>Receipts</span>
            </button>
            <button type="button" onClick={refreshAll} className="sf-icon-btn" title="Refresh">
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
            <button type="button" onClick={openCreateModal} className="sf-primary-btn">
              <Plus size={17} strokeWidth={2.5} />
              <span>New Invoice</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* FINANCE SUMMARY KPI CARDS (GET /api/finance/summary) */}
          <section className="sf-kpi-grid">
            <div
              className={`sf-kpi-card ${statusFilter === '' ? 'is-active-filter' : ''}`}
              onClick={() => {
                setStatusFilter('');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Show all invoices"
            >
              <div className="sf-kpi-head">
                <span>Total Invoices</span>
                <FileText size={15} color="#2563EB" />
              </div>
              <div className="sf-kpi-val">{summary.totalInvoices ?? 0}</div>
              <div className="sf-kpi-sub">Invoiced: {formatINR(summary.invoicedAmount)}</div>
            </div>

            <div
              className={`sf-kpi-card ${statusFilter === 'PAID' ? 'is-active-filter' : ''}`}
              onClick={() => {
                setStatusFilter('PAID');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Filter Paid invoices"
            >
              <div className="sf-kpi-head">
                <span>Net Received</span>
                <BadgeCheck size={15} color="#059669" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#047857' }}>
                {formatINR(summary.netReceived ?? summary.receivedAmount)}
              </div>
              <div className="sf-kpi-sub">
                Gross: {formatINR(summary.receivedAmount)} · Refunded:{' '}
                {formatINR(summary.refundedAmount)}
              </div>
            </div>

            <div
              className={`sf-kpi-card ${statusFilter === 'SENT' ? 'is-active-filter' : ''}`}
              onClick={() => {
                setStatusFilter('SENT');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="View outstanding invoices"
            >
              <div className="sf-kpi-head">
                <span>Outstanding Invoices</span>
                <Clock size={15} color="#D97706" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#B45309' }}>
                {summary.outstandingInvoices ?? 0}
              </div>
              <div className="sf-kpi-sub">Awaiting full settlement</div>
            </div>

            <div
              className="sf-kpi-card"
              onClick={() => navigate('/dashboard/finance/refunds')}
              title="Open Refunds page"
            >
              <div className="sf-kpi-head">
                <span>Pending Refunds</span>
                <IndianRupee size={15} color="#DC2626" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#B91C1C' }}>
                {summary.pendingRefunds ?? 0}
              </div>
              <div className="sf-kpi-sub">Click to review refund queue</div>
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
              <span>All Invoices</span>
            </button>
            {INVOICE_STATUS_OPTIONS.map((st) => (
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

          {/* MAIN INVOICES DIRECTORY PANEL */}
          <section className="sf-panel">
            <div className="sf-panel-top-bar" />

            {/* TOOLBAR */}
            <div className="sf-toolbar">
              <div className="sf-toolbar-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Layers size={16} color="#2563EB" />
                  <span style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A' }}>
                    Invoices Ledger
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
                    placeholder="Search invoice #, client name, project..."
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
                  {INVOICE_STATUS_OPTIONS.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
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
                  value={projectIdFilter}
                  onChange={(e) => {
                    setProjectIdFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 0 }));
                  }}
                  className="sf-control"
                >
                  <option value="">All Projects</option>
                  {projectOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.projectCode ? `${p.projectCode} — ` : ''}
                      {p.projectName}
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

            {/* DATA TABLE (GET /api/finance/invoices) */}
            <div className="sf-table-wrap">
              <table className="sf-table">
                <thead>
                  <tr>
                    <th>Invoice # & Dates</th>
                    <th>Client</th>
                    <th>Project</th>
                    <th>Breakdown (Sub / Disc / Tax)</th>
                    <th>Payment Progress</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions & Export</th>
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
                          Loading invoices...
                        </div>
                      </td>
                    </tr>
                  ) : invoices.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '48px 16px' }}>
                        <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '15px' }}>
                          No invoices found
                        </div>
                        <div style={{ color: '#64748B', fontSize: '13px', marginTop: '4px' }}>
                          Click New Invoice to generate a billing statement for a client project.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    invoices.map((inv) => {
                      const st = getInvoiceStatusMeta(inv.status);
                      const fallbackClient = inv.clientId ? clientMap[inv.clientId] : null;
                      const fallbackProject = inv.projectId ? projectMap[inv.projectId] : null;

                      const displayClientName =
                        inv.clientName || fallbackClient?.name || 'Unknown Client';
                      const displayClientPhone =
                        inv.clientPhone || fallbackClient?.phone || '';
                      const displayProjectName =
                        inv.projectName || fallbackProject?.projectName || '—';
                      const displayProjectCode =
                        inv.projectCode || fallbackProject?.projectCode || '';

                      const totalAmt = Number(inv.totalAmount || 0);
                      const paidAmt = Number(inv.amountPaid ?? inv.paidAmount ?? 0);
                      const balanceAmt =
                        inv.balanceDue !== null && inv.balanceDue !== undefined
                          ? Number(inv.balanceDue)
                          : Math.max(0, totalAmt - paidAmt);
                      const paidRatio =
                        totalAmt > 0 ? Math.min(100, Math.round((paidAmt / totalAmt) * 100)) : 0;

                      const canRecordPayment =
                        inv.status !== 'PAID' &&
                        inv.status !== 'CANCELLED' &&
                        balanceAmt > 0;

                      const isExportingPdf =
                        exportingState?.invoiceId === inv.id && exportingState?.format === 'pdf';
                      const isExportingExcel =
                        exportingState?.invoiceId === inv.id &&
                        exportingState?.format === 'excel';

                      return (
                        <tr key={inv.id}>
                          <td>
                            <span className="sf-code-badge">
                              {inv.invoiceNumber || 'INV-NEW'}
                            </span>
                            <div style={{ fontSize: '12px', color: '#475569', marginTop: '5px' }}>
                              <span style={{ fontWeight: 700, color: '#0F172A' }}>Issued:</span>{' '}
                              {formatDate(inv.invoiceDate || inv.createdAt)}
                            </div>
                            <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
                              <span style={{ fontWeight: 700, color: '#0F172A' }}>Due:</span>{' '}
                              {formatDate(inv.dueDate)}
                            </div>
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

                          <td>
                            <div
                              style={{
                                fontWeight: 700,
                                color: '#0F172A',
                                fontSize: '13px',
                              }}
                            >
                              {displayProjectName}
                            </div>
                            {displayProjectCode && (
                              <div
                                style={{
                                  fontSize: '11.5px',
                                  color: '#64748B',
                                  marginTop: '2px',
                                }}
                              >
                                {displayProjectCode}
                              </div>
                            )}
                          </td>

                          <td>
                            <div style={{ fontSize: '12px', color: '#475569' }}>
                              Sub: <strong>{formatINR(inv.subtotal)}</strong>
                            </div>
                            <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                              Disc: -{formatINR(inv.discount)} · Tax: +{formatINR(inv.taxAmount)}
                            </div>
                          </td>

                          <td style={{ minWidth: '195px' }}>
                            <div style={{ fontWeight: 800, color: '#0F172A', fontSize: '13.5px' }}>
                              {formatINR(totalAmt)}
                            </div>
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                fontSize: '11.5px',
                                marginTop: '2px',
                              }}
                            >
                              <span style={{ color: '#047857', fontWeight: 700 }}>
                                Paid: {formatINR(paidAmt)}
                              </span>
                              <span
                                style={{
                                  color: balanceAmt > 0 ? '#B91C1C' : '#64748B',
                                  fontWeight: 700,
                                }}
                              >
                                Due: {formatINR(balanceAmt)}
                              </span>
                            </div>
                            <div className="sf-progress-track">
                              <div
                                className="sf-progress-fill"
                                style={{ width: `${paidRatio}%` }}
                              />
                            </div>
                          </td>

                          <td>
                            <select
                              value={inv.status}
                              onChange={(e) => handleStatusChange(inv, e.target.value)}
                              className="sf-status-select"
                              style={{
                                backgroundColor: st.bg,
                                color: st.color,
                                border: `1px solid ${st.border}`,
                              }}
                              title="Change invoice status"
                            >
                              {INVOICE_STATUS_OPTIONS.map((opt) => (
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

                          <td>
                            <div className="sf-row-actions" style={{ justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                onClick={() => openDetailModal(inv)}
                                className="sf-act-btn"
                                title="View Invoice & Payment History"
                              >
                                <Eye size={15} />
                              </button>

                              {/* GET /api/finance/invoices/:id/export/pdf */}
                              <button
                                type="button"
                                disabled={Boolean(exportingState)}
                                onClick={() => handleExportInvoice(inv, 'pdf')}
                                className="sf-act-btn is-pdf"
                                title="Download Invoice PDF"
                              >
                                {isExportingPdf ? (
                                  <Loader2
                                    size={14}
                                    style={{ animation: 'spin 0.85s linear infinite' }}
                                  />
                                ) : (
                                  <FileDown size={15} />
                                )}
                              </button>

                              {/* GET /api/finance/invoices/:id/export/excel */}
                              <button
                                type="button"
                                disabled={Boolean(exportingState)}
                                onClick={() => handleExportInvoice(inv, 'excel')}
                                className="sf-act-btn is-excel"
                                title="Download Invoice Excel Workbook"
                              >
                                {isExportingExcel ? (
                                  <Loader2
                                    size={14}
                                    style={{ animation: 'spin 0.85s linear infinite' }}
                                  />
                                ) : (
                                  <FileSpreadsheet size={15} />
                                )}
                              </button>

                              {inv.status === 'DRAFT' && (
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(inv, 'SENT')}
                                  className="sf-act-btn"
                                  title="Mark Invoice as Sent"
                                >
                                  <Send size={14} />
                                </button>
                              )}

                              {canRecordPayment && (
                                <button
                                  type="button"
                                  onClick={() => openReceiptModal(inv)}
                                  className="sf-act-btn is-pay"
                                  title="Record Payment Receipt"
                                >
                                  <Receipt size={15} />
                                </button>
                              )}

                              {inv.status === 'DRAFT' && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(inv)}
                                  className="sf-act-btn"
                                  title="Edit Draft Invoice"
                                >
                                  <Edit3 size={15} />
                                </button>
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

            {/* PAGINATION FOOTER */}
            <div className="sf-pagination-bar">
              <div>
                Showing page <strong>{(pagination.page ?? 0) + 1}</strong> of{' '}
                <strong>{Math.max(pagination.totalPages ?? 1, 1)}</strong> (
                {pagination.total ?? 0} total invoices)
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

      {/* MOBILE BOTTOM-RIGHT FLOATING NEW INVOICE BUTTON */}
      <button
        type="button"
        onClick={openCreateModal}
        className="sf-mobile-fab"
        aria-label="Create New Invoice"
      >
        <span className="sf-mobile-fab-icon">
          <Plus size={18} strokeWidth={2.75} />
        </span>
        <span>New Invoice</span>
      </button>

      {/* =========================================================
          1. CREATE / EDIT DRAFT INVOICE MODAL (POST / PUT /api/finance/invoices)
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
                <h3 className="sf-modal-title">
                  {formModal.mode === 'create'
                    ? 'Create New Invoice'
                    : `Edit Draft Invoice ${formModal.invoiceNumber || ''}`}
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
                  {/* ACTIVE CLIENT SELECTOR (Create mode) */}
                  {formModal.mode === 'create' ? (
                    <>
                      <div className="sf-field is-full" ref={clientPickerRef}>
                        <label>Select Active Client *</label>
                        <div className="sf-custom-picker">
                          <button
                            type="button"
                            onClick={() => {
                              setProjectDropdownOpen(false);
                              setClientDropdownOpen((prev) => !prev);
                            }}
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
                                <span
                                  style={{ fontSize: '13px', fontWeight: 600, color: '#64748B' }}
                                >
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
                                {loadingLookups ? (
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

                      {/* PROJECT SELECTOR */}
                      <div className="sf-field is-full" ref={projectPickerRef}>
                        <label>Select Project *</label>
                        <div className="sf-custom-picker">
                          <button
                            type="button"
                            onClick={() => {
                              setClientDropdownOpen(false);
                              setProjectDropdownOpen((prev) => !prev);
                            }}
                            className={`sf-picker-trigger ${projectDropdownOpen ? 'is-open' : ''}`}
                          >
                            {selectedFormProject ? (
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '10px',
                                  minWidth: 0,
                                }}
                              >
                                <span className="sf-picker-avatar">
                                  <FolderKanban size={15} />
                                </span>
                                <div style={{ minWidth: 0 }}>
                                  <div
                                    style={{
                                      fontWeight: 700,
                                      fontSize: '13.5px',
                                      color: '#0F172A',
                                    }}
                                  >
                                    {selectedFormProject.projectName}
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
                                    {selectedFormProject.projectCode && (
                                      <span className="sf-code-badge" style={{ padding: '0 5px' }}>
                                        {selectedFormProject.projectCode}
                                      </span>
                                    )}
                                    {selectedFormProject.totalAmount !== undefined && (
                                      <span>
                                        Order Value: {formatINR(selectedFormProject.totalAmount)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
                                <FolderKanban size={16} color="#2563EB" />
                                <span
                                  style={{ fontSize: '13px', fontWeight: 600, color: '#64748B' }}
                                >
                                  Choose project to invoice...
                                </span>
                              </div>
                            )}

                            <ChevronDown size={16} color="#64748B" />
                          </button>

                          {projectDropdownOpen && (
                            <div className="sf-picker-menu">
                              <div className="sf-picker-menu-head">
                                <div className="sf-input-wrap">
                                  <Search size={14} className="sf-input-icon" />
                                  <input
                                    type="text"
                                    autoFocus
                                    value={projectSearchTerm}
                                    onChange={(e) => setProjectSearchTerm(e.target.value)}
                                    placeholder="Search project by name or code..."
                                    className="sf-control has-icon"
                                    style={{ background: '#FFFFFF' }}
                                  />
                                </div>
                              </div>

                              <div className="sf-picker-menu-list">
                                {filteredProjectsForPicker.length === 0 ? (
                                  <div
                                    style={{
                                      padding: '16px',
                                      textAlign: 'center',
                                      fontSize: '13px',
                                      color: '#64748B',
                                    }}
                                  >
                                    No projects found.
                                  </div>
                                ) : (
                                  filteredProjectsForPicker.map((proj) => {
                                    const isChosen = formModal.data.projectId === proj.id;
                                    return (
                                      <button
                                        key={proj.id}
                                        type="button"
                                        onClick={() => handleSelectProject(proj)}
                                        className={`sf-picker-option ${
                                          isChosen ? 'is-selected' : ''
                                        }`}
                                      >
                                        <div>
                                          <div
                                            style={{
                                              fontWeight: 700,
                                              fontSize: '13px',
                                              color: '#0F172A',
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: '6px',
                                            }}
                                          >
                                            <span>{proj.projectName}</span>
                                            {proj.projectCode && (
                                              <span
                                                className="sf-code-badge"
                                                style={{ fontSize: '10px', padding: '1px 5px' }}
                                              >
                                                {proj.projectCode}
                                              </span>
                                            )}
                                          </div>
                                          <div
                                            style={{
                                              fontSize: '11.5px',
                                              color: '#64748B',
                                              marginTop: '2px',
                                            }}
                                          >
                                            {proj.clientName || clientMap[proj.clientId]?.name || ''}{' '}
                                            · Value: {formatINR(proj.totalAmount)}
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
                    </>
                  ) : (
                    <div className="sf-field">
                      <label>Invoice Date *</label>
                      <input
                        type="date"
                        required
                        value={formModal.data.invoiceDate}
                        onChange={(e) =>
                          setFormModal((p) => ({
                            ...p,
                            data: { ...p.data, invoiceDate: e.target.value },
                          }))
                        }
                        className="sf-control"
                      />
                    </div>
                  )}

                  <div className={formModal.mode === 'create' ? 'sf-field is-full' : 'sf-field'}>
                    <label>Due Date *</label>
                    <input
                      type="date"
                      required
                      value={formModal.data.dueDate}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, dueDate: e.target.value },
                        }))
                      }
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Subtotal Amount (₹) *</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={formModal.data.subtotal}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, subtotal: e.target.value },
                        }))
                      }
                      placeholder="200000"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Discount (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={formModal.data.discount}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, discount: e.target.value },
                        }))
                      }
                      placeholder="0"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field is-full">
                    <label>Tax Amount / GST (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={formModal.data.taxAmount}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, taxAmount: e.target.value },
                        }))
                      }
                      placeholder="0"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field is-full">
                    <div className="sf-finance-preview">
                      <span>
                        <strong>Subtotal:</strong> {formatINR(computedInvoiceTotals.subtotal)}
                      </span>
                      <span style={{ color: '#047857' }}>
                        <strong>Discount:</strong> -{formatINR(computedInvoiceTotals.discount)}
                      </span>
                      <span style={{ color: '#475569' }}>
                        <strong>Tax:</strong> +{formatINR(computedInvoiceTotals.taxAmount)}
                      </span>
                      <span style={{ color: '#1E3A8A', fontSize: '14px' }}>
                        <strong>Total Invoice Amount:</strong>{' '}
                        {formatINR(computedInvoiceTotals.totalAmount)}
                      </span>
                    </div>
                  </div>

                  <div className="sf-field is-full">
                    <label>Billing Notes / Terms</label>
                    <textarea
                      value={formModal.data.notes}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, notes: e.target.value },
                        }))
                      }
                      placeholder="50% advance on order confirmation, balance before dispatch..."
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
                    ? 'Create Invoice'
                    : 'Update Draft Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          2. VIEW INVOICE DETAILS MODAL (GET /api/finance/invoices/:id)
         ========================================================= */}
      {detailModal.open && detailModal.invoice && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            setDetailModal({
              open: false,
              loading: false,
              invoice: null,
              receipts: [],
              updatingStatus: false,
            })
          }
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span className="sf-code-badge">
                    {detailModal.invoice.invoiceNumber || 'INVOICE'}
                  </span>
                  <h3 className="sf-modal-title">
                    {detailModal.invoice.projectName ||
                      projectMap[detailModal.invoice.projectId]?.projectName ||
                      'Invoice Details'}
                  </h3>
                  {(() => {
                    const st = getInvoiceStatusMeta(detailModal.invoice.status);
                    return (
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

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <button
                  type="button"
                  disabled={Boolean(exportingState)}
                  onClick={() => handleExportInvoice(detailModal.invoice, 'pdf')}
                  className="sf-export-btn is-pdf"
                  title="Download PDF"
                >
                  {exportingState?.invoiceId === detailModal.invoice.id &&
                  exportingState?.format === 'pdf' ? (
                    <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                  ) : (
                    <FileDown size={14} />
                  )}
                  <span>PDF</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(exportingState)}
                  onClick={() => handleExportInvoice(detailModal.invoice, 'excel')}
                  className="sf-export-btn is-excel"
                  title="Download Excel Workbook"
                >
                  {exportingState?.invoiceId === detailModal.invoice.id &&
                  exportingState?.format === 'excel' ? (
                    <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                  ) : (
                    <FileSpreadsheet size={14} />
                  )}
                  <span>Excel</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setDetailModal({
                      open: false,
                      loading: false,
                      invoice: null,
                      receipts: [],
                      updatingStatus: false,
                    })
                  }
                  className="sf-act-btn"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="sf-modal-body">
              {/* FINANCIAL SUMMARY CARDS */}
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
                    INVOICE TOTAL
                  </div>
                  <div
                    style={{
                      fontSize: '16px',
                      fontWeight: 800,
                      color: '#0F172A',
                      marginTop: '3px',
                    }}
                  >
                    {formatINR(detailModal.invoice.totalAmount)}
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
                    AMOUNT PAID
                  </div>
                  <div
                    style={{
                      fontSize: '16px',
                      fontWeight: 800,
                      color: '#047857',
                      marginTop: '3px',
                    }}
                  >
                    {formatINR(
                      detailModal.invoice.amountPaid ?? detailModal.invoice.paidAmount ?? 0
                    )}
                  </div>
                </div>

                <div
                  style={{
                    padding: '12px',
                    borderRadius: '12px',
                    background: '#FEF2F2',
                    border: '1px solid #FECACA',
                  }}
                >
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#B91C1C' }}>
                    BALANCE DUE
                  </div>
                  <div
                    style={{
                      fontSize: '16px',
                      fontWeight: 800,
                      color: '#B91C1C',
                      marginTop: '3px',
                    }}
                  >
                    {formatINR(
                      detailModal.invoice.balanceDue ??
                        Math.max(
                          0,
                          Number(detailModal.invoice.totalAmount || 0) -
                            Number(
                              detailModal.invoice.amountPaid ??
                                detailModal.invoice.paidAmount ??
                                0
                            )
                        )
                    )}
                  </div>
                </div>
              </div>

              <div className="sf-form-grid">
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    CLIENT
                  </div>
                  <div style={{ fontWeight: 700, marginTop: '3px', color: '#1D4ED8' }}>
                    {detailModal.invoice.clientName ||
                      clientMap[detailModal.invoice.clientId]?.name ||
                      '—'}
                  </div>
                  {(detailModal.invoice.clientPhone ||
                    clientMap[detailModal.invoice.clientId]?.phone) && (
                    <div style={{ fontSize: '12.5px', color: '#475569' }}>
                      {detailModal.invoice.clientPhone ||
                        clientMap[detailModal.invoice.clientId]?.phone}
                    </div>
                  )}
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    INVOICE & DUE DATES
                  </div>
                  <div style={{ fontWeight: 600, marginTop: '3px', fontSize: '13px' }}>
                    Issued:{' '}
                    {formatDate(detailModal.invoice.invoiceDate || detailModal.invoice.createdAt)}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: '13px', color: '#B45309' }}>
                    Due: {formatDate(detailModal.invoice.dueDate)}
                  </div>
                </div>

                <div className="sf-field is-full">
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    AMOUNT BREAKDOWN
                  </div>
                  <div
                    style={{
                      marginTop: '4px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                      display: 'flex',
                      gap: '18px',
                      flexWrap: 'wrap',
                      fontSize: '13px',
                    }}
                  >
                    <span>
                      Subtotal: <strong>{formatINR(detailModal.invoice.subtotal)}</strong>
                    </span>
                    <span>
                      Discount: <strong>-{formatINR(detailModal.invoice.discount)}</strong>
                    </span>
                    <span>
                      Tax: <strong>+{formatINR(detailModal.invoice.taxAmount)}</strong>
                    </span>
                  </div>
                </div>

                {detailModal.invoice.notes && (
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
                      {detailModal.invoice.notes}
                    </div>
                  </div>
                )}

                {/* LINKED PAYMENT RECEIPTS */}
                <div className="sf-field is-full">
                  <div
                    style={{
                      fontSize: '11.5px',
                      color: '#64748B',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>RECORDED PAYMENT RECEIPTS ({detailModal.receipts.length})</span>
                  </div>

                  {detailModal.receipts.length === 0 ? (
                    <div
                      style={{
                        marginTop: '4px',
                        padding: '12px',
                        borderRadius: '10px',
                        background: '#F8FAFC',
                        border: '1px dashed #CBD5E1',
                        fontSize: '12.5px',
                        color: '#64748B',
                      }}
                    >
                      No payment receipts recorded against this invoice yet.
                    </div>
                  ) : (
                    <div
                      style={{
                        marginTop: '4px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                      }}
                    >
                      {detailModal.receipts.map((rec) => (
                        <div
                          key={rec.id}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '10px',
                            background: '#F8FAFC',
                            border: '1px solid #E2E8F0',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '8px',
                            fontSize: '12.5px',
                          }}
                        >
                          <div>
                            <span className="sf-code-badge" style={{ marginRight: '8px' }}>
                              {rec.receiptNumber || 'RCPT'}
                            </span>
                            <strong>{rec.paymentType}</strong> · {rec.paymentMethod}
                            {rec.transactionReference ? ` (Ref: ${rec.transactionReference})` : ''}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontWeight: 800, color: '#047857' }}>
                              {formatINR(rec.amount)}
                            </span>
                            <span
                              className="sf-badge-pill"
                              style={{
                                background: rec.status === 'SUCCESS' ? '#ECFDF5' : '#FEFCE8',
                                color: rec.status === 'SUCCESS' ? '#047857' : '#A16207',
                                borderColor: rec.status === 'SUCCESS' ? '#A7F3D0' : '#FEF08A',
                              }}
                            >
                              {rec.status || 'SUCCESS'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="sf-modal-foot" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#475569' }}>Status:</span>
                <select
                  disabled={detailModal.updatingStatus}
                  value={detailModal.invoice.status}
                  onChange={(e) => handleStatusChange(detailModal.invoice, e.target.value, true)}
                  className="sf-control"
                  style={{ width: 'auto', minWidth: '155px', height: '36px' }}
                >
                  {INVOICE_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {detailModal.invoice.status !== 'PAID' &&
                  detailModal.invoice.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      onClick={() => openReceiptModal(detailModal.invoice)}
                      className="sf-emerald-btn"
                    >
                      <Receipt size={15} />
                      <span>Record Payment</span>
                    </button>
                  )}
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                {detailModal.invoice.status === 'DRAFT' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailModal.invoice;
                      setDetailModal({
                        open: false,
                        loading: false,
                        invoice: null,
                        receipts: [],
                        updatingStatus: false,
                      });
                      openEditModal(target);
                    }}
                    className="sf-btn-secondary"
                  >
                    Edit Draft
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setDetailModal({
                      open: false,
                      loading: false,
                      invoice: null,
                      receipts: [],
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
          3. RECORD PAYMENT RECEIPT MODAL (POST /api/finance/receipts)
         ========================================================= */}
      {receiptModal.open && receiptModal.invoice && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !receiptModal.submitting &&
            setReceiptModal({
              open: false,
              invoice: null,
              data: createEmptyReceiptForm(),
              submitting: false,
            })
          }
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div
              className="sf-panel-top-bar"
              style={{ background: 'linear-gradient(90deg, #047857 0%, #10B981 100%)' }}
            />
            <div className="sf-modal-head">
              <div>
                <h3 className="sf-modal-title">Record Payment Receipt</h3>
                <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                  Invoice <strong>{receiptModal.invoice.invoiceNumber}</strong> ·{' '}
                  {receiptModal.invoice.clientName ||
                    clientMap[receiptModal.invoice.clientId]?.name ||
                    ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setReceiptModal({
                    open: false,
                    invoice: null,
                    data: createEmptyReceiptForm(),
                    submitting: false,
                  })
                }
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleReceiptSubmit} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: '#ECFDF5',
                    border: '1px solid #A7F3D0',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '12.5px',
                    color: '#065F46',
                  }}
                >
                  <CreditCard size={16} />
                  <span>
                    Recording as <strong>SUCCESS</strong> immediately updates paid amount &
                    balance due on this invoice.
                  </span>
                </div>

                <div className="sf-form-grid">
                  <div className="sf-field">
                    <label>Payment Type *</label>
                    <select
                      value={receiptModal.data.paymentType}
                      onChange={(e) =>
                        setReceiptModal((p) => ({
                          ...p,
                          data: { ...p.data, paymentType: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      {PAYMENT_TYPE_OPTIONS.map((pt) => (
                        <option key={pt.value} value={pt.value}>
                          {pt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>Payment Method *</label>
                    <select
                      value={receiptModal.data.paymentMethod}
                      onChange={(e) =>
                        setReceiptModal((p) => ({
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

                  <div className="sf-field">
                    <label>Amount Received (₹) *</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={receiptModal.data.amount}
                      onChange={(e) =>
                        setReceiptModal((p) => ({
                          ...p,
                          data: { ...p.data, amount: e.target.value },
                        }))
                      }
                      placeholder="50000"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Transaction / UTR Reference</label>
                    <input
                      type="text"
                      value={receiptModal.data.transactionReference}
                      onChange={(e) =>
                        setReceiptModal((p) => ({
                          ...p,
                          data: { ...p.data, transactionReference: e.target.value },
                        }))
                      }
                      placeholder="UTR / Cheque # / UPI Ref"
                      className="sf-control"
                    />
                  </div>
                </div>
              </div>

              <div className="sf-modal-foot">
                <button
                  type="button"
                  disabled={receiptModal.submitting}
                  onClick={() =>
                    setReceiptModal({
                      open: false,
                      invoice: null,
                      data: createEmptyReceiptForm(),
                      submitting: false,
                    })
                  }
                  className="sf-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={receiptModal.submitting}
                  className="sf-emerald-btn"
                >
                  <CheckCircle2 size={15} />
                  <span>
                    {receiptModal.submitting ? 'Recording...' : 'Record Payment Receipt'}
                  </span>
                </button>
              </div>
            </form>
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

export default InvoicesPage;