// src/pages/VendorManagementPage.jsx
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  RefreshCw,
  Plus,
  Search,
  Download,
  Building2,
  User,
  Phone,
  Mail,
  MapPin,
  Eye,
  Edit3,
  Trash2,
  Archive,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Loader2,
  X,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Briefcase,
  Tag,
  AlertTriangle,
  PauseCircle,
  PlayCircle,
  Ban,
  CreditCard,
  FileText,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const VENDOR_TYPE_OPTIONS = [
  { value: 'BUSINESS', label: 'Business / Company' },
  { value: 'INDIVIDUAL', label: 'Individual / Freelancer' },
];

const VENDOR_STATUS_OPTIONS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
  { value: 'ON_HOLD', label: 'On Hold' },
];

const VENDOR_CATEGORY_PRESETS = [
  'Plywood & Laminates',
  'Hardware & Fittings',
  'Electrical & Lighting',
  'Plumbing & Sanitary',
  'Glass & Mirrors',
  'Paint & Polish',
  'Fabric & Upholstery',
  'Modular Carpentry',
  'Civil & Flooring',
  'HVAC & Appliances',
  'Logistics & Transport',
  'Other',
];

function createEmptyVendorForm() {
  return {
    vendorName: '',
    vendorCode: '',
    vendorType: 'BUSINESS',
    category: '',
    contactPerson: '',
    phone: '',
    alternatePhone: '',
    email: '',
    website: '',
    billingAddress: '',
    shippingAddress: '',
    city: '',
    state: '',
    postalCode: '',
    country: 'India',
    gstNumber: '',
    panNumber: '',
    paymentTerms: 'Net 15',
    creditLimit: '',
    bankName: '',
    bankAccountName: '',
    bankAccountNumber: '',
    bankIfsc: '',
    bankBranch: '',
    status: 'ACTIVE',
    notes: '',
  };
}

function normalizeVendorRecord(raw = {}) {
  return {
    id: raw.id || raw.vendorId || raw.vendor_id || '',
    vendorCode: raw.vendorCode ?? raw.vendor_code ?? '',
    vendorName: raw.vendorName ?? raw.vendor_name ?? raw.name ?? '',
    vendorType: (raw.vendorType ?? raw.vendor_type ?? 'BUSINESS').toUpperCase(),
    category: raw.category ?? '',
    contactPerson: raw.contactPerson ?? raw.contact_person ?? '',
    phone: raw.phone ?? '',
    alternatePhone: raw.alternatePhone ?? raw.alternate_phone ?? '',
    email: raw.email ?? '',
    website: raw.website ?? '',
    billingAddress: raw.billingAddress ?? raw.billing_address ?? raw.addressLine1 ?? raw.address_line1 ?? raw.address ?? '',
    shippingAddress: raw.shippingAddress ?? raw.shipping_address ?? raw.addressLine2 ?? raw.address_line2 ?? '',
    city: raw.city ?? '',
    state: raw.state ?? '',
    postalCode: raw.postalCode ?? raw.postal_code ?? raw.pincode ?? raw.pin_code ?? '',
    country: raw.country ?? 'India',
    gstNumber: raw.gstNumber ?? raw.gst_number ?? '',
    panNumber: raw.panNumber ?? raw.pan_number ?? '',
    paymentTerms: raw.paymentTerms ?? raw.payment_terms ?? 'Net 15',
    creditLimit: raw.creditLimit ?? raw.credit_limit ?? '',
    bankName: raw.bankName ?? raw.bank_name ?? '',
    bankAccountName: raw.bankAccountName ?? raw.bank_account_name ?? '',
    bankAccountNumber: raw.bankAccountNumber ?? raw.bank_account_number ?? raw.accountNumber ?? raw.account_number ?? '',
    bankIfsc: raw.bankIfsc ?? raw.bank_ifsc ?? raw.ifscCode ?? raw.ifsc_code ?? '',
    bankBranch: raw.bankBranch ?? raw.bank_branch ?? '',
    status: (raw.status ?? (raw.isArchived || raw.is_archived ? 'ARCHIVED' : 'ACTIVE')).toUpperCase(),
    isArchived: Boolean(
      raw.isArchived ?? raw.is_archived ?? (raw.status || '').toUpperCase() === 'ARCHIVED'
    ),
    notes: raw.notes ?? '',
    createdAt: raw.createdAt ?? raw.created_at ?? '',
    updatedAt: raw.updatedAt ?? raw.updated_at ?? '',
  };
}

