// src/pages/RefundsPage.jsx
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Search,
  Plus,
  Filter,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  X,
  Loader2,
  Eye,
  IndianRupee,
  UserCheck,
  FileText,
  Receipt,
  BadgeCheck,
  Layers,
  RotateCcw,
  Ban,
  ShieldCheck,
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

const REFUND_STATUS_OPTIONS = [
  {
    value: 'REQUESTED',
    label: 'Requested',
    bg: '#FEFCE8',
    color: '#A16207',
    border: '#FEF08A',
  },
  {
    value: 'APPROVED',
    label: 'Approved',
    bg: '#EFF6FF',
    color: '#1D4ED8',
    border: '#BFDBFE',
  },
  {
    value: 'PROCESSED',
    label: 'Processed',
    bg: '#ECFDF5',
    color: '#047857',
    border: '#A7F3D0',
  },
  {
    value: 'REJECTED',
    label: 'Rejected',
    bg: '#FEF2F2',
    color: '#B91C1C',
    border: '#FECACA',
  },
  {
    value: 'CANCELLED',
    label: 'Cancelled',
    bg: '#F8FAFC',
    color: '#475569',
    border: '#CBD5E1',
  },
];

const REFUND_METHOD_OPTIONS = [
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer (NEFT / RTGS / IMPS)' },
  { value: 'CASH', label: 'Cash' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'CARD', label: 'Card Reversal' },
  { value: 'OTHER', label: 'Other' },
];

function createEmptyRefundForm(receipt = null) {
  return {
    paymentReceiptId: receipt?.id || '',
    amount: receipt?.amount ? String(receipt.amount) : '',
    refundMethod: receipt?.paymentMethod || 'BANK_TRANSFER',
    reason: '',
    notes: '',
  };
}

function getRefundStatusMeta(status) {
  return (
    REFUND_STATUS_OPTIONS.find((s) => s.value === status) || {
      value: status || 'REQUESTED',
      label: status || 'Requested',
      bg: '#FEFCE8',
      color: '#A16207',
      border: '#FEF08A',
    }
  );
}

