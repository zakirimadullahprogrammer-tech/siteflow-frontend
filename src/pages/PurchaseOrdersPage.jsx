// src/pages/PurchaseOrdersPage.jsx
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  RefreshCw,
  Plus,
  Search,
  Download,
  FileText,
  ShoppingCart,
  Building2,
  FolderOpen,
  Calendar,
  Eye,
  Edit3,
  Trash2,
  CheckCircle2,
  XCircle,
  Loader2,
  X,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  AlertTriangle,
  Send,
  PackageCheck,
  Clock,
  ShieldCheck,
  MapPin,
  CreditCard,
  IndianRupee,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const PO_STATUS_OPTIONS = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PENDING_APPROVAL', label: 'Pending Approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'SENT', label: 'Sent' },
  { value: 'PARTIALLY_RECEIVED', label: 'Partially Received' },
  { value: 'RECEIVED', label: 'Received' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

const SORT_COLUMN_OPTIONS = [
  { value: 'po_date', label: 'PO Date' },
  { value: 'po_number', label: 'PO Number' },
  { value: 'expected_delivery_date', label: 'Expected Delivery' },
  { value: 'vendor_name', label: 'Vendor Name' },
  { value: 'project_name', label: 'Project Name' },
  { value: 'total_amount', label: 'Total Amount' },
  { value: 'status', label: 'Status' },
  { value: 'created_at', label: 'Created At' },
  { value: 'updated_at', label: 'Updated At' },
];

const UNIT_PRESETS = [
  'NOS',
  'PCS',
  'SHEETS',
  'SQFT',
  'RFT',
  'MTR',
  'KG',
  'LTR',
  'BOX',
  'ROLL',
  'SET',
  'BAG',
];

const NEXT_STATUS_TRANSITIONS = {
  DRAFT: [
    { status: 'PENDING_APPROVAL', label: 'Submit for Approval' },
    { status: 'APPROVED', label: 'Approve PO' },
    { status: 'CANCELLED', label: 'Cancel PO' },
  ],
  PENDING_APPROVAL: [
    { status: 'APPROVED', label: 'Approve PO' },
    { status: 'DRAFT', label: 'Return to Draft' },
    { status: 'CANCELLED', label: 'Cancel PO' },
  ],
  APPROVED: [
    { status: 'SENT', label: 'Mark as Sent' },
    { status: 'CANCELLED', label: 'Cancel PO' },
  ],
  SENT: [
    { status: 'PARTIALLY_RECEIVED', label: 'Mark Partially Received' },
    { status: 'RECEIVED', label: 'Mark Fully Received' },
    { status: 'CANCELLED', label: 'Cancel PO' },
  ],
  PARTIALLY_RECEIVED: [
    { status: 'RECEIVED', label: 'Mark Fully Received' },
    { status: 'CANCELLED', label: 'Cancel PO' },
  ],
  RECEIVED: [],
  CANCELLED: [],
};

function getTodayISO() {
  return new Date().toISOString().slice(0, 10);
}

function getDefaultDeliveryISO() {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return d.toISOString().slice(0, 10);
}

function createEmptyLineItem() {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemName: '',
    description: '',
    quantity: 1,
    unit: 'NOS',
    unitPrice: 0,
    discountPercentage: 0,
    taxPercentage: 18,
  };
}

function createEmptyPOForm() {
  return {
    vendorId: '',
    projectId: '',
    poDate: getTodayISO(),
    expectedDeliveryDate: getDefaultDeliveryISO(),
    deliveryAddress: '',
    shippingCharges: 0,
    paymentTerms: '50% Advance, 50% on Delivery',
    notes: '',
    termsConditions: 'Materials must meet agreed specifications and quality standards.',
    items: [createEmptyLineItem()],
  };
}

