// src/pages/PaymentReceiptsPage.jsx
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Search,
  Plus,
  Filter,
  RefreshCw,
  Receipt,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Phone,
  X,
  Loader2,
  Eye,
  IndianRupee,
  UserCheck,
  FolderKanban,
  FileText,
  CreditCard,
  BadgeCheck,
  Layers,
  RotateCcw,
  AlertTriangle,
  FileDown,
  FileSpreadsheet,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const PAYMENT_TYPE_OPTIONS = [
  { value: 'ADVANCE', label: 'Advance Payment', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  { value: 'INSTALLMENT', label: 'Installment', bg: '#F5F3FF', color: '#6D28D9', border: '#DDD6FE' },
  {
    value: 'FINAL_PAYMENT',
    label: 'Final Payment',
    bg: '#ECFDF5',
    color: '#047857',
    border: '#A7F3D0',
  },
  { value: 'OTHER', label: 'Other', bg: '#F8FAFC', color: '#475569', border: '#CBD5E1' },
];

const PAYMENT_METHOD_OPTIONS = [
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer (NEFT / RTGS / IMPS)' },
  { value: 'CASH', label: 'Cash' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'CARD', label: 'Card' },
  { value: 'OTHER', label: 'Other' },
];

const RECEIPT_STATUS_OPTIONS = [
  { value: 'SUCCESS', label: 'Success', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
  { value: 'PENDING', label: 'Pending', bg: '#FEFCE8', color: '#A16207', border: '#FEF08A' },
  { value: 'FAILED', label: 'Failed', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
];

const REFUND_METHOD_OPTIONS = [
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer (NEFT / RTGS / IMPS)' },
  { value: 'CASH', label: 'Cash' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'CARD', label: 'Card Reversal' },
  { value: 'OTHER', label: 'Other' },
];

function createEmptyReceiptForm() {
  return {
    invoiceId: '',
    clientId: '',
    projectId: '',
    paymentType: 'ADVANCE',
    amount: '',
    paymentMethod: 'UPI',
    transactionReference: '',
    status: 'SUCCESS',
  };
}

function createEmptyRefundForm(receipt = null) {
  return {
    paymentReceiptId: receipt?.id || '',
    amount: receipt?.amount ? String(receipt.amount) : '',
    refundMethod: receipt?.paymentMethod || 'BANK_TRANSFER',
    reason: '',
    notes: '',
  };
}

function getPaymentTypeMeta(type) {
  return (
    PAYMENT_TYPE_OPTIONS.find((t) => t.value === type) || {
      value: type || 'OTHER',
      label: type || 'Other',
      bg: '#F8FAFC',
      color: '#475569',
      border: '#CBD5E1',
    }
  );
}

function getReceiptStatusMeta(status) {
  return (
    RECEIPT_STATUS_OPTIONS.find((s) => s.value === status) || {
      value: status || 'SUCCESS',
      label: status || 'Success',
      bg: '#ECFDF5',
      color: '#047857',
      border: '#A7F3D0',
    }
  );
}

function getPaymentMethodLabel(method) {
  return PAYMENT_METHOD_OPTIONS.find((m) => m.value === method)?.label || method || '—';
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

export function PaymentReceiptsPage({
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

  // Lookup Data (Invoices, Active Clients & Projects)
  const [invoiceOptions, setInvoiceOptions] = useState([]);
  const [clientOptions, setClientOptions] = useState([]);
  const [projectOptions, setProjectOptions] = useState([]);
  const [loadingLookups, setLoadingLookups] = useState(false);

  // Custom Searchable Invoice Dropdown State
  const [invoiceDropdownOpen, setInvoiceDropdownOpen] = useState(false);
  const [invoiceSearchTerm, setInvoiceSearchTerm] = useState('');
  const invoicePickerRef = useRef(null);

  // Custom Searchable Active Client Dropdown State
  const [clientDropdownOpen, setClientDropdownOpen] = useState(false);
  const [clientSearchTerm, setClientSearchTerm] = useState('');
  const clientPickerRef = useRef(null);

  // Custom Searchable Project Dropdown State
  const [projectDropdownOpen, setProjectDropdownOpen] = useState(false);
  const [projectSearchTerm, setProjectSearchTerm] = useState('');
  const projectPickerRef = useRef(null);

  // Receipts List State -> GET /api/finance/receipts
  const [receipts, setReceipts] = useState([]);
  const [pagination, setPagination] = useState({
    page: 0,
    size: 10,
    total: 0,
    totalPages: 0,
  });
  const [loadingList, setLoadingList] = useState(false);

  // Bulk Export Loading State ('pdf' | 'excel' | null)
  const [exportingFormat, setExportingFormat] = useState(null);

  // Individual Receipt Export Loading State: `${receiptId}:pdf` | `${receiptId}:excel` | null
  const [exportingReceiptKey, setExportingReceiptKey] = useState(null);

  // Query Filters (`page, size, search, status, clientId, projectId, invoiceId`)
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [clientIdFilter, setClientIdFilter] = useState('');
  const [projectIdFilter, setProjectIdFilter] = useState('');
  const [invoiceIdFilter, setInvoiceIdFilter] = useState('');

  // Toast Notification
  const [toast, setToast] = useState(null);

  // Record Payment Receipt Modal -> POST /api/finance/receipts
  const [createModal, setCreateModal] = useState({
    open: false,
    data: createEmptyReceiptForm(),
    submitting: false,
  });

  // View Receipt Details Modal -> GET /api/finance/receipts/:id
  const [detailModal, setDetailModal] = useState({
    open: false,
    loading: false,
    receipt: null,
  });

  // Request Refund Modal -> POST /api/finance/refunds
  const [refundModal, setRefundModal] = useState({
    open: false,
    receipt: null,
    data: createEmptyRefundForm(),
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

  // Outside click handlers for custom searchable dropdowns
  useEffect(() => {
    if (!invoiceDropdownOpen && !clientDropdownOpen && !projectDropdownOpen) return;
    const handleOutside = (e) => {
      if (invoicePickerRef.current && !invoicePickerRef.current.contains(e.target)) {
        setInvoiceDropdownOpen(false);
      }
      if (clientPickerRef.current && !clientPickerRef.current.contains(e.target)) {
        setClientDropdownOpen(false);
      }
      if (projectPickerRef.current && !projectPickerRef.current.contains(e.target)) {
        setProjectDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [invoiceDropdownOpen, clientDropdownOpen, projectDropdownOpen]);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPagination((prev) => ({ ...prev, page: 0 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetch Invoices, Active Clients & Projects for dropdown selectors and filters
  const fetchLookups = useCallback(async () => {
    setLoadingLookups(true);
    try {
      const [invoicesRes, clientsRes, projectsRes] = await Promise.all([
        api.get(`${financeBasePath}/invoices`, {
          headers: getAuthHeaders(),
          params: { page: 0, size: 200 },
        }),
        api.get(clientsBasePath, {
          headers: getAuthHeaders(),
          params: { page: 0, size: 200, sortBy: 'name', direction: 'ASC' },
        }),
        api.get(projectsBasePath, {
          headers: getAuthHeaders(),
          params: { page: 0, size: 200, sortBy: 'createdAt', direction: 'DESC' },
        }),
      ]);

      if (invoicesRes.data?.success) {
        setInvoiceOptions(invoicesRes.data.data || invoicesRes.data.invoices || []);
      }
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
  }, [financeBasePath, clientsBasePath, projectsBasePath, getAuthHeaders]);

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

  // Fetch Paginated Payment Receipts -> GET /api/finance/receipts
  const fetchReceipts = useCallback(async () => {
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
      if (invoiceIdFilter) params.invoiceId = invoiceIdFilter;

      const res = await api.get(`${financeBasePath}/receipts`, {
        headers: getAuthHeaders(),
        params,
      });

      if (res.data?.success) {
        setReceipts(res.data.data || res.data.receipts || []);
        if (res.data.pagination) {
          setPagination((prev) => ({ ...prev, ...res.data.pagination }));
        }
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load payment receipts');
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
    invoiceIdFilter,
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
      fetchReceipts();
    }
  }, [verifying, fetchReceipts]);

  const refreshAll = () => {
    fetchSummary();
    fetchLookups();
    fetchReceipts();
  };

  // =========================================================
  // BULK EXPORT PAYMENT RECEIPTS HANDLERS (PDF & EXCEL)
  // GET /api/finance/receipts/export/pdf
  // GET /api/finance/receipts/export/excel
  // =========================================================

  const handleExportReceipts = async (format) => {
    if (exportingFormat) return;

    const isPdf = format === 'pdf';
    const endpoint = isPdf
      ? `${financeBasePath}/receipts/export/pdf`
      : `${financeBasePath}/receipts/export/excel`;

    const dateStamp = new Date().toISOString().slice(0, 10);
    const fallbackFilename = isPdf
      ? `payment-receipts-${dateStamp}.pdf`
      : `payment-receipts-${dateStamp}.xlsx`;

    const params = {};
    if (debouncedSearch) params.search = debouncedSearch;
    if (statusFilter) params.status = statusFilter;
    if (clientIdFilter) params.clientId = clientIdFilter;
    if (projectIdFilter) params.projectId = projectIdFilter;
    if (invoiceIdFilter) params.invoiceId = invoiceIdFilter;

    setExportingFormat(format);

    try {
      const res = await api.get(endpoint, {
        headers: {
          ...getAuthHeaders(),
          Accept: isPdf
            ? 'application/pdf'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
        params,
        responseType: 'blob',
      });

      const contentType =
        res.headers?.['content-type'] ||
        (isPdf
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

      if (contentType.includes('application/json')) {
        const text = await res.data.text();
        let errorMsg = `Failed to export payment receipts as ${isPdf ? 'PDF' : 'Excel'}`;
        try {
          const parsed = JSON.parse(text);
          if (parsed?.message) errorMsg = parsed.message;
        } catch {
          // ignore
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
        `Payment receipts exported as ${isPdf ? 'PDF' : 'Excel workbook'}`
      );
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }

      let errMsg = `Failed to export payment receipts as ${isPdf ? 'PDF' : 'Excel'}`;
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
      setExportingFormat(null);
    }
  };

  // =========================================================
  // INDIVIDUAL PAYMENT RECEIPT EXPORT HANDLERS (PDF & EXCEL)
  // GET /api/finance/receipts/{receiptId}/export/pdf
  // GET /api/finance/receipts/{receiptId}/export/excel
  // =========================================================

  const handleExportSingleReceipt = async (receipt, format) => {
    if (!receipt?.id || exportingReceiptKey) return;

    const isPdf = format === 'pdf';
    const actionKey = `${receipt.id}:${format}`;
    const endpoint = isPdf
      ? `${financeBasePath}/receipts/${receipt.id}/export/pdf`
      : `${financeBasePath}/receipts/${receipt.id}/export/excel`;

    const safeCode = (receipt.receiptNumber || receipt.id).replace(/[^a-zA-Z0-9-_]/g, '');
    const fallbackFilename = isPdf ? `${safeCode}.pdf` : `${safeCode}.xlsx`;

    setExportingReceiptKey(actionKey);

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

      // Guard if backend returned JSON error with 200 status
      if (contentType.includes('application/json')) {
        const text = await res.data.text();
        let errorMsg = `Failed to download ${receipt.receiptNumber || 'receipt'} as ${
          isPdf ? 'PDF' : 'Excel'
        }`;
        try {
          const parsed = JSON.parse(text);
          if (parsed?.message) errorMsg = parsed.message;
        } catch {
          // ignore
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
        `Downloaded ${receipt.receiptNumber || 'Receipt'} (${isPdf ? 'PDF' : 'Excel'})`
      );
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }

      let errMsg = `Failed to export ${receipt.receiptNumber || 'receipt'} as ${
        isPdf ? 'PDF' : 'Excel'
      }`;

      if (err?.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const parsed = JSON.parse(text);
          if (parsed?.message) errMsg = parsed.message;
        } catch {
          if (err?.response?.status === 400) errMsg = 'Invalid receipt ID';
          if (err?.response?.status === 404) errMsg = 'Payment receipt not found';
        }
      } else if (err?.response?.data?.message) {
        errMsg = err.response.data.message;
      } else if (err?.response?.status === 400) {
        errMsg = 'Invalid receipt ID';
      } else if (err?.response?.status === 404) {
        errMsg = 'Payment receipt not found';
      }

      showToast('error', errMsg);
    } finally {
      setExportingReceiptKey(null);
    }
  };

  // Lookup Maps
  const invoiceMap = useMemo(() => {
    const map = {};
    invoiceOptions.forEach((inv) => {
      map[inv.id] = inv;
    });
    return map;
  }, [invoiceOptions]);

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

  // Searchable Invoices for Receipt Modal
  const filteredInvoicesForPicker = useMemo(() => {
    let list = invoiceOptions.filter((inv) => inv.status !== 'CANCELLED');
    if (createModal.data.clientId) {
      const byClient = list.filter((inv) => inv.clientId === createModal.data.clientId);
      if (byClient.length > 0) list = byClient;
    }
    const q = invoiceSearchTerm.trim().toLowerCase();
    if (!q) return list;
    return list.filter((inv) => {
      const invNum = (inv.invoiceNumber || '').toLowerCase();
      const clientName = (inv.clientName || clientMap[inv.clientId]?.name || '').toLowerCase();
      const projName = (inv.projectName || projectMap[inv.projectId]?.projectName || '').toLowerCase();
      return invNum.includes(q) || clientName.includes(q) || projName.includes(q);
    });
  }, [invoiceOptions, createModal.data.clientId, invoiceSearchTerm, clientMap, projectMap]);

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

  const filteredProjectsForPicker = useMemo(() => {
    let list = projectOptions;
    if (createModal.data.clientId) {
      const byClient = list.filter((p) => p.clientId === createModal.data.clientId);
      if (byClient.length > 0) list = byClient;
    }
    const q = projectSearchTerm.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) => {
      const name = (p.projectName || '').toLowerCase();
      const code = (p.projectCode || '').toLowerCase();
      const clientName = (p.clientName || '').toLowerCase();
      return name.includes(q) || code.includes(q) || clientName.includes(q);
    });
  }, [projectOptions, createModal.data.clientId, projectSearchTerm]);

  const selectedFormInvoice = createModal.data.invoiceId
    ? invoiceMap[createModal.data.invoiceId] || null
    : null;

  const selectedFormClient = createModal.data.clientId
    ? clientMap[createModal.data.clientId] || null
    : null;

  const selectedFormProject = createModal.data.projectId
    ? projectMap[createModal.data.projectId] || null
    : null;

  const handleSidebarSelect = (item) => {
    if (item.id === 'payment-receipts') return;
    if (item.path) {
      navigate(item.path);
    }
  };

  const handleLogout = async () => {
    await logoutSession(authBasePath);
    navigate('/login', { replace: true });
  };

  // =========================================================
  // CREATE PAYMENT RECEIPT HANDLERS -> POST /api/finance/receipts
  // =========================================================

  const openCreateModal = () => {
    const base = createEmptyReceiptForm();
    if (invoiceIdFilter && invoiceMap[invoiceIdFilter]) {
      const inv = invoiceMap[invoiceIdFilter];
      const balance = Math.max(
        0,
        Number(
          inv.balanceDue ??
            Number(inv.totalAmount || 0) - Number(inv.amountPaid ?? inv.paidAmount ?? 0)
        )
      );
      base.invoiceId = inv.id;
      base.clientId = inv.clientId || '';
      base.projectId = inv.projectId || '';
      base.amount = balance > 0 ? String(balance) : '';
      base.paymentType =
        Number(inv.amountPaid ?? inv.paidAmount ?? 0) === 0 ? 'ADVANCE' : 'INSTALLMENT';
    } else {
      if (clientIdFilter && activeClientOptions.some((c) => c.id === clientIdFilter)) {
        base.clientId = clientIdFilter;
      }
      if (projectIdFilter && projectMap[projectIdFilter]) {
        base.projectId = projectIdFilter;
        if (!base.clientId) base.clientId = projectMap[projectIdFilter].clientId || '';
      }
    }

    setInvoiceSearchTerm('');
    setClientSearchTerm('');
    setProjectSearchTerm('');
    setInvoiceDropdownOpen(false);
    setClientDropdownOpen(false);
    setProjectDropdownOpen(false);

    setCreateModal({
      open: true,
      data: base,
      submitting: false,
    });
  };

  const handleSelectInvoiceForReceipt = (inv) => {
    const totalAmt = Number(inv.totalAmount || 0);
    const paidAmt = Number(inv.amountPaid ?? inv.paidAmount ?? 0);
    const balanceDue =
      inv.balanceDue !== null && inv.balanceDue !== undefined
        ? Number(inv.balanceDue)
        : Math.max(0, totalAmt - paidAmt);

    setCreateModal((prev) => ({
      ...prev,
      data: {
        ...prev.data,
        invoiceId: inv.id,
        clientId: inv.clientId || prev.data.clientId,
        projectId: inv.projectId || prev.data.projectId,
        paymentType: paidAmt === 0 ? 'ADVANCE' : 'INSTALLMENT',
        amount: balanceDue > 0 ? String(balanceDue) : prev.data.amount,
      },
    }));
    setInvoiceDropdownOpen(false);
    setInvoiceSearchTerm('');
  };

  const handleSelectActiveClient = (client) => {
    setCreateModal((prev) => {
      const currentProj = prev.data.projectId ? projectMap[prev.data.projectId] : null;
      const keepProject = currentProj && currentProj.clientId === client.id;
      const currentInv = prev.data.invoiceId ? invoiceMap[prev.data.invoiceId] : null;
      const keepInvoice = currentInv && currentInv.clientId === client.id;

      return {
        ...prev,
        data: {
          ...prev.data,
          clientId: client.id,
          projectId: keepProject ? prev.data.projectId : '',
          invoiceId: keepInvoice ? prev.data.invoiceId : '',
        },
      };
    });
    setClientDropdownOpen(false);
    setClientSearchTerm('');
  };

  const handleSelectProject = (proj) => {
    setCreateModal((prev) => ({
      ...prev,
      data: {
        ...prev.data,
        projectId: proj.id,
        clientId: proj.clientId || prev.data.clientId,
      },
    }));
    setProjectDropdownOpen(false);
    setProjectSearchTerm('');
  };

  // POST /api/finance/receipts
  const handleCreateReceiptSubmit = async (e) => {
    e.preventDefault();
    const { data } = createModal;

    if (!data.invoiceId) {
      showToast('error', 'Please select an invoice for this payment receipt.');
      return;
    }
    if (!data.clientId) {
      showToast('error', 'Please select an active client.');
      return;
    }
    if (!data.projectId) {
      showToast('error', 'Please select a project.');
      return;
    }

    const amt = Number(data.amount || 0);
    if (!amt || amt <= 0) {
      showToast('error', 'Please enter a valid payment amount greater than ₹0.');
      return;
    }

    setCreateModal((prev) => ({ ...prev, submitting: true }));

    const payload = {
      invoiceId: data.invoiceId,
      clientId: data.clientId,
      projectId: data.projectId,
      paymentType: data.paymentType,
      amount: amt,
      paymentMethod: data.paymentMethod,
      transactionReference: data.transactionReference.trim() || null,
      status: data.status || 'SUCCESS',
    };

    try {
      const res = await api.post(`${financeBasePath}/receipts`, payload, {
        headers: getAuthHeaders(),
      });
      const receiptNumber = res.data?.data?.receiptNumber;
      showToast(
        'success',
        res.data?.message ||
          `Payment receipt ${receiptNumber || ''} recorded for ${formatINR(amt)}`
      );
      setCreateModal({
        open: false,
        data: createEmptyReceiptForm(),
        submitting: false,
      });
      refreshAll();
    } catch (err) {
      setCreateModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to record payment receipt');
    }
  };

  // =========================================================
  // VIEW RECEIPT DETAILS -> GET /api/finance/receipts/:id
  // =========================================================

  const openDetailModal = async (receipt) => {
    setDetailModal({
      open: true,
      loading: true,
      receipt,
    });

    try {
      const res = await api.get(`${financeBasePath}/receipts/${receipt.id}`, {
        headers: getAuthHeaders(),
      });
      const fullReceipt = res.data?.data || res.data || receipt;
      setDetailModal({
        open: true,
        loading: false,
        receipt: fullReceipt,
      });
    } catch (err) {
      setDetailModal({
        open: true,
        loading: false,
        receipt,
      });
      showToast('error', err?.response?.data?.message || 'Could not load complete receipt details');
    }
  };

  // =========================================================
  // REQUEST REFUND AGAINST SUCCESSFUL RECEIPT -> POST /api/finance/refunds
  // =========================================================

  const openRefundModal = (receipt) => {
    setRefundModal({
      open: true,
      receipt,
      data: createEmptyRefundForm(receipt),
      submitting: false,
    });
  };

  const handleRefundSubmit = async (e) => {
    e.preventDefault();
    const { receipt, data } = refundModal;

    const refundAmt = Number(data.amount || 0);
    const maxRefundable = Number(receipt?.amount || 0);

    if (!refundAmt || refundAmt <= 0) {
      showToast('error', 'Refund amount must be greater than ₹0.');
      return;
    }
    if (maxRefundable > 0 && refundAmt > maxRefundable) {
      showToast(
        'error',
        `Refund amount cannot exceed receipt payment of ${formatINR(maxRefundable)}.`
      );
      return;
    }
    if (!data.reason.trim()) {
      showToast('error', 'Please enter a reason for the refund request.');
      return;
    }

    setRefundModal((prev) => ({ ...prev, submitting: true }));

    const payload = {
      paymentReceiptId: data.paymentReceiptId,
      amount: refundAmt,
      refundMethod: data.refundMethod,
      reason: data.reason.trim(),
      notes: data.notes.trim() || null,
    };

    try {
      const res = await api.post(`${financeBasePath}/refunds`, payload, {
        headers: getAuthHeaders(),
      });
      showToast(
        'success',
        res.data?.message ||
          `Refund request of ${formatINR(refundAmt)} created for ${
            receipt?.receiptNumber || 'receipt'
          }`
      );
      setRefundModal({
        open: false,
        receipt: null,
        data: createEmptyRefundForm(),
        submitting: false,
      });
      refreshAll();
    } catch (err) {
      setRefundModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to create refund request');
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setClientIdFilter('');
    setProjectIdFilter('');
    setInvoiceIdFilter('');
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
          Loading Payment Receipts Workspace...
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

        .sf-icon-btn:hover:not(:disabled) {
          background: #F8FAFC;
          border-color: #CBD5E1;
          color: #1D4ED8;
        }

        .sf-icon-btn:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        .sf-export-btn {
          height: 36px;
          padding: 0 12px;
          border-radius: 10px;
          font-size: 12.5px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
          transition: all 0.16s ease;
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

        .sf-amber-btn {
          height: 38px;
          padding: 0 14px;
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
          white-space: nowrap;
        }

        .sf-amber-btn:disabled {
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

        .sf-toolbar-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .sf-filters-grid {
          display: grid;
          grid-template-columns: 1.8fr 0.95fr 1.15fr 1.15fr 1.15fr 0.75fr;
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
          min-width: 1160px;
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

        .sf-act-btn.is-pdf-row {
          color: #B91C1C;
          border-color: #FECACA;
          background: #FEF2F2;
        }

        .sf-act-btn.is-pdf-row:hover:not(:disabled) {
          background: #FEE2E2;
          border-color: #FCA5A5;
          color: #991B1B;
        }

        .sf-act-btn.is-excel-row {
          color: #047857;
          border-color: #A7F3D0;
          background: #ECFDF5;
        }

        .sf-act-btn.is-excel-row:hover:not(:disabled) {
          background: #D1FAE5;
          border-color: #6EE7B7;
          color: #065F46;
        }

        .sf-act-btn.is-refund:hover:not(:disabled) {
          background: #FFFBEB;
          border-color: #FCD34D;
          color: #B45309;
        }

        .sf-act-btn:disabled {
          opacity: 0.45;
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
          max-width: 540px;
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

        @media (max-width: 1240px) {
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
          .sf-filters-grid {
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
        activeId="payment-receipts"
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
              <h1 className="sf-page-title">Payment Receipts</h1>
              <p className="sf-page-sub">
                Record client payments against invoices, download individual or register PDF &
                Excel receipts, and initiate refunds.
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
            <button
              type="button"
              onClick={() => navigate('/dashboard/finance/refunds')}
              className="sf-icon-btn"
            >
              <RotateCcw size={15} />
              <span>Refunds</span>
            </button>
            <button type="button" onClick={refreshAll} className="sf-icon-btn" title="Refresh">
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
            <button type="button" onClick={openCreateModal} className="sf-primary-btn">
              <Plus size={17} strokeWidth={2.5} />
              <span>Record Receipt</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* FINANCE SUMMARY KPI CARDS (GET /api/finance/summary) */}
          <section className="sf-kpi-grid">
            <div
              className={`sf-kpi-card ${statusFilter === 'SUCCESS' ? 'is-active-filter' : ''}`}
              onClick={() => {
                setStatusFilter('SUCCESS');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Filter successful receipts"
            >
              <div className="sf-kpi-head">
                <span>Gross Received</span>
                <BadgeCheck size={15} color="#059669" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#047857' }}>
                {formatINR(summary.receivedAmount)}
              </div>
              <div className="sf-kpi-sub">Successful collections</div>
            </div>

            <div
              className={`sf-kpi-card ${statusFilter === '' ? 'is-active-filter' : ''}`}
              onClick={() => {
                setStatusFilter('');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Show all receipts"
            >
              <div className="sf-kpi-head">
                <span>Net Received</span>
                <IndianRupee size={15} color="#2563EB" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#1E3A8A' }}>
                {formatINR(summary.netReceived)}
              </div>
              <div className="sf-kpi-sub">
                After {formatINR(summary.refundedAmount)} refunded
              </div>
            </div>

            <div
              className="sf-kpi-card"
              onClick={() => navigate('/dashboard/finance/invoices')}
              title="View invoices ledger"
            >
              <div className="sf-kpi-head">
                <span>Total Invoiced</span>
                <FileText size={15} color="#0284C7" />
              </div>
              <div className="sf-kpi-val">{formatINR(summary.invoicedAmount)}</div>
              <div className="sf-kpi-sub">
                {summary.outstandingInvoices ?? 0} outstanding invoices
              </div>
            </div>

            <div
              className="sf-kpi-card"
              onClick={() => navigate('/dashboard/finance/refunds')}
              title="Review pending refunds"
            >
              <div className="sf-kpi-head">
                <span>Refunded & Pending</span>
                <RotateCcw size={15} color="#D97706" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#B45309' }}>
                {formatINR(summary.refundedAmount)}
              </div>
              <div className="sf-kpi-sub">
                {summary.pendingRefunds ?? 0} pending refund requests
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
              <span>All Receipts</span>
            </button>
            {RECEIPT_STATUS_OPTIONS.map((st) => (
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

          {/* MAIN PAYMENT RECEIPTS DIRECTORY PANEL */}
          <section className="sf-panel">
            <div className="sf-panel-top-bar" />

            {/* TOOLBAR */}
            <div className="sf-toolbar">
              <div className="sf-toolbar-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Layers size={16} color="#2563EB" />
                  <span style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A' }}>
                    Receipts Register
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

                <div className="sf-toolbar-actions">
                  {/* GET /api/finance/receipts/export/pdf */}
                  <button
                    type="button"
                    disabled={Boolean(exportingFormat)}
                    onClick={() => handleExportReceipts('pdf')}
                    className="sf-export-btn is-pdf"
                    title="Export payment receipts register as PDF"
                  >
                    {exportingFormat === 'pdf' ? (
                      <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                    ) : (
                      <FileDown size={14} />
                    )}
                    <span>{exportingFormat === 'pdf' ? 'Exporting PDF...' : 'Export All PDF'}</span>
                  </button>

                  {/* GET /api/finance/receipts/export/excel */}
                  <button
                    type="button"
                    disabled={Boolean(exportingFormat)}
                    onClick={() => handleExportReceipts('excel')}
                    className="sf-export-btn is-excel"
                    title="Export payment receipts register as Excel workbook"
                  >
                    {exportingFormat === 'excel' ? (
                      <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                    ) : (
                      <FileSpreadsheet size={14} />
                    )}
                    <span>
                      {exportingFormat === 'excel' ? 'Exporting Excel...' : 'Export All Excel'}
                    </span>
                  </button>

                  <button type="button" onClick={resetFilters} className="sf-icon-btn">
                    <Filter size={14} />
                    <span>Reset Filters</span>
                  </button>
                </div>
              </div>

              {/* Query params: page, size, search, status, clientId, projectId, invoiceId */}
              <div className="sf-filters-grid">
                <div className="sf-input-wrap">
                  <Search size={14} className="sf-input-icon" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search receipt #, UTR reference, client..."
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
                  {RECEIPT_STATUS_OPTIONS.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>

                <select
                  value={invoiceIdFilter}
                  onChange={(e) => {
                    setInvoiceIdFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 0 }));
                  }}
                  className="sf-control"
                >
                  <option value="">All Invoices</option>
                  {invoiceOptions.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceNumber || inv.id.slice(0, 8)}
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

            {/* DATA TABLE (GET /api/finance/receipts) */}
            <div className="sf-table-wrap">
              <table className="sf-table">
                <thead>
                  <tr>
                    <th>Receipt # & Date</th>
                    <th>Invoice & Project</th>
                    <th>Client</th>
                    <th>Payment Type</th>
                    <th>Method & Reference</th>
                    <th>Amount</th>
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
                          Loading payment receipts...
                        </div>
                      </td>
                    </tr>
                  ) : receipts.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '48px 16px' }}>
                        <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '15px' }}>
                          No payment receipts found
                        </div>
                        <div style={{ color: '#64748B', fontSize: '13px', marginTop: '4px' }}>
                          Click Record Receipt to log an advance, installment, or final payment.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    receipts.map((rec) => {
                      const st = getReceiptStatusMeta(rec.status || 'SUCCESS');
                      const pt = getPaymentTypeMeta(rec.paymentType);

                      const fallbackInvoice = rec.invoiceId ? invoiceMap[rec.invoiceId] : null;
                      const fallbackClient = rec.clientId ? clientMap[rec.clientId] : null;
                      const fallbackProject = rec.projectId ? projectMap[rec.projectId] : null;

                      const displayInvoiceNum =
                        rec.invoiceNumber || fallbackInvoice?.invoiceNumber || '—';
                      const displayProjectName =
                        rec.projectName || fallbackProject?.projectName || '—';
                      const displayClientName =
                        rec.clientName || fallbackClient?.name || 'Unknown Client';
                      const displayClientPhone =
                        rec.clientPhone || fallbackClient?.phone || '';

                      const isSuccess = (rec.status || 'SUCCESS') === 'SUCCESS';
                      const isExportingPdf = exportingReceiptKey === `${rec.id}:pdf`;
                      const isExportingExcel = exportingReceiptKey === `${rec.id}:excel`;

                      return (
                        <tr key={rec.id}>
                          <td>
                            <span className="sf-code-badge">
                              {rec.receiptNumber || 'RCPT-NEW'}
                            </span>
                            <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                              {formatDateTime(rec.paymentDate || rec.createdAt)}
                            </div>
                          </td>

                          <td>
                            <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '13px' }}>
                              {displayInvoiceNum}
                            </div>
                            <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                              {displayProjectName}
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
                            <span
                              className="sf-badge-pill"
                              style={{
                                backgroundColor: pt.bg,
                                color: pt.color,
                                borderColor: pt.border,
                              }}
                            >
                              {pt.label}
                            </span>
                          </td>

                          <td>
                            <div style={{ fontWeight: 700, fontSize: '12.5px', color: '#0F172A' }}>
                              {getPaymentMethodLabel(rec.paymentMethod)}
                            </div>
                            <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                              Ref: {rec.transactionReference || '—'}
                            </div>
                          </td>

                          <td>
                            <div
                              style={{
                                fontWeight: 800,
                                fontSize: '14px',
                                color: isSuccess ? '#047857' : '#64748B',
                              }}
                            >
                              {formatINR(rec.amount)}
                            </div>
                            {!isSuccess && (
                              <div style={{ fontSize: '10.5px', color: '#B45309' }}>
                                Not counted toward invoice
                              </div>
                            )}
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
                              {/* GET /api/finance/receipts/:id */}
                              <button
                                type="button"
                                onClick={() => openDetailModal(rec)}
                                className="sf-act-btn"
                                title="View Receipt Details"
                              >
                                <Eye size={15} />
                              </button>

                              {/* GET /api/finance/receipts/{receiptId}/export/pdf */}
                              <button
                                type="button"
                                disabled={Boolean(exportingReceiptKey)}
                                onClick={() => handleExportSingleReceipt(rec, 'pdf')}
                                className="sf-act-btn is-pdf-row"
                                title={`Download ${rec.receiptNumber || 'Receipt'} PDF`}
                              >
                                {isExportingPdf ? (
                                  <Loader2
                                    size={14}
                                    style={{ animation: 'spin 0.85s linear infinite' }}
                                  />
                                ) : (
                                  <FileDown size={14} />
                                )}
                              </button>

                              {/* GET /api/finance/receipts/{receiptId}/export/excel */}
                              <button
                                type="button"
                                disabled={Boolean(exportingReceiptKey)}
                                onClick={() => handleExportSingleReceipt(rec, 'excel')}
                                className="sf-act-btn is-excel-row"
                                title={`Download ${rec.receiptNumber || 'Receipt'} Excel (.xlsx)`}
                              >
                                {isExportingExcel ? (
                                  <Loader2
                                    size={14}
                                    style={{ animation: 'spin 0.85s linear infinite' }}
                                  />
                                ) : (
                                  <FileSpreadsheet size={14} />
                                )}
                              </button>

                              {/* POST /api/finance/refunds */}
                              <button
                                type="button"
                                disabled={!isSuccess}
                                onClick={() => openRefundModal(rec)}
                                className="sf-act-btn is-refund"
                                title={
                                  isSuccess
                                    ? 'Request Refund Against Receipt'
                                    : 'Refunds can only be requested against SUCCESS receipts'
                                }
                              >
                                <RotateCcw size={14} />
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
                {pagination.total ?? 0} total receipts)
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

      {/* MOBILE BOTTOM-RIGHT FLOATING RECORD RECEIPT BUTTON */}
      <button
        type="button"
        onClick={openCreateModal}
        className="sf-mobile-fab"
        aria-label="Record Payment Receipt"
      >
        <span className="sf-mobile-fab-icon">
          <Plus size={18} strokeWidth={2.75} />
        </span>
        <span>Record Receipt</span>
      </button>

      {/* =========================================================
          1. RECORD PAYMENT RECEIPT MODAL -> POST /api/finance/receipts
         ========================================================= */}
      {createModal.open && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !createModal.submitting && setCreateModal((p) => ({ ...p, open: false }))
          }
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div
              className="sf-panel-top-bar"
              style={{ background: 'linear-gradient(90deg, #047857 0%, #10B981 100%)' }}
            />
            <div className="sf-modal-head">
              <div>
                <h3 className="sf-modal-title">Record Payment Receipt</h3>
                <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                  Generates an official receipt number and links the payment to an invoice.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateModal((p) => ({ ...p, open: false }))}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateReceiptSubmit} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
                {createModal.data.status !== 'SUCCESS' && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: '#FFFBEB',
                      border: '1px solid #FDE68A',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '12.5px',
                      color: '#92400E',
                    }}
                  >
                    <AlertTriangle size={16} />
                    <span>
                      Note: Only <strong>SUCCESS</strong> payments count toward invoice paid
                      amount and balance due.
                    </span>
                  </div>
                )}

                <div className="sf-form-grid">
                  {/* INVOICE SELECTOR */}
                  <div className="sf-field is-full" ref={invoicePickerRef}>
                    <label>Select Invoice *</label>
                    <div className="sf-custom-picker">
                      <button
                        type="button"
                        onClick={() => {
                          setClientDropdownOpen(false);
                          setProjectDropdownOpen(false);
                          setInvoiceDropdownOpen((prev) => !prev);
                        }}
                        className={`sf-picker-trigger ${invoiceDropdownOpen ? 'is-open' : ''}`}
                      >
                        {selectedFormInvoice ? (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              minWidth: 0,
                            }}
                          >
                            <span className="sf-picker-avatar">
                              <FileText size={15} />
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontWeight: 700,
                                  fontSize: '13.5px',
                                  color: '#0F172A',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                }}
                              >
                                <span className="sf-code-badge" style={{ padding: '0 6px' }}>
                                  {selectedFormInvoice.invoiceNumber}
                                </span>
                                <span>
                                  {selectedFormInvoice.clientName ||
                                    clientMap[selectedFormInvoice.clientId]?.name ||
                                    ''}
                                </span>
                              </div>
                              <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                                Total: {formatINR(selectedFormInvoice.totalAmount)} · Balance Due:{' '}
                                <strong style={{ color: '#B91C1C' }}>
                                  {formatINR(
                                    selectedFormInvoice.balanceDue ??
                                      Math.max(
                                        0,
                                        Number(selectedFormInvoice.totalAmount || 0) -
                                          Number(
                                            selectedFormInvoice.amountPaid ??
                                              selectedFormInvoice.paidAmount ??
                                              0
                                          )
                                      )
                                  )}
                                </strong>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
                            <FileText size={16} color="#2563EB" />
                            <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748B' }}>
                              Choose an invoice (auto-fills client & project)...
                            </span>
                          </div>
                        )}

                        <ChevronDown size={16} color="#64748B" />
                      </button>

                      {invoiceDropdownOpen && (
                        <div className="sf-picker-menu">
                          <div className="sf-picker-menu-head">
                            <div className="sf-input-wrap">
                              <Search size={14} className="sf-input-icon" />
                              <input
                                type="text"
                                autoFocus
                                value={invoiceSearchTerm}
                                onChange={(e) => setInvoiceSearchTerm(e.target.value)}
                                placeholder="Search by invoice #, client name, or project..."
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
                                Loading invoices...
                              </div>
                            ) : filteredInvoicesForPicker.length === 0 ? (
                              <div
                                style={{
                                  padding: '16px',
                                  textAlign: 'center',
                                  fontSize: '13px',
                                  color: '#64748B',
                                }}
                              >
                                No matching invoices found.
                              </div>
                            ) : (
                              filteredInvoicesForPicker.map((inv) => {
                                const isChosen = createModal.data.invoiceId === inv.id;
                                const bal =
                                  inv.balanceDue ??
                                  Math.max(
                                    0,
                                    Number(inv.totalAmount || 0) -
                                      Number(inv.amountPaid ?? inv.paidAmount ?? 0)
                                  );

                                return (
                                  <button
                                    key={inv.id}
                                    type="button"
                                    onClick={() => handleSelectInvoiceForReceipt(inv)}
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
                                        <span
                                          className="sf-code-badge"
                                          style={{ fontSize: '10.5px', padding: '1px 6px' }}
                                        >
                                          {inv.invoiceNumber}
                                        </span>
                                        <span>
                                          {inv.clientName || clientMap[inv.clientId]?.name || ''}
                                        </span>
                                      </div>
                                      <div
                                        style={{
                                          fontSize: '11.5px',
                                          color: '#64748B',
                                          marginTop: '2px',
                                        }}
                                      >
                                        {inv.projectName ||
                                          projectMap[inv.projectId]?.projectName ||
                                          ''}{' '}
                                        · Due: {formatINR(bal)}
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

                  {/* ACTIVE CLIENT SELECTOR */}
                  <div className="sf-field" ref={clientPickerRef}>
                    <label>Active Client *</label>
                    <div className="sf-custom-picker">
                      <button
                        type="button"
                        onClick={() => {
                          setInvoiceDropdownOpen(false);
                          setProjectDropdownOpen(false);
                          setClientDropdownOpen((prev) => !prev);
                        }}
                        className={`sf-picker-trigger ${clientDropdownOpen ? 'is-open' : ''}`}
                      >
                        {selectedFormClient ? (
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 700,
                                fontSize: '13px',
                                color: '#0F172A',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {selectedFormClient.name}
                            </div>
                            <div style={{ fontSize: '11px', color: '#64748B' }}>
                              {selectedFormClient.phone || selectedFormClient.clientCode || 'Active'}
                            </div>
                          </div>
                        ) : (
                          <span style={{ fontSize: '12.5px', fontWeight: 600, color: '#64748B' }}>
                            Select active client...
                          </span>
                        )}
                        <ChevronDown size={15} color="#64748B" />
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
                                placeholder="Search active client..."
                                className="sf-control has-icon"
                                style={{ background: '#FFFFFF' }}
                              />
                            </div>
                          </div>

                          <div className="sf-picker-menu-list">
                            {filteredActiveClients.map((client) => {
                              const isChosen = createModal.data.clientId === client.id;
                              return (
                                <button
                                  key={client.id}
                                  type="button"
                                  onClick={() => handleSelectActiveClient(client)}
                                  className={`sf-picker-option ${isChosen ? 'is-selected' : ''}`}
                                >
                                  <div>
                                    <div style={{ fontWeight: 700, fontSize: '12.5px' }}>
                                      {client.name}
                                    </div>
                                    <div style={{ fontSize: '11px', color: '#64748B' }}>
                                      {client.phone} {client.clientCode ? `· ${client.clientCode}` : ''}
                                    </div>
                                  </div>
                                  {isChosen && <Check size={15} color="#1D4ED8" />}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* PROJECT SELECTOR */}
                  <div className="sf-field" ref={projectPickerRef}>
                    <label>Project *</label>
                    <div className="sf-custom-picker">
                      <button
                        type="button"
                        onClick={() => {
                          setInvoiceDropdownOpen(false);
                          setClientDropdownOpen(false);
                          setProjectDropdownOpen((prev) => !prev);
                        }}
                        className={`sf-picker-trigger ${projectDropdownOpen ? 'is-open' : ''}`}
                      >
                        {selectedFormProject ? (
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 700,
                                fontSize: '13px',
                                color: '#0F172A',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {selectedFormProject.projectName}
                            </div>
                            <div style={{ fontSize: '11px', color: '#64748B' }}>
                              {selectedFormProject.projectCode || 'Project'}
                            </div>
                          </div>
                        ) : (
                          <span style={{ fontSize: '12.5px', fontWeight: 600, color: '#64748B' }}>
                            Select project...
                          </span>
                        )}
                        <ChevronDown size={15} color="#64748B" />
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
                                placeholder="Search project..."
                                className="sf-control has-icon"
                                style={{ background: '#FFFFFF' }}
                              />
                            </div>
                          </div>

                          <div className="sf-picker-menu-list">
                            {filteredProjectsForPicker.map((proj) => {
                              const isChosen = createModal.data.projectId === proj.id;
                              return (
                                <button
                                  key={proj.id}
                                  type="button"
                                  onClick={() => handleSelectProject(proj)}
                                  className={`sf-picker-option ${isChosen ? 'is-selected' : ''}`}
                                >
                                  <div>
                                    <div style={{ fontWeight: 700, fontSize: '12.5px' }}>
                                      {proj.projectName}
                                    </div>
                                    <div style={{ fontSize: '11px', color: '#64748B' }}>
                                      {proj.projectCode}
                                    </div>
                                  </div>
                                  {isChosen && <Check size={15} color="#1D4ED8" />}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* PAYMENT TYPE */}
                  <div className="sf-field">
                    <label>Payment Type *</label>
                    <select
                      value={createModal.data.paymentType}
                      onChange={(e) =>
                        setCreateModal((p) => ({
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

                  {/* PAYMENT METHOD */}
                  <div className="sf-field">
                    <label>Payment Method *</label>
                    <select
                      value={createModal.data.paymentMethod}
                      onChange={(e) =>
                        setCreateModal((p) => ({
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

                  {/* AMOUNT */}
                  <div className="sf-field">
                    <label>Amount Received (₹) *</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={createModal.data.amount}
                      onChange={(e) =>
                        setCreateModal((p) => ({
                          ...p,
                          data: { ...p.data, amount: e.target.value },
                        }))
                      }
                      placeholder="50000"
                      className="sf-control"
                    />
                  </div>

                  {/* PAYMENT STATUS */}
                  <div className="sf-field">
                    <label>Payment Status *</label>
                    <select
                      value={createModal.data.status}
                      onChange={(e) =>
                        setCreateModal((p) => ({
                          ...p,
                          data: { ...p.data, status: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      {RECEIPT_STATUS_OPTIONS.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* TRANSACTION REFERENCE */}
                  <div className="sf-field is-full">
                    <label>Transaction / UTR Reference</label>
                    <input
                      type="text"
                      value={createModal.data.transactionReference}
                      onChange={(e) =>
                        setCreateModal((p) => ({
                          ...p,
                          data: { ...p.data, transactionReference: e.target.value },
                        }))
                      }
                      placeholder="UPI123456789 / NEFT Ref / Cheque #"
                      className="sf-control"
                    />
                  </div>
                </div>
              </div>

              <div className="sf-modal-foot">
                <button
                  type="button"
                  disabled={createModal.submitting}
                  onClick={() => setCreateModal((p) => ({ ...p, open: false }))}
                  className="sf-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createModal.submitting}
                  className="sf-emerald-btn"
                >
                  <CheckCircle2 size={15} />
                  <span>
                    {createModal.submitting ? 'Generating...' : 'Generate Payment Receipt'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          2. VIEW RECEIPT DETAILS MODAL -> GET /api/finance/receipts/:id
             + Individual Export PDF / Excel buttons
         ========================================================= */}
      {detailModal.open && detailModal.receipt && (
        <div
          className="sf-modal-backdrop"
          onClick={() => setDetailModal({ open: false, loading: false, receipt: null })}
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span className="sf-code-badge">
                    {detailModal.receipt.receiptNumber || 'RECEIPT'}
                  </span>
                  <h3 className="sf-modal-title">Payment Receipt Details</h3>
                  {(() => {
                    const st = getReceiptStatusMeta(detailModal.receipt.status || 'SUCCESS');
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
              <button
                type="button"
                onClick={() => setDetailModal({ open: false, loading: false, receipt: null })}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <div
                style={{
                  padding: '16px',
                  borderRadius: '14px',
                  background: 'linear-gradient(135deg, #ECFDF5 0%, #EFF6FF 100%)',
                  border: '1px solid #A7F3D0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#047857' }}>
                    AMOUNT RECEIVED
                  </div>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: '#065F46' }}>
                    {formatINR(detailModal.receipt.amount)}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#475569' }}>
                    RECORDED ON
                  </div>
                  <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#0F172A' }}>
                    {formatDateTime(
                      detailModal.receipt.paymentDate || detailModal.receipt.createdAt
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
                    {detailModal.receipt.clientName ||
                      clientMap[detailModal.receipt.clientId]?.name ||
                      '—'}
                  </div>
                  {(detailModal.receipt.clientPhone ||
                    clientMap[detailModal.receipt.clientId]?.phone) && (
                    <div style={{ fontSize: '12.5px', color: '#475569' }}>
                      {detailModal.receipt.clientPhone ||
                        clientMap[detailModal.receipt.clientId]?.phone}
                    </div>
                  )}
                  {(detailModal.receipt.clientEmail ||
                    clientMap[detailModal.receipt.clientId]?.email) && (
                    <div style={{ fontSize: '12px', color: '#64748B' }}>
                      {detailModal.receipt.clientEmail ||
                        clientMap[detailModal.receipt.clientId]?.email}
                    </div>
                  )}
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    LINKED INVOICE & PROJECT
                  </div>
                  <div style={{ fontWeight: 700, marginTop: '3px', fontSize: '13px' }}>
                    {detailModal.receipt.invoiceNumber ||
                      invoiceMap[detailModal.receipt.invoiceId]?.invoiceNumber ||
                      '—'}
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#475569' }}>
                    {detailModal.receipt.projectName ||
                      projectMap[detailModal.receipt.projectId]?.projectName ||
                      '—'}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    PAYMENT TYPE
                  </div>
                  <div style={{ fontWeight: 700, marginTop: '3px', fontSize: '13px' }}>
                    {getPaymentTypeMeta(detailModal.receipt.paymentType).label}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    PAYMENT METHOD & REFERENCE
                  </div>
                  <div style={{ fontWeight: 700, marginTop: '3px', fontSize: '13px' }}>
                    {getPaymentMethodLabel(detailModal.receipt.paymentMethod)}
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#475569' }}>
                    Ref: {detailModal.receipt.transactionReference || '—'}
                  </div>
                </div>

                {detailModal.receipt.receivedByName && (
                  <div>
                    <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                      RECEIVED BY
                    </div>
                    <div style={{ fontWeight: 600, marginTop: '3px', fontSize: '13px' }}>
                      {detailModal.receipt.receivedByName}
                    </div>
                  </div>
                )}

                {detailModal.receipt.notes && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                      NOTES
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#334155', marginTop: '3px' }}>
                      {detailModal.receipt.notes}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="sf-modal-foot" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {/* GET /api/finance/receipts/{receiptId}/export/pdf */}
                <button
                  type="button"
                  disabled={Boolean(exportingReceiptKey)}
                  onClick={() => handleExportSingleReceipt(detailModal.receipt, 'pdf')}
                  className="sf-export-btn is-pdf"
                >
                  {exportingReceiptKey === `${detailModal.receipt.id}:pdf` ? (
                    <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                  ) : (
                    <FileDown size={14} />
                  )}
                  <span>
                    {exportingReceiptKey === `${detailModal.receipt.id}:pdf`
                      ? 'Downloading PDF...'
                      : 'Download PDF'}
                  </span>
                </button>

                {/* GET /api/finance/receipts/{receiptId}/export/excel */}
                <button
                  type="button"
                  disabled={Boolean(exportingReceiptKey)}
                  onClick={() => handleExportSingleReceipt(detailModal.receipt, 'excel')}
                  className="sf-export-btn is-excel"
                >
                  {exportingReceiptKey === `${detailModal.receipt.id}:excel` ? (
                    <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                  ) : (
                    <FileSpreadsheet size={14} />
                  )}
                  <span>
                    {exportingReceiptKey === `${detailModal.receipt.id}:excel`
                      ? 'Downloading Excel...'
                      : 'Download Excel'}
                  </span>
                </button>

                {(detailModal.receipt.status || 'SUCCESS') === 'SUCCESS' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailModal.receipt;
                      setDetailModal({ open: false, loading: false, receipt: null });
                      openRefundModal(target);
                    }}
                    className="sf-amber-btn"
                  >
                    <RotateCcw size={15} />
                    <span>Request Refund</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setDetailModal({ open: false, loading: false, receipt: null })}
                className="sf-primary-btn"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          3. REQUEST REFUND MODAL -> POST /api/finance/refunds
         ========================================================= */}
      {refundModal.open && refundModal.receipt && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !refundModal.submitting &&
            setRefundModal({
              open: false,
              receipt: null,
              data: createEmptyRefundForm(),
              submitting: false,
            })
          }
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div
              className="sf-panel-top-bar"
              style={{ background: 'linear-gradient(90deg, #D97706 0%, #F59E0B 100%)' }}
            />
            <div className="sf-modal-head">
              <div>
                <h3 className="sf-modal-title">Request Payment Refund</h3>
                <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                  Receipt <strong>{refundModal.receipt.receiptNumber}</strong> · Paid:{' '}
                  <strong>{formatINR(refundModal.receipt.amount)}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setRefundModal({
                    open: false,
                    receipt: null,
                    data: createEmptyRefundForm(),
                    submitting: false,
                  })
                }
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleRefundSubmit} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
                <div className="sf-form-grid">
                  <div className="sf-field">
                    <label>Refund Amount (₹) *</label>
                    <input
                      type="number"
                      min="1"
                      max={refundModal.receipt.amount || undefined}
                      step="1"
                      required
                      value={refundModal.data.amount}
                      onChange={(e) =>
                        setRefundModal((p) => ({
                          ...p,
                          data: { ...p.data, amount: e.target.value },
                        }))
                      }
                      placeholder="10000"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Refund Method *</label>
                    <select
                      value={refundModal.data.refundMethod}
                      onChange={(e) =>
                        setRefundModal((p) => ({
                          ...p,
                          data: { ...p.data, refundMethod: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      {REFUND_METHOD_OPTIONS.map((rm) => (
                        <option key={rm.value} value={rm.value}>
                          {rm.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field is-full">
                    <label>Reason for Refund *</label>
                    <input
                      type="text"
                      required
                      value={refundModal.data.reason}
                      onChange={(e) =>
                        setRefundModal((p) => ({
                          ...p,
                          data: { ...p.data, reason: e.target.value },
                        }))
                      }
                      placeholder="Scope reduction / excess advance paid / order cancellation"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field is-full">
                    <label>Additional Notes</label>
                    <textarea
                      value={refundModal.data.notes}
                      onChange={(e) =>
                        setRefundModal((p) => ({
                          ...p,
                          data: { ...p.data, notes: e.target.value },
                        }))
                      }
                      placeholder="Client bank / UPI refund details..."
                      className="sf-textarea"
                    />
                  </div>
                </div>
              </div>

              <div className="sf-modal-foot">
                <button
                  type="button"
                  disabled={refundModal.submitting}
                  onClick={() =>
                    setRefundModal({
                      open: false,
                      receipt: null,
                      data: createEmptyRefundForm(),
                      submitting: false,
                    })
                  }
                  className="sf-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={refundModal.submitting}
                  className="sf-amber-btn"
                >
                  <RotateCcw size={15} />
                  <span>
                    {refundModal.submitting ? 'Submitting...' : 'Submit Refund Request'}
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

export default PaymentReceiptsPage;