// src/pages/QuotationPage.jsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Search,
  Plus,
  Filter,
  RefreshCw,
  FileSpreadsheet,
  Send,
  CheckCircle2,
  XCircle,
  Clock,
  Ban,
  X,
  Loader2,
  Edit3,
  Eye,
  Trash2,
  Download,
  FileSpreadsheet as ExcelIcon,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const QUOTATION_STATUS_OPTIONS = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'SENT', label: 'Sent' },
  { value: 'ACCEPTED', label: 'Accepted' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

const STATUS_BADGE_META = {
  DRAFT: { label: 'Draft', bg: '#F1F5F9', color: '#475569', border: '#CBD5E1', icon: FileSpreadsheet },
  SENT: { label: 'Sent', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE', icon: Send },
  ACCEPTED: { label: 'Accepted', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0', icon: CheckCircle2 },
  REJECTED: { label: 'Rejected', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA', icon: XCircle },
  EXPIRED: { label: 'Expired', bg: '#FFFBEB', color: '#B45309', border: '#FDE68A', icon: Clock },
  CANCELLED: { label: 'Cancelled', bg: '#F8FAFC', color: '#64748B', border: '#E2E8F0', icon: Ban },
};

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function defaultValidUntilISO() {
  const d = new Date();
  d.setDate(d.getDate() + 15);
  return d.toISOString().slice(0, 10);
}

function createEmptyItem() {
  return {
    description: '',
    quantity: '1',
    unit: 'NOS',
    unitPrice: '',
    discountRate: '0',
    taxRate: '0',
  };
}

function createEmptyQuotationForm() {
  return {
    clientId: '',
    projectId: '',
    title: '',
    quotationDate: todayISO(),
    validUntil: defaultValidUntilISO(),
    terms: '',
    notes: '',
    items: [createEmptyItem()],
  };
}

function formatINR(amount) {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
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

function computeLineAmounts(item) {
  const qty = Math.max(0, Number(item.quantity ?? 0) || 0);
  const price = Math.max(0, Number(item.unitPrice ?? 0) || 0);
  const discountRate = Math.min(100, Math.max(0, Number(item.discountRate ?? item.discount_rate ?? 0) || 0));
  const taxRate = Math.max(0, Number(item.taxRate ?? item.tax_rate ?? item.gstRate ?? 0) || 0);

  const gross = qty * price;
  const discountAmount = (gross * discountRate) / 100;
  const netAfterDiscount = Math.max(0, gross - discountAmount);
  const tax = (netAfterDiscount * taxRate) / 100;
  const lineTotal = netAfterDiscount + tax;

  return {
    gross,
    discountRate,
    discountAmount,
    netAfterDiscount,
    tax,
    lineTotal,
  };
}

function normalizeQuotationRow(row) {
  const rawItems = Array.isArray(row.items) ? row.items : [];

  const items = rawItems.map((it) => {
    const discountRate = Number(
      it.discountRate ?? it.discount_rate ?? 0
    );

    return {
      id: it.id,

      // Support backend camelCase and PostgreSQL snake_case fields.
      description:
        it.itemName ??
        it.item_name ??
        it.description ??
        it.name ??
        '',

      quantity: it.quantity ?? 1,
      unit: it.unit || 'NOS',

      unitPrice: Number(
        it.unitPrice ??
        it.unit_price ??
        it.rate ??
        0
      ),

      discountRate,

      discountAmount:
        it.discountAmount ??
        it.discount_amount ??
        it.discount ??
        null,

      taxRate: Number(
        it.taxRate ??
        it.tax_rate ??
        it.taxPercentage ??
        it.tax_percentage ??
        it.gstRate ??
        it.gst_rate ??
        0
      ),

      lineTotal:
        it.lineTotal ??
        it.line_total ??
        it.totalAmount ??
        it.total_amount ??
        null,
    };
  });

  const calculatedGross = items.reduce(
    (sum, it) => sum + computeLineAmounts(it).gross,
    0
  );

  const calculatedDiscount = items.reduce(
    (sum, it) => sum + computeLineAmounts(it).discountAmount,
    0
  );

  const calculatedTax = items.reduce(
    (sum, it) => sum + computeLineAmounts(it).tax,
    0
  );

  const calculatedNet = items.reduce(
    (sum, it) => sum + computeLineAmounts(it).netAfterDiscount,
    0
  );

  const subtotal = Number(row.subtotal ?? calculatedGross);

  const discount = Number(
    row.discount ?? row.discountAmount ?? calculatedDiscount
  );

  const taxAmount = Number(
    row.taxAmount ?? row.tax_amount ?? calculatedTax
  );

  const totalAmount = Number(
    row.totalAmount ??
    row.total_amount ??
    calculatedNet + taxAmount
  );

  return {
    id: row.id,
    quotationNumber: row.quotationNumber || row.quotation_number || '',
    title: row.title || '',
    clientId: row.clientId || row.client_id || '',
    clientName: row.clientName || row.client_name || '',
    projectId: row.projectId || row.project_id || '',
    projectName: row.projectName || row.project_name || '',
    projectCode: row.projectCode || row.project_code || '',

    quotationDate:
      row.quotationDate ||
      row.quotation_date ||
      row.createdAt ||
      row.created_at ||
      '',

    validUntil: row.validUntil || row.valid_until || '',
    subtotal,
    discount,
    taxAmount,
    totalAmount,
    status: row.status || 'DRAFT',

    terms:
      row.terms ||
      row.termsAndConditions ||
      row.terms_and_conditions ||
      '',

    notes: row.notes || '',
    items,
  };
}
export function QuotationPage({
  authBasePath = '/auth',
  quotationsBasePath = '/quotations',
  clientsBasePath = '/clients',
  projectsBasePath = '/projects',
}) {
  const navigate = useNavigate();

  // Auth & Navigation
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

  // Reference data
  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);

  // Quotations list & pagination
  const [quotations, setQuotations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [pagination, setPagination] = useState({
    page: 0,
    size: 25,
    total: 0,
    totalPages: 0,
  });

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [clientIdFilter, setClientIdFilter] = useState('');
  const [projectIdFilter, setProjectIdFilter] = useState('');
  const [fromDateFilter, setFromDateFilter] = useState('');
  const [toDateFilter, setToDateFilter] = useState('');

  // Export state
  const [exportingKey, setExportingKey] = useState(null);

  // Toast
  const [toast, setToast] = useState(null);

  // Create / Edit Modal
  const [formModal, setFormModal] = useState({
    open: false,
    mode: 'create',
    quotationId: null,
    quotationNumber: '',
    data: createEmptyQuotationForm(),
    submitting: false,
  });

  // Detail Modal
  const [detailModal, setDetailModal] = useState({
    open: false,
    loading: false,
    quotation: null,
  });

  // Status Change Modal
  const [statusModal, setStatusModal] = useState({
    open: false,
    quotation: null,
    nextStatus: 'SENT',
    submitting: false,
  });

  // Delete Modal
  const [deleteModal, setDeleteModal] = useState({
    open: false,
    quotation: null,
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

  // 1. Validate session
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

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(0);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetch clients & projects
  const fetchReferenceLists = useCallback(async () => {
    try {
      const [clientsRes, projectsRes] = await Promise.all([
        api.get(clientsBasePath, {
          headers: getAuthHeaders(),
          params: { page: 0, size: 200 },
        }),
        api.get(projectsBasePath, {
          headers: getAuthHeaders(),
          params: { page: 0, size: 200 },
        }),
      ]);

      if (clientsRes.data?.success) {
        setClients(clientsRes.data.data || clientsRes.data.clients || []);
      }
      if (projectsRes.data?.success) {
        setProjects(projectsRes.data.data || projectsRes.data.projects || []);
      }
    } catch {
      // Non-blocking fallback
    }
  }, [clientsBasePath, projectsBasePath, getAuthHeaders]);

  // Fetch paginated quotations list
  const fetchQuotations = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, size };
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter) params.status = statusFilter;
      if (clientIdFilter) params.clientId = clientIdFilter;
      if (projectIdFilter) params.projectId = projectIdFilter;
      if (fromDateFilter) params.fromDate = fromDateFilter;
      if (toDateFilter) params.toDate = toDateFilter;

      const res = await api.get(quotationsBasePath, {
        headers: getAuthHeaders(),
        params,
      });

      if (res.data?.success) {
        const rawList = Array.isArray(res.data.data)
          ? res.data.data
          : res.data.quotations || [];
        const normalized = rawList.map(normalizeQuotationRow);
        setQuotations(normalized);

        const pag = res.data.pagination || {};
        const total = Number(pag.total ?? normalized.length);
        const pageSize = Number(pag.size ?? size);
        setPagination({
          page: Number(pag.page ?? page),
          size: pageSize,
          total,
          totalPages: Number(pag.totalPages ?? Math.max(1, Math.ceil(total / pageSize))),
        });
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load quotations');
      }
    } finally {
      setLoading(false);
    }
  }, [
    quotationsBasePath,
    getAuthHeaders,
    page,
    size,
    debouncedSearch,
    statusFilter,
    clientIdFilter,
    projectIdFilter,
    fromDateFilter,
    toDateFilter,
    handleUnauthorized,
    showToast,
  ]);

  useEffect(() => {
    if (!verifying) {
      fetchReferenceLists();
    }
  }, [verifying, fetchReferenceLists]);

  useEffect(() => {
    if (!verifying) {
      fetchQuotations();
    }
  }, [verifying, fetchQuotations]);

  const clientMap = useMemo(() => {
    const map = {};
    clients.forEach((c) => {
      map[c.id] = c;
    });
    return map;
  }, [clients]);

  const projectMap = useMemo(() => {
    const map = {};
    projects.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [projects]);

  const kpis = useMemo(() => {
    const totalCount = pagination.total || quotations.length;
    const totalValue = quotations.reduce((sum, q) => sum + Number(q.totalAmount || 0), 0);
    const acceptedCount = quotations.filter((q) => q.status === 'ACCEPTED').length;
    const sentOrDraftCount = quotations.filter((q) =>
      ['DRAFT', 'SENT'].includes(q.status)
    ).length;

    return {
      totalCount,
      totalValue,
      acceptedCount,
      sentOrDraftCount,
    };
  }, [quotations, pagination.total]);

  // Form totals aggregated from per-item discount % and tax %
  const formSummary = useMemo(() => {
    const items = formModal.data.items || [];
    const grossSubtotal = items.reduce((sum, it) => sum + computeLineAmounts(it).gross, 0);
    const totalDiscount = items.reduce(
      (sum, it) => sum + computeLineAmounts(it).discountAmount,
      0
    );
    const netSubtotal = items.reduce(
      (sum, it) => sum + computeLineAmounts(it).netAfterDiscount,
      0
    );
    const taxAmount = items.reduce((sum, it) => sum + computeLineAmounts(it).tax, 0);
    const totalAmount = netSubtotal + taxAmount;

    return { grossSubtotal, totalDiscount, netSubtotal, taxAmount, totalAmount };
  }, [formModal.data.items]);

  const activeFilterParams = useMemo(() => {
    const params = {};
    if (debouncedSearch) params.search = debouncedSearch;
    if (statusFilter) params.status = statusFilter;
    if (clientIdFilter) params.clientId = clientIdFilter;
    if (projectIdFilter) params.projectId = projectIdFilter;
    if (fromDateFilter) params.fromDate = fromDateFilter;
    if (toDateFilter) params.toDate = toDateFilter;
    return params;
  }, [
    debouncedSearch,
    statusFilter,
    clientIdFilter,
    projectIdFilter,
    fromDateFilter,
    toDateFilter,
  ]);

  // =========================================================
  // CREATE / EDIT HANDLERS
  // =========================================================

  const openCreateModal = () => {
    setFormModal({
      open: true,
      mode: 'create',
      quotationId: null,
      quotationNumber: '',
      data: createEmptyQuotationForm(),
      submitting: false,
    });
  };

  const openEditModal = async (row) => {
    setFormModal({
      open: true,
      mode: 'edit',
      quotationId: row.id,
      quotationNumber: row.quotationNumber || '',
      data: {
        clientId: row.clientId || '',
        projectId: row.projectId || '',
        title: row.title || '',
        quotationDate: row.quotationDate ? String(row.quotationDate).slice(0, 10) : todayISO(),
        validUntil: row.validUntil ? String(row.validUntil).slice(0, 10) : defaultValidUntilISO(),
        terms: row.terms || '',
        notes: row.notes || '',
        items:
          row.items && row.items.length
            ? row.items.map((it) => ({
                description: it.description || '',
                quantity: String(it.quantity ?? 1),
                unit: it.unit || 'NOS',
                unitPrice: String(it.unitPrice ?? ''),
                discountRate: String(it.discountRate ?? 0),
                taxRate: String(it.taxRate ?? 0),
              }))
            : [createEmptyItem()],
      },
      submitting: false,
    });

    try {
      const res = await api.get(`${quotationsBasePath}/${row.id}`, {
        headers: getAuthHeaders(),
      });
      const full = res.data?.data || res.data;
      if (full?.id) {
        const norm = normalizeQuotationRow(full);
        setFormModal((prev) => ({
          ...prev,
          quotationNumber: norm.quotationNumber || prev.quotationNumber,
          data: {
            clientId: norm.clientId || prev.data.clientId,
            projectId: norm.projectId || prev.data.projectId,
            title: norm.title || prev.data.title,
            quotationDate: norm.quotationDate
              ? String(norm.quotationDate).slice(0, 10)
              : prev.data.quotationDate,
            validUntil: norm.validUntil
              ? String(norm.validUntil).slice(0, 10)
              : prev.data.validUntil,
            terms: norm.terms || '',
            notes: norm.notes || '',
            items:
              norm.items && norm.items.length
                ? norm.items.map((it) => ({
                    description: it.description || '',
                    quantity: String(it.quantity ?? 1),
                    unit: it.unit || 'NOS',
                    unitPrice: String(it.unitPrice ?? ''),
                    discountRate: String(it.discountRate ?? 0),
                    taxRate: String(it.taxRate ?? 0),
                  }))
                : prev.data.items,
          },
        }));
      }
    } catch {
      // Keep existing modal state if fetch fails
    }
  };

  const updateLineItem = (index, field, value) => {
    setFormModal((prev) => {
      const nextItems = prev.data.items.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item
      );
      return {
        ...prev,
        data: { ...prev.data, items: nextItems },
      };
    });
  };

  const addLineItem = () => {
    setFormModal((prev) => ({
      ...prev,
      data: { ...prev.data, items: [...prev.data.items, createEmptyItem()] },
    }));
  };

  const removeLineItem = (index) => {
    setFormModal((prev) => {
      if (prev.data.items.length <= 1) return prev;
      return {
        ...prev,
        data: {
          ...prev.data,
          items: prev.data.items.filter((_, idx) => idx !== index),
        },
      };
    });
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const { mode, quotationId, data } = formModal;

    if (!data.clientId) {
      showToast('error', 'Please select a client.');
      return;
    }
    if (!data.title.trim()) {
      showToast('error', 'Please enter a quotation title.');
      return;
    }

    const cleanedItems = data.items
      .map((it) => {
        const qty = Number(it.quantity);
        const unitPrice = Number(it.unitPrice);
        const { discountRate, discountAmount, netAfterDiscount, tax, lineTotal } =
          computeLineAmounts(it);
        const taxRate = Number(it.taxRate ?? 0);

        return {
          // Backend field names expected by QuotationManagement.js
          itemName: it.description.trim(),
          description: null,
          quantity: qty,
          unit: (it.unit || 'NOS').trim(),
          unitPrice,
          discount: discountAmount,
          taxPercentage: taxRate,
        };
      })
      .filter(
        (it) =>
          it.itemName &&
          Number.isFinite(it.quantity) &&
          it.quantity > 0 &&
          Number.isFinite(it.unitPrice) &&
          it.unitPrice >= 0
      );

    if (!cleanedItems.length) {
      showToast(
        'error',
        'Add at least one valid line item with description, quantity, and unit price.'
      );
      return;
    }

    setFormModal((prev) => ({ ...prev, submitting: true }));

    const payload = {
      clientId: data.clientId,
      projectId: data.projectId || null,
      title: data.title.trim(),
      quotationDate: data.quotationDate || todayISO(),
      validUntil: data.validUntil || null,
      subtotal: formSummary.grossSubtotal,
      discount: formSummary.totalDiscount,
      netSubtotal: formSummary.netSubtotal,
      taxAmount: formSummary.taxAmount,
      totalAmount: formSummary.totalAmount,
      terms: data.terms.trim() || null,
      notes: data.notes.trim() || null,
      items: cleanedItems,
    };

    try {
      if (mode === 'create') {
        const res = await api.post(quotationsBasePath, payload, {
          headers: getAuthHeaders(),
        });
        showToast('success', res.data?.message || 'Quotation created successfully');
      } else {
        const res = await api.put(`${quotationsBasePath}/${quotationId}`, payload, {
          headers: getAuthHeaders(),
        });
        showToast('success', res.data?.message || 'Quotation updated successfully');
      }

      setFormModal((prev) => ({ ...prev, open: false, submitting: false }));
      fetchQuotations();
    } catch (err) {
      setFormModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to save quotation');
    }
  };

  // =========================================================
  // DETAIL, STATUS & DELETE HANDLERS
  // =========================================================

  const openDetailModal = async (row) => {
    setDetailModal({ open: true, loading: true, quotation: row });
    try {
      const res = await api.get(`${quotationsBasePath}/${row.id}`, {
        headers: getAuthHeaders(),
      });
      const full = res.data?.data || res.data;
      setDetailModal({
        open: true,
        loading: false,
        quotation: full?.id ? normalizeQuotationRow(full) : row,
      });
    } catch {
      setDetailModal({ open: true, loading: false, quotation: row });
    }
  };

  const openStatusModal = (row) => {
    const defaultNext = row.status === 'DRAFT' ? 'SENT' : 'ACCEPTED';
    setStatusModal({
      open: true,
      quotation: row,
      nextStatus: defaultNext,
      submitting: false,
    });
  };

  const handleStatusSubmit = async (e) => {
    e.preventDefault();
    const { quotation, nextStatus } = statusModal;
    if (!quotation || !nextStatus) return;

    setStatusModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await api.patch(
        `${quotationsBasePath}/${quotation.id}/status`,
        { status: nextStatus },
        { headers: getAuthHeaders() }
      );
      showToast('success', res.data?.message || `Quotation marked as ${nextStatus}`);
      setStatusModal({ open: false, quotation: null, nextStatus: 'SENT', submitting: false });
      fetchQuotations();
    } catch (err) {
      setStatusModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to update status');
    }
  };

  const handleDeleteQuotation = async () => {
    const target = deleteModal.quotation;
    if (!target) return;

    setDeleteModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await api.delete(`${quotationsBasePath}/${target.id}`, {
        headers: getAuthHeaders(),
      });
      showToast('success', res.data?.message || 'Quotation deleted');
      setDeleteModal({ open: false, quotation: null, submitting: false });
      fetchQuotations();
    } catch (err) {
      setDeleteModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to delete quotation');
    }
  };

  // =========================================================
  // FILE EXPORT HANDLER (BLOB DOWNLOAD)
  // =========================================================

  const handleDownloadFile = async (urlPath, filename, key, params = {}) => {
    setExportingKey(key);
    try {
      const response = await api.get(`${quotationsBasePath}${urlPath}`, {
        headers: getAuthHeaders(),
        params,
        responseType: 'blob',
      });

      const objectUrl = window.URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
      showToast('success', `Downloaded ${filename}`);
    } catch (err) {
      showToast('error', err?.response?.data?.message || 'Export failed');
    } finally {
      setExportingKey(null);
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setClientIdFilter('');
    setProjectIdFilter('');
    setFromDateFilter('');
    setToDateFilter('');
    setPage(0);
  };

  const handleSidebarSelect = (item) => {
    if (item.id === 'quotations') return;
    if (item.path) {
      navigate(item.path);
    }
  };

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
          Loading Quotations Workspace...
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
          height: 38px;
          padding: 0 12px;
          border-radius: 10px;
          border: 1px solid #E2E8F0;
          background: #FFFFFF;
          color: #334155;
          font-size: 12.5px;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 6px;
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
          opacity: 0.5;
          cursor: not-allowed;
        }

        .sf-primary-btn {
          height: 38px;
          padding: 0 15px;
          border-radius: 10px;
          border: none;
          background: linear-gradient(135deg, #2563EB 0%, #1E3A8A 100%);
          color: #FFFFFF;
          font-size: 13px;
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

        .sf-content-area {
          display: flex;
          flex-direction: column;
          width: 100%;
          min-width: 0;
          flex: 1 0 auto;
          padding: clamp(16px, 2.4vw, 26px) clamp(16px, 3vw, 32px);
          gap: 18px;
        }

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
          min-width: 0;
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
          font-size: 20px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
          word-break: break-word;
        }

        .sf-kpi-sub {
          font-size: 11px;
          color: #64748B;
        }

        .sf-stage-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
        }

        .sf-stage-pills {
          display: flex;
          align-items: center;
          gap: 8px;
          overflow-x: auto;
          padding-bottom: 2px;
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

        .sf-export-group {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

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
          grid-template-columns: 1.6fr 1fr 1fr 1fr 0.85fr 0.85fr;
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

        .sf-table-wrap {
          width: 100%;
          overflow-x: auto;
        }

        .sf-table {
          width: 100%;
          border-collapse: collapse;
          text-align: left;
          min-width: 1000px;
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

        .sf-status-pill {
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

        .sf-act-btn.is-danger:hover:not(:disabled) {
          background: #FEF2F2;
          border-color: #FECACA;
          color: #DC2626;
        }

        .sf-pagination-bar {
          padding: 14px 22px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          border-top: 1px solid #F1F5F9;
          background: #FAFCFF;
        }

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
          max-width: 840px;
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

        .sf-items-box {
          border: 1px solid #E2E8F0;
          border-radius: 14px;
          padding: 14px;
          background: #F8FAFC;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .sf-item-row {
          display: grid;
          grid-template-columns: 2.2fr 0.7fr 0.75fr 0.95fr 0.75fr 0.75fr 34px;
          gap: 8px;
          align-items: center;
          background: #FFFFFF;
          padding: 10px;
          border-radius: 10px;
          border: 1px solid #E2E8F0;
        }

        .sf-summary-box {
          margin-left: auto;
          width: 100%;
          max-width: 320px;
          background: #F8FAFC;
          border: 1px solid #E2E8F0;
          border-radius: 12px;
          padding: 12px 14px;
          display: flex;
          flex-direction: column;
          gap: 6px;
          font-size: 13px;
        }

        .sf-summary-line {
          display: flex;
          justify-content: space-between;
          color: #475569;
        }

        .sf-summary-line.is-total {
          border-top: 1px solid #CBD5E1;
          padding-top: 8px;
          margin-top: 2px;
          font-weight: 800;
          font-size: 15px;
          color: #0F172A;
        }

        .sf-textarea {
          width: 100%;
          min-height: 68px;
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
          padding: 0 16px;
          border-radius: 10px;
          border: none;
          background: #DC2626;
          color: #FFFFFF;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
        }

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

        @media (max-width: 1150px) {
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
          .sf-topbar-right {
            display: none !important;
          }

          .sf-content-area {
            padding: 14px 14px 104px 14px;
            gap: 16px;
          }

          .sf-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 10px;
          }

          .sf-kpi-val {
            font-size: 17px;
          }

          .sf-filters-grid,
          .sf-form-grid,
          .sf-item-row {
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
        activeId="quotations"
        onSelect={handleSidebarSelect}
        onLogout={handleLogout}
        user={user}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* MAIN WORKSPACE */}
      <div className="sf-dash-main">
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
              <h1 className="sf-page-title">Quotations</h1>
              <p className="sf-page-sub">
                Create client quotations, manage per-item discounts &amp; validity, track status, and
                export PDF or Excel reports.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button type="button" onClick={fetchQuotations} className="sf-icon-btn" title="Refresh">
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
            <button type="button" onClick={openCreateModal} className="sf-primary-btn">
              <Plus size={16} strokeWidth={2.5} />
              <span>New Quotation</span>
            </button>
          </div>
        </header>

        <main className="sf-content-area">
          {/* KPI CARDS */}
          <section className="sf-kpi-grid">
            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Total Quotations</span>
                <FileSpreadsheet size={15} color="#2563EB" />
              </div>
              <div className="sf-kpi-val">{kpis.totalCount}</div>
              <div className="sf-kpi-sub">Matching current filters</div>
            </div>

            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Quoted Value (Page)</span>
                <Send size={15} color="#0284C7" />
              </div>
              <div className="sf-kpi-val">{formatINR(kpis.totalValue)}</div>
              <div className="sf-kpi-sub">Total across visible quotes</div>
            </div>

            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Accepted (Page)</span>
                <CheckCircle2 size={15} color="#059669" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#047857' }}>
                {kpis.acceptedCount}
              </div>
              <div className="sf-kpi-sub">Approved by clients</div>
            </div>

            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Draft &amp; Sent (Page)</span>
                <Clock size={15} color="#D97706" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#B45309' }}>
                {kpis.sentOrDraftCount}
              </div>
              <div className="sf-kpi-sub">Open proposals</div>
            </div>
          </section>

          {/* STATUS FILTER PILLS + REGISTER EXPORTS */}
          <div className="sf-stage-row">
            <div className="sf-stage-pills">
              <button
                type="button"
                className={`sf-stage-chip ${statusFilter === '' ? 'is-selected' : ''}`}
                onClick={() => {
                  setStatusFilter('');
                  setPage(0);
                }}
              >
                <span>All Statuses</span>
              </button>
              {QUOTATION_STATUS_OPTIONS.map((st) => (
                <button
                  key={st.value}
                  type="button"
                  className={`sf-stage-chip ${statusFilter === st.value ? 'is-selected' : ''}`}
                  onClick={() => {
                    setStatusFilter(st.value);
                    setPage(0);
                  }}
                >
                  <span>{st.label}</span>
                </button>
              ))}
            </div>

            <div className="sf-export-group">
              <button
                type="button"
                disabled={exportingKey !== null}
                onClick={() =>
                  handleDownloadFile(
                    '/export/pdf',
                    'Quotations-Register.pdf',
                    'register-pdf',
                    activeFilterParams
                  )
                }
                className="sf-icon-btn"
              >
                <Download size={14} />
                <span>{exportingKey === 'register-pdf' ? 'Exporting PDF...' : 'Register PDF'}</span>
              </button>

              <button
                type="button"
                disabled={exportingKey !== null}
                onClick={() =>
                  handleDownloadFile(
                    '/export/excel',
                    'Quotations-Register.xlsx',
                    'register-excel',
                    activeFilterParams
                  )
                }
                className="sf-icon-btn"
              >
                <ExcelIcon size={14} />
                <span>
                  {exportingKey === 'register-excel' ? 'Exporting Excel...' : 'Register Excel'}
                </span>
              </button>
            </div>
          </div>

          {/* MAIN PANEL */}
          <section className="sf-panel">
            <div className="sf-panel-top-bar" />

            {/* FILTER TOOLBAR */}
            <div className="sf-toolbar">
              <div className="sf-toolbar-top">
                <span style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A' }}>
                  Quotations Register
                </span>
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
                    placeholder="Search quotation no., title, or client..."
                    className="sf-control has-icon"
                  />
                </div>

                <select
                  value={clientIdFilter}
                  onChange={(e) => {
                    setClientIdFilter(e.target.value);
                    setPage(0);
                  }}
                  className="sf-control"
                >
                  <option value="">All Clients</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name || c.clientName || c.companyName || c.id}
                    </option>
                  ))}
                </select>

                <select
                  value={projectIdFilter}
                  onChange={(e) => {
                    setProjectIdFilter(e.target.value);
                    setPage(0);
                  }}
                  className="sf-control"
                >
                  <option value="">All Projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.projectCode ? `${p.projectCode} · ` : ''}
                      {p.projectName}
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(0);
                  }}
                  className="sf-control"
                >
                  <option value="">All Statuses</option>
                  {QUOTATION_STATUS_OPTIONS.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>

                <input
                  type="date"
                  value={fromDateFilter}
                  onChange={(e) => {
                    setFromDateFilter(e.target.value);
                    setPage(0);
                  }}
                  className="sf-control"
                  title="From date"
                />

                <input
                  type="date"
                  value={toDateFilter}
                  onChange={(e) => {
                    setToDateFilter(e.target.value);
                    setPage(0);
                  }}
                  className="sf-control"
                  title="To date"
                />
              </div>
            </div>

            {/* TABLE */}
            <div className="sf-table-wrap">
              <table className="sf-table">
                <thead>
                  <tr>
                    <th>Quotation &amp; Title</th>
                    <th>Client &amp; Project</th>
                    <th>Dates</th>
                    <th>Total Amount</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '44px 16px' }}>
                        <Loader2
                          size={24}
                          color="#1D4ED8"
                          style={{ animation: 'spin 0.85s linear infinite' }}
                        />
                        <div style={{ marginTop: '8px', color: '#64748B', fontWeight: 600 }}>
                          Loading quotations...
                        </div>
                      </td>
                    </tr>
                  ) : quotations.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '48px 16px' }}>
                        <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '15px' }}>
                          No quotations found
                        </div>
                        <div style={{ color: '#64748B', fontSize: '13px', marginTop: '4px' }}>
                          Click New Quotation to create a client quotation.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    quotations.map((q) => {
                      const badge = STATUS_BADGE_META[q.status] || STATUS_BADGE_META.DRAFT;
                      const BadgeIcon = badge.icon;
                      const clientObj = q.clientId ? clientMap[q.clientId] : null;
                      const projectObj = q.projectId ? projectMap[q.projectId] : null;
                      const displayClient =
                        q.clientName || clientObj?.name || clientObj?.clientName || '—';
                      const displayProject =
                        q.projectName || projectObj?.projectName || projectObj?.projectCode || '';

                      return (
                        <tr key={q.id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                              {q.quotationNumber && (
                                <span className="sf-code-badge">{q.quotationNumber}</span>
                              )}
                              <span style={{ fontWeight: 700, color: '#0F172A' }}>{q.title}</span>
                            </div>
                          </td>

                          <td>
                            <div style={{ fontWeight: 700, color: '#1E3A8A', fontSize: '13px' }}>
                              {displayClient}
                            </div>
                            {displayProject && (
                              <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                                {displayProject}
                              </div>
                            )}
                          </td>

                          <td style={{ fontSize: '12.5px', color: '#475569' }}>
                            <div>Date: {formatDate(q.quotationDate)}</div>
                            {q.validUntil && (
                              <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                                Valid till: {formatDate(q.validUntil)}
                              </div>
                            )}
                          </td>

                          <td>
                            <div style={{ fontWeight: 800, color: '#0F172A', fontSize: '13.5px' }}>
                              {formatINR(q.totalAmount)}
                            </div>
                            {Number(q.discount || 0) > 0 && (
                              <div style={{ fontSize: '11.5px', color: '#047857', marginTop: '2px' }}>
                                Item Discounts: -{formatINR(q.discount)}
                              </div>
                            )}
                          </td>

                          <td>
                            <span
                              className="sf-status-pill"
                              style={{
                                backgroundColor: badge.bg,
                                color: badge.color,
                                borderColor: badge.border,
                              }}
                            >
                              <BadgeIcon size={12} />
                              <span>{badge.label}</span>
                            </span>
                          </td>

                          <td>
                            <div className="sf-row-actions" style={{ justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                onClick={() => openDetailModal(q)}
                                className="sf-act-btn"
                                title="View Details"
                              >
                                <Eye size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(q)}
                                className="sf-act-btn"
                                title="Edit Quotation"
                              >
                                <Edit3 size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => openStatusModal(q)}
                                className="sf-act-btn"
                                title="Update Status"
                              >
                                <Send size={14} />
                              </button>
                              <button
                                type="button"
                                disabled={exportingKey !== null}
                                onClick={() =>
                                  handleDownloadFile(
                                    `/${q.id}/export/pdf`,
                                    `${q.quotationNumber || q.id}.pdf`,
                                    `pdf-${q.id}`
                                  )
                                }
                                className="sf-act-btn"
                                title="Export PDF"
                              >
                                <Download size={14} />
                              </button>
                              <button
                                type="button"
                                disabled={exportingKey !== null}
                                onClick={() =>
                                  handleDownloadFile(
                                    `/${q.id}/export/excel`,
                                    `${q.quotationNumber || q.id}.xlsx`,
                                    `xlsx-${q.id}`
                                  )
                                }
                                className="sf-act-btn"
                                title="Export Excel"
                              >
                                <ExcelIcon size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteModal({ open: true, quotation: q, submitting: false })
                                }
                                className="sf-act-btn is-danger"
                                title="Delete Quotation"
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
              <div style={{ fontSize: '12.5px', color: '#64748B', fontWeight: 500 }}>
                Showing <strong>{quotations.length}</strong> of{' '}
                <strong>{pagination.total}</strong> quotations · Page{' '}
                <strong>{pagination.page + 1}</strong> of{' '}
                <strong>{Math.max(1, pagination.totalPages)}</strong>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <select
                  value={size}
                  onChange={(e) => {
                    setSize(Number(e.target.value));
                    setPage(0);
                  }}
                  className="sf-control"
                  style={{ width: 'auto', height: '34px' }}
                >
                  <option value={10}>10 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>

                <button
                  type="button"
                  disabled={pagination.page <= 0 || loading}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="sf-icon-btn"
                  style={{ height: '34px' }}
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={pagination.page + 1 >= pagination.totalPages || loading}
                  onClick={() => setPage((p) => p + 1)}
                  className="sf-icon-btn"
                  style={{ height: '34px' }}
                >
                  Next
                </button>
              </div>
            </div>
          </section>
        </main>
      </div>

      {/* MOBILE FAB */}
      <button
        type="button"
        onClick={openCreateModal}
        className="sf-mobile-fab"
        aria-label="Create New Quotation"
      >
        <span className="sf-mobile-fab-icon">
          <Plus size={18} strokeWidth={2.75} />
        </span>
        <span>New Quotation</span>
      </button>

      {/* =========================================================
          1. CREATE / EDIT QUOTATION MODAL
         ========================================================= */}
      {formModal.open && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !formModal.submitting && setFormModal((p) => ({ ...p, open: false }))
          }
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {formModal.mode === 'edit' && formModal.quotationNumber && (
                  <span className="sf-code-badge">{formModal.quotationNumber}</span>
                )}
                <h3 className="sf-modal-title">
                  {formModal.mode === 'create' ? 'Create Quotation' : 'Edit Quotation'}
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
                  <div className="sf-field">
                    <label>Client *</label>
                    <select
                      required
                      value={formModal.data.clientId}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, clientId: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      <option value="">Select client...</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name || c.clientName || c.companyName || c.id}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>Project</label>
                    <select
                      value={formModal.data.projectId}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, projectId: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      <option value="">Optional project...</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.projectCode ? `${p.projectCode} · ` : ''}
                          {p.projectName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field is-full">
                    <label>Quotation Title *</label>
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
                      placeholder="Modular Kitchen & Living Room Interior Quotation"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Quotation Date *</label>
                    <input
                      type="date"
                      required
                      value={formModal.data.quotationDate}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, quotationDate: e.target.value },
                        }))
                      }
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Valid Until</label>
                    <input
                      type="date"
                      value={formModal.data.validUntil}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, validUntil: e.target.value },
                        }))
                      }
                      className="sf-control"
                    />
                  </div>
                </div>

                {/* LINE ITEMS WITH PER-ITEM DISCOUNT % */}
                <div className="sf-items-box">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span style={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A' }}>
                      Line Items ({formModal.data.items.length})
                    </span>
                    <button type="button" onClick={addLineItem} className="sf-icon-btn">
                      <Plus size={14} />
                      <span>Add Item</span>
                    </button>
                  </div>

                  {formModal.data.items.map((item, idx) => {
                    const { gross, discountAmount, netAfterDiscount, tax, lineTotal } =
                      computeLineAmounts(item);
                    return (
                      <div key={idx} className="sf-item-row">
                        <input
                          type="text"
                          required
                          value={item.description}
                          onChange={(e) => updateLineItem(idx, 'description', e.target.value)}
                          placeholder="Item description"
                          className="sf-control"
                        />
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          required
                          value={item.quantity}
                          onChange={(e) => updateLineItem(idx, 'quantity', e.target.value)}
                          placeholder="Qty"
                          title="Quantity"
                          className="sf-control"
                        />
                        <input
                          type="text"
                          value={item.unit}
                          onChange={(e) => updateLineItem(idx, 'unit', e.target.value)}
                          placeholder="Unit"
                          title="Unit"
                          className="sf-control"
                        />
                        <input
                          type="number"
                          min="0"
                          step="any"
                          required
                          value={item.unitPrice}
                          onChange={(e) => updateLineItem(idx, 'unitPrice', e.target.value)}
                          placeholder="Rate (₹)"
                          title="Unit Price"
                          className="sf-control"
                        />
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          value={item.discountRate}
                          onChange={(e) => updateLineItem(idx, 'discountRate', e.target.value)}
                          placeholder="Disc %"
                          title="Item Discount %"
                          className="sf-control"
                        />
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          value={item.taxRate}
                          onChange={(e) => updateLineItem(idx, 'taxRate', e.target.value)}
                          placeholder="Tax %"
                          title="Tax %"
                          className="sf-control"
                        />
                        <button
                          type="button"
                          disabled={formModal.data.items.length <= 1}
                          onClick={() => removeLineItem(idx)}
                          className="sf-act-btn is-danger"
                          title="Remove item"
                        >
                          <Trash2 size={14} />
                        </button>
                        <div
                          style={{
                            gridColumn: '1 / -1',
                            display: 'flex',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '8px',
                            fontSize: '11.5px',
                            color: '#64748B',
                            fontWeight: 600,
                          }}
                        >
                          <span>
                            Gross: {formatINR(gross)}
                            {discountAmount > 0 ? ` · Disc: -${formatINR(discountAmount)}` : ''}
                            {tax > 0 ? ` · Tax: +${formatINR(tax)}` : ''}
                          </span>
                          <span style={{ color: '#0F172A' }}>
                            Net: {formatINR(netAfterDiscount)} · Total: {formatINR(lineTotal)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* SUMMARY AGGREGATED FROM LINE ITEMS */}
                <div className="sf-summary-box">
                  <div className="sf-summary-line">
                    <span>Gross Subtotal</span>
                    <strong>{formatINR(formSummary.grossSubtotal)}</strong>
                  </div>
                  <div className="sf-summary-line">
                    <span>Total Item Discounts</span>
                    <span>-{formatINR(formSummary.totalDiscount)}</span>
                  </div>
                  <div className="sf-summary-line">
                    <span>Net Subtotal</span>
                    <span>{formatINR(formSummary.netSubtotal)}</span>
                  </div>
                  <div className="sf-summary-line">
                    <span>Tax</span>
                    <span>+{formatINR(formSummary.taxAmount)}</span>
                  </div>
                  <div className="sf-summary-line is-total">
                    <span>Grand Total</span>
                    <span>{formatINR(formSummary.totalAmount)}</span>
                  </div>
                </div>

                <div className="sf-form-grid">
                  <div className="sf-field">
                    <label>Terms &amp; Conditions</label>
                    <textarea
                      value={formModal.data.terms}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, terms: e.target.value },
                        }))
                      }
                      placeholder="50% advance on approval, balance on milestone completion..."
                      className="sf-textarea"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Internal / Client Notes</label>
                    <textarea
                      value={formModal.data.notes}
                      onChange={(e) =>
                        setFormModal((p) => ({
                          ...p,
                          data: { ...p.data, notes: e.target.value },
                        }))
                      }
                      placeholder="Additional remarks..."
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
                    ? 'Create Quotation'
                    : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          2. QUOTATION DETAIL MODAL
         ========================================================= */}
      {detailModal.open && detailModal.quotation && (
        <div
          className="sf-modal-backdrop"
          onClick={() => setDetailModal({ open: false, loading: false, quotation: null })}
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {detailModal.quotation.quotationNumber && (
                  <span className="sf-code-badge">{detailModal.quotation.quotationNumber}</span>
                )}
                <h3 className="sf-modal-title">{detailModal.quotation.title}</h3>
                {detailModal.loading && (
                  <Loader2
                    size={14}
                    color="#2563EB"
                    style={{ animation: 'spin 0.85s linear infinite' }}
                  />
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailModal({ open: false, loading: false, quotation: null })}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <div className="sf-form-grid">
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    CLIENT &amp; PROJECT
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '13.5px', marginTop: '3px', color: '#1D4ED8' }}>
                    {detailModal.quotation.clientName ||
                      clientMap[detailModal.quotation.clientId]?.name ||
                      '—'}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                    {detailModal.quotation.projectName ||
                      projectMap[detailModal.quotation.projectId]?.projectName ||
                      'No project linked'}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    DATES &amp; STATUS
                  </div>
                  <div style={{ fontWeight: 600, fontSize: '13px', marginTop: '3px' }}>
                    Date: {formatDate(detailModal.quotation.quotationDate)} · Valid:{' '}
                    {formatDate(detailModal.quotation.validUntil)}
                  </div>
                  <div style={{ marginTop: '4px' }}>
                    <span className="sf-code-badge">{detailModal.quotation.status}</span>
                  </div>
                </div>
              </div>

              {detailModal.quotation.items?.length > 0 && (
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#0F172A', marginBottom: '8px' }}>
                    Line Items
                  </div>
                  <div className="sf-table-wrap">
                    <table className="sf-table" style={{ minWidth: '640px' }}>
                      <thead>
                        <tr>
                          <th>Description</th>
                          <th>Qty</th>
                          <th>Unit</th>
                          <th>Rate</th>
                          <th>Disc %</th>
                          <th>Tax %</th>
                          <th style={{ textAlign: 'right' }}>Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailModal.quotation.items.map((it, idx) => {
                          const { lineTotal } = computeLineAmounts(it);
                          return (
                            <tr key={it.id || idx}>
                              <td>{it.description}</td>
                              <td>{it.quantity}</td>
                              <td>{it.unit || 'NOS'}</td>
                              <td>{formatINR(it.unitPrice)}</td>
                              <td>{it.discountRate ?? 0}%</td>
                              <td>{it.taxRate ?? 0}%</td>
                              <td style={{ textAlign: 'right', fontWeight: 700 }}>
                                {formatINR(it.lineTotal ?? lineTotal)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="sf-summary-box">
                <div className="sf-summary-line">
                  <span>Gross Subtotal</span>
                  <span>{formatINR(detailModal.quotation.subtotal)}</span>
                </div>
                <div className="sf-summary-line">
                  <span>Item Discounts</span>
                  <span>-{formatINR(detailModal.quotation.discount)}</span>
                </div>
                <div className="sf-summary-line">
                  <span>Tax</span>
                  <span>+{formatINR(detailModal.quotation.taxAmount)}</span>
                </div>
                <div className="sf-summary-line is-total">
                  <span>Total</span>
                  <span>{formatINR(detailModal.quotation.totalAmount)}</span>
                </div>
              </div>

              {detailModal.quotation.terms && (
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    TERMS &amp; CONDITIONS
                  </div>
                  <div style={{ fontSize: '13px', color: '#334155', marginTop: '4px', whiteSpace: 'pre-wrap' }}>
                    {detailModal.quotation.terms}
                  </div>
                </div>
              )}
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                onClick={() =>
                  handleDownloadFile(
                    `/${detailModal.quotation.id}/export/pdf`,
                    `${detailModal.quotation.quotationNumber || detailModal.quotation.id}.pdf`,
                    `detail-pdf-${detailModal.quotation.id}`
                  )
                }
                className="sf-icon-btn"
              >
                <Download size={14} />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleDownloadFile(
                    `/${detailModal.quotation.id}/export/excel`,
                    `${detailModal.quotation.quotationNumber || detailModal.quotation.id}.xlsx`,
                    `detail-xlsx-${detailModal.quotation.id}`
                  )
                }
                className="sf-icon-btn"
              >
                <ExcelIcon size={14} />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = detailModal.quotation;
                  setDetailModal({ open: false, loading: false, quotation: null });
                  openEditModal(target);
                }}
                className="sf-btn-secondary"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => setDetailModal({ open: false, loading: false, quotation: null })}
                className="sf-primary-btn"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          3. STATUS UPDATE MODAL
         ========================================================= */}
      {statusModal.open && statusModal.quotation && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !statusModal.submitting &&
            setStatusModal({ open: false, quotation: null, nextStatus: 'SENT', submitting: false })
          }
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div className="sf-modal-head">
              <h3 className="sf-modal-title">Update Quotation Status</h3>
              <button
                type="button"
                onClick={() =>
                  setStatusModal({ open: false, quotation: null, nextStatus: 'SENT', submitting: false })
                }
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleStatusSubmit} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
                <p style={{ margin: 0, fontSize: '13.5px', color: '#475569' }}>
                  Quotation:{' '}
                  <strong style={{ color: '#0F172A' }}>
                    {statusModal.quotation.quotationNumber || statusModal.quotation.title}
                  </strong>
                </p>
                <div className="sf-field">
                  <label>New Status *</label>
                  <select
                    value={statusModal.nextStatus}
                    onChange={(e) =>
                      setStatusModal((p) => ({ ...p, nextStatus: e.target.value }))
                    }
                    className="sf-control"
                  >
                    {QUOTATION_STATUS_OPTIONS.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label} ({st.value})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="sf-modal-foot">
                <button
                  type="button"
                  disabled={statusModal.submitting}
                  onClick={() =>
                    setStatusModal({ open: false, quotation: null, nextStatus: 'SENT', submitting: false })
                  }
                  className="sf-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={statusModal.submitting} className="sf-primary-btn">
                  {statusModal.submitting ? 'Updating...' : 'Update Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          4. DELETE QUOTATION MODAL
         ========================================================= */}
      {deleteModal.open && deleteModal.quotation && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !deleteModal.submitting &&
            setDeleteModal({ open: false, quotation: null, submitting: false })
          }
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div className="sf-modal-head">
              <h3 className="sf-modal-title">Delete Quotation?</h3>
              <button
                type="button"
                onClick={() => setDeleteModal({ open: false, quotation: null, submitting: false })}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <p style={{ margin: 0, fontSize: '14px', color: '#475569', lineHeight: 1.55 }}>
                Are you sure you want to delete{' '}
                <strong style={{ color: '#0F172A' }}>
                  {deleteModal.quotation.quotationNumber || deleteModal.quotation.title}
                </strong>
                ? This action cannot be undone.
              </p>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={deleteModal.submitting}
                onClick={() => setDeleteModal({ open: false, quotation: null, submitting: false })}
                className="sf-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteModal.submitting}
                onClick={handleDeleteQuotation}
                className="sf-btn-danger"
              >
                {deleteModal.submitting ? 'Deleting...' : 'Delete Quotation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOAST */}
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

export default QuotationPage;