function toInputDate(val) {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) {
    return val.slice(0, 10);
  }
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function formatDateDisplay(val) {
  if (!val) return '—';
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) return String(val);
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatCurrency(val) {
  const num = Number(val);
  if (val === '' || val === null || val === undefined || Number.isNaN(num)) {
    return '₹0.00';
  }
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function normalizePOItem(raw = {}) {
  return {
    key: raw.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    id: raw.id || '',
    itemName: raw.itemName ?? raw.item_name ?? '',
    description: raw.description ?? '',
    quantity: Number(raw.quantity ?? 0),
    unit: raw.unit ?? 'NOS',
    unitPrice: Number(raw.unitPrice ?? raw.unit_price ?? 0),
    discountPercentage: Number(raw.discountPercentage ?? raw.discount_percentage ?? 0),
    taxPercentage: Number(raw.taxPercentage ?? raw.tax_percentage ?? 0),
    taxableAmount: Number(raw.taxableAmount ?? raw.taxable_amount ?? 0),
    taxAmount: Number(raw.taxAmount ?? raw.tax_amount ?? 0),
    totalAmount: Number(raw.totalAmount ?? raw.total_amount ?? 0),
  };
}

function normalizePORecord(raw = {}) {
  const itemsRaw = Array.isArray(raw.items) ? raw.items : [];
  return {
    id: raw.id || raw.poId || raw.po_id || '',
    poNumber: raw.po_number ?? raw.poNumber ?? '',
    vendorId: raw.vendor_id ?? raw.vendorId ?? '',
    vendorName: raw.vendor_name ?? raw.vendorName ?? '',
    projectId: raw.project_id ?? raw.projectId ?? '',
    projectName: raw.project_name ?? raw.projectName ?? '',
    poDate: raw.po_date ?? raw.poDate ?? '',
    expectedDeliveryDate: raw.expected_delivery_date ?? raw.expectedDeliveryDate ?? '',
    deliveryAddress: raw.delivery_address ?? raw.deliveryAddress ?? '',
    subtotal: Number(raw.subtotal ?? 0),
    discountAmount: Number(raw.discount_amount ?? raw.discountAmount ?? 0),
    taxAmount: Number(raw.tax_amount ?? raw.taxAmount ?? 0),
    shippingCharges: Number(raw.shipping_charges ?? raw.shippingCharges ?? 0),
    totalAmount: Number(raw.total_amount ?? raw.totalAmount ?? 0),
    status: String(raw.status ?? 'DRAFT').toUpperCase(),
    paymentTerms: raw.payment_terms ?? raw.paymentTerms ?? '',
    notes: raw.notes ?? '',
    termsConditions: raw.terms_conditions ?? raw.termsConditions ?? '',
    items: itemsRaw.map(normalizePOItem),
    createdAt: raw.created_at ?? raw.createdAt ?? '',
    updatedAt: raw.updated_at ?? raw.updatedAt ?? '',
  };
}

function getPOStatusStyle(status = 'DRAFT') {
  const normalized = String(status || 'DRAFT').toUpperCase();
  switch (normalized) {
    case 'PENDING_APPROVAL':
      return {
        label: 'PENDING APPROVAL',
        bg: '#FFFBEB',
        color: '#B45309',
        border: '#FDE68A',
        dot: '#F59E0B',
      };
    case 'APPROVED':
      return {
        label: 'APPROVED',
        bg: '#EEF2FF',
        color: '#4338CA',
        border: '#C7D2FE',
        dot: '#6366F1',
      };
    case 'SENT':
      return {
        label: 'SENT',
        bg: '#EFF6FF',
        color: '#1D4ED8',
        border: '#BFDBFE',
        dot: '#2563EB',
      };
    case 'PARTIALLY_RECEIVED':
      return {
        label: 'PARTIALLY RECEIVED',
        bg: '#ECFEFF',
        color: '#0E7490',
        border: '#A5F3FC',
        dot: '#06B6D4',
      };
    case 'RECEIVED':
      return {
        label: 'RECEIVED',
        bg: '#ECFDF5',
        color: '#047857',
        border: '#A7F3D0',
        dot: '#10B981',
      };
    case 'CANCELLED':
      return {
        label: 'CANCELLED',
        bg: '#FEF2F2',
        color: '#B91C1C',
        border: '#FECACA',
        dot: '#EF4444',
      };
    case 'DRAFT':
    default:
      return {
        label: 'DRAFT',
        bg: '#F1F5F9',
        color: '#475569',
        border: '#CBD5E1',
        dot: '#64748B',
      };
  }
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

export function PurchaseOrdersPage({
  authBasePath = '/auth',
  poBasePath = '/purchase-orders',
  vendorsBasePath = '/vendors',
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

  // Lookup dropdown lists (Vendors & Projects)
  const [vendorOptions, setVendorOptions] = useState([]);
  const [projectOptions, setProjectOptions] = useState([]);

  // 1. Summary KPIs -> GET /api/purchase-orders/summary
  const [summary, setSummary] = useState({
    totalPurchaseOrders: 0,
    draftPurchaseOrders: 0,
    pendingPurchaseOrders: 0,
    sentPurchaseOrders: 0,
    partiallyReceivedPurchaseOrders: 0,
    receivedPurchaseOrders: 0,
    cancelledPurchaseOrders: 0,
    totalOrderValue: '0.00',
    outstandingOrderValue: '0.00',
  });
  const [loadingSummary, setLoadingSummary] = useState(false);

  // 2. PO List, Filters, Sorting & Pagination -> GET /api/purchase-orders
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [totalRecords, setTotalRecords] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [vendorFilter, setVendorFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [fromDateFilter, setFromDateFilter] = useState('');
  const [toDateFilter, setToDateFilter] = useState('');
  const [sortBy, setSortBy] = useState('po_date');
  const [direction, setDirection] = useState('DESC');

  // 3. View Individual PO Modal -> GET /api/purchase-orders/:id
  const [viewingPO, setViewingPO] = useState(null);
  const [loadingViewPO, setLoadingViewPO] = useState(false);

  // 4 & 5. Create / Edit Draft PO Modal -> POST /api/purchase-orders & PUT /api/purchase-orders/:id
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingPOId, setEditingPOId] = useState(null);
  const [editingPONumber, setEditingPONumber] = useState('');
  const [loadingEditPO, setLoadingEditPO] = useState(false);
  const [formData, setFormData] = useState(createEmptyPOForm);
  const [submittingForm, setSubmittingForm] = useState(false);

  // 6, 7, 8, 9. Status Change, Delete Draft, Export CSV, Export PDF
  const [actionPOId, setActionPOId] = useState(null);
  const [downloadingPdfId, setDownloadingPdfId] = useState(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [deleteConfirmPO, setDeleteConfirmPO] = useState(null);
  const [deletingPO, setDeletingPO] = useState(false);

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

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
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

  // Fetch Vendor & Project Dropdown Options for Filters & Create/Edit Form
  const fetchReferenceLookups = useCallback(async () => {
    try {
      const [vendorsRes, projectsRes] = await Promise.allSettled([
        api.get(vendorsBasePath, {
          headers: getAuthHeaders(),
          params: { page: 1, size: 200 },
        }),
        api.get(projectsBasePath, {
          headers: getAuthHeaders(),
          params: { page: 1, size: 200 },
        }),
      ]);

      if (vendorsRes.status === 'fulfilled') {
        const payload = vendorsRes.value.data?.data;
        const list = Array.isArray(payload)
          ? payload
          : payload?.vendors || payload?.items || payload?.rows || [];
        setVendorOptions(
          list.map((v) => ({
            id: v.id || v.vendor_id,
            name: v.vendorName || v.vendor_name || v.name || 'Unnamed Vendor',
            status: (v.status || 'ACTIVE').toUpperCase(),
          }))
        );
      }

      if (projectsRes.status === 'fulfilled') {
        const payload = projectsRes.value.data?.data;
        const list = Array.isArray(payload)
          ? payload
          : payload?.projects || payload?.items || payload?.rows || [];
        setProjectOptions(
          list.map((p) => ({
            id: p.id || p.project_id,
            name:
              p.projectName ||
              p.project_name ||
              p.title ||
              p.name ||
              'Unnamed Project',
          }))
        );
      }
    } catch {
      // Non-blocking lookup failure
    }
  }, [vendorsBasePath, projectsBasePath, getAuthHeaders]);

  // =========================================================
  // API #1: GET /api/purchase-orders/summary
  // =========================================================
  const fetchPOSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      const res = await api.get(`${poBasePath}/summary`, {
        headers: getAuthHeaders(),
      });
      const d = res.data?.data || res.data || {};
      setSummary({
        totalPurchaseOrders: Number(d.total_purchase_orders ?? d.totalPurchaseOrders ?? 0),
        draftPurchaseOrders: Number(d.draft_purchase_orders ?? d.draftPurchaseOrders ?? 0),
        pendingPurchaseOrders: Number(d.pending_purchase_orders ?? d.pendingPurchaseOrders ?? 0),
        sentPurchaseOrders: Number(d.sent_purchase_orders ?? d.sentPurchaseOrders ?? 0),
        partiallyReceivedPurchaseOrders: Number(
          d.partially_received_purchase_orders ?? d.partiallyReceivedPurchaseOrders ?? 0
        ),
        receivedPurchaseOrders: Number(d.received_purchase_orders ?? d.receivedPurchaseOrders ?? 0),
        cancelledPurchaseOrders: Number(
          d.cancelled_purchase_orders ?? d.cancelledPurchaseOrders ?? 0
        ),
        totalOrderValue: d.total_order_value ?? d.totalOrderValue ?? '0.00',
        outstandingOrderValue:
          d.outstanding_order_value ?? d.outstandingOrderValue ?? '0.00',
      });
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      }
    } finally {
      setLoadingSummary(false);
    }
  }, [poBasePath, getAuthHeaders, handleUnauthorized]);

  // Build shared query params for List (API #2) and CSV Export (API #8)
  const buildFilterQueryParams = useCallback(
    (includePagination = true) => {
      const params = {};
      if (includePagination) {
        params.page = page;
        params.size = size;
      }
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter) params.status = statusFilter;
      if (vendorFilter) params.vendorId = vendorFilter;
      if (projectFilter) params.projectId = projectFilter;
      if (fromDateFilter) params.fromDate = fromDateFilter;
      if (toDateFilter) params.toDate = toDateFilter;
      if (sortBy) params.sortBy = sortBy;
      if (direction) params.direction = direction;
      return params;
    },
    [
      page,
      size,
      debouncedSearch,
      statusFilter,
      vendorFilter,
      projectFilter,
      fromDateFilter,
      toDateFilter,
      sortBy,
      direction,
    ]
  );

  // =========================================================
  // API #2: GET /api/purchase-orders
  // =========================================================
  const fetchPurchaseOrdersList = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = buildFilterQueryParams(true);
      const res = await api.get(poBasePath, {
        headers: getAuthHeaders(),
        params,
      });

      if (res.data?.success !== false) {
        const payload = res.data?.data;
        const rawItems = Array.isArray(payload)
          ? payload
          : payload?.purchaseOrders || payload?.items || payload?.rows || [];
        const pagination = res.data?.pagination || payload?.pagination || {};

        const normalized = rawItems.map(normalizePORecord);
        setPurchaseOrders(normalized);

        const totalCount = Number(pagination.total ?? normalized.length);
        const pageCount = Number(
          pagination.totalPages ?? Math.max(1, Math.ceil(totalCount / Math.max(1, size)))
        );

        setTotalRecords(totalCount);
        setTotalPages(Math.max(1, pageCount));
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to fetch purchase orders');
      }
    } finally {
      setLoadingList(false);
    }
  }, [
    buildFilterQueryParams,
    poBasePath,
    getAuthHeaders,
    size,
    handleUnauthorized,
    showToast,
  ]);

  useEffect(() => {
    if (!verifying) {
      fetchReferenceLookups();
      fetchPOSummary();
    }
  }, [verifying, fetchReferenceLookups, fetchPOSummary]);

  useEffect(() => {
    if (!verifying) {
      fetchPurchaseOrdersList();
    }
  }, [verifying, fetchPurchaseOrdersList]);

  const refreshWorkspace = useCallback(() => {
    fetchPOSummary();
    fetchPurchaseOrdersList();
  }, [fetchPOSummary, fetchPurchaseOrdersList]);

  // =========================================================
  // API #3: GET /api/purchase-orders/:id — View Individual PO
  // =========================================================
  const handleViewPO = async (poRow) => {
    if (!poRow?.id) return;
    setViewingPO(normalizePORecord(poRow));
    setLoadingViewPO(true);

    try {
      const res = await api.get(`${poBasePath}/${poRow.id}`, {
        headers: getAuthHeaders(),
      });
      if (res.data?.success && res.data?.data) {
        setViewingPO(normalizePORecord(res.data.data));
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load purchase order details');
      }
    } finally {
      setLoadingViewPO(false);
    }
  };

  // Open Create Modal
  const openCreateModal = () => {
    setEditingPOId(null);
    setEditingPONumber('');
    setFormData(createEmptyPOForm());
    setFormModalOpen(true);
  };

  // Open Edit Draft Modal -> fetches items via GET /api/purchase-orders/:id
  const openEditDraftModal = async (poRow) => {
    if (!poRow?.id) return;
    if (poRow.status !== 'DRAFT') {
      showToast('error', 'Only DRAFT purchase orders can be edited.');
      return;
    }

    const initial = normalizePORecord(poRow);
    setEditingPOId(initial.id);
    setEditingPONumber(initial.poNumber);
    setFormData({
      vendorId: initial.vendorId,
      projectId: initial.projectId,
      poDate: toInputDate(initial.poDate) || getTodayISO(),
      expectedDeliveryDate: toInputDate(initial.expectedDeliveryDate) || getDefaultDeliveryISO(),
      deliveryAddress: initial.deliveryAddress,
      shippingCharges: initial.shippingCharges,
      paymentTerms: initial.paymentTerms || '50% Advance, 50% on Delivery',
      notes: initial.notes,
      termsConditions: initial.termsConditions,
      items: initial.items.length ? initial.items : [createEmptyLineItem()],
    });
    setFormModalOpen(true);
    setLoadingEditPO(true);

    try {
      const res = await api.get(`${poBasePath}/${initial.id}`, {
        headers: getAuthHeaders(),
      });
      if (res.data?.success && res.data?.data) {
        const fresh = normalizePORecord(res.data.data);
        setEditingPONumber(fresh.poNumber);
        setFormData({
          vendorId: fresh.vendorId || initial.vendorId,
          projectId: fresh.projectId || initial.projectId,
          poDate: toInputDate(fresh.poDate) || getTodayISO(),
          expectedDeliveryDate:
            toInputDate(fresh.expectedDeliveryDate) || getDefaultDeliveryISO(),
          deliveryAddress: fresh.deliveryAddress,
          shippingCharges: fresh.shippingCharges,
          paymentTerms: fresh.paymentTerms || '',
          notes: fresh.notes,
          termsConditions: fresh.termsConditions,
          items: fresh.items.length ? fresh.items : [createEmptyLineItem()],
        });
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load draft PO items');
      }
    } finally {
      setLoadingEditPO(false);
    }
  };

  // =========================================================
  // API #4 & #5: POST /api/purchase-orders & PUT /api/purchase-orders/:id
  // =========================================================
  const handleSubmitPOForm = async (e) => {
    e.preventDefault();
    if (submittingForm) return;

    if (!formData.vendorId) {
      showToast('error', 'Please select a Vendor.');
      return;
    }

    const sanitizedItems = formData.items
      .filter((it) => it.itemName.trim())
      .map((it) => ({
        itemName: it.itemName.trim(),
        description: it.description.trim() || undefined,
        quantity: Number(it.quantity) || 0,
        unit: it.unit.trim() || 'NOS',
        unitPrice: Number(it.unitPrice) || 0,
        discountPercentage: Number(it.discountPercentage) || 0,
        taxPercentage: Number(it.taxPercentage) || 0,
      }));

    if (sanitizedItems.length === 0) {
      showToast('error', 'Add at least one line item with an Item Name.');
      return;
    }

    const invalidItem = sanitizedItems.find((it) => it.quantity <= 0);
    if (invalidItem) {
      showToast('error', `Quantity for "${invalidItem.itemName}" must be greater than 0.`);
      return;
    }

    const payload = {
      vendorId: formData.vendorId,
      projectId: formData.projectId || undefined,
      poDate: formData.poDate || undefined,
      expectedDeliveryDate: formData.expectedDeliveryDate || undefined,
      deliveryAddress: formData.deliveryAddress.trim() || undefined,
      shippingCharges: Number(formData.shippingCharges) || 0,
      paymentTerms: formData.paymentTerms.trim() || undefined,
      notes: formData.notes.trim() || undefined,
      termsConditions: formData.termsConditions.trim() || undefined,
      items: sanitizedItems,
    };

    setSubmittingForm(true);
    try {
      if (editingPOId) {
        const res = await api.put(`${poBasePath}/${editingPOId}`, payload, {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
        });
        showToast('success', res.data?.message || 'Draft purchase order updated');
      } else {
        const res = await api.post(poBasePath, payload, {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
        });
        const createdNum = res.data?.data?.po_number;
        showToast(
          'success',
          res.data?.message ||
            (createdNum
              ? `Purchase order ${createdNum} created`
              : 'Purchase order created successfully')
        );
      }

      setFormModalOpen(false);
      setEditingPOId(null);
      setEditingPONumber('');
      refreshWorkspace();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast(
          'error',
          err?.response?.data?.message ||
            (editingPOId ? 'Failed to update purchase order' : 'Failed to create purchase order')
        );
      }
    } finally {
      setSubmittingForm(false);
    }
  };

  // =========================================================
  // API #6: PATCH /api/purchase-orders/:id/status
  // =========================================================
  const handleUpdatePOStatus = async (poRow, nextStatus) => {
    if (!poRow?.id || !nextStatus || actionPOId) return;

    setActionPOId(poRow.id);
    try {
      const res = await api.patch(
        `${poBasePath}/${poRow.id}/status`,
        { status: nextStatus },
        {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
        }
      );

      showToast('success', res.data?.message || `PO status updated to ${nextStatus}`);

      if (viewingPO?.id === poRow.id) {
        setViewingPO((prev) =>
          res.data?.data
            ? normalizePORecord(res.data.data)
            : prev
            ? { ...prev, status: nextStatus }
            : null
        );
      }

      refreshWorkspace();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Invalid or failed status transition');
      }
    } finally {
      setActionPOId(null);
    }
  };

  // =========================================================
  // API #7: DELETE /api/purchase-orders/:id (Drafts only)
  // =========================================================
  const handleConfirmDeletePO = async () => {
    if (!deleteConfirmPO?.id || deletingPO) return;

    setDeletingPO(true);
    try {
      const res = await api.delete(`${poBasePath}/${deleteConfirmPO.id}`, {
        headers: getAuthHeaders(),
      });

      showToast(
        'success',
        res.data?.message || `Deleted ${deleteConfirmPO.poNumber || 'draft purchase order'}`
      );

      if (viewingPO?.id === deleteConfirmPO.id) {
        setViewingPO(null);
      }
      setDeleteConfirmPO(null);
      refreshWorkspace();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to delete draft PO');
      }
    } finally {
      setDeletingPO(false);
    }
  };

  // =========================================================
  // API #8: GET /api/purchase-orders/export/csv (Filtered CSV Blob)
  // =========================================================
  const handleExportCSV = async () => {
    if (exportingCsv) return;

    setExportingCsv(true);
    try {
      const params = buildFilterQueryParams(false);
      const response = await api.get(`${poBasePath}/export/csv`, {
        headers: getAuthHeaders(),
        params,
        responseType: 'blob',
      });

      const contentType = response.headers?.['content-type'] || 'text/csv;charset=utf-8;';
      if (contentType.includes('application/json')) {
        const text = await response.data.text();
        let errMsg = 'Failed to export Purchase Orders CSV';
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
        response.headers?.['content-disposition'],
        `Purchase-Orders-${new Date().toISOString().slice(0, 10)}.csv`
      );

      const url = window.URL.createObjectURL(
        new Blob([response.data], { type: contentType })
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => window.URL.revokeObjectURL(url), 2000);
      showToast('success', 'Purchase orders CSV exported');
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }
      showToast('error', err?.response?.data?.message || 'Unable to export CSV');
    } finally {
      setExportingCsv(false);
    }
  };

  // =========================================================
  // API #9: GET /api/purchase-orders/:id/pdf (Individual A4 PDF Blob)
  // =========================================================
  const handleExportPDF = async (poRow) => {
    if (!poRow?.id || downloadingPdfId) return;

    setDownloadingPdfId(poRow.id);
    try {
      const response = await api.get(`${poBasePath}/${poRow.id}/pdf`, {
        headers: getAuthHeaders(),
        responseType: 'blob',
      });

      const contentType = response.headers?.['content-type'] || 'application/pdf';
      if (contentType.includes('application/json')) {
        const text = await response.data.text();
        let errMsg = 'Failed to generate Purchase Order PDF';
        try {
          const parsed = JSON.parse(text);
          if (parsed?.message) errMsg = parsed.message;
        } catch {
          // ignore
        }
        showToast('error', errMsg);
        return;
      }

      const fallbackFilename = `${poRow.poNumber || 'Purchase-Order'}.pdf`;
      const filename = extractFilenameFromDisposition(
        response.headers?.['content-disposition'],
        fallbackFilename
      );

      const url = window.URL.createObjectURL(
        new Blob([response.data], { type: contentType })
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => window.URL.revokeObjectURL(url), 2000);
      showToast('success', `${filename} downloaded`);
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }
      showToast('error', err?.response?.data?.message || 'Failed to download PO PDF');
    } finally {
      setDownloadingPdfId(null);
    }
  };

  // Form Helpers
  const handleFieldChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleItemChange = (index, field, value) => {
    setFormData((prev) => {
      const nextItems = [...prev.items];
      nextItems[index] = { ...nextItems[index], [field]: value };
      return { ...prev, items: nextItems };
    });
  };

  const handleAddItemRow = () => {
    setFormData((prev) => ({
      ...prev,
      items: [...prev.items, createEmptyLineItem()],
    }));
  };

  const handleRemoveItemRow = (index) => {
    setFormData((prev) => {
      if (prev.items.length <= 1) return prev;
      return {
        ...prev,
        items: prev.items.filter((_, i) => i !== index),
      };
    });
  };

  const handleHeaderSort = (column) => {
    if (sortBy === column) {
      setDirection((prev) => (prev === 'ASC' ? 'DESC' : 'ASC'));
    } else {
      setSortBy(column);
      setDirection('DESC');
    }
    setPage(1);
  };

  const clearAllFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setVendorFilter('');
    setProjectFilter('');
    setFromDateFilter('');
    setToDateFilter('');
    setSortBy('po_date');
    setDirection('DESC');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    debouncedSearch ||
      statusFilter ||
      vendorFilter ||
      projectFilter ||
      fromDateFilter ||
      toDateFilter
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
          Loading Purchase Orders Workspace...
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

        /* KPI STRIP */
        .sf-kpi-grid {
          display: grid;
          grid-template-columns: repeat(7, minmax(0, 1fr));
          gap: 12px;
        }

        .sf-kpi-card {
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 15px;
          padding: 13px 14px;
          box-shadow: 0 10px 26px -16px rgba(15, 23, 42, 0.08);
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 6px;
          cursor: pointer;
          text-align: left;
          transition: all 0.18s ease;
          min-width: 0;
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

        .sf-kpi-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
        }

        .sf-kpi-label {
          font-size: 11px;
          font-weight: 700;
          color: #64748B;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          line-height: 1.25;
        }

        .sf-kpi-val {
          font-size: 20px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.02em;
          line-height: 1.15;
          word-break: break-word;
        }

        .sf-kpi-val.is-money {
          font-size: 16px;
        }

        /* MAIN PANEL & FILTERS */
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
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .sf-filter-row {
          display: grid;
          grid-template-columns: minmax(220px, 1.8fr) repeat(3, minmax(150px, 1fr));
          gap: 10px;
          align-items: center;
        }

        .sf-filter-row-2 {
          display: grid;
          grid-template-columns: repeat(4, minmax(135px, 1fr)) auto;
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
          height: 39px;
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
          min-width: 1040px;
        }

        .sf-table th {
          text-align: left;
          padding: 12px 15px;
          font-size: 11.5px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #64748B;
          background: #F8FAFC;
          border-bottom: 1px solid #E2E8F0;
          white-space: nowrap;
        }

        .sf-th-sort {
          background: none;
          border: none;
          padding: 0;
          font: inherit;
          color: inherit;
          text-transform: inherit;
          letter-spacing: inherit;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          cursor: pointer;
        }

        .sf-th-sort:hover {
          color: #1D4ED8;
        }

        .sf-table td {
          padding: 13px 15px;
          font-size: 13px;
          color: #1E293B;
          border-bottom: 1px solid #F1F5F9;
          vertical-align: middle;
        }

        .sf-table tbody tr:hover {
          background: #F8FAFC;
        }

        .sf-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 3px 9px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.02em;
          border: 1px solid transparent;
          white-space: nowrap;
        }

        .sf-code-badge {
          display: inline-block;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 11.5px;
          font-weight: 800;
          color: #1D4ED8;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
          padding: 2px 8px;
          border-radius: 6px;
        }

        .sf-status-select {
          height: 30px;
          padding: 0 8px;
          border-radius: 8px;
          border: 1px solid #CBD5E1;
          background: #FFFFFF;
          font-size: 11.5px;
          font-weight: 700;
          color: #1E293B;
          cursor: pointer;
        }

        .sf-status-select:focus {
          outline: none;
          border-color: #2563EB;
        }

        .sf-act-group {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 6px;
          flex-wrap: nowrap;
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
          flex-shrink: 0;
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

        .sf-act-btn:disabled {
          opacity: 0.45;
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

        /* MODAL OVERLAY */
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
          max-width: 960px;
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
          gap: 18px;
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

        .sf-form-section-title {
          font-size: 12px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: #1D4ED8;
          margin: 0 0 10px 0;
          padding-bottom: 6px;
          border-bottom: 1px solid #EFF6FF;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .sf-form-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }

        .sf-form-grid-3 {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }

        .sf-field {
          display: flex;
          flex-direction: column;
          gap: 4px;
          min-width: 0;
        }

        .sf-field label {
          font-size: 12px;
          font-weight: 700;
          color: #334155;
        }

        .sf-textarea {
          width: 100%;
          min-height: 68px;
          padding: 9px 12px;
          border-radius: 10px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
          font-size: 13px;
          color: #0F172A;
          resize: vertical;
        }

        .sf-textarea:focus {
          outline: none;
          background: #FFFFFF;
          border-color: #2563EB;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
        }

        /* LINE ITEMS EDITOR TABLE */
        .sf-items-editor-wrap {
          border: 1px solid #E2E8F0;
          border-radius: 12px;
          overflow-x: auto;
        }

        .sf-items-editor {
          width: 100%;
          border-collapse: collapse;
          min-width: 780px;
        }

        .sf-items-editor th {
          background: #F8FAFC;
          padding: 9px 10px;
          font-size: 11px;
          font-weight: 800;
          text-transform: uppercase;
          color: #64748B;
          border-bottom: 1px solid #E2E8F0;
          text-align: left;
        }

        .sf-items-editor td {
          padding: 8px 8px;
          border-bottom: 1px solid #F1F5F9;
          vertical-align: top;
        }

        .sf-item-input {
          width: 100%;
          height: 35px;
          padding: 0 9px;
          border-radius: 8px;
          border: 1px solid #CBD5E1;
          background: #FFFFFF;
          font-size: 12.5px;
          color: #0F172A;
        }

        .sf-item-input:focus {
          outline: none;
          border-color: #2563EB;
        }

        .sf-detail-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 11px;
        }

        .sf-detail-box {
          padding: 11px 13px;
          border-radius: 12px;
          background: #F8FAFC;
          border: 1px solid #E2E8F0;
        }

        .sf-detail-k {
          font-size: 10.5px;
          font-weight: 700;
          color: #64748B;
          text-transform: uppercase;
          letter-spacing: 0.03em;
        }

        .sf-detail-v {
          font-size: 13px;
          font-weight: 700;
          color: #0F172A;
          margin-top: 3px;
          word-break: break-word;
        }

        .sf-totals-strip {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 10px;
          padding: 13px 16px;
          border-radius: 14px;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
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

        @media (max-width: 1280px) {
          .sf-kpi-grid {
            grid-template-columns: repeat(4, minmax(0, 1fr));
          }
        }

        @media (max-width: 1024px) {
          .sf-filter-row,
          .sf-filter-row-2 {
            grid-template-columns: 1fr 1fr;
          }
          .sf-totals-strip {
            grid-template-columns: repeat(2, minmax(0, 1fr));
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
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .sf-filter-row,
          .sf-filter-row-2,
          .sf-form-grid,
          .sf-form-grid-3,
          .sf-detail-grid,
          .sf-totals-strip {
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
        activeId="purchase-orders"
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
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h1 className="sf-page-title">Purchase Orders</h1>
                <span className="sf-code-badge">PROCUREMENT</span>
              </div>
              <p className="sf-page-sub">
                Create supplier purchase orders, manage approval & delivery statuses, and export CSV or A4 PDF documents.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button
              type="button"
              disabled={loadingList || loadingSummary}
              onClick={refreshWorkspace}
              className="sf-icon-btn"
              title="Refresh purchase orders"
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

            <button
              type="button"
              disabled={exportingCsv}
              onClick={handleExportCSV}
              className="sf-icon-btn"
              title="Export filtered purchase orders to CSV"
            >
              {exportingCsv ? (
                <Loader2 size={15} style={{ animation: 'spin 0.85s linear infinite' }} />
              ) : (
                <Download size={15} />
              )}
              <span>{exportingCsv ? 'Exporting...' : 'Export CSV'}</span>
            </button>

            <button type="button" onClick={openCreateModal} className="sf-primary-btn">
              <Plus size={16} />
              <span>New Purchase Order</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* 1. DASHBOARD SUMMARY KPIS -> GET /api/purchase-orders/summary */}
          <section className="sf-kpi-grid">
            <button
              type="button"
              onClick={() => {
                setStatusFilter('');
                setPage(1);
              }}
              className={`sf-kpi-card ${statusFilter === '' ? 'is-selected' : ''}`}
            >
              <div className="sf-kpi-top">
                <span className="sf-kpi-label">Total POs</span>
                <ShoppingCart size={15} color="#1D4ED8" />
              </div>
              <div className="sf-kpi-val">{summary.totalPurchaseOrders}</div>
            </button>

            <button
              type="button"
              onClick={() => {
                setStatusFilter('DRAFT');
                setPage(1);
              }}
              className={`sf-kpi-card ${statusFilter === 'DRAFT' ? 'is-selected' : ''}`}
            >
              <div className="sf-kpi-top">
                <span className="sf-kpi-label">Draft POs</span>
                <FileText size={15} color="#475569" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#475569' }}>
                {summary.draftPurchaseOrders}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setStatusFilter('PENDING_APPROVAL');
                setPage(1);
              }}
              className={`sf-kpi-card ${statusFilter === 'PENDING_APPROVAL' ? 'is-selected' : ''}`}
            >
              <div className="sf-kpi-top">
                <span className="sf-kpi-label">Pending POs</span>
                <Clock size={15} color="#D97706" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#B45309' }}>
                {summary.pendingPurchaseOrders}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setStatusFilter('SENT');
                setPage(1);
              }}
              className={`sf-kpi-card ${statusFilter === 'SENT' ? 'is-selected' : ''}`}
            >
              <div className="sf-kpi-top">
                <span className="sf-kpi-label">Sent POs</span>
                <Send size={15} color="#2563EB" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#1D4ED8' }}>
                {summary.sentPurchaseOrders}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setStatusFilter('RECEIVED');
                setPage(1);
              }}
              className={`sf-kpi-card ${statusFilter === 'RECEIVED' ? 'is-selected' : ''}`}
            >
              <div className="sf-kpi-top">
                <span className="sf-kpi-label">Received POs</span>
                <PackageCheck size={15} color="#059669" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#047857' }}>
                {summary.receivedPurchaseOrders}
              </div>
            </button>

            <div className="sf-kpi-card is-static">
              <div className="sf-kpi-top">
                <span className="sf-kpi-label">Total Order Value</span>
                <IndianRupee size={15} color="#1E3A8A" />
              </div>
              <div className="sf-kpi-val is-money" style={{ color: '#1E3A8A' }}>
                {formatCurrency(summary.totalOrderValue)}
              </div>
            </div>

            <div className="sf-kpi-card is-static">
              <div className="sf-kpi-top">
                <span className="sf-kpi-label">Outstanding Value</span>
                <AlertTriangle size={15} color="#B45309" />
              </div>
              <div className="sf-kpi-val is-money" style={{ color: '#B45309' }}>
                {formatCurrency(summary.outstandingOrderValue)}
              </div>
            </div>
          </section>

          {/* 2. PURCHASE ORDERS TABLE PANEL -> GET /api/purchase-orders */}
          <section className="sf-panel">
            <div className="sf-panel-top-bar" />

            {/* SEARCH, FILTER & SORT BAR */}
            <div className="sf-filter-bar">
              <div className="sf-filter-row">
                <div className="sf-input-wrap">
                  <Search size={15} className="sf-input-icon" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search PO number, vendor, or project..."
                    className="sf-control has-icon"
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="sf-control"
                  aria-label="Filter by status"
                >
                  <option value="">All Statuses</option>
                  {PO_STATUS_OPTIONS.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>

                <select
                  value={vendorFilter}
                  onChange={(e) => {
                    setVendorFilter(e.target.value);
                    setPage(1);
                  }}
                  className="sf-control"
                  aria-label="Filter by vendor"
                >
                  <option value="">All Vendors</option>
                  {vendorOptions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>

                <select
                  value={projectFilter}
                  onChange={(e) => {
                    setProjectFilter(e.target.value);
                    setPage(1);
                  }}
                  className="sf-control"
                  aria-label="Filter by project"
                >
                  <option value="">All Projects</option>
                  {projectOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sf-filter-row-2">
                <div className="sf-input-wrap" title="From Date">
                  <Calendar size={14} className="sf-input-icon" />
                  <input
                    type="date"
                    value={fromDateFilter}
                    onChange={(e) => {
                      setFromDateFilter(e.target.value);
                      setPage(1);
                    }}
                    className="sf-control has-icon"
                    aria-label="From Date"
                  />
                </div>

                <div className="sf-input-wrap" title="To Date">
                  <Calendar size={14} className="sf-input-icon" />
                  <input
                    type="date"
                    value={toDateFilter}
                    onChange={(e) => {
                      setToDateFilter(e.target.value);
                      setPage(1);
                    }}
                    className="sf-control has-icon"
                    aria-label="To Date"
                  />
                </div>

                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value);
                    setPage(1);
                  }}
                  className="sf-control"
                  aria-label="Sort column"
                >
                  {SORT_COLUMN_OPTIONS.map((col) => (
                    <option key={col.value} value={col.value}>
                      Sort: {col.label}
                    </option>
                  ))}
                </select>

                <select
                  value={direction}
                  onChange={(e) => {
                    setDirection(e.target.value);
                    setPage(1);
                  }}
                  className="sf-control"
                  aria-label="Sort direction"
                >
                  <option value="DESC">Descending (DESC)</option>
                  <option value="ASC">Ascending (ASC)</option>
                </select>

                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="sf-icon-btn"
                    style={{ height: '39px' }}
                  >
                    <X size={14} />
                    <span>Clear</span>
                  </button>
                ) : (
                  <div />
                )}
              </div>
            </div>

            {/* DATA TABLE */}
            <div className="sf-table-wrap">
              <table className="sf-table">
                <thead>
                  <tr>
                    <th>
                      <button
                        type="button"
                        onClick={() => handleHeaderSort('po_number')}
                        className="sf-th-sort"
                      >
                        <span>PO Number</span>
                        <ArrowUpDown size={12} />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        onClick={() => handleHeaderSort('vendor_name')}
                        className="sf-th-sort"
                      >
                        <span>Vendor & Project</span>
                        <ArrowUpDown size={12} />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        onClick={() => handleHeaderSort('po_date')}
                        className="sf-th-sort"
                      >
                        <span>PO Date</span>
                        <ArrowUpDown size={12} />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        onClick={() => handleHeaderSort('expected_delivery_date')}
                        className="sf-th-sort"
                      >
                        <span>Expected Delivery</span>
                        <ArrowUpDown size={12} />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        onClick={() => handleHeaderSort('total_amount')}
                        className="sf-th-sort"
                      >
                        <span>Total Amount</span>
                        <ArrowUpDown size={12} />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        onClick={() => handleHeaderSort('status')}
                        className="sf-th-sort"
                      >
                        <span>Status</span>
                        <ArrowUpDown size={12} />
                      </button>
                    </th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {loadingList ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '48px 16px' }}>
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
                          <span>Loading purchase orders...</span>
                        </div>
                      </td>
                    </tr>
                  ) : purchaseOrders.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '52px 16px' }}>
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '8px',
                          }}
                        >
                          <ShoppingCart size={28} color="#94A3B8" />
                          <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#0F172A' }}>
                            No purchase orders found
                          </div>
                          <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                            {hasActiveFilters
                              ? 'Try adjusting or clearing your filter criteria.'
                              : 'Create your first purchase order to start ordering materials.'}
                          </div>
                          {!hasActiveFilters && (
                            <button
                              type="button"
                              onClick={openCreateModal}
                              className="sf-primary-btn"
                              style={{ marginTop: '6px', height: '36px', fontSize: '12.5px' }}
                            >
                              <Plus size={15} />
                              <span>New Purchase Order</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    purchaseOrders.map((po) => {
                      const badge = getPOStatusStyle(po.status);
                      const transitions = NEXT_STATUS_TRANSITIONS[po.status] || [];
                      const isRowBusy = actionPOId === po.id;
                      const isPdfBusy = downloadingPdfId === po.id;

                      return (
                        <tr key={po.id}>
                          {/* PO Number */}
                          <td>
                            <button
                              type="button"
                              onClick={() => handleViewPO(po)}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                cursor: 'pointer',
                              }}
                            >
                              <span className="sf-code-badge">{po.poNumber || '—'}</span>
                            </button>
                          </td>

                          {/* Vendor & Project */}
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  fontSize: '13.5px',
                                  fontWeight: 800,
                                  color: '#0F172A',
                                }}
                              >
                                <Building2 size={13} color="#1D4ED8" />
                                <span>{po.vendorName || '—'}</span>
                              </span>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  fontSize: '12px',
                                  color: '#64748B',
                                }}
                              >
                                <FolderOpen size={12} color="#94A3B8" />
                                <span>{po.projectName || 'General Stock / No Project'}</span>
                              </span>
                            </div>
                          </td>

                          {/* PO Date */}
                          <td style={{ fontWeight: 600, color: '#334155', whiteSpace: 'nowrap' }}>
                            {formatDateDisplay(po.poDate)}
                          </td>

                          {/* Expected Delivery Date */}
                          <td style={{ fontWeight: 600, color: '#334155', whiteSpace: 'nowrap' }}>
                            {formatDateDisplay(po.expectedDeliveryDate)}
                          </td>

                          {/* Total Amount */}
                          <td
                            style={{
                              fontWeight: 800,
                              color: '#0F172A',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {formatCurrency(po.totalAmount)}
                          </td>

                          {/* Status */}
                          <td>
                            <span
                              className="sf-badge"
                              style={{
                                backgroundColor: badge.bg,
                                color: badge.color,
                                borderColor: badge.border,
                              }}
                            >
                              <span
                                style={{
                                  width: '6px',
                                  height: '6px',
                                  borderRadius: '999px',
                                  backgroundColor: badge.dot,
                                }}
                              />
                              <span>{badge.label}</span>
                            </span>
                          </td>

                          {/* Actions */}
                          <td>
                            <div className="sf-act-group">
                              {/* Quick Status Transition Dropdown -> PATCH /api/purchase-orders/:id/status */}
                              {transitions.length > 0 && (
                                <select
                                  value=""
                                  disabled={isRowBusy}
                                  onChange={(e) => {
                                    if (e.target.value) {
                                      handleUpdatePOStatus(po, e.target.value);
                                    }
                                  }}
                                  className="sf-status-select"
                                  aria-label={`Change status for ${po.poNumber}`}
                                  title="Advance or change PO status"
                                >
                                  <option value="">
                                    {isRowBusy ? 'Updating...' : 'Move Status ▾'}
                                  </option>
                                  {transitions.map((t) => (
                                    <option key={t.status} value={t.status}>
                                      {t.label}
                                    </option>
                                  ))}
                                </select>
                              )}

                              {/* View Individual PO -> GET /api/purchase-orders/:id */}
                              <button
                                type="button"
                                onClick={() => handleViewPO(po)}
                                className="sf-act-btn"
                                title="View purchase order details & items"
                              >
                                <Eye size={14} />
                              </button>

                              {/* Download Individual PO PDF -> GET /api/purchase-orders/:id/pdf */}
                              <button
                                type="button"
                                disabled={isPdfBusy}
                                onClick={() => handleExportPDF(po)}
                                className="sf-act-btn"
                                title="Download A4 PDF"
                              >
                                {isPdfBusy ? (
                                  <Loader2
                                    size={14}
                                    style={{ animation: 'spin 0.85s linear infinite' }}
                                  />
                                ) : (
                                  <FileText size={14} />
                                )}
                              </button>

                              {/* Edit Draft PO -> PUT /api/purchase-orders/:id */}
                              {po.status === 'DRAFT' && (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => openEditDraftModal(po)}
                                  className="sf-act-btn"
                                  title="Edit draft purchase order"
                                >
                                  <Edit3 size={14} />
                                </button>
                              )}

                              {/* Delete Draft PO -> DELETE /api/purchase-orders/:id */}
                              {po.status === 'DRAFT' && (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => setDeleteConfirmPO(po)}
                                  className="sf-act-btn is-danger"
                                  title="Delete draft purchase order"
                                >
                                  <Trash2 size={14} />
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
                Showing <strong>{purchaseOrders.length}</strong> of{' '}
                <strong>{totalRecords}</strong> purchase orders · Page <strong>{page}</strong> of{' '}
                <strong>{totalPages}</strong>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <select
                  value={size}
                  onChange={(e) => {
                    setSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="sf-control"
                  style={{ width: '104px', height: '34px', fontSize: '12px' }}
                  aria-label="Rows per page"
                >
                  <option value={10}>10 / page</option>
                  <option value={20}>20 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>

                <button
                  type="button"
                  disabled={page <= 1 || loadingList}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="sf-icon-btn"
                  style={{ height: '34px', padding: '0 10px' }}
                >
                  <ChevronLeft size={15} />
                  <span>Prev</span>
                </button>

                <button
                  type="button"
                  disabled={page >= totalPages || loadingList}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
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
        <Plus size={18} />
        <span>New PO</span>
      </button>

      {/* =========================================================
          CREATE / EDIT DRAFT PO MODAL (POST & PUT /api/purchase-orders)
         ========================================================= */}
      {formModalOpen && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingForm) setFormModalOpen(false);
          }}
        >
          <form className="sf-modal-card" onSubmit={handleSubmitPOForm}>
            <div className="sf-modal-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h2 style={{ margin: 0, fontSize: '16.5px', fontWeight: 800, color: '#0F172A' }}>
                    {editingPOId ? 'Edit Draft Purchase Order' : 'Create Purchase Order'}
                  </h2>
                  {editingPONumber && <span className="sf-code-badge">{editingPONumber}</span>}
                </div>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748B' }}>
                  Subtotals, discounts, GST, and grand total are automatically calculated on save.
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
              {loadingEditPO && (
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
                  <span>Loading draft line items...</span>
                </div>
              )}

              {/* HEADER DETAILS */}
              <div>
                <h3 className="sf-form-section-title">Order & Delivery Details</h3>
                <div className="sf-form-grid">
                  <div className="sf-field">
                    <label>Vendor *</label>
                    <select
                      required
                      value={formData.vendorId}
                      onChange={(e) => handleFieldChange('vendorId', e.target.value)}
                      className="sf-control"
                    >
                      <option value="">Select Supplier / Vendor...</option>
                      {vendorOptions.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} {v.status !== 'ACTIVE' ? `(${v.status})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>Project (Optional)</label>
                    <select
                      value={formData.projectId}
                      onChange={(e) => handleFieldChange('projectId', e.target.value)}
                      className="sf-control"
                    >
                      <option value="">General Stock / No Specific Project</option>
                      {projectOptions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>PO Date</label>
                    <input
                      type="date"
                      value={formData.poDate}
                      onChange={(e) => handleFieldChange('poDate', e.target.value)}
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Expected Delivery Date</label>
                    <input
                      type="date"
                      value={formData.expectedDeliveryDate}
                      onChange={(e) => handleFieldChange('expectedDeliveryDate', e.target.value)}
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Shipping Charges (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={formData.shippingCharges}
                      onChange={(e) => handleFieldChange('shippingCharges', e.target.value)}
                      placeholder="0.00"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Payment Terms</label>
                    <input
                      type="text"
                      value={formData.paymentTerms}
                      onChange={(e) => handleFieldChange('paymentTerms', e.target.value)}
                      placeholder="50% Advance, 50% on Delivery"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field" style={{ gridColumn: '1 / -1' }}>
                    <label>Delivery Address</label>
                    <input
                      type="text"
                      value={formData.deliveryAddress}
                      onChange={(e) => handleFieldChange('deliveryAddress', e.target.value)}
                      placeholder="Site location or warehouse address"
                      className="sf-control"
                    />
                  </div>
                </div>
              </div>

              {/* LINE ITEMS */}
              <div>
                <div className="sf-form-section-title">
                  <span>Ordered Line Items ({formData.items.length})</span>
                  <button
                    type="button"
                    onClick={handleAddItemRow}
                    className="sf-icon-btn"
                    style={{ height: '30px', fontSize: '12px', padding: '0 10px' }}
                  >
                    <Plus size={13} />
                    <span>Add Item</span>
                  </button>
                </div>

                <div className="sf-items-editor-wrap">
                  <table className="sf-items-editor">
                    <thead>
                      <tr>
                        <th style={{ width: '24%' }}>Item Name *</th>
                        <th style={{ width: '22%' }}>Description</th>
                        <th style={{ width: '10%' }}>Qty *</th>
                        <th style={{ width: '12%' }}>Unit</th>
                        <th style={{ width: '13%' }}>Unit Price (₹)</th>
                        <th style={{ width: '8%' }}>Disc %</th>
                        <th style={{ width: '8%' }}>GST %</th>
                        <th style={{ width: '3%' }} />
                      </tr>
                    </thead>
                    <tbody>
                      {formData.items.map((item, idx) => (
                        <tr key={item.key || idx}>
                          <td>
                            <input
                              type="text"
                              required
                              value={item.itemName}
                              onChange={(e) => handleItemChange(idx, 'itemName', e.target.value)}
                              placeholder="Marine Plywood"
                              className="sf-item-input"
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              value={item.description}
                              onChange={(e) =>
                                handleItemChange(idx, 'description', e.target.value)
                              }
                              placeholder="18mm BWP grade"
                              className="sf-item-input"
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              required
                              value={item.quantity}
                              onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
                              className="sf-item-input"
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              list="sf-po-units-list"
                              value={item.unit}
                              onChange={(e) => handleItemChange(idx, 'unit', e.target.value)}
                              placeholder="SHEETS"
                              className="sf-item-input"
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              required
                              value={item.unitPrice}
                              onChange={(e) => handleItemChange(idx, 'unitPrice', e.target.value)}
                              className="sf-item-input"
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              value={item.discountPercentage}
                              onChange={(e) =>
                                handleItemChange(idx, 'discountPercentage', e.target.value)
                              }
                              className="sf-item-input"
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              value={item.taxPercentage}
                              onChange={(e) =>
                                handleItemChange(idx, 'taxPercentage', e.target.value)
                              }
                              className="sf-item-input"
                            />
                          </td>
                          <td>
                            <button
                              type="button"
                              disabled={formData.items.length <= 1}
                              onClick={() => handleRemoveItemRow(idx)}
                              className="sf-act-btn is-danger"
                              title="Remove line item"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <datalist id="sf-po-units-list">
                    {UNIT_PRESETS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* NOTES & TERMS */}
              <div className="sf-form-grid">
                <div className="sf-field">
                  <label>Delivery & Site Notes</label>
                  <textarea
                    value={formData.notes}
                    onChange={(e) => handleFieldChange('notes', e.target.value)}
                    placeholder="Deliver materials to project site before 5 PM..."
                    className="sf-textarea"
                  />
                </div>

                <div className="sf-field">
                  <label>Terms & Conditions</label>
                  <textarea
                    value={formData.termsConditions}
                    onChange={(e) => handleFieldChange('termsConditions', e.target.value)}
                    placeholder="Materials must meet agreed specifications..."
                    className="sf-textarea"
                  />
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
                    : editingPOId
                    ? 'Save Draft Changes'
                    : 'Create Purchase Order'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =========================================================
          VIEW INDIVIDUAL PO DETAILS MODAL (GET /api/purchase-orders/:id)
         ========================================================= */}
      {viewingPO && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingPO(null);
          }}
        >
          <div className="sf-modal-card" style={{ maxWidth: '880px' }}>
            <div className="sf-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span className="sf-code-badge" style={{ fontSize: '13px' }}>
                  {viewingPO.poNumber || 'Purchase Order'}
                </span>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                  {viewingPO.vendorName}
                </h2>
                {(() => {
                  const st = getPOStatusStyle(viewingPO.status);
                  return (
                    <span
                      className="sf-badge"
                      style={{ backgroundColor: st.bg, color: st.color, borderColor: st.border }}
                    >
                      {st.label}
                    </span>
                  );
                })()}
              </div>

              <button
                type="button"
                onClick={() => setViewingPO(null)}
                className="sf-act-btn"
                aria-label="Close details"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              {loadingViewPO && (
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
                  <span>Loading full purchase order breakdown...</span>
                </div>
              )}

              {/* METADATA GRID */}
              <div className="sf-detail-grid">
                <div className="sf-detail-box">
                  <div className="sf-detail-k">Vendor</div>
                  <div className="sf-detail-v">{viewingPO.vendorName || '—'}</div>
                </div>

                <div className="sf-detail-box">
                  <div className="sf-detail-k">Project</div>
                  <div className="sf-detail-v">
                    {viewingPO.projectName || 'General Stock / No Project'}
                  </div>
                </div>

                <div className="sf-detail-box">
                  <div className="sf-detail-k">Payment Terms</div>
                  <div className="sf-detail-v">{viewingPO.paymentTerms || '—'}</div>
                </div>

                <div className="sf-detail-box">
                  <div className="sf-detail-k">PO Date</div>
                  <div className="sf-detail-v">{formatDateDisplay(viewingPO.poDate)}</div>
                </div>

                <div className="sf-detail-box">
                  <div className="sf-detail-k">Expected Delivery</div>
                  <div className="sf-detail-v">
                    {formatDateDisplay(viewingPO.expectedDeliveryDate)}
                  </div>
                </div>

                <div className="sf-detail-box">
                  <div className="sf-detail-k">Delivery Address</div>
                  <div className="sf-detail-v">{viewingPO.deliveryAddress || '—'}</div>
                </div>
              </div>

              {/* TOTALS STRIP */}
              <div className="sf-totals-strip">
                <div>
                  <div className="sf-detail-k">Subtotal</div>
                  <div className="sf-detail-v">{formatCurrency(viewingPO.subtotal)}</div>
                </div>
                <div>
                  <div className="sf-detail-k">Discount</div>
                  <div className="sf-detail-v">{formatCurrency(viewingPO.discountAmount)}</div>
                </div>
                <div>
                  <div className="sf-detail-k">GST / Tax</div>
                  <div className="sf-detail-v">{formatCurrency(viewingPO.taxAmount)}</div>
                </div>
                <div>
                  <div className="sf-detail-k">Shipping</div>
                  <div className="sf-detail-v">{formatCurrency(viewingPO.shippingCharges)}</div>
                </div>
                <div>
                  <div className="sf-detail-k" style={{ color: '#1D4ED8' }}>
                    Grand Total
                  </div>
                  <div className="sf-detail-v" style={{ color: '#1E3A8A', fontSize: '15px' }}>
                    {formatCurrency(viewingPO.totalAmount)}
                  </div>
                </div>
              </div>

              {/* ORDERED ITEMS TABLE */}
              <div>
                <h3 className="sf-form-section-title">
                  <span>Ordered Items ({viewingPO.items.length})</span>
                </h3>

                <div className="sf-items-editor-wrap">
                  <table className="sf-items-editor">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Qty & Unit</th>
                        <th>Unit Price</th>
                        <th>Disc %</th>
                        <th>Taxable</th>
                        <th>GST</th>
                        <th style={{ textAlign: 'right' }}>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewingPO.items.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            style={{ textAlign: 'center', padding: '18px', color: '#64748B' }}
                          >
                            No line items returned for this purchase order.
                          </td>
                        </tr>
                      ) : (
                        viewingPO.items.map((it, idx) => (
                          <tr key={it.key || idx}>
                            <td>
                              <div style={{ fontWeight: 700, color: '#0F172A' }}>
                                {it.itemName}
                              </div>
                              {it.description && (
                                <div style={{ fontSize: '11.5px', color: '#64748B' }}>
                                  {it.description}
                                </div>
                              )}
                            </td>
                            <td style={{ fontWeight: 600 }}>
                              {it.quantity} {it.unit}
                            </td>
                            <td>{formatCurrency(it.unitPrice)}</td>
                            <td>{it.discountPercentage}%</td>
                            <td>{formatCurrency(it.taxableAmount)}</td>
                            <td>
                              {formatCurrency(it.taxAmount)} ({it.taxPercentage}%)
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 800 }}>
                              {formatCurrency(it.totalAmount)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {(viewingPO.notes || viewingPO.termsConditions) && (
                <div className="sf-form-grid">
                  {viewingPO.notes && (
                    <div className="sf-detail-box">
                      <div className="sf-detail-k">Notes</div>
                      <div className="sf-detail-v" style={{ fontWeight: 500 }}>
                        {viewingPO.notes}
                      </div>
                    </div>
                  )}
                  {viewingPO.termsConditions && (
                    <div className="sf-detail-box">
                      <div className="sf-detail-k">Terms & Conditions</div>
                      <div className="sf-detail-v" style={{ fontWeight: 500 }}>
                        {viewingPO.termsConditions}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="sf-modal-foot" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={downloadingPdfId === viewingPO.id}
                  onClick={() => handleExportPDF(viewingPO)}
                  className="sf-icon-btn"
                >
                  {downloadingPdfId === viewingPO.id ? (
                    <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                  ) : (
                    <FileText size={14} />
                  )}
                  <span>Download A4 PDF</span>
                </button>

                {viewingPO.status === 'DRAFT' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingPO;
                      setViewingPO(null);
                      openEditDraftModal(target);
                    }}
                    className="sf-icon-btn"
                  >
                    <Edit3 size={14} />
                    <span>Edit Draft</span>
                  </button>
                )}

                {(NEXT_STATUS_TRANSITIONS[viewingPO.status] || []).map((t) => (
                  <button
                    key={t.status}
                    type="button"
                    disabled={actionPOId === viewingPO.id}
                    onClick={() => handleUpdatePOStatus(viewingPO, t.status)}
                    className="sf-icon-btn"
                  >
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setViewingPO(null)}
                className="sf-primary-btn"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          DELETE DRAFT CONFIRMATION MODAL (DELETE /api/purchase-orders/:id)
         ========================================================= */}
      {deleteConfirmPO && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingPO) setDeleteConfirmPO(null);
          }}
        >
          <div className="sf-modal-card" style={{ maxWidth: '450px' }}>
            <div className="sf-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '10px',
                    background: '#FEF2F2',
                    color: '#DC2626',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AlertTriangle size={18} />
                </span>
                <h2 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                  Delete Draft Purchase Order
                </h2>
              </div>
              <button
                type="button"
                disabled={deletingPO}
                onClick={() => setDeleteConfirmPO(null)}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <p style={{ margin: 0, fontSize: '13.5px', color: '#334155', lineHeight: 1.5 }}>
                Are you sure you want to permanently delete draft purchase order{' '}
                <strong>{deleteConfirmPO.poNumber}</strong> for{' '}
                <strong>{deleteConfirmPO.vendorName}</strong>? This action cannot be undone.
              </p>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={deletingPO}
                onClick={() => setDeleteConfirmPO(null)}
                className="sf-icon-btn"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingPO}
                onClick={handleConfirmDeletePO}
                className="sf-danger-btn"
              >
                {deletingPO ? (
                  <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                ) : (
                  <Trash2 size={14} />
                )}
                <span>{deletingPO ? 'Deleting...' : 'Delete Draft PO'}</span>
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

export default PurchaseOrdersPage;