function getRefundMethodLabel(method) {
  return REFUND_METHOD_OPTIONS.find((m) => m.value === method)?.label || method || '—';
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
const getPaymentMethodLabel = (method) => {
  if (!method) return "—";

  const labels = {
    CASH: "Cash",
    UPI: "UPI",
    BANK_TRANSFER: "Bank Transfer",
    CHEQUE: "Cheque",
    CARD: "Card",
    CREDIT_CARD: "Credit Card",
    DEBIT_CARD: "Debit Card",
    OTHER: "Other",
  };

  const key = String(method).toUpperCase();

  return labels[key] ||
    key.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
};

export function RefundsPage({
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

  // Lookup Data (Successful Receipts, Clients & Projects)
  const [receiptOptions, setReceiptOptions] = useState([]);
  const [clientOptions, setClientOptions] = useState([]);
  const [projectOptions, setProjectOptions] = useState([]);
  const [loadingLookups, setLoadingLookups] = useState(false);

  // Custom Searchable Receipt Dropdown State
  const [receiptDropdownOpen, setReceiptDropdownOpen] = useState(false);
  const [receiptSearchTerm, setReceiptSearchTerm] = useState('');
  const receiptPickerRef = useRef(null);

  // Refunds List State -> GET /api/finance/refunds
  const [refunds, setRefunds] = useState([]);
  const [pagination, setPagination] = useState({
    page: 0,
    size: 10,
    total: 0,
    totalPages: 0,
  });
  const [loadingList, setLoadingList] = useState(false);

  // Export Loading States
  // Bulk list export: 'pdf' | 'excel' | null
  const [exportingFormat, setExportingFormat] = useState(null);
  // Individual refund PDF export: refund.id | null
  const [exportingRefundId, setExportingRefundId] = useState(null);

  // Query Filters (`page, size, search, status, clientId, projectId`)
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [clientIdFilter, setClientIdFilter] = useState('');
  const [projectIdFilter, setProjectIdFilter] = useState('');

  // Toast Notification
  const [toast, setToast] = useState(null);

  // 1. Create Refund Request Modal -> POST /api/finance/refunds
  const [createModal, setCreateModal] = useState({
    open: false,
    data: createEmptyRefundForm(),
    submitting: false,
  });

  // 2. View Refund Details Modal -> GET /api/finance/refunds/:id
  const [detailModal, setDetailModal] = useState({
    open: false,
    loading: false,
    refund: null,
  });

  // 3. Process Refund Modal -> PATCH /api/finance/refunds/:id/status (status: PROCESSED)
  const [processModal, setProcessModal] = useState({
    open: false,
    refund: null,
    transactionReference: '',
    notes: '',
    submitting: false,
  });

  // 4. Reject / Cancel Refund Modal -> PATCH /api/finance/refunds/:id/status (status: REJECTED or CANCELLED)
  const [actionModal, setActionModal] = useState({
    open: false,
    mode: 'reject', // 'reject' | 'cancel'
    refund: null,
    reason: '',
    submitting: false,
  });

  const [approvingId, setApprovingId] = useState(null);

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

  // Outside click handler for searchable receipt dropdown
  useEffect(() => {
    if (!receiptDropdownOpen) return;
    const handleOutside = (e) => {
      if (receiptPickerRef.current && !receiptPickerRef.current.contains(e.target)) {
        setReceiptDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [receiptDropdownOpen]);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPagination((prev) => ({ ...prev, page: 0 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetch Receipts, Clients & Projects for dropdown selectors and filters
  const fetchLookups = useCallback(async () => {
    setLoadingLookups(true);
    try {
      const [receiptsRes, clientsRes, projectsRes] = await Promise.all([
        api.get(`${financeBasePath}/receipts`, {
          headers: getAuthHeaders(),
          params: { page: 0, size: 200, status: 'SUCCESS' },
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

      if (receiptsRes.data?.success) {
        setReceiptOptions(receiptsRes.data.data || receiptsRes.data.receipts || []);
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
      const d = res.data.data;

      setSummary({
        totalInvoices: Number(d.totalInvoices ?? 0),
        invoicedAmount: Number(d.totalInvoiced ?? 0),
        receivedAmount: Number(d.totalReceived ?? 0),
        refundedAmount: Number(d.totalRefunded ?? 0),
        netReceived: Number(d.netReceived ?? 0),
        outstandingAmount: Number(d.outstandingInvoices ?? 0),
        pendingRefunds: Number(d.pendingRefunds ?? 0),
      });
    }
  } catch (err) {
    if (err?.response?.status === 401) {
      handleUnauthorized();
    }
    console.error("Finance summary error:", err);
  }
}, [financeBasePath, getAuthHeaders, handleUnauthorized]);

  // Fetch Paginated Refunds -> GET /api/finance/refunds
  const fetchRefunds = useCallback(async () => {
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

      const res = await api.get(`${financeBasePath}/refunds`, {
        headers: getAuthHeaders(),
        params,
      });

      if (res.data?.success) {
        setRefunds(res.data.data || res.data.refunds || []);
        if (res.data.pagination) {
          setPagination((prev) => ({ ...prev, ...res.data.pagination }));
        }
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load refunds');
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
      fetchRefunds();
    }
  }, [verifying, fetchRefunds]);

  const refreshAll = () => {
    fetchSummary();
    fetchLookups();
    fetchRefunds();
  };

  // =========================================================
  // EXPORT APIS (BINARY BLOB DOWNLOADS)
  // 1. GET /api/finance/refunds/export/pdf
  // 2. GET /api/finance/refunds/export/excel
  // 3. GET /api/finance/refunds/:id/export/pdf
  // =========================================================

  const triggerBlobDownload = (blobData, contentType, filename) => {
    const blob = new Blob([blobData], { type: contentType });
    const objectUrl = window.URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = objectUrl;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => {
      window.URL.revokeObjectURL(objectUrl);
    }, 2000);
  };

  // Bulk Refunds List Export -> GET /api/finance/refunds/export/pdf | /excel
  const handleExportRefundsList = async (format) => {
    if (exportingFormat) return;

    const isPdf = format === 'pdf';
    const endpoint = isPdf
      ? `${financeBasePath}/refunds/export/pdf`
      : `${financeBasePath}/refunds/export/excel`;
    const fallbackFilename = isPdf ? 'Refunds.pdf' : 'Refunds.xlsx';

    const params = {
      search: debouncedSearch || '',
      status: statusFilter || '',
      clientId: clientIdFilter || '',
      projectId: projectIdFilter || '',
    };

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
        let errMsg = `Failed to export refunds as ${isPdf ? 'PDF' : 'Excel'}`;
        try {
          const parsed = JSON.parse(text);
          if (parsed?.message) errMsg = parsed.message;
        } catch {
          // ignore
        }
        showToast('error', errMsg);
        return;
      }

      const filename = extractFilenameFromDisposition(
        res.headers?.['content-disposition'],
        fallbackFilename
      );

      triggerBlobDownload(res.data, contentType, filename);
      showToast(
        'success',
        `Refunds list exported as ${isPdf ? 'PDF (Refunds.pdf)' : 'Excel (Refunds.xlsx)'}`
      );
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }

      let errMsg = `Failed to export refunds as ${isPdf ? 'PDF' : 'Excel'}`;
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

  // Individual Refund PDF Export -> GET /api/finance/refunds/:id/export/pdf
  const handleExportSingleRefundPdf = async (refund) => {
    if (!refund?.id || exportingRefundId) return;

    const safeCode = (refund.refundNumber || refund.id).replace(/[^a-zA-Z0-9-_]/g, '');
    const fallbackFilename = `${safeCode}.pdf`;

    setExportingRefundId(refund.id);

    try {
      const res = await api.get(`${financeBasePath}/refunds/${refund.id}/export/pdf`, {
        headers: {
          ...getAuthHeaders(),
          Accept: 'application/pdf',
        },
        responseType: 'blob',
      });

      const contentType = res.headers?.['content-type'] || 'application/pdf';

      if (contentType.includes('application/json')) {
        const text = await res.data.text();
        let errMsg = 'Refund not found';
        try {
          const parsed = JSON.parse(text);
          if (parsed?.message) errMsg = parsed.message;
        } catch {
          // ignore
        }
        showToast('error', errMsg);
        return;
      }

      const filename = extractFilenameFromDisposition(
        res.headers?.['content-disposition'],
        fallbackFilename
      );

      triggerBlobDownload(res.data, contentType, filename);
      showToast('success', `Downloaded ${refund.refundNumber || 'Refund'} PDF`);
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }

      let errMsg = `Failed to download ${refund.refundNumber || 'refund'} PDF`;
      if (err?.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const parsed = JSON.parse(text);
          if (parsed?.message) errMsg = parsed.message;
        } catch {
          if (err?.response?.status === 404) errMsg = 'Refund not found';
        }
      } else if (err?.response?.data?.message) {
        errMsg = err.response.data.message;
      } else if (err?.response?.status === 404) {
        errMsg = 'Refund not found';
      }
      showToast('error', errMsg);
    } finally {
      setExportingRefundId(null);
    }
  };

  // Lookup Maps
  const receiptMap = useMemo(() => {
    const map = {};
    receiptOptions.forEach((r) => {
      map[r.id] = r;
    });
    return map;
  }, [receiptOptions]);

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

  // Searchable Successful Receipts for Refund Modal
  const filteredReceiptsForPicker = useMemo(() => {
    const successfulReceipts = receiptOptions.filter(
      (r) => (r.status || 'SUCCESS') === 'SUCCESS'
    );
    const q = receiptSearchTerm.trim().toLowerCase();
    if (!q) return successfulReceipts;
    return successfulReceipts.filter((r) => {
      const recNum = (r.receiptNumber || '').toLowerCase();
      const invNum = (r.invoiceNumber || '').toLowerCase();
      const clientName = (r.clientName || clientMap[r.clientId]?.name || '').toLowerCase();
      const projName = (r.projectName || projectMap[r.projectId]?.projectName || '').toLowerCase();
      return (
        recNum.includes(q) || invNum.includes(q) || clientName.includes(q) || projName.includes(q)
      );
    });
  }, [receiptOptions, receiptSearchTerm, clientMap, projectMap]);

  const selectedFormReceipt = createModal.data.paymentReceiptId
    ? receiptMap[createModal.data.paymentReceiptId] || null
    : null;

  const handleSidebarSelect = (item) => {
    if (item.id === 'refunds') return;
    if (item.path) {
      navigate(item.path);
    }
  };

  const handleLogout = async () => {
    await logoutSession(authBasePath);
    navigate('/login', { replace: true });
  };

  // =========================================================
  // 1. CREATE REFUND REQUEST -> POST /api/finance/refunds
  // =========================================================

  const openCreateModal = () => {
    setReceiptSearchTerm('');
    setReceiptDropdownOpen(false);
    setCreateModal({
      open: true,
      data: createEmptyRefundForm(),
      submitting: false,
    });
  };

  const handleSelectReceiptForRefund = (rec) => {
    setCreateModal((prev) => ({
      ...prev,
      data: {
        ...prev.data,
        paymentReceiptId: rec.id,
        amount: rec.amount ? String(rec.amount) : prev.data.amount,
        refundMethod: rec.paymentMethod || prev.data.refundMethod,
      },
    }));
    setReceiptDropdownOpen(false);
    setReceiptSearchTerm('');
  };

  const handleCreateRefundSubmit = async (e) => {
    e.preventDefault();
    const { data } = createModal;

    if (!data.paymentReceiptId) {
      showToast('error', 'Please select a successful payment receipt to refund.');
      return;
    }

    const refundAmt = Number(data.amount || 0);
    if (!refundAmt || refundAmt <= 0) {
      showToast('error', 'Refund amount must be greater than ₹0.');
      return;
    }

    const maxAllowed = Number(selectedFormReceipt?.amount || 0);
    if (maxAllowed > 0 && refundAmt > maxAllowed) {
      showToast(
        'error',
        `Refund amount cannot exceed receipt payment of ${formatINR(maxAllowed)}.`
      );
      return;
    }

    if (!data.reason.trim()) {
      showToast('error', 'Please enter a reason for the refund.');
      return;
    }

    setCreateModal((prev) => ({ ...prev, submitting: true }));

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
      const refundNumber = res.data?.data?.refundNumber;
      showToast(
        'success',
        res.data?.message ||
          `Refund request ${refundNumber || ''} submitted for ${formatINR(refundAmt)}`
      );
      setCreateModal({
        open: false,
        data: createEmptyRefundForm(),
        submitting: false,
      });
      refreshAll();
    } catch (err) {
      setCreateModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to submit refund request');
    }
  };

  // =========================================================
  // 2. VIEW REFUND DETAILS -> GET /api/finance/refunds/:id
  // =========================================================

  const openDetailModal = async (refund) => {
    setDetailModal({
      open: true,
      loading: true,
      refund,
    });

    try {
      const res = await api.get(`${financeBasePath}/refunds/${refund.id}`, {
        headers: getAuthHeaders(),
      });
      const fullRefund = res.data?.data || res.data || refund;
      setDetailModal({
        open: true,
        loading: false,
        refund: fullRefund,
      });
    } catch (err) {
      setDetailModal({
        open: true,
        loading: false,
        refund,
      });
      showToast('error', err?.response?.data?.message || 'Could not load full refund details');
    }
  };

  // =========================================================
  // 3. APPROVE REFUND -> PATCH /api/finance/refunds/:id/status (status: APPROVED)
  // =========================================================

  const handleApproveRefund = async (refund) => {
    setApprovingId(refund.id);
    try {
      const res = await api.patch(
        `${financeBasePath}/refunds/${refund.id}/status`,
        { status: 'APPROVED' },
        { headers: getAuthHeaders() }
      );
      showToast(
        'success',
        res.data?.message || `Refund ${refund.refundNumber || ''} approved`
      );
      refreshAll();
    } catch (err) {
      showToast('error', err?.response?.data?.message || 'Failed to approve refund');
    } finally {
      setApprovingId(null);
    }
  };

  // =========================================================
  // 4. PROCESS REFUND -> PATCH /api/finance/refunds/:id/status (status: PROCESSED)
  // =========================================================

  const openProcessModal = (refund) => {
    setProcessModal({
      open: true,
      refund,
      transactionReference: '',
      notes: refund.notes || '',
      submitting: false,
    });
  };

  const handleProcessSubmit = async (e) => {
    e.preventDefault();
    const { refund, transactionReference, notes } = processModal;

    if (!transactionReference.trim()) {
      showToast('error', 'Please enter the payout transaction / UTR reference.');
      return;
    }

    setProcessModal((prev) => ({ ...prev, submitting: true }));

    try {
      const res = await api.patch(
        `${financeBasePath}/refunds/${refund.id}/status`,
        {
          status: 'PROCESSED',
          transactionReference: transactionReference.trim(),
          notes: notes.trim() || null,
        },
        { headers: getAuthHeaders() }
      );

      showToast(
        'success',
        res.data?.message ||
          `Refund ${refund.refundNumber || ''} processed and invoice balance updated`
      );
      setProcessModal({
        open: false,
        refund: null,
        transactionReference: '',
        notes: '',
        submitting: false,
      });
      refreshAll();
    } catch (err) {
      setProcessModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to process refund payout');
    }
  };

  // =========================================================
  // 5. REJECT OR CANCEL REFUND
  //    PATCH /api/finance/refunds/:id/status
  // =========================================================

  const openRejectOrCancelModal = (refund, mode) => {
    setActionModal({
      open: true,
      mode,
      refund,
      reason: '',
      submitting: false,
    });
  };

  const handleRejectOrCancelSubmit = async (e) => {
    e.preventDefault();
    const { refund, mode, reason } = actionModal;

    if (mode === 'reject' && !reason.trim()) {
      showToast('error', 'Please enter a rejection reason.');
      return;
    }

    setActionModal((prev) => ({ ...prev, submitting: true }));

    const nextStatus = mode === 'reject' ? 'REJECTED' : 'CANCELLED';
    const actionReason = reason.trim() || 'Cancelled by finance team';

    try {
      const res = await api.patch(
        `${financeBasePath}/refunds/${refund.id}/status`,
        {
          status: nextStatus,
          notes: actionReason,
        },
        { headers: getAuthHeaders() }
      );

      showToast(
        'success',
        res.data?.message ||
          `Refund ${refund.refundNumber || ''} ${mode === 'reject' ? 'rejected' : 'cancelled'}`
      );
      setActionModal({
        open: false,
        mode: 'reject',
        refund: null,
        reason: '',
        submitting: false,
      });
      refreshAll();
    } catch (err) {
      setActionModal((prev) => ({ ...prev, submitting: false }));
      showToast(
        'error',
        err?.response?.data?.message || `Failed to ${mode} refund request`
      );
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
          Loading Refunds Workspace...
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

        .sf-danger-btn {
          height: 38px;
          padding: 0 14px;
          border-radius: 10px;
          border: none;
          background: linear-gradient(135deg, #DC2626 0%, #991B1B 100%);
          color: #FFFFFF;
          font-size: 13px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
          white-space: nowrap;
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

        /* FINANCE SUMMARY KPI CARDS */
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
          grid-template-columns: 1.9fr 1fr 1.2fr 1.2fr 0.8fr;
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
          background: linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%);
          color: #B45309;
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

        .sf-act-btn.is-approve:hover:not(:disabled) {
          background: #EFF6FF;
          border-color: #93C5FD;
          color: #1D4ED8;
        }

        .sf-act-btn.is-process:hover:not(:disabled) {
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

        @media (max-width: 1200px) {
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
            background: linear-gradient(135deg, #D97706 0%, #B45309 100%);
            color: #FFFFFF;
            font-size: 14.5px;
            font-weight: 800;
            letter-spacing: -0.01em;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            cursor: pointer;
            box-shadow: 0 16px 32px -6px rgba(180, 83, 9, 0.5);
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
        activeId="refunds"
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
              <h1 className="sf-page-title">Refunds Management</h1>
              <p className="sf-page-sub">
                Review refund requests, approve payouts, process disbursements, and export
                refund PDFs & Excel workbooks.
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
            <button type="button" onClick={openCreateModal} className="sf-amber-btn">
              <Plus size={17} strokeWidth={2.5} />
              <span>Request Refund</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* FINANCE SUMMARY KPI CARDS */}
          <section className="sf-kpi-grid">
            <div
              className={`sf-kpi-card ${statusFilter === 'REQUESTED' ? 'is-active-filter' : ''}`}
              onClick={() => {
                setStatusFilter('REQUESTED');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Filter requested refunds"
            >
              <div className="sf-kpi-head">
                <span>Pending Refunds</span>
                <Clock size={15} color="#D97706" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#B45309' }}>
                {summary.pendingRefunds ?? 0}
              </div>
              <div className="sf-kpi-sub">Awaiting approval or payout</div>
            </div>

            <div
              className={`sf-kpi-card ${statusFilter === 'PROCESSED' ? 'is-active-filter' : ''}`}
              onClick={() => {
                setStatusFilter('PROCESSED');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Filter processed refunds"
            >
              <div className="sf-kpi-head">
                <span>Total Refunded</span>
                <RotateCcw size={15} color="#DC2626" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#B91C1C' }}>
                {formatINR(summary.refundedAmount)}
              </div>
              <div className="sf-kpi-sub">Disbursed back to clients</div>
            </div>

            <div
              className={`sf-kpi-card ${statusFilter === '' ? 'is-active-filter' : ''}`}
              onClick={() => {
                setStatusFilter('');
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              title="Show all refunds"
            >
              <div className="sf-kpi-head">
                <span>Net Received</span>
                <IndianRupee size={15} color="#059669" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#047857' }}>
                {formatINR(summary.netReceived)}
              </div>
              <div className="sf-kpi-sub">
                From {formatINR(summary.receivedAmount)} gross received
              </div>
            </div>

            <div
              className="sf-kpi-card"
              onClick={() => navigate('/dashboard/finance/invoices')}
              title="View invoices"
            >
              <div className="sf-kpi-head">
                <span>Total Invoiced</span>
                <FileText size={15} color="#2563EB" />
              </div>
              <div className="sf-kpi-val">{formatINR(summary.invoicedAmount)}</div>
              <div className="sf-kpi-sub">
                {summary.outstandingInvoices ?? 0} outstanding invoices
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
              <span>All Refunds</span>
            </button>
            {REFUND_STATUS_OPTIONS.map((st) => (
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

          {/* MAIN REFUNDS DIRECTORY PANEL */}
          <section className="sf-panel">
            <div className="sf-panel-top-bar" />

            {/* TOOLBAR */}
            <div className="sf-toolbar">
              <div className="sf-toolbar-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Layers size={16} color="#2563EB" />
                  <span style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A' }}>
                    Refunds Register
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
                  {/* GET /api/finance/refunds/export/pdf */}
                  <button
                    type="button"
                    disabled={Boolean(exportingFormat)}
                    onClick={() => handleExportRefundsList('pdf')}
                    className="sf-export-btn is-pdf"
                    title="Export matching refunds list as PDF (Refunds.pdf)"
                  >
                    {exportingFormat === 'pdf' ? (
                      <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                    ) : (
                      <FileDown size={14} />
                    )}
                    <span>{exportingFormat === 'pdf' ? 'Exporting PDF...' : 'Export PDF'}</span>
                  </button>

                  {/* GET /api/finance/refunds/export/excel */}
                  <button
                    type="button"
                    disabled={Boolean(exportingFormat)}
                    onClick={() => handleExportRefundsList('excel')}
                    className="sf-export-btn is-excel"
                    title="Export matching refunds list as Excel workbook (Refunds.xlsx)"
                  >
                    {exportingFormat === 'excel' ? (
                      <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                    ) : (
                      <FileSpreadsheet size={14} />
                    )}
                    <span>
                      {exportingFormat === 'excel' ? 'Exporting Excel...' : 'Export Excel'}
                    </span>
                  </button>

                  <button type="button" onClick={resetFilters} className="sf-icon-btn">
                    <Filter size={14} />
                    <span>Reset Filters</span>
                  </button>
                </div>
              </div>

              {/* Query params: page, size, search, status, clientId, projectId */}
              <div className="sf-filters-grid">
                <div className="sf-input-wrap">
                  <Search size={14} className="sf-input-icon" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search refund #, receipt #, client..."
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
                  {REFUND_STATUS_OPTIONS.map((st) => (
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

            {/* DATA TABLE (GET /api/finance/refunds) */}
            <div className="sf-table-wrap">
              <table className="sf-table">
                <thead>
                  <tr>
                    <th>Refund # & Date</th>
                    <th>Receipt & Invoice</th>
                    <th>Client & Project</th>
                    <th>Method & Reason</th>
                    <th>Refund Amount</th>
                    <th>Status</th>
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
                          Loading refunds...
                        </div>
                      </td>
                    </tr>
                  ) : refunds.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '48px 16px' }}>
                        <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '15px' }}>
                          No refund requests found
                        </div>
                        <div style={{ color: '#64748B', fontSize: '13px', marginTop: '4px' }}>
                          Click Request Refund to initiate a refund against a successful payment
                          receipt.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    refunds.map((refItem) => {
                      const st = getRefundStatusMeta(refItem.status || 'REQUESTED');
                      const fallbackReceipt = refItem.paymentReceiptId
                        ? receiptMap[refItem.paymentReceiptId]
                        : null;
                      const fallbackClient = refItem.clientId ? clientMap[refItem.clientId] : null;
                      const fallbackProject = refItem.projectId
                        ? projectMap[refItem.projectId]
                        : null;

                      const displayReceiptNum =
                        refItem.receiptNumber || fallbackReceipt?.receiptNumber || '—';
                      const displayInvoiceNum =
                        refItem.invoiceNumber || fallbackReceipt?.invoiceNumber || '—';
                      const displayClientName =
                        refItem.clientName ||
                        fallbackClient?.name ||
                        fallbackReceipt?.clientName ||
                        'Unknown Client';
                      const displayProjectName =
                        refItem.projectName ||
                        fallbackProject?.projectName ||
                        fallbackReceipt?.projectName ||
                        '—';

                      const statusVal = refItem.status || 'REQUESTED';
                      const canApprove = statusVal === 'REQUESTED';
                      const canProcess = statusVal === 'APPROVED';
                      const canReject = statusVal === 'REQUESTED' || statusVal === 'APPROVED';
                      const canCancel = statusVal === 'REQUESTED' || statusVal === 'APPROVED';
                      const isExportingPdf = exportingRefundId === refItem.id;

                      return (
                        <tr key={refItem.id}>
                          <td>
                            <span
                              className="sf-code-badge"
                              style={{
                                background: '#FFFBEB',
                                color: '#B45309',
                                borderColor: '#FDE68A',
                              }}
                            >
                              {refItem.refundNumber || 'REF-NEW'}
                            </span>
                            <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                              {formatDateTime(refItem.createdAt)}
                            </div>
                          </td>

                          <td>
                            <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '13px' }}>
                              {displayReceiptNum}
                            </div>
                            <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                              Inv: {displayInvoiceNum}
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
                            <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                              {displayProjectName}
                            </div>
                          </td>

                          <td style={{ maxWidth: '240px' }}>
                            <div style={{ fontWeight: 700, fontSize: '12.5px', color: '#0F172A' }}>
                              {getRefundMethodLabel(refItem.refundMethod)}
                            </div>
                            <div
                              style={{
                                fontSize: '11.5px',
                                color: '#64748B',
                                marginTop: '2px',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                              title={refItem.reason || ''}
                            >
                              {refItem.reason || '—'}
                            </div>
                          </td>

                          <td>
                            <div
                              style={{
                                fontWeight: 800,
                                fontSize: '14px',
                                color: statusVal === 'PROCESSED' ? '#B91C1C' : '#0F172A',
                              }}
                            >
                              {formatINR(refItem.amount)}
                            </div>
                            {refItem.transactionReference && (
                              <div style={{ fontSize: '11px', color: '#047857', marginTop: '2px' }}>
                                UTR: {refItem.transactionReference}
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
                              {/* GET /api/finance/refunds/:id */}
                              <button
                                type="button"
                                onClick={() => openDetailModal(refItem)}
                                className="sf-act-btn"
                                title="View Refund Details"
                              >
                                <Eye size={15} />
                              </button>

                              {/* GET /api/finance/refunds/:id/export/pdf */}
                              <button
                                type="button"
                                disabled={Boolean(exportingRefundId)}
                                onClick={() => handleExportSingleRefundPdf(refItem)}
                                className="sf-act-btn is-pdf-row"
                                title={`Download ${refItem.refundNumber || 'Refund'} PDF`}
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

                              {/* PATCH /api/finance/refunds/:id/status (status: APPROVED) */}
                              {canApprove && (
                                <button
                                  type="button"
                                  disabled={approvingId === refItem.id}
                                  onClick={() => handleApproveRefund(refItem)}
                                  className="sf-act-btn is-approve"
                                  title="Approve Refund Request"
                                >
                                  {approvingId === refItem.id ? (
                                    <Loader2
                                      size={14}
                                      style={{ animation: 'spin 0.85s linear infinite' }}
                                    />
                                  ) : (
                                    <ShieldCheck size={15} />
                                  )}
                                </button>
                              )}

                              {/* PATCH /api/finance/refunds/:id/status (status: PROCESSED) */}
                              {canProcess && (
                                <button
                                  type="button"
                                  onClick={() => openProcessModal(refItem)}
                                  className="sf-act-btn is-process"
                                  title="Process Refund Payout"
                                >
                                  <BadgeCheck size={15} />
                                </button>
                              )}

                              {/* PATCH /api/finance/refunds/:id/status (REJECTED) */}
                              {canReject && (
                                <button
                                  type="button"
                                  onClick={() => openRejectOrCancelModal(refItem, 'reject')}
                                  className="sf-act-btn is-danger"
                                  title="Reject Refund"
                                >
                                  <XCircle size={14} />
                                </button>
                              )}

                              {/* PATCH /api/finance/refunds/:id/status (CANCELLED) */}
                              {canCancel && (
                                <button
                                  type="button"
                                  onClick={() => openRejectOrCancelModal(refItem, 'cancel')}
                                  className="sf-act-btn"
                                  title="Cancel Refund Request"
                                >
                                  <Ban size={14} />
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
                {pagination.total ?? 0} total refunds)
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

      {/* MOBILE BOTTOM-RIGHT FLOATING REQUEST REFUND BUTTON */}
      <button
        type="button"
        onClick={openCreateModal}
        className="sf-mobile-fab"
        aria-label="Request Refund"
      >
        <span className="sf-mobile-fab-icon">
          <Plus size={18} strokeWidth={2.75} />
        </span>
        <span>Request Refund</span>
      </button>

      {/* =========================================================
          1. REQUEST REFUND MODAL -> POST /api/finance/refunds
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
              style={{ background: 'linear-gradient(90deg, #D97706 0%, #F59E0B 100%)' }}
            />
            <div className="sf-modal-head">
              <div>
                <h3 className="sf-modal-title">Create Refund Request</h3>
                <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                  Select a successful payment receipt to initiate a partial or full refund.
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

            <form onSubmit={handleCreateRefundSubmit} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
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
                    Refunds require approval and payout processing before invoice balances are
                    adjusted.
                  </span>
                </div>

                <div className="sf-form-grid">
                  {/* PAYMENT RECEIPT SELECTOR */}
                  <div className="sf-field is-full" ref={receiptPickerRef}>
                    <label>Select Successful Payment Receipt *</label>
                    <div className="sf-custom-picker">
                      <button
                        type="button"
                        onClick={() => setReceiptDropdownOpen((prev) => !prev)}
                        className={`sf-picker-trigger ${receiptDropdownOpen ? 'is-open' : ''}`}
                      >
                        {selectedFormReceipt ? (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              minWidth: 0,
                            }}
                          >
                            <span className="sf-picker-avatar">
                              <Receipt size={15} />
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
                                  {selectedFormReceipt.receiptNumber}
                                </span>
                                <span>
                                  {selectedFormReceipt.clientName ||
                                    clientMap[selectedFormReceipt.clientId]?.name ||
                                    ''}
                                </span>
                              </div>
                              <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                                Paid: <strong>{formatINR(selectedFormReceipt.amount)}</strong> ·{' '}
                                {getPaymentMethodLabel(selectedFormReceipt.paymentMethod)}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
                            <Receipt size={16} color="#D97706" />
                            <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748B' }}>
                              Choose a payment receipt...
                            </span>
                          </div>
                        )}
                        <ChevronDown size={16} color="#64748B" />
                      </button>

                      {receiptDropdownOpen && (
                        <div className="sf-picker-menu">
                          <div className="sf-picker-menu-head">
                            <div className="sf-input-wrap">
                              <Search size={14} className="sf-input-icon" />
                              <input
                                type="text"
                                autoFocus
                                value={receiptSearchTerm}
                                onChange={(e) => setReceiptSearchTerm(e.target.value)}
                                placeholder="Search by receipt #, invoice #, or client..."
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
                                Loading receipts...
                              </div>
                            ) : filteredReceiptsForPicker.length === 0 ? (
                              <div
                                style={{
                                  padding: '16px',
                                  textAlign: 'center',
                                  fontSize: '13px',
                                  color: '#64748B',
                                }}
                              >
                                No eligible successful receipts found.
                              </div>
                            ) : (
                              filteredReceiptsForPicker.map((rec) => {
                                const isChosen = createModal.data.paymentReceiptId === rec.id;
                                return (
                                  <button
                                    key={rec.id}
                                    type="button"
                                    onClick={() => handleSelectReceiptForRefund(rec)}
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
                                          {rec.receiptNumber}
                                        </span>
                                        <span>
                                          {rec.clientName || clientMap[rec.clientId]?.name || ''}
                                        </span>
                                      </div>
                                      <div
                                        style={{
                                          fontSize: '11.5px',
                                          color: '#64748B',
                                          marginTop: '2px',
                                        }}
                                      >
                                        {rec.invoiceNumber || ''} · Paid: {formatINR(rec.amount)}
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

                  {/* REFUND AMOUNT */}
                  <div className="sf-field">
                    <label>Refund Amount (₹) *</label>
                    <input
                      type="number"
                      min="1"
                      max={selectedFormReceipt?.amount || undefined}
                      step="1"
                      required
                      value={createModal.data.amount}
                      onChange={(e) =>
                        setCreateModal((p) => ({
                          ...p,
                          data: { ...p.data, amount: e.target.value },
                        }))
                      }
                      placeholder="10000"
                      className="sf-control"
                    />
                  </div>

                  {/* REFUND METHOD */}
                  <div className="sf-field">
                    <label>Refund Method *</label>
                    <select
                      value={createModal.data.refundMethod}
                      onChange={(e) =>
                        setCreateModal((p) => ({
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

                  {/* REASON */}
                  <div className="sf-field is-full">
                    <label>Reason for Refund *</label>
                    <input
                      type="text"
                      required
                      value={createModal.data.reason}
                      onChange={(e) =>
                        setCreateModal((p) => ({
                          ...p,
                          data: { ...p.data, reason: e.target.value },
                        }))
                      }
                      placeholder="Scope reduction / excess advance paid / order cancellation"
                      className="sf-control"
                    />
                  </div>

                  {/* NOTES */}
                  <div className="sf-field is-full">
                    <label>Additional Notes</label>
                    <textarea
                      value={createModal.data.notes}
                      onChange={(e) =>
                        setCreateModal((p) => ({
                          ...p,
                          data: { ...p.data, notes: e.target.value },
                        }))
                      }
                      placeholder="Client bank account / UPI refund instructions..."
                      className="sf-textarea"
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
                <button type="submit" disabled={createModal.submitting} className="sf-amber-btn">
                  <RotateCcw size={15} />
                  <span>{createModal.submitting ? 'Submitting...' : 'Submit Refund Request'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          2. VIEW REFUND DETAILS MODAL -> GET /api/finance/refunds/:id
             + Individual Refund PDF Export button
         ========================================================= */}
      {detailModal.open && detailModal.refund && (
        <div
          className="sf-modal-backdrop"
          onClick={() => setDetailModal({ open: false, loading: false, refund: null })}
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span
                    className="sf-code-badge"
                    style={{
                      background: '#FFFBEB',
                      color: '#B45309',
                      borderColor: '#FDE68A',
                    }}
                  >
                    {detailModal.refund.refundNumber || 'REFUND'}
                  </span>
                  <h3 className="sf-modal-title">Refund Request Details</h3>
                  {(() => {
                    const st = getRefundStatusMeta(detailModal.refund.status || 'REQUESTED');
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
                onClick={() => setDetailModal({ open: false, loading: false, refund: null })}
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
                  background: 'linear-gradient(135deg, #FFFBEB 0%, #FEF2F2 100%)',
                  border: '1px solid #FDE68A',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#B45309' }}>
                    REFUND AMOUNT
                  </div>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: '#92400E' }}>
                    {formatINR(detailModal.refund.amount)}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#475569' }}>
                    REQUESTED ON
                  </div>
                  <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#0F172A' }}>
                    {formatDateTime(detailModal.refund.createdAt)}
                  </div>
                </div>
              </div>

              <div className="sf-form-grid">
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    CLIENT
                  </div>
                  <div style={{ fontWeight: 700, marginTop: '3px', color: '#1D4ED8' }}>
                    {detailModal.refund.clientName ||
                      clientMap[detailModal.refund.clientId]?.name ||
                      '—'}
                  </div>
                  {detailModal.refund.clientPhone && (
                    <div style={{ fontSize: '12.5px', color: '#475569' }}>
                      {detailModal.refund.clientPhone}
                    </div>
                  )}
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    RECEIPT & INVOICE
                  </div>
                  <div style={{ fontWeight: 700, marginTop: '3px', fontSize: '13px' }}>
                    Receipt: {detailModal.refund.receiptNumber || '—'}
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#475569' }}>
                    Invoice: {detailModal.refund.invoiceNumber || '—'}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    PROJECT
                  </div>
                  <div style={{ fontWeight: 700, marginTop: '3px', fontSize: '13px' }}>
                    {detailModal.refund.projectName ||
                      projectMap[detailModal.refund.projectId]?.projectName ||
                      '—'}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    REFUND METHOD & UTR
                  </div>
                  <div style={{ fontWeight: 700, marginTop: '3px', fontSize: '13px' }}>
                    {getRefundMethodLabel(detailModal.refund.refundMethod)}
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#475569' }}>
                    Ref: {detailModal.refund.transactionReference || '—'}
                  </div>
                </div>

                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    REASON
                  </div>
                  <div style={{ fontSize: '13px', color: '#0F172A', marginTop: '3px' }}>
                    {detailModal.refund.reason || '—'}
                  </div>
                </div>

                {detailModal.refund.notes && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                      NOTES
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#334155', marginTop: '3px' }}>
                      {detailModal.refund.notes}
                    </div>
                  </div>
                )}

                {detailModal.refund.rejectionReason && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div style={{ fontSize: '11.5px', color: '#B91C1C', fontWeight: 700 }}>
                      REJECTION / CANCELLATION REASON
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#991B1B', marginTop: '3px' }}>
                      {detailModal.refund.rejectionReason}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="sf-modal-foot" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {/* GET /api/finance/refunds/:id/export/pdf */}
                <button
                  type="button"
                  disabled={Boolean(exportingRefundId)}
                  onClick={() => handleExportSingleRefundPdf(detailModal.refund)}
                  className="sf-export-btn is-pdf"
                >
                  {exportingRefundId === detailModal.refund.id ? (
                    <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                  ) : (
                    <FileDown size={14} />
                  )}
                  <span>
                    {exportingRefundId === detailModal.refund.id
                      ? 'Downloading PDF...'
                      : 'Download PDF'}
                  </span>
                </button>

                {detailModal.refund.status === 'REQUESTED' && (
                  <button
                    type="button"
                    disabled={approvingId === detailModal.refund.id}
                    onClick={() => {
                      const target = detailModal.refund;
                      setDetailModal({ open: false, loading: false, refund: null });
                      handleApproveRefund(target);
                    }}
                    className="sf-primary-btn"
                  >
                    <ShieldCheck size={15} />
                    <span>Approve Refund</span>
                  </button>
                )}

                {detailModal.refund.status === 'APPROVED' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailModal.refund;
                      setDetailModal({ open: false, loading: false, refund: null });
                      openProcessModal(target);
                    }}
                    className="sf-emerald-btn"
                  >
                    <BadgeCheck size={15} />
                    <span>Process Payout</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setDetailModal({ open: false, loading: false, refund: null })}
                className="sf-btn-secondary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          3. PROCESS REFUND MODAL -> PATCH /api/finance/refunds/:id/status (status: PROCESSED)
         ========================================================= */}
      {processModal.open && processModal.refund && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !processModal.submitting &&
            setProcessModal({
              open: false,
              refund: null,
              transactionReference: '',
              notes: '',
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
                <h3 className="sf-modal-title">Process Refund Payout</h3>
                <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                  {processModal.refund.refundNumber} · Amount:{' '}
                  <strong>{formatINR(processModal.refund.amount)}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setProcessModal({
                    open: false,
                    refund: null,
                    transactionReference: '',
                    notes: '',
                    submitting: false,
                  })
                }
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleProcessSubmit} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
                <div className="sf-field">
                  <label>Payout Transaction / UTR Reference *</label>
                  <input
                    type="text"
                    required
                    value={processModal.transactionReference}
                    onChange={(e) =>
                      setProcessModal((p) => ({ ...p, transactionReference: e.target.value }))
                    }
                    placeholder="UTR9876543210 / NEFT Ref"
                    className="sf-control"
                  />
                </div>

                <div className="sf-field">
                  <label>Settlement Notes</label>
                  <textarea
                    value={processModal.notes}
                    onChange={(e) => setProcessModal((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Bank transfer confirmation details..."
                    className="sf-textarea"
                  />
                </div>
              </div>

              <div className="sf-modal-foot">
                <button
                  type="button"
                  disabled={processModal.submitting}
                  onClick={() =>
                    setProcessModal({
                      open: false,
                      refund: null,
                      transactionReference: '',
                      notes: '',
                      submitting: false,
                    })
                  }
                  className="sf-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processModal.submitting}
                  className="sf-emerald-btn"
                >
                  <BadgeCheck size={15} />
                  <span>{processModal.submitting ? 'Processing...' : 'Confirm Payout'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          4. REJECT / CANCEL REFUND MODAL
         ========================================================= */}
      {actionModal.open && actionModal.refund && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !actionModal.submitting &&
            setActionModal({
              open: false,
              mode: 'reject',
              refund: null,
              reason: '',
              submitting: false,
            })
          }
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div
              className="sf-panel-top-bar"
              style={{ background: 'linear-gradient(90deg, #DC2626 0%, #991B1B 100%)' }}
            />
            <div className="sf-modal-head">
              <div>
                <h3 className="sf-modal-title">
                  {actionModal.mode === 'reject'
                    ? 'Reject Refund Request'
                    : 'Cancel Refund Request'}
                </h3>
                <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                  {actionModal.refund.refundNumber} ·{' '}
                  <strong>{formatINR(actionModal.refund.amount)}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setActionModal({
                    open: false,
                    mode: 'reject',
                    refund: null,
                    reason: '',
                    submitting: false,
                  })
                }
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleRejectOrCancelSubmit} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
                <div className="sf-field">
                  <label>
                    {actionModal.mode === 'reject'
                      ? 'Rejection Reason *'
                      : 'Cancellation Reason'}
                  </label>
                  <textarea
                    required={actionModal.mode === 'reject'}
                    value={actionModal.reason}
                    onChange={(e) =>
                      setActionModal((p) => ({ ...p, reason: e.target.value }))
                    }
                    placeholder={
                      actionModal.mode === 'reject'
                        ? 'Specify why this refund request is declined...'
                        : 'Optional note for cancelling this request...'
                    }
                    className="sf-textarea"
                  />
                </div>
              </div>

              <div className="sf-modal-foot">
                <button
                  type="button"
                  disabled={actionModal.submitting}
                  onClick={() =>
                    setActionModal({
                      open: false,
                      mode: 'reject',
                      refund: null,
                      reason: '',
                      submitting: false,
                    })
                  }
                  className="sf-btn-secondary"
                >
                  Close
                </button>
                <button type="submit" disabled={actionModal.submitting} className="sf-danger-btn">
                  {actionModal.mode === 'reject' ? (
                    <XCircle size={15} />
                  ) : (
                    <Ban size={15} />
                  )}
                  <span>
                    {actionModal.submitting
                      ? 'Updating...'
                      : actionModal.mode === 'reject'
                      ? 'Reject Refund'
                      : 'Cancel Request'}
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

export default RefundsPage;