function getStatusBadgeStyle(status = 'ACTIVE', isArchived = false) {
  const normalized = isArchived ? 'ARCHIVED' : String(status || 'ACTIVE').toUpperCase();
  if (normalized === 'ARCHIVED') {
    return {
      label: 'ARCHIVED',
      bg: '#F1F5F9',
      color: '#475569',
      border: '#CBD5E1',
      dot: '#64748B',
    };
  }
  if (normalized === 'ON_HOLD') {
    return {
      label: 'ON HOLD',
      bg: '#FFFBEB',
      color: '#B45309',
      border: '#FDE68A',
      dot: '#F59E0B',
    };
  }
  if (normalized === 'INACTIVE') {
    return {
      label: 'INACTIVE',
      bg: '#FEF2F2',
      color: '#B91C1C',
      border: '#FECACA',
      dot: '#EF4444',
    };
  }
  return {
    label: 'ACTIVE',
    bg: '#ECFDF5',
    color: '#047857',
    border: '#A7F3D0',
    dot: '#10B981',
  };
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

function formatCurrency(val) {
  const num = Number(val);
  if (val === '' || val === null || val === undefined || Number.isNaN(num)) return '—';
  return `₹${num.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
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

export function VendorManagementPage({
  authBasePath = '/auth',
  vendorsBasePath = '/vendors',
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

  // 1. Summary KPIs -> GET /api/vendors/summary
  const [summary, setSummary] = useState({
    total: 0,
    active: 0,
    inactive: 0,
    onHold: 0,
    archived: 0,
  });
  const [loadingSummary, setLoadingSummary] = useState(false);

  // 2. Vendor List, Filters & Pagination -> GET /api/vendors
  const [vendors, setVendors] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [totalRecords, setTotalRecords] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');

  // 3. CSV Export -> GET /api/vendors/export/csv
  const [exportingCsv, setExportingCsv] = useState(false);

  // 4. View Vendor Details Drawer/Modal -> GET /api/vendors/:id
  const [viewingVendor, setViewingVendor] = useState(null);
  const [loadingViewVendor, setLoadingViewVendor] = useState(false);

  // 5 & 6. Create / Edit Modal -> POST /api/vendors & PUT /api/vendors/:id
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingVendorId, setEditingVendorId] = useState(null);
  const [loadingEditVendor, setLoadingEditVendor] = useState(false);
  const [formData, setFormData] = useState(createEmptyVendorForm);
  const [submittingForm, setSubmittingForm] = useState(false);

  // 7, 8, 9, 10. Row-level Action Loading & Delete Confirmation
  const [actionVendorId, setActionVendorId] = useState(null);
  const [deleteConfirmVendor, setDeleteConfirmVendor] = useState(null);
  const [deletingVendor, setDeletingVendor] = useState(false);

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

  // =========================================================
  // API #1: GET /api/vendors/summary
  // =========================================================
  const fetchVendorSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      const res = await api.get(`${vendorsBasePath}/summary`, {
        headers: getAuthHeaders(),
      });
      const d = res.data?.data || res.data || {};
      setSummary({
  total: Number(d.total_vendors ?? d.total ?? d.totalVendors ?? 0),
  active: Number(d.active_vendors ?? d.active ?? d.activeVendors ?? 0),
  inactive: Number(d.inactive_vendors ?? d.inactive ?? d.inactiveVendors ?? 0),
  onHold: Number(
    d.on_hold_vendors ?? d.onHold ?? d.on_hold ?? d.onHoldVendors ?? 0
  ),
  archived: Number(
    d.archived_vendors ?? d.archived ?? d.archivedVendors ?? 0
  ),
});
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      }
    } finally {
      setLoadingSummary(false);
    }
  }, [vendorsBasePath, getAuthHeaders, handleUnauthorized]);

  // =========================================================
  // API #2: GET /api/vendors (page, size, search, status, category, city)
  // =========================================================
  const fetchVendorsList = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = {
        page,
        size,
      };
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter) params.status = statusFilter;
      if (categoryFilter.trim()) params.category = categoryFilter.trim();
      if (cityFilter.trim()) params.city = cityFilter.trim();

      const res = await api.get(vendorsBasePath, {
        headers: getAuthHeaders(),
        params,
      });

      if (res.data?.success !== false) {
        const payload = res.data?.data;
        let rawItems = [];
        let pagination = res.data?.pagination || res.data?.meta || {};

        if (Array.isArray(payload)) {
          rawItems = payload;
        } else if (payload && typeof payload === 'object') {
          rawItems =
            payload.vendors ||
            payload.items ||
            payload.rows ||
            payload.records ||
            payload.data ||
            [];
          pagination = payload.pagination || payload.meta || payload;
        }

        const normalized = Array.isArray(rawItems) ? rawItems.map(normalizeVendorRecord) : [];
        setVendors(normalized);

        const totalCount = Number(
          pagination.total ??
            pagination.totalItems ??
            pagination.totalRecords ??
            pagination.count ??
            normalized.length
        );
        const pageCount = Number(
          pagination.totalPages ??
            pagination.pages ??
            Math.max(1, Math.ceil(totalCount / Math.max(1, size)))
        );

        setTotalRecords(totalCount);
        setTotalPages(Math.max(1, pageCount));
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to fetch vendors');
      }
    } finally {
      setLoadingList(false);
    }
  }, [
    vendorsBasePath,
    getAuthHeaders,
    handleUnauthorized,
    page,
    size,
    debouncedSearch,
    statusFilter,
    categoryFilter,
    cityFilter,
    showToast,
  ]);

  useEffect(() => {
    if (!verifying) {
      fetchVendorSummary();
    }
  }, [verifying, fetchVendorSummary]);

  useEffect(() => {
    if (!verifying) {
      fetchVendorsList();
    }
  }, [verifying, fetchVendorsList]);

  const refreshWorkspace = useCallback(() => {
    fetchVendorSummary();
    fetchVendorsList();
  }, [fetchVendorSummary, fetchVendorsList]);

  // =========================================================
  // API #3: GET /api/vendors/export/csv (Authenticated Blob Download)
  // =========================================================
  const handleExportCsv = async () => {
    if (exportingCsv) return;

    setExportingCsv(true);
    try {
      const response = await api.get(`${vendorsBasePath}/export/csv`, {
        headers: getAuthHeaders(),
        responseType: 'blob',
      });

      const contentType = response.headers?.['content-type'] || 'text/csv;charset=utf-8;';
      if (contentType.includes('application/json')) {
        const text = await response.data.text();
        let errMsg = 'Failed to export vendors CSV';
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
        `vendors-export-${new Date().toISOString().slice(0, 10)}.csv`
      );

      const blobUrl = window.URL.createObjectURL(
        new Blob([response.data], { type: contentType })
      );

      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => {
        window.URL.revokeObjectURL(blobUrl);
      }, 2000);

      showToast('success', 'Vendors CSV exported successfully');
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }

      let errMsg = 'Unable to export vendors CSV.';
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
      setExportingCsv(false);
    }
  };

  // =========================================================
  // API #4: GET /api/vendors/:id — View Complete Vendor Details
  // =========================================================
  const handleViewVendor = async (vendorRow) => {
    if (!vendorRow?.id) return;
    setViewingVendor(normalizeVendorRecord(vendorRow));
    setLoadingViewVendor(true);

    try {
      const res = await api.get(`${vendorsBasePath}/${vendorRow.id}`, {
        headers: getAuthHeaders(),
      });
      if (res.data?.success && res.data?.data) {
        setViewingVendor(normalizeVendorRecord(res.data.data));
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load vendor details');
      }
    } finally {
      setLoadingViewVendor(false);
    }
  };

  // Open Create Modal
  const openCreateModal = () => {
    setEditingVendorId(null);
    setFormData(createEmptyVendorForm());
    setFormModalOpen(true);
  };

  // Open Edit Modal -> fetches fresh details via GET /api/vendors/:id
  const openEditModal = async (vendorRow) => {
    if (!vendorRow?.id) return;
    const normalized = normalizeVendorRecord(vendorRow);
    setEditingVendorId(normalized.id);
    setFormData({
      ...createEmptyVendorForm(),
      ...normalized,
      creditLimit:
        normalized.creditLimit !== '' && normalized.creditLimit !== null
          ? String(normalized.creditLimit)
          : '',
    });
    setFormModalOpen(true);
    setLoadingEditVendor(true);

    try {
      const res = await api.get(`${vendorsBasePath}/${normalized.id}`, {
        headers: getAuthHeaders(),
      });
      if (res.data?.success && res.data?.data) {
        const fresh = normalizeVendorRecord(res.data.data);
        setFormData({
          ...createEmptyVendorForm(),
          ...fresh,
          creditLimit:
            fresh.creditLimit !== '' && fresh.creditLimit !== null
              ? String(fresh.creditLimit)
              : '',
        });
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Could not refresh vendor details');
      }
    } finally {
      setLoadingEditVendor(false);
    }
  };

  // =========================================================
  // API #5 & #6: POST /api/vendors & PUT /api/vendors/:id
  // =========================================================
  const handleSubmitVendorForm = async (e) => {
    e.preventDefault();
    if (submittingForm) return;

    if (!formData.vendorName.trim()) {
      showToast('error', 'Vendor Name is required.');
      return;
    }

    const payload = {
      vendorName: formData.vendorName.trim(),
      vendorType: formData.vendorType || 'BUSINESS',
      category: formData.category.trim() || undefined,
      contactPerson: formData.contactPerson.trim() || undefined,
      phone: formData.phone.trim() || undefined,
      alternatePhone: formData.alternatePhone.trim() || undefined,
      email: formData.email.trim() || undefined,
      website: formData.website.trim() || undefined,
      billingAddress: formData.billingAddress.trim() || undefined,
      shippingAddress: formData.shippingAddress.trim() || undefined,
      city: formData.city.trim() || undefined,
      state: formData.state.trim() || undefined,
      postalCode: formData.postalCode.trim() || undefined,
      country: formData.country.trim() || 'India',
      gstNumber: formData.gstNumber.trim().toUpperCase() || undefined,
      panNumber: formData.panNumber.trim().toUpperCase() || undefined,
      paymentTerms: formData.paymentTerms.trim() || undefined,
      creditLimit:
        formData.creditLimit !== '' && !Number.isNaN(Number(formData.creditLimit))
          ? Number(formData.creditLimit)
          : undefined,
      bankName: formData.bankName.trim() || undefined,
      bankAccountName: formData.bankAccountName.trim() || undefined,
      bankAccountNumber: formData.bankAccountNumber.trim() || undefined,
      bankIfsc: formData.bankIfsc.trim().toUpperCase() || undefined,
      bankBranch: formData.bankBranch.trim() || undefined,
      status: formData.status || 'ACTIVE',
      notes: formData.notes.trim() || undefined,
    };


    setSubmittingForm(true);
    try {
      if (editingVendorId) {
        const res = await api.put(`${vendorsBasePath}/${editingVendorId}`, payload, {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
        });
        showToast('success', res.data?.message || 'Vendor updated successfully');
        if (viewingVendor?.id === editingVendorId && res.data?.data) {
          setViewingVendor(normalizeVendorRecord(res.data.data));
        }
      } else {
        const res = await api.post(vendorsBasePath, payload, {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
        });
        showToast('success', res.data?.message || 'Vendor created successfully');
      }

      setFormModalOpen(false);
      setEditingVendorId(null);
      refreshWorkspace();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast(
          'error',
          err?.response?.data?.message ||
            (editingVendorId ? 'Failed to update vendor' : 'Failed to create vendor')
        );
      }
    } finally {
      setSubmittingForm(false);
    }
  };

  // =========================================================
  // API #7: PATCH /api/vendors/:id/status -> { status: "ACTIVE" | "INACTIVE" | "ON_HOLD" }
  // =========================================================
  const handleStatusChange = async (vendorRow, nextStatus) => {
    if (!vendorRow?.id || actionVendorId) return;

    setActionVendorId(vendorRow.id);
    try {
      const res = await api.patch(
        `${vendorsBasePath}/${vendorRow.id}/status`,
        { status: nextStatus },
        {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
        }
      );

      showToast('success', res.data?.message || `Vendor status changed to ${nextStatus}`);

      if (viewingVendor?.id === vendorRow.id) {
        setViewingVendor((prev) =>
          res.data?.data
            ? normalizeVendorRecord(res.data.data)
            : prev
            ? { ...prev, status: nextStatus, isArchived: false }
            : null
        );
      }

      refreshWorkspace();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to update vendor status');
      }
    } finally {
      setActionVendorId(null);
    }
  };

  // =========================================================
  // API #8: PATCH /api/vendors/:id/archive
  // =========================================================
  const handleArchiveVendor = async (vendorRow) => {
    if (!vendorRow?.id || actionVendorId) return;

    setActionVendorId(vendorRow.id);
    try {
      const res = await api.patch(
        `${vendorsBasePath}/${vendorRow.id}/archive`,
        {},
        { headers: getAuthHeaders() }
      );

      showToast('success', res.data?.message || 'Vendor archived successfully');

      if (viewingVendor?.id === vendorRow.id) {
        setViewingVendor((prev) =>
          res.data?.data
            ? normalizeVendorRecord(res.data.data)
            : prev
            ? { ...prev, status: 'ARCHIVED', isArchived: true }
            : null
        );
      }

      refreshWorkspace();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to archive vendor');
      }
    } finally {
      setActionVendorId(null);
    }
  };

  // =========================================================
  // API #9: PATCH /api/vendors/:id/restore
  // =========================================================
  const handleRestoreVendor = async (vendorRow) => {
    if (!vendorRow?.id || actionVendorId) return;

    setActionVendorId(vendorRow.id);
    try {
      const res = await api.patch(
        `${vendorsBasePath}/${vendorRow.id}/restore`,
        {},
        { headers: getAuthHeaders() }
      );

      showToast('success', res.data?.message || 'Vendor restored successfully');

      if (viewingVendor?.id === vendorRow.id) {
        setViewingVendor((prev) =>
          res.data?.data
            ? normalizeVendorRecord(res.data.data)
            : prev
            ? { ...prev, status: 'ACTIVE', isArchived: false }
            : null
        );
      }

      refreshWorkspace();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to restore vendor');
      }
    } finally {
      setActionVendorId(null);
    }
  };

  // =========================================================
  // API #10: DELETE /api/vendors/:id — Permanently Delete Vendor
  // =========================================================
  const handleConfirmDeleteVendor = async () => {
    if (!deleteConfirmVendor?.id || deletingVendor) return;

    setDeletingVendor(true);
    try {
      const res = await api.delete(`${vendorsBasePath}/${deleteConfirmVendor.id}`, {
        headers: getAuthHeaders(),
      });

      showToast('success', res.data?.message || 'Vendor permanently deleted');

      if (viewingVendor?.id === deleteConfirmVendor.id) {
        setViewingVendor(null);
      }
      setDeleteConfirmVendor(null);
      refreshWorkspace();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to delete vendor');
      }
    } finally {
      setDeletingVendor(false);
    }
  };

  const handleFieldChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const clearAllFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setCategoryFilter('');
    setCityFilter('');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    debouncedSearch || statusFilter || categoryFilter.trim() || cityFilter.trim()
  );

  const handleSidebarSelect = (item) => {
    if (item.id === 'vendors') return;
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
          Loading Vendor Management Workspace...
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
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 14px;
        }

        .sf-kpi-card {
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 16px;
          padding: 15px 18px;
          box-shadow: 0 10px 26px -16px rgba(15, 23, 42, 0.08);
          display: flex;
          flex-direction: column;
          gap: 6px;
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

        .sf-kpi-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }

        .sf-kpi-label {
          font-size: 12px;
          font-weight: 700;
          color: #64748B;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }

        .sf-kpi-val {
          font-size: 24px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.02em;
          line-height: 1.1;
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
          display: grid;
          grid-template-columns: minmax(220px, 1.8fr) repeat(3, minmax(140px, 1fr)) auto;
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
          min-width: 960px;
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
          padding: 14px 16px;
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
          font-size: 11px;
          font-weight: 700;
          color: #1D4ED8;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
          padding: 2px 7px;
          border-radius: 6px;
        }

        .sf-act-group {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 5px;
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

        .sf-act-btn.is-success:hover:not(:disabled) {
          background: #ECFDF5;
          border-color: #A7F3D0;
          color: #047857;
        }

        .sf-act-btn.is-warn:hover:not(:disabled) {
          background: #FFFBEB;
          border-color: #FDE68A;
          color: #B45309;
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
          background: rgba(15, 23, 42, 0.52);
          backdrop-filter: blur(4px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }

        .sf-modal-card {
          width: 100%;
          max-width: 780px;
          max-height: 90dvh;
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
          min-height: 74px;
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

        .sf-detail-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }

        .sf-detail-box {
          padding: 12px 14px;
          border-radius: 12px;
          background: #F8FAFC;
          border: 1px solid #E2E8F0;
        }

        .sf-detail-k {
          font-size: 11px;
          font-weight: 700;
          color: #64748B;
          text-transform: uppercase;
          letter-spacing: 0.03em;
        }

        .sf-detail-v {
          font-size: 13.5px;
          font-weight: 700;
          color: #0F172A;
          margin-top: 3px;
          word-break: break-word;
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
            grid-template-columns: repeat(3, minmax(0, 1fr));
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
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .sf-filter-bar,
          .sf-form-grid,
          .sf-form-grid-3,
          .sf-detail-grid {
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
        activeId="vendors"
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
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h1 className="sf-page-title">Vendor Directory</h1>
                <span className="sf-code-badge">SUPPLIER MASTER</span>
              </div>
              <p className="sf-page-sub">
                Manage material suppliers, subcontractors, GST/bank profiles, status workflows, and CSV exports.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button
              type="button"
              disabled={loadingList || loadingSummary}
              onClick={refreshWorkspace}
              className="sf-icon-btn"
              title="Refresh vendors"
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
              onClick={handleExportCsv}
              className="sf-icon-btn"
              title="Export vendors as CSV"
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
              <span>Add Vendor</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* 1. DASHBOARD SUMMARY KPIS -> GET /api/vendors/summary */}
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
                <span className="sf-kpi-label">Total Vendors</span>
                <Building2 size={16} color="#1D4ED8" />
              </div>
              <div className="sf-kpi-val">{summary.total}</div>
            </button>

            <button
              type="button"
              onClick={() => {
                setStatusFilter('ACTIVE');
                setPage(1);
              }}
              className={`sf-kpi-card ${statusFilter === 'ACTIVE' ? 'is-selected' : ''}`}
            >
              <div className="sf-kpi-top">
                <span className="sf-kpi-label">Active</span>
                <CheckCircle2 size={16} color="#059669" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#047857' }}>
                {summary.active}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setStatusFilter('INACTIVE');
                setPage(1);
              }}
              className={`sf-kpi-card ${statusFilter === 'INACTIVE' ? 'is-selected' : ''}`}
            >
              <div className="sf-kpi-top">
                <span className="sf-kpi-label">Inactive</span>
                <Ban size={16} color="#DC2626" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#B91C1C' }}>
                {summary.inactive}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setStatusFilter('ON_HOLD');
                setPage(1);
              }}
              className={`sf-kpi-card ${statusFilter === 'ON_HOLD' ? 'is-selected' : ''}`}
            >
              <div className="sf-kpi-top">
                <span className="sf-kpi-label">On Hold</span>
                <PauseCircle size={16} color="#D97706" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#B45309' }}>
                {summary.onHold}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setStatusFilter('ARCHIVED');
                setPage(1);
              }}
              className={`sf-kpi-card ${statusFilter === 'ARCHIVED' ? 'is-selected' : ''}`}
            >
              <div className="sf-kpi-top">
                <span className="sf-kpi-label">Archived</span>
                <Archive size={16} color="#475569" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#475569' }}>
                {summary.archived}
              </div>
            </button>
          </section>

          {/* 2. VENDOR LIST PANEL -> GET /api/vendors */}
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
                  placeholder="Search vendor name, code, phone, GST, email..."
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
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="ON_HOLD">On Hold</option>
                <option value="ARCHIVED">Archived</option>
              </select>

              <div className="sf-input-wrap">
                <Tag size={14} className="sf-input-icon" />
                <input
                  type="text"
                  list="sf-vendor-categories-filter"
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Category (e.g. Hardware)"
                  className="sf-control has-icon"
                />
                <datalist id="sf-vendor-categories-filter">
                  {VENDOR_CATEGORY_PRESETS.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </div>

              <div className="sf-input-wrap">
                <MapPin size={14} className="sf-input-icon" />
                <input
                  type="text"
                  value={cityFilter}
                  onChange={(e) => {
                    setCityFilter(e.target.value);
                    setPage(1);
                  }}
                  placeholder="City (e.g. Chennai)"
                  className="sf-control has-icon"
                />
              </div>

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

            {/* DATA TABLE */}
            <div className="sf-table-wrap">
              <table className="sf-table">
                <thead>
                  <tr>
                    <th>Vendor</th>
                    <th>Type & Category</th>
                    <th>Contact</th>
                    <th>Location & GST</th>
                    <th>Status</th>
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
                          <span>Loading vendors...</span>
                        </div>
                      </td>
                    </tr>
                  ) : vendors.length === 0 ? (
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
                          <Building2 size={28} color="#94A3B8" />
                          <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#0F172A' }}>
                            No vendors match your filters
                          </div>
                          <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                            {hasActiveFilters
                              ? 'Try clearing search or filter criteria.'
                              : 'Add your first supplier or subcontractor to get started.'}
                          </div>
                          {!hasActiveFilters && (
                            <button
                              type="button"
                              onClick={openCreateModal}
                              className="sf-primary-btn"
                              style={{ marginTop: '6px', height: '36px', fontSize: '12.5px' }}
                            >
                              <Plus size={15} />
                              <span>Add Vendor</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    vendors.map((v) => {
                      const badge = getStatusBadgeStyle(v.status, v.isArchived);
                      const isRowBusy = actionVendorId === v.id;

                      return (
                        <tr key={v.id}>
                          {/* Vendor Name & Code */}
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                              <button
                                type="button"
                                onClick={() => handleViewVendor(v)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  textAlign: 'left',
                                  fontSize: '13.5px',
                                  fontWeight: 800,
                                  color: '#0F172A',
                                  cursor: 'pointer',
                                }}
                              >
                                {v.vendorName}
                              </button>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                {v.vendorCode && (
                                  <span className="sf-code-badge">{v.vendorCode}</span>
                                )}
                                {v.contactPerson && (
                                  <span style={{ fontSize: '12px', color: '#64748B' }}>
                                    Attn: {v.contactPerson}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Type & Category */}
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  color: '#334155',
                                }}
                              >
                                {v.vendorType === 'INDIVIDUAL' ? (
                                  <User size={13} color="#6366F1" />
                                ) : (
                                  <Briefcase size={13} color="#1D4ED8" />
                                )}
                                <span>{v.vendorType}</span>
                              </span>
                              <span style={{ fontSize: '12px', color: '#64748B' }}>
                                {v.category || 'Uncategorized'}
                              </span>
                            </div>
                          </td>

                          {/* Contact */}
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  fontSize: '12.5px',
                                  fontWeight: 600,
                                  color: '#0F172A',
                                }}
                              >
                                <Phone size={12} color="#64748B" />
                                <span>{v.phone || '—'}</span>
                              </span>
                              {v.email && (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    fontSize: '12px',
                                    color: '#64748B',
                                  }}
                                >
                                  <Mail size={12} color="#94A3B8" />
                                  <span>{v.email}</span>
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Location & GST */}
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                              <span style={{ fontSize: '12.5px', fontWeight: 600, color: '#334155' }}>
                                {[v.city, v.state].filter(Boolean).join(', ') || '—'}
                              </span>
                              {v.gstNumber && (
                                <span
                                  style={{
                                    fontFamily: 'ui-monospace, monospace',
                                    fontSize: '11.5px',
                                    color: '#475569',
                                  }}
                                >
                                  GST: {v.gstNumber}
                                </span>
                              )}
                            </div>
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
                              {/* View Details -> GET /api/vendors/:id */}
                              <button
                                type="button"
                                onClick={() => handleViewVendor(v)}
                                className="sf-act-btn"
                                title="View vendor details"
                              >
                                <Eye size={14} />
                              </button>

                              {/* Edit -> PUT /api/vendors/:id */}
                              {!v.isArchived && (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => openEditModal(v)}
                                  className="sf-act-btn"
                                  title="Edit vendor"
                                >
                                  <Edit3 size={14} />
                                </button>
                              )}

                              {/* Status Transitions -> PATCH /api/vendors/:id/status */}
                              {!v.isArchived && v.status !== 'ACTIVE' && (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => handleStatusChange(v, 'ACTIVE')}
                                  className="sf-act-btn is-success"
                                  title="Set status to ACTIVE"
                                >
                                  <PlayCircle size={14} />
                                </button>
                              )}

                              {!v.isArchived && v.status !== 'ON_HOLD' && (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => handleStatusChange(v, 'ON_HOLD')}
                                  className="sf-act-btn is-warn"
                                  title="Put vendor ON HOLD"
                                >
                                  <PauseCircle size={14} />
                                </button>
                              )}

                              {!v.isArchived && v.status !== 'INACTIVE' && (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => handleStatusChange(v, 'INACTIVE')}
                                  className="sf-act-btn is-danger"
                                  title="Deactivate vendor (INACTIVE)"
                                >
                                  <Ban size={14} />
                                </button>
                              )}

                              {/* Archive / Restore -> PATCH /api/vendors/:id/archive or /restore */}
                              {v.isArchived ? (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => handleRestoreVendor(v)}
                                  className="sf-act-btn is-success"
                                  title="Restore archived vendor"
                                >
                                  {isRowBusy ? (
                                    <Loader2
                                      size={14}
                                      style={{ animation: 'spin 0.85s linear infinite' }}
                                    />
                                  ) : (
                                    <RotateCcw size={14} />
                                  )}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => handleArchiveVendor(v)}
                                  className="sf-act-btn is-warn"
                                  title="Archive vendor"
                                >
                                  {isRowBusy ? (
                                    <Loader2
                                      size={14}
                                      style={{ animation: 'spin 0.85s linear infinite' }}
                                    />
                                  ) : (
                                    <Archive size={14} />
                                  )}
                                </button>
                              )}

                              {/* Permanent Delete -> DELETE /api/vendors/:id */}
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() => setDeleteConfirmVendor(v)}
                                className="sf-act-btn is-danger"
                                title="Permanently delete vendor"
                              >
                                <Trash2 size={14} />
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
                Showing <strong>{vendors.length}</strong> of <strong>{totalRecords}</strong>{' '}
                vendors · Page <strong>{page}</strong> of <strong>{totalPages}</strong>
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
        <span>Add Vendor</span>
      </button>

      {/* =========================================================
          CREATE / EDIT VENDOR MODAL (POST /api/vendors & PUT /api/vendors/:id)
         ========================================================= */}
      {formModalOpen && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingForm) setFormModalOpen(false);
          }}
        >
          <form className="sf-modal-card" onSubmit={handleSubmitVendorForm}>
            <div className="sf-modal-head">
              <div>
                <h2 style={{ margin: 0, fontSize: '16.5px', fontWeight: 800, color: '#0F172A' }}>
                  {editingVendorId ? 'Edit Vendor Profile' : 'Add New Vendor'}
                </h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748B' }}>
                  {editingVendorId
                    ? 'Update supplier contact, tax registration, and payment details.'
                    : 'Register a new material supplier or subcontractor.'}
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
              {loadingEditVendor && (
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
                  <span>Syncing latest vendor record...</span>
                </div>
              )}

              {/* BASIC DETAILS */}
              <div>
                <h3 className="sf-form-section-title">Basic Information</h3>
                <div className="sf-form-grid">
                  <div className="sf-field">
                    <label>Vendor Name *</label>
                    <input
                      type="text"
                      required
                      value={formData.vendorName}
                      onChange={(e) => handleFieldChange('vendorName', e.target.value)}
                      placeholder="ABC Plywood & Laminates"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Vendor Type *</label>
                    <select
                      value={formData.vendorType}
                      onChange={(e) => handleFieldChange('vendorType', e.target.value)}
                      className="sf-control"
                    >
                      {VENDOR_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>Category</label>
                    <input
                      type="text"
                      list="sf-vendor-categories-modal"
                      value={formData.category}
                      onChange={(e) => handleFieldChange('category', e.target.value)}
                      placeholder="Hardware & Fittings"
                      className="sf-control"
                    />
                    <datalist id="sf-vendor-categories-modal">
                      {VENDOR_CATEGORY_PRESETS.map((cat) => (
                        <option key={cat} value={cat} />
                      ))}
                    </datalist>
                  </div>

                  <div className="sf-field">
                    <label>Status</label>
                    <select
                      value={formData.status}
                      onChange={(e) => handleFieldChange('status', e.target.value)}
                      className="sf-control"
                    >
                      {VENDOR_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* CONTACT DETAILS */}
              <div>
                <h3 className="sf-form-section-title">Contact Details</h3>
                <div className="sf-form-grid">
                  <div className="sf-field">
                    <label>Contact Person</label>
                    <input
                      type="text"
                      value={formData.contactPerson}
                      onChange={(e) => handleFieldChange('contactPerson', e.target.value)}
                      placeholder="Ramesh Kumar"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Primary Phone</label>
                    <input
                      type="text"
                      value={formData.phone}
                      onChange={(e) => handleFieldChange('phone', e.target.value)}
                      placeholder="9876543210"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Alternate Phone</label>
                    <input
                      type="text"
                      value={formData.alternatePhone}
                      onChange={(e) => handleFieldChange('alternatePhone', e.target.value)}
                      placeholder="9876500000"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Email Address</label>
                    <input
                      type="email"
                      value={formData.email}
                      onChange={(e) => handleFieldChange('email', e.target.value)}
                      placeholder="sales@abcplywood.com"
                      className="sf-control"
                    />
                  </div>
                </div>
              </div>

              {/* ADDRESS */}
              <div>
                <h3 className="sf-form-section-title">Address</h3>
                <div className="sf-form-grid">
                  <div className="sf-field">
                    <label>Billing Address</label>
                    <input
                      type="text"
                      value={formData.billingAddress}
                      onChange={(e) => handleFieldChange('billingAddress', e.target.value)}
                      placeholder="Plot 14, Industrial Estate"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Shipping Address</label>
                    <input
                      type="text"
                      value={formData.shippingAddress}
                      onChange={(e) => handleFieldChange('shippingAddress', e.target.value)}
                      placeholder="Guindy"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>City</label>
                    <input
                      type="text"
                      value={formData.city}
                      onChange={(e) => handleFieldChange('city', e.target.value)}
                      placeholder="Chennai"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>State</label>
                    <input
                      type="text"
                      value={formData.state}
                      onChange={(e) => handleFieldChange('state', e.target.value)}
                      placeholder="Tamil Nadu"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Pincode</label>
                    <input
                      type="text"
                      value={formData.postalCode}
                      onChange={(e) => handleFieldChange('postalCode', e.target.value)}
                      placeholder="600032"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Country</label>
                    <input
                      type="text"
                      value={formData.country}
                      onChange={(e) => handleFieldChange('country', e.target.value)}
                      placeholder="India"
                      className="sf-control"
                    />
                  </div>
                </div>
              </div>

              {/* TAX & BANKING */}
              <div>
                <h3 className="sf-form-section-title">Tax, Credit & Bank Details</h3>
                <div className="sf-form-grid-3">
                  <div className="sf-field">
                    <label>GSTIN</label>
                    <input
                      type="text"
                      maxLength={15}
                      value={formData.gstNumber}
                      onChange={(e) => handleFieldChange('gstNumber', e.target.value.toUpperCase())}
                      placeholder="33ABCDE1234F1Z5"
                      className="sf-control"
                      style={{ fontFamily: 'ui-monospace, monospace' }}
                    />
                  </div>

                  <div className="sf-field">
                    <label>PAN Number</label>
                    <input
                      type="text"
                      maxLength={10}
                      value={formData.panNumber}
                      onChange={(e) => handleFieldChange('panNumber', e.target.value.toUpperCase())}
                      placeholder="ABCDE1234F"
                      className="sf-control"
                      style={{ fontFamily: 'ui-monospace, monospace' }}
                    />
                  </div>

                  <div className="sf-field">
                    <label>Payment Terms</label>
                    <input
                      type="text"
                      value={formData.paymentTerms}
                      onChange={(e) => handleFieldChange('paymentTerms', e.target.value)}
                      placeholder="Net 15 / Immediate"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Bank Name</label>
                    <input
                      type="text"
                      value={formData.bankName}
                      onChange={(e) => handleFieldChange('bankName', e.target.value)}
                      placeholder="HDFC Bank"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Account Number</label>
                    <input
                      type="text"
                      value={formData.bankAccountNumber}
                      onChange={(e) => handleFieldChange('bankAccountNumber', e.target.value)}
                      placeholder="50200012345678"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>IFSC Code</label>
                    <input
                      type="text"
                      maxLength={11}
                      value={formData.bankIfsc}
                      onChange={(e) => handleFieldChange('bankIfsc', e.target.value.toUpperCase())}
                      placeholder="HDFC0001234"
                      className="sf-control"
                      style={{ fontFamily: 'ui-monospace, monospace' }}
                    />
                  </div>

                  <div className="sf-field">
                    <label>Bank Account Name</label>
                    <input
                      type="text"
                      value={formData.bankAccountName}
                      onChange={(e) => handleFieldChange('bankAccountName', e.target.value)}
                      placeholder="ABC Plywood & Laminates"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Bank Branch</label>
                    <input
                      type="text"
                      value={formData.bankBranch}
                      onChange={(e) => handleFieldChange('bankBranch', e.target.value)}
                      placeholder="Guindy Branch"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Credit Limit (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={formData.creditLimit}
                      onChange={(e) => handleFieldChange('creditLimit', e.target.value)}
                      placeholder="250000"
                      className="sf-control"
                    />
                  </div>
                </div>
              </div>

              {/* NOTES */}
              <div className="sf-field">
                <label>Internal Notes</label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => handleFieldChange('notes', e.target.value)}
                  placeholder="Preferred delivery window, discount agreements, material specialties..."
                  className="sf-textarea"
                />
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
                    : editingVendorId
                    ? 'Save Vendor Changes'
                    : 'Create Vendor'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =========================================================
          VIEW COMPLETE VENDOR DETAILS MODAL (GET /api/vendors/:id)
         ========================================================= */}
      {viewingVendor && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingVendor(null);
          }}
        >
          <div className="sf-modal-card" style={{ maxWidth: '720px' }}>
            <div className="sf-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: '16.5px', fontWeight: 800, color: '#0F172A' }}>
                  {viewingVendor.vendorName}
                </h2>
                {viewingVendor.vendorCode && (
                  <span className="sf-code-badge">{viewingVendor.vendorCode}</span>
                )}
                {(() => {
                  const st = getStatusBadgeStyle(viewingVendor.status, viewingVendor.isArchived);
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
                onClick={() => setViewingVendor(null)}
                className="sf-act-btn"
                aria-label="Close details"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              {loadingViewVendor && (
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
                  <span>Loading full vendor record...</span>
                </div>
              )}

              <div className="sf-detail-grid">
                <div className="sf-detail-box">
                  <div className="sf-detail-k">Vendor Type & Category</div>
                  <div className="sf-detail-v">
                    {viewingVendor.vendorType} · {viewingVendor.category || 'Uncategorized'}
                  </div>
                </div>

                <div className="sf-detail-box">
                  <div className="sf-detail-k">Contact Person</div>
                  <div className="sf-detail-v">{viewingVendor.contactPerson || '—'}</div>
                </div>

                <div className="sf-detail-box">
                  <div className="sf-detail-k">Phone Numbers</div>
                  <div className="sf-detail-v">
                    {[viewingVendor.phone, viewingVendor.alternatePhone].filter(Boolean).join(' / ') ||
                      '—'}
                  </div>
                </div>

                <div className="sf-detail-box">
                  <div className="sf-detail-k">Email</div>
                  <div className="sf-detail-v">{viewingVendor.email || '—'}</div>
                </div>

                <div className="sf-detail-box" style={{ gridColumn: '1 / -1' }}>
                  <div className="sf-detail-k">Billing & Shipping Address</div>
                  <div className="sf-detail-v">
                    {[
                      viewingVendor.billingAddress,
                      viewingVendor.shippingAddress,
                      viewingVendor.city,
                      viewingVendor.state,
                      viewingVendor.postalCode,
                      viewingVendor.country,
                    ]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </div>
                </div>

                <div className="sf-detail-box">
                  <div className="sf-detail-k">GSTIN / PAN</div>
                  <div className="sf-detail-v" style={{ fontFamily: 'ui-monospace, monospace' }}>
                    GST: {viewingVendor.gstNumber || '—'} · PAN: {viewingVendor.panNumber || '—'}
                  </div>
                </div>

                <div className="sf-detail-box">
                  <div className="sf-detail-k">Payment Terms & Credit Limit</div>
                  <div className="sf-detail-v">
                    {viewingVendor.paymentTerms || '—'} · Limit:{' '}
                    {formatCurrency(viewingVendor.creditLimit)}
                  </div>
                </div>

                <div className="sf-detail-box" style={{ gridColumn: '1 / -1' }}>
                  <div className="sf-detail-k">
                    <CreditCard
                      size={12}
                      style={{ verticalAlign: 'middle', marginRight: '4px' }}
                    />
                    Bank & UPI Settlement Details
                  </div>
                  <div className="sf-detail-v">
                    {viewingVendor.bankName || viewingVendor.bankAccountName || viewingVendor.bankAccountNumber || viewingVendor.bankIfsc || viewingVendor.bankBranch
                      ? [
                          viewingVendor.bankName,
                          viewingVendor.bankAccountName && `Account Name: ${viewingVendor.bankAccountName}`,
                          viewingVendor.bankAccountNumber && `A/C: ${viewingVendor.bankAccountNumber}`,
                          viewingVendor.bankIfsc && `IFSC: ${viewingVendor.bankIfsc}`,
                          viewingVendor.bankBranch && `Branch: ${viewingVendor.bankBranch}`,
                        ].filter(Boolean).join(' · ')
                      : 'No bank details configured'}
                  </div>
                </div>

                {viewingVendor.notes && (
                  <div className="sf-detail-box" style={{ gridColumn: '1 / -1' }}>
                    <div className="sf-detail-k">
                      <FileText
                        size={12}
                        style={{ verticalAlign: 'middle', marginRight: '4px' }}
                      />
                      Notes
                    </div>
                    <div className="sf-detail-v" style={{ fontWeight: 500 }}>
                      {viewingVendor.notes}
                    </div>
                  </div>
                )}

                <div className="sf-detail-box">
                  <div className="sf-detail-k">Created At</div>
                  <div className="sf-detail-v">{formatDateTime(viewingVendor.createdAt)}</div>
                </div>

                <div className="sf-detail-box">
                  <div className="sf-detail-k">Last Updated</div>
                  <div className="sf-detail-v">{formatDateTime(viewingVendor.updatedAt)}</div>
                </div>
              </div>
            </div>

            <div className="sf-modal-foot" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {viewingVendor.isArchived ? (
                  <button
                    type="button"
                    disabled={actionVendorId === viewingVendor.id}
                    onClick={() => handleRestoreVendor(viewingVendor)}
                    className="sf-icon-btn"
                  >
                    <RotateCcw size={14} />
                    <span>Restore Vendor</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingVendor;
                        setViewingVendor(null);
                        openEditModal(target);
                      }}
                      className="sf-icon-btn"
                    >
                      <Edit3 size={14} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionVendorId === viewingVendor.id}
                      onClick={() => handleArchiveVendor(viewingVendor)}
                      className="sf-icon-btn"
                    >
                      <Archive size={14} />
                      <span>Archive</span>
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setViewingVendor(null)}
                className="sf-primary-btn"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          PERMANENT DELETE CONFIRMATION MODAL (DELETE /api/vendors/:id)
         ========================================================= */}
      {deleteConfirmVendor && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingVendor) setDeleteConfirmVendor(null);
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
                  Permanently Delete Vendor
                </h2>
              </div>
              <button
                type="button"
                disabled={deletingVendor}
                onClick={() => setDeleteConfirmVendor(null)}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <p style={{ margin: 0, fontSize: '13.5px', color: '#334155', lineHeight: 1.5 }}>
                Are you sure you want to permanently delete{' '}
                <strong>{deleteConfirmVendor.vendorName}</strong>? This action cannot be undone.
                If you only want to hide the vendor temporarily, use <strong>Archive</strong>{' '}
                instead.
              </p>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={deletingVendor}
                onClick={() => setDeleteConfirmVendor(null)}
                className="sf-icon-btn"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingVendor}
                onClick={handleConfirmDeleteVendor}
                className="sf-danger-btn"
              >
                {deletingVendor ? (
                  <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                ) : (
                  <Trash2 size={14} />
                )}
                <span>{deletingVendor ? 'Deleting...' : 'Delete Permanently'}</span>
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

export default VendorManagementPage;