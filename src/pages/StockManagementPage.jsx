// src/pages/StockManagementPage.jsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  RefreshCw,
  Plus,
  Search,
  Package,
  Boxes,
  AlertTriangle,
  IndianRupee,
  ArrowDownLeft,
  ArrowUpRight,
  RotateCcw,
  SlidersHorizontal,
  Bookmark,
  BookmarkX,
  History,
  Edit3,
  Power,
  Trash2,
  Eye,
  CheckCircle2,
  XCircle,
  Loader2,
  X,
  ChevronLeft,
  ChevronRight,
  Layers,
  Clock,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const MATERIAL_CATEGORIES = [
  'Upholstery',
  'Fabrics and upholstery materials',
  'Foam and cushioning',
  'Timber and plywood',
  'Laminates and veneers',
  'Glass and mirrors',
  'Metal fittings and hardware',
  'Adhesives and chemicals',
  'Screws, nails and fasteners',
  'Packaging materials',
  'Other consumables',
];

const UNIT_OPTIONS = [
  'METER',
  'PCS',
  'SHEET',
  'SQFT',
  'KG',
  'LITER',
  'BOX',
  'ROLL',
  'SET',
  'PACK',
];

const STATUS_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'ACTIVE', label: 'Active Items' },
  { value: 'INACTIVE', label: 'Inactive Items' },
];

const MOVEMENT_TYPE_META = {
  STOCK_IN: { label: 'Stock In', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
  STOCK_OUT: { label: 'Stock Out', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
  RETURN: { label: 'Return', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  ADJUSTMENT: { label: 'Adjustment', bg: '#FFFBEB', color: '#B45309', border: '#FDE68A' },
  RESERVATION: { label: 'Reservation', bg: '#EEF2FF', color: '#3730A3', border: '#C7D2FE' },
  RELEASE: { label: 'Release', bg: '#F1F5F9', color: '#334155', border: '#CBD5E1' },
};

const STOCK_OP_META = {
  'stock-in': {
    title: 'Receive Materials (Stock In)',
    btnLabel: 'Confirm Stock In',
    permission: 'stock_in',
    color: '#059669',
    icon: ArrowDownLeft,
    qtyLabel: 'Quantity Received *',
    showUnitCost: true,
  },
  'stock-out': {
    title: 'Issue Materials (Stock Out)',
    btnLabel: 'Confirm Stock Out',
    permission: 'stock_out',
    color: '#DC2626',
    icon: ArrowUpRight,
    qtyLabel: 'Quantity Issued *',
    showUnitCost: false,
  },
  return: {
    title: 'Material Return',
    btnLabel: 'Record Return',
    permission: 'stock_in',
    color: '#2563EB',
    icon: RotateCcw,
    qtyLabel: 'Quantity Returned *',
    showUnitCost: false,
  },
  adjust: {
    title: 'Adjust Physical Stock',
    btnLabel: 'Apply Adjustment',
    permission: 'adjust',
    color: '#D97706',
    icon: SlidersHorizontal,
    qtyLabel: 'Actual Physical Quantity *',
    showUnitCost: false,
  },
  reserve: {
    title: 'Reserve Stock',
    btnLabel: 'Reserve Stock',
    permission: 'reserve',
    color: '#4338CA',
    icon: Bookmark,
    qtyLabel: 'Quantity to Reserve *',
    showUnitCost: false,
  },
  release: {
    title: 'Release Reserved Stock',
    btnLabel: 'Release Stock',
    permission: 'release',
    color: '#475569',
    icon: BookmarkX,
    qtyLabel: 'Quantity to Release *',
    showUnitCost: false,
  },
};

function formatDateTime(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCurrency(val) {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return '₹0.00';
  return num.toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  });
}

function formatQty(val, unit = '') {
  const num = Number(val ?? 0);
  const formatted = Number.isFinite(num)
    ? num.toLocaleString('en-IN', { maximumFractionDigits: 3 })
    : '0';
  return unit ? `${formatted} ${unit}` : formatted;
}

function normalizeItemRecord(raw = {}) {
  const quantity = Number(raw.quantity ?? 0);
  const reservedQuantity = Number(raw.reserved_quantity ?? raw.reservedQuantity ?? 0);
  const availableQuantity = Number(
    raw.available_quantity ?? raw.availableQuantity ?? Math.max(0, quantity - reservedQuantity)
  );
  const reorderLevel = Number(raw.reorder_level ?? raw.reorderLevel ?? 0);
  const unitCost = Number(raw.unit_cost ?? raw.unitCost ?? 0);
  const stockValue = Number(raw.stock_value ?? raw.stockValue ?? quantity * unitCost);

  return {
    id: raw.id,
    sku: raw.sku ?? '',
    itemName: raw.item_name ?? raw.itemName ?? 'Unnamed Material',
    category: raw.category ?? 'Other consumables',
    description: raw.description ?? '',
    unit: raw.unit ?? 'METER',
    quantity,
    reservedQuantity,
    availableQuantity,
    reorderLevel,
    unitCost,
    stockValue,
    location: raw.location ?? '',
    isActive:
      raw.is_active !== undefined
        ? Boolean(raw.is_active)
        : raw.isActive !== undefined
        ? Boolean(raw.isActive)
        : true,
  };
}

function normalizeMovementRecord(raw = {}) {
  const type = String(raw.movement_type ?? raw.type ?? 'ADJUSTMENT')
    .trim()
    .toUpperCase();
  return {
    id: raw.id ?? `${type}-${raw.created_at ?? Math.random()}`,
    itemId: raw.item_id ?? raw.itemId,
    itemName: raw.item_name ?? raw.itemName ?? '',
    sku: raw.sku ?? '',
    unit: raw.unit ?? '',
    type,
    quantity: Number(raw.quantity ?? 0),
    quantityBefore: raw.quantity_before ?? null,
    quantityAfter: raw.quantity_after ?? null,
    reservedBefore: raw.reserved_before ?? null,
    reservedAfter: raw.reserved_after ?? null,
    unitCost: raw.unit_cost ?? null,
    referenceNumber: raw.reference_number ?? raw.referenceNumber ?? '',
    description: raw.description ?? '',
    createdByName: raw.created_by_name ?? '',
    createdAt: raw.created_at ?? raw.createdAt ?? '',
  };
}

function checkStockPermission(user, permKey) {
  if (!user) return false;
  const roleName = String(user.role ?? user.roleName ?? user.role_name ?? '').toUpperCase();
  if (roleName === 'ADMIN' || roleName === 'SUPER_ADMIN' || roleName === 'ADMINISTRATOR') {
    return true;
  }
  const perms = user.permissions;
  if (!perms) return true;
  if (Array.isArray(perms)) {
    return perms.some((p) => {
      const page = String(p.page_key ?? p.pageKey ?? '').toLowerCase();
      const act = String(p.permission_key ?? p.permissionKey ?? '').toLowerCase();
      return page === 'stock' && act === permKey;
    });
  }
  if (typeof perms === 'object') {
    const stockActions = perms.stock;
    if (Array.isArray(stockActions)) {
      return stockActions.map((a) => String(a).toLowerCase()).includes(permKey);
    }
  }
  return false;
}

export function StockManagementPage({
  authBasePath = '/auth',
  stockBasePath = '/stock',
}) {
  const navigate = useNavigate();

  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const cached = sessionStorage.getItem(USER_STORAGE_KEY);
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });
  const [verifying, setVerifying] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [activeTab, setActiveTab] = useState('INVENTORY');

  const [summary, setSummary] = useState({
    activeItems: 0,
    inactiveItems: 0,
    lowStockItems: 0,
    outOfStockItems: 0,
    totalQuantity: 0,
    totalReserved: 0,
    stockValue: 0,
  });

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({
    page: 0,
    size: 20,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const [loadingItems, setLoadingItems] = useState(false);
  const [page, setPage] = useState(0);
  const pageSize = 20;

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  const [lowStockItems, setLowStockItems] = useState([]);
  const [loadingLowStock, setLoadingLowStock] = useState(false);

  const [movements, setMovements] = useState([]);
  const [movPagination, setMovPagination] = useState({
    page: 0,
    size: 20,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const [movPage, setMovPage] = useState(0);
  const [loadingMovements, setLoadingMovements] = useState(false);
  const [movementTypeFilter, setMovementTypeFilter] = useState('ALL');

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [itemModalMode, setItemModalMode] = useState('CREATE');
  const [activeItemId, setActiveItemId] = useState(null);
  const [loadingSingleItem, setLoadingSingleItem] = useState(false);
  const [submittingItem, setSubmittingItem] = useState(false);
  const [itemForm, setItemForm] = useState({
    itemName: '',
    sku: '',
    description: '',
    category: 'Upholstery',
    unit: 'METER',
    quantity: '0',
    reorderLevel: '0',
    unitCost: '0',
    location: '',
  });

  const [stockOpModal, setStockOpModal] = useState(null);
  const [stockOpForm, setStockOpForm] = useState({
    quantity: '',
    unitCost: '',
    referenceNumber: '',
    description: '',
  });
  const [submittingOp, setSubmittingOp] = useState(false);

  const [historyItem, setHistoryItem] = useState(null);
  const [itemMovements, setItemMovements] = useState([]);
  const [loadingItemHistory, setLoadingItemHistory] = useState(false);

  const [statusConfirmItem, setStatusConfirmItem] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [deleteConfirmItem, setDeleteConfirmItem] = useState(null);
  const [deletingItem, setDeletingItem] = useState(false);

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

  const can = useMemo(
    () => ({
      view: checkStockPermission(currentUser, 'view'),
      create: checkStockPermission(currentUser, 'create'),
      edit: checkStockPermission(currentUser, 'edit'),
      delete: checkStockPermission(currentUser, 'delete'),
      stock_in: checkStockPermission(currentUser, 'stock_in'),
      stock_out: checkStockPermission(currentUser, 'stock_out'),
      adjust: checkStockPermission(currentUser, 'adjust'),
      reserve: checkStockPermission(currentUser, 'reserve'),
      release: checkStockPermission(currentUser, 'release'),
    }),
    [currentUser]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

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
          if (isMounted) setCurrentUser(res.data.user);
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
        if (err?.response?.status === 401) handleUnauthorized();
      }
    };
    const eventsList = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    eventsList.forEach((evt) => window.addEventListener(evt, sendHeartbeat, { passive: true }));
    return () => {
      eventsList.forEach((evt) => window.removeEventListener(evt, sendHeartbeat));
    };
  }, [authBasePath, handleUnauthorized]);

  const fetchSummary = useCallback(async () => {
    try {
      const res = await api.get(`${stockBasePath}/summary`, {
        headers: getAuthHeaders(),
      });
      const d = res.data?.data ?? {};
      setSummary({
        activeItems: Number(d.activeItems ?? 0),
        inactiveItems: Number(d.inactiveItems ?? 0),
        lowStockItems: Number(d.lowStockItems ?? 0),
        outOfStockItems: Number(d.outOfStockItems ?? 0),
        totalQuantity: Number(d.totalQuantity ?? 0),
        totalReserved: Number(d.totalReserved ?? 0),
        stockValue: Number(d.stockValue ?? 0),
      });
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
    }
  }, [stockBasePath, getAuthHeaders, handleUnauthorized]);

  const fetchItems = useCallback(async () => {
    setLoadingItems(true);
    try {
      const params = {
        page,
        size: pageSize,
        status: statusFilter,
      };
      if (debouncedSearch) params.search = debouncedSearch;
      if (categoryFilter !== 'ALL') params.category = categoryFilter;
      if (onlyLowStock) params.lowStock = true;

      const res = await api.get(`${stockBasePath}/items`, {
        headers: getAuthHeaders(),
        params,
      });

      const list = Array.isArray(res.data?.data)
        ? res.data.data.map(normalizeItemRecord)
        : [];
      setItems(list);
      const pg = res.data?.pagination;
      setPagination({
        page: Number(pg?.page ?? page),
        size: Number(pg?.size ?? pageSize),
        total: Number(pg?.total ?? list.length),
        totalPages: Math.max(1, Number(pg?.totalPages ?? 1)),
        hasNextPage: Boolean(pg?.hasNextPage),
        hasPreviousPage: Boolean(pg?.hasPreviousPage),
      });
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
      else showToast('error', err?.response?.data?.message || 'Failed to load materials');
    } finally {
      setLoadingItems(false);
    }
  }, [
    stockBasePath,
    page,
    debouncedSearch,
    categoryFilter,
    statusFilter,
    onlyLowStock,
    getAuthHeaders,
    handleUnauthorized,
    showToast,
  ]);

  const fetchLowStock = useCallback(async () => {
    setLoadingLowStock(true);
    try {
      const res = await api.get(`${stockBasePath}/low-stock`, {
        headers: getAuthHeaders(),
      });
      const list = Array.isArray(res.data?.data)
        ? res.data.data.map(normalizeItemRecord)
        : [];
      setLowStockItems(list);
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
      else showToast('error', err?.response?.data?.message || 'Failed to load low-stock materials');
    } finally {
      setLoadingLowStock(false);
    }
  }, [stockBasePath, getAuthHeaders, handleUnauthorized, showToast]);

  const fetchMovements = useCallback(async () => {
    setLoadingMovements(true);
    try {
      const params = { page: movPage, size: pageSize };
      if (movementTypeFilter !== 'ALL') params.type = movementTypeFilter;
      const res = await api.get(`${stockBasePath}/movements`, {
        headers: getAuthHeaders(),
        params,
      });
      const list = Array.isArray(res.data?.data)
        ? res.data.data.map(normalizeMovementRecord)
        : [];
      setMovements(list);
      const pg = res.data?.pagination;
      setMovPagination({
        page: Number(pg?.page ?? movPage),
        size: Number(pg?.size ?? pageSize),
        total: Number(pg?.total ?? list.length),
        totalPages: Math.max(1, Number(pg?.totalPages ?? 1)),
        hasNextPage: Boolean(pg?.hasNextPage),
        hasPreviousPage: Boolean(pg?.hasPreviousPage),
      });
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
      else showToast('error', err?.response?.data?.message || 'Failed to load stock movements');
    } finally {
      setLoadingMovements(false);
    }
  }, [stockBasePath, movPage, movementTypeFilter, getAuthHeaders, handleUnauthorized, showToast]);

  const refreshAll = useCallback(() => {
    fetchSummary();
    if (activeTab === 'INVENTORY') fetchItems();
    if (activeTab === 'LOW_STOCK') fetchLowStock();
    if (activeTab === 'MOVEMENTS') fetchMovements();
  }, [activeTab, fetchSummary, fetchItems, fetchLowStock, fetchMovements]);

  useEffect(() => {
    if (!verifying) fetchSummary();
  }, [verifying, fetchSummary]);

  useEffect(() => {
    if (verifying) return;
    if (activeTab === 'INVENTORY') fetchItems();
    else if (activeTab === 'LOW_STOCK') fetchLowStock();
    else if (activeTab === 'MOVEMENTS') fetchMovements();
  }, [verifying, activeTab, fetchItems, fetchLowStock, fetchMovements]);

  const openCreateItemModal = () => {
    setItemModalMode('CREATE');
    setActiveItemId(null);
    setItemForm({
      itemName: '',
      sku: '',
      description: '',
      category: 'Upholstery',
      unit: 'METER',
      quantity: '0',
      reorderLevel: '0',
      unitCost: '0',
      location: '',
    });
    setItemModalOpen(true);
  };

  const openItemModal = async (row, mode = 'VIEW') => {
    if (!row?.id) return;
    const initial = normalizeItemRecord(row);
    setItemModalMode(mode);
    setActiveItemId(initial.id);
    setItemForm({
      itemName: initial.itemName,
      sku: initial.sku,
      description: initial.description,
      category: initial.category,
      unit: initial.unit,
      quantity: String(initial.quantity),
      reorderLevel: String(initial.reorderLevel),
      unitCost: String(initial.unitCost),
      location: initial.location,
    });
    setItemModalOpen(true);
    setLoadingSingleItem(true);
    try {
      const res = await api.get(`${stockBasePath}/items/${initial.id}`, {
        headers: getAuthHeaders(),
      });
      const fresh = normalizeItemRecord(res.data?.data ?? res.data);
      setItemForm({
        itemName: fresh.itemName,
        sku: fresh.sku,
        description: fresh.description,
        category: fresh.category,
        unit: fresh.unit,
        quantity: String(fresh.quantity),
        reorderLevel: String(fresh.reorderLevel),
        unitCost: String(fresh.unitCost),
        location: fresh.location,
      });
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
      else showToast('error', err?.response?.data?.message || 'Failed to load material details');
    } finally {
      setLoadingSingleItem(false);
    }
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    if (submittingItem || itemModalMode === 'VIEW') return;

    if (!itemForm.itemName.trim()) {
      showToast('error', 'itemName is required.');
      return;
    }

    setSubmittingItem(true);
    try {
      const payload = {
        itemName: itemForm.itemName.trim(),
        sku: itemForm.sku.trim(),
        description: itemForm.description.trim(),
        category: itemForm.category,
        unit: itemForm.unit,
        reorderLevel: Number(itemForm.reorderLevel) || 0,
        unitCost: Number(itemForm.unitCost) || 0,
        location: itemForm.location.trim(),
      };

      if (itemModalMode === 'CREATE') {
        payload.quantity = Number(itemForm.quantity) || 0;
        const res = await api.post(`${stockBasePath}/items`, payload, {
          headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        });
        showToast('success', res.data?.message || 'Inventory item created successfully.');
      } else {
        const res = await api.put(`${stockBasePath}/items/${activeItemId}`, payload, {
          headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        });
        showToast('success', res.data?.message || 'Inventory item updated.');
      }

      setItemModalOpen(false);
      setActiveItemId(null);
      refreshAll();
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
      else showToast('error', err?.response?.data?.message || 'Failed to save material');
    } finally {
      setSubmittingItem(false);
    }
  };

  const openStockOperation = (type, item) => {
    const normalized = normalizeItemRecord(item);
    setStockOpModal({ type, item: normalized });
    setStockOpForm({
      quantity: type === 'adjust' ? String(normalized.quantity) : '',
      unitCost: normalized.unitCost ? String(normalized.unitCost) : '',
      referenceNumber: '',
      description: '',
    });
  };

  const handleSubmitStockOp = async (e) => {
    e.preventDefault();
    if (!stockOpModal || submittingOp) return;

    const { type, item } = stockOpModal;
    const qtyNum = Number(stockOpForm.quantity);
    if (!Number.isFinite(qtyNum) || (type === 'adjust' ? qtyNum < 0 : qtyNum <= 0)) {
      showToast('error', 'Enter a valid quantity.');
      return;
    }

    setSubmittingOp(true);
    try {
      const payload =
        type === 'adjust'
          ? {
              actualQuantity: qtyNum,
              referenceNumber: stockOpForm.referenceNumber.trim(),
              description: stockOpForm.description.trim(),
            }
          : {
              quantity: qtyNum,
              referenceNumber: stockOpForm.referenceNumber.trim(),
              description: stockOpForm.description.trim(),
            };

      if (type === 'stock-in' && stockOpForm.unitCost !== '') {
        payload.unitCost = Number(stockOpForm.unitCost);
      }

      const res = await api.post(`${stockBasePath}/items/${item.id}/${type}`, payload, {
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      });

      showToast(
        'success',
        res.data?.message || `${STOCK_OP_META[type].title} completed successfully.`
      );
      setStockOpModal(null);
      refreshAll();
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
      else showToast('error', err?.response?.data?.message || 'Stock operation failed');
    } finally {
      setSubmittingOp(false);
    }
  };

  const openItemHistory = async (item) => {
    const normalized = normalizeItemRecord(item);
    setHistoryItem(normalized);
    setItemMovements([]);
    setLoadingItemHistory(true);
    try {
      const res = await api.get(`${stockBasePath}/items/${normalized.id}/movements`, {
        headers: getAuthHeaders(),
      });
      const list = Array.isArray(res.data?.data?.movements)
        ? res.data.data.movements.map(normalizeMovementRecord)
        : [];
      setItemMovements(list);
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
      else showToast('error', err?.response?.data?.message || 'Failed to load material history');
    } finally {
      setLoadingItemHistory(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!statusConfirmItem?.id || updatingStatus) return;
    const nextIsActive = !statusConfirmItem.isActive;
    setUpdatingStatus(true);
    try {
      const res = await api.patch(
        `${stockBasePath}/items/${statusConfirmItem.id}/status`,
        { isActive: nextIsActive },
        { headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' } }
      );
      showToast('success', res.data?.message || 'Inventory item status updated.');
      setStatusConfirmItem(null);
      refreshAll();
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
      else showToast('error', err?.response?.data?.message || 'Failed to update status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleConfirmDeleteItem = async () => {
    if (!deleteConfirmItem?.id || deletingItem) return;
    setDeletingItem(true);
    try {
      const res = await api.delete(`${stockBasePath}/items/${deleteConfirmItem.id}`, {
        headers: getAuthHeaders(),
      });
      showToast(
        'success',
        res.data?.message || 'Inventory item deactivated. Its stock history has been retained.'
      );
      setDeleteConfirmItem(null);
      refreshAll();
    } catch (err) {
      if (err?.response?.status === 401) handleUnauthorized();
      else showToast('error', err?.response?.data?.message || 'Failed to delete material');
    } finally {
      setDeletingItem(false);
    }
  };

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setCategoryFilter('ALL');
    setStatusFilter('ALL');
    setOnlyLowStock(false);
    setPage(0);
  };

  const hasActiveFilters = Boolean(
    debouncedSearch || categoryFilter !== 'ALL' || statusFilter !== 'ALL' || onlyLowStock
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
          Loading Stock & Materials Inventory...
        </span>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <div className="sf-dash-shell">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');

        *, *::before, *::after { box-sizing: border-box; }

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

        @keyframes spin { to { transform: rotate(360deg); } }

        .sf-dash-shell {
          position: fixed;
          inset: 0;
          display: flex;
          width: 100vw;
          height: 100dvh;
          background-color: #F4F7FB;
          background-image:
            radial-gradient(at 92% 6%, rgba(59, 130, 246, 0.08) 0px, transparent 42%),
            radial-gradient(at 18% 94%, rgba(14, 165, 233, 0.07) 0px, transparent 45%);
          font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
          color: #0F172A;
          overflow: hidden;
        }

        .sf-dash-shell * { font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif; }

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
          padding: 12px clamp(16px, 3vw, 32px);
          background: rgba(255, 255, 255, 0.92);
          backdrop-filter: blur(16px);
          border-bottom: 1px solid #E2E8F0;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-shrink: 0;
        }

        .sf-topbar-left { display: flex; align-items: center; gap: 12px; flex: 1; min-width: 0; }
        .sf-title-block { flex: 1; min-width: 0; }
        .sf-mobile-menu-btn {
          display: none;
          width: 40px; height: 40px;
          border-radius: 11px;
          border: 1px solid #E2E8F0;
          background: #FFFFFF;
          color: #0F172A;
          align-items: center; justify-content: center;
          cursor: pointer; flex-shrink: 0;
        }
        .sf-page-title { font-size: clamp(1.05rem, 1.8vw, 1.38rem); font-weight: 800; color: #0F172A; letter-spacing: -0.025em; margin: 0; line-height: 1.2; }
        .sf-page-sub { font-size: 12.5px; color: #64748B; margin: 2px 0 0 0; line-height: 1.35; }
        .sf-topbar-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }

        .sf-code-badge {
          display: inline-block;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 11px; font-weight: 800;
          color: #1D4ED8; background: #EFF6FF;
          border: 1px solid #BFDBFE;
          padding: 2px 8px; border-radius: 6px;
        }

        .sf-icon-btn {
          height: 40px; padding: 0 13px; border-radius: 11px;
          border: 1px solid #E2E8F0; background: #FFFFFF; color: #334155;
          font-size: 13px; font-weight: 600;
          display: inline-flex; align-items: center; gap: 7px;
          cursor: pointer; transition: all 0.18s ease; white-space: nowrap;
        }
        .sf-icon-btn:hover:not(:disabled) { background: #F8FAFC; border-color: #CBD5E1; color: #1D4ED8; }
        .sf-icon-btn:disabled { opacity: 0.55; cursor: not-allowed; }

        .sf-primary-btn {
          height: 40px; padding: 0 16px; border-radius: 11px; border: none;
          background: linear-gradient(135deg, #2563EB 0%, #1E3A8A 100%);
          color: #FFFFFF; font-size: 13.5px; font-weight: 700;
          display: inline-flex; align-items: center; gap: 7px;
          cursor: pointer; box-shadow: 0 6px 16px -4px rgba(29, 78, 216, 0.42);
          transition: transform 0.18s ease, box-shadow 0.18s ease; white-space: nowrap;
        }
        .sf-primary-btn:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 10px 22px -4px rgba(29, 78, 216, 0.5); }
        .sf-primary-btn:disabled { opacity: 0.55; cursor: not-allowed; }

        .sf-danger-btn {
          height: 38px; padding: 0 15px; border-radius: 10px; border: none;
          background: #DC2626; color: #FFFFFF; font-size: 13px; font-weight: 700;
          display: inline-flex; align-items: center; gap: 6px;
          cursor: pointer; transition: background-color 0.15s ease; white-space: nowrap;
        }
        .sf-danger-btn:hover:not(:disabled) { background: #B91C1C; }
        .sf-danger-btn:disabled { opacity: 0.55; cursor: not-allowed; }

        .sf-content-area {
          display: flex; flex-direction: column; width: 100%; min-width: 0;
          flex: 1 0 auto; padding: clamp(16px, 2.4vw, 26px) clamp(16px, 3vw, 32px); gap: 18px;
        }

        .sf-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
        .sf-kpi-card {
          background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 16px;
          padding: 15px 18px; box-shadow: 0 10px 26px -16px rgba(15, 23, 42, 0.08);
          display: flex; align-items: center; justify-content: space-between; gap: 12px;
          cursor: pointer; text-align: left; transition: all 0.18s ease;
        }
        .sf-kpi-card:hover { border-color: #93C5FD; transform: translateY(-1px); }
        .sf-kpi-card.is-selected { border-color: #2563EB; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12); }
        .sf-kpi-label { font-size: 11.5px; font-weight: 700; color: #64748B; text-transform: uppercase; letter-spacing: 0.03em; }
        .sf-kpi-val { font-size: 22px; font-weight: 800; color: #0F172A; letter-spacing: -0.025em; margin-top: 3px; line-height: 1.15; }
        .sf-kpi-sub { font-size: 11px; font-weight: 600; color: #64748B; margin-top: 3px; }
        .sf-kpi-icon { width: 42px; height: 42px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }

        .sf-tabs {
          display: flex; gap: 6px; padding: 10px 16px 0 16px;
          border-bottom: 1px solid #E2E8F0; background: #F8FAFC; overflow-x: auto;
        }
        .sf-tab-btn {
          height: 40px; padding: 0 14px; border: none; background: transparent;
          border-bottom: 2.5px solid transparent; color: #64748B;
          font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; gap: 7px;
          cursor: pointer; white-space: nowrap; transition: all 0.15s ease;
        }
        .sf-tab-btn:hover { color: #0F172A; }
        .sf-tab-btn.is-active { color: #1D4ED8; border-bottom-color: #2563EB; }

        .sf-panel {
          position: relative; width: 100%; min-width: 0;
          background: #FFFFFF; border-radius: 20px; border: 1px solid #E2E8F0;
          box-shadow: 0 18px 40px -16px rgba(15, 23, 42, 0.07);
          display: flex; flex-direction: column; overflow: hidden;
        }
        .sf-panel-top-bar { height: 4px; width: 100%; background: linear-gradient(90deg, #1E3A8A 0%, #2563EB 50%, #38BDF8 100%); }

        .sf-filter-bar {
          padding: 16px 20px; border-bottom: 1px solid #F1F5F9;
          display: grid; grid-template-columns: minmax(220px, 2fr) repeat(2, minmax(150px, 1fr)) auto auto;
          gap: 10px; align-items: center;
        }

        .sf-input-wrap { position: relative; display: flex; align-items: center; }
        .sf-input-icon { position: absolute; left: 11px; color: #94A3B8; pointer-events: none; }
        .sf-control {
          width: 100%; height: 40px; padding: 0 12px; border-radius: 10px;
          border: 1px solid #E2E8F0; background: #F8FAFC; font-size: 13px; font-weight: 500;
          color: #0F172A; transition: all 0.18s ease;
        }
        .sf-control.has-icon { padding-left: 34px; }
        .sf-control:focus { outline: none; background: #FFFFFF; border-color: #2563EB; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12); }
        .sf-control:disabled { opacity: 0.65; cursor: not-allowed; }
        textarea.sf-control { height: auto; padding: 9px 12px; resize: vertical; }

        .sf-table-wrap { width: 100%; overflow-x: auto; }
        .sf-table { width: 100%; border-collapse: collapse; min-width: 960px; }
        .sf-table th {
          padding: 11px 16px; font-size: 11px; font-weight: 800; text-transform: uppercase;
          letter-spacing: 0.04em; color: #64748B; background: #F8FAFC;
          border-bottom: 1px solid #E2E8F0; text-align: left; white-space: nowrap;
        }
        .sf-table td {
          padding: 12px 16px; font-size: 13px; color: #1E293B;
          border-bottom: 1px solid #F1F5F9; vertical-align: middle;
        }
        .sf-table tbody tr:hover { background: #F8FAFC; }
        .sf-table tbody tr.is-inactive-row { opacity: 0.82; background: #FAFBFD; }
        .sf-table tbody tr:last-child td { border-bottom: none; }

        .sf-badge {
          display: inline-flex; align-items: center; gap: 5px;
          padding: 2.5px 9px; border-radius: 999px;
          font-size: 10.5px; font-weight: 800; letter-spacing: 0.02em;
          border: 1px solid transparent; white-space: nowrap;
        }

        .sf-act-group { display: flex; align-items: center; gap: 5px; flex-wrap: nowrap; }
        .sf-act-btn {
          width: 30px; height: 30px; border-radius: 8px;
          border: 1px solid #E2E8F0; background: #FFFFFF; color: #475569;
          display: inline-flex; align-items: center; justify-content: center;
          cursor: pointer; transition: all 0.15s ease;
        }
        .sf-act-btn:hover:not(:disabled) { background: #EFF6FF; border-color: #93C5FD; color: #1D4ED8; }
        .sf-act-btn.is-success { border-color: #A7F3D0; background: #ECFDF5; color: #047857; }
        .sf-act-btn.is-success:hover:not(:disabled) { background: #D1FAE5; border-color: #6EE7B7; color: #065F46; }
        .sf-act-btn.is-danger:hover:not(:disabled) { background: #FEF2F2; border-color: #FECACA; color: #B91C1C; }
        .sf-act-btn.is-warn:hover:not(:disabled) { background: #FFFBEB; border-color: #FDE68A; color: #B45309; }
        .sf-act-btn:disabled { opacity: 0.35; cursor: not-allowed; }

        .sf-pagination {
          padding: 12px 20px; border-top: 1px solid #F1F5F9; background: #F8FAFC;
          display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
          font-size: 12.5px; color: #64748B; font-weight: 600;
        }

        .sf-modal-backdrop {
          position: fixed; inset: 0; z-index: 1000;
          background: rgba(15, 23, 42, 0.54); backdrop-filter: blur(4px);
          display: flex; align-items: center; justify-content: center; padding: 16px;
        }
        .sf-modal-card {
          width: 100%; max-width: 680px; max-height: 92dvh;
          background: #FFFFFF; border-radius: 20px; border: 1px solid #E2E8F0;
          box-shadow: 0 24px 60px -12px rgba(15, 23, 42, 0.35);
          display: flex; flex-direction: column; overflow: hidden;
        }
        .sf-modal-head {
          padding: 18px 22px; border-bottom: 1px solid #F1F5F9;
          display: flex; align-items: center; justify-content: space-between; gap: 12px;
        }
        .sf-modal-body {
          padding: 20px 22px; overflow-y: auto;
          display: flex; flex-direction: column; gap: 14px;
        }
        .sf-modal-foot {
          padding: 14px 22px; border-top: 1px solid #F1F5F9; background: #F8FAFC;
          display: flex; align-items: center; justify-content: flex-end; gap: 10px; flex-wrap: wrap;
        }
        .sf-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
        .sf-field { display: flex; flex-direction: column; gap: 5px; }
        .sf-field label { font-size: 12px; font-weight: 700; color: #334155; }

        .sf-mobile-fab { display: none; }

        .sf-toast {
          position: fixed; bottom: 22px; right: 22px; z-index: 1200;
          padding: 12px 18px; border-radius: 14px;
          background: #0F172A; color: #FFFFFF;
          font-size: 13.5px; font-weight: 600;
          display: flex; align-items: center; gap: 10px;
          box-shadow: 0 16px 36px rgba(15, 23, 42, 0.28);
          animation: sfToastIn 0.25s ease;
        }
        @keyframes sfToastIn {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }

        @media (max-width: 1180px) {
          .sf-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .sf-filter-bar { grid-template-columns: 1fr 1fr; }
        }
        @media (max-width: 960px) { .sf-mobile-menu-btn { display: flex; } }
        @media (max-width: 640px) {
          .sf-topbar-right { display: none !important; }
          .sf-kpi-grid { grid-template-columns: 1fr; }
          .sf-filter-bar { grid-template-columns: 1fr; }
          .sf-form-grid { grid-template-columns: 1fr; }
          .sf-content-area { padding: 14px 14px 104px 14px; }
          .sf-mobile-fab {
            position: fixed; right: 18px; bottom: calc(20px + env(safe-area-inset-bottom, 0px));
            z-index: 42; height: 52px; padding: 0 20px; border-radius: 999px;
            border: 1px solid rgba(255, 255, 255, 0.28);
            background: linear-gradient(135deg, #2563EB 0%, #1E3A8A 100%);
            color: #FFFFFF; font-size: 14px; font-weight: 800;
            display: inline-flex; align-items: center; justify-content: center; gap: 8px;
            cursor: pointer; box-shadow: 0 16px 32px -6px rgba(29, 78, 216, 0.55);
          }
          .sf-toast { right: 16px; left: 16px; bottom: calc(84px + env(safe-area-inset-bottom, 0px)); }
        }
      `}</style>

      <Sidebar
        items={DEFAULT_SIDEBAR_ITEMS}
        activeId="stock-management"
        onLogout={handleLogout}
        user={currentUser}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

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
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h1 className="sf-page-title">Stock Management</h1>
                <span className="sf-code-badge">MATERIALS INVENTORY</span>
              </div>
              <p className="sf-page-sub">
                Track upholstery fabrics, velvet, curtains, foam sheets, hardware, reservations, and movements.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button
              type="button"
              onClick={refreshAll}
              disabled={loadingItems || loadingLowStock || loadingMovements}
              className="sf-icon-btn"
              title="Refresh stock data"
            >
              <RefreshCw
                size={15}
                style={
                  loadingItems || loadingLowStock || loadingMovements
                    ? { animation: 'spin 0.85s linear infinite' }
                    : undefined
                }
              />
              <span>Refresh</span>
            </button>

            {can.create && (
              <button type="button" onClick={openCreateItemModal} className="sf-primary-btn">
                <Plus size={16} />
                <span>Add Material</span>
              </button>
            )}
          </div>
        </header>

        <main className="sf-content-area">
          <section className="sf-kpi-grid">
            <button
              type="button"
              onClick={() => {
                setActiveTab('INVENTORY');
                setStatusFilter('ACTIVE');
                setOnlyLowStock(false);
                setPage(0);
              }}
              className={`sf-kpi-card ${
                activeTab === 'INVENTORY' && statusFilter === 'ACTIVE' && !onlyLowStock ? 'is-selected' : ''
              }`}
            >
              <div>
                <div className="sf-kpi-label">Active Materials</div>
                <div className="sf-kpi-val" style={{ color: '#047857' }}>
                  {summary.activeItems}
                </div>
                <div className="sf-kpi-sub">{summary.inactiveItems} inactive</div>
              </div>
              <span className="sf-kpi-icon" style={{ backgroundColor: '#ECFDF5', color: '#059669' }}>
                <Boxes size={20} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('LOW_STOCK')}
              className={`sf-kpi-card ${activeTab === 'LOW_STOCK' ? 'is-selected' : ''}`}
            >
              <div>
                <div className="sf-kpi-label">Low Stock Alerts</div>
                <div className="sf-kpi-val" style={{ color: '#B45309' }}>
                  {summary.lowStockItems}
                </div>
                <div className="sf-kpi-sub">{summary.outOfStockItems} out of stock</div>
              </div>
              <span className="sf-kpi-icon" style={{ backgroundColor: '#FFFBEB', color: '#D97706' }}>
                <AlertTriangle size={20} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('INVENTORY');
                setStatusFilter('ALL');
                setOnlyLowStock(false);
                setPage(0);
              }}
              className="sf-kpi-card"
            >
              <div>
                <div className="sf-kpi-label">Total Stock Qty</div>
                <div className="sf-kpi-val" style={{ color: '#1D4ED8' }}>
                  {summary.totalQuantity.toLocaleString('en-IN')}
                </div>
                <div className="sf-kpi-sub">
                  {summary.totalReserved.toLocaleString('en-IN')} reserved
                </div>
              </div>
              <span className="sf-kpi-icon" style={{ backgroundColor: '#EFF6FF', color: '#1D4ED8' }}>
                <Package size={20} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('MOVEMENTS')}
              className={`sf-kpi-card ${activeTab === 'MOVEMENTS' ? 'is-selected' : ''}`}
            >
              <div>
                <div className="sf-kpi-label">Stock Valuation</div>
                <div className="sf-kpi-val" style={{ color: '#0E7490', fontSize: '19px' }}>
                  {formatCurrency(summary.stockValue)}
                </div>
                <div className="sf-kpi-sub">View transaction log</div>
              </div>
              <span className="sf-kpi-icon" style={{ backgroundColor: '#ECFEFF', color: '#0891B2' }}>
                <IndianRupee size={20} />
              </span>
            </button>
          </section>

          <section className="sf-panel">
            <div className="sf-panel-top-bar" />

            <div className="sf-tabs">
              <button
                type="button"
                onClick={() => setActiveTab('INVENTORY')}
                className={`sf-tab-btn ${activeTab === 'INVENTORY' ? 'is-active' : ''}`}
              >
                <Layers size={15} />
                <span>All Materials</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('LOW_STOCK')}
                className={`sf-tab-btn ${activeTab === 'LOW_STOCK' ? 'is-active' : ''}`}
              >
                <AlertTriangle size={15} />
                <span>Low Stock ({summary.lowStockItems})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('MOVEMENTS')}
                className={`sf-tab-btn ${activeTab === 'MOVEMENTS' ? 'is-active' : ''}`}
              >
                <History size={15} />
                <span>Stock History</span>
              </button>
            </div>

            {activeTab === 'INVENTORY' && (
              <>
                <div className="sf-filter-bar">
                  <div className="sf-input-wrap">
                    <Search size={15} className="sf-input-icon" />
                    <input
                      type="text"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Search material name, SKU, category, or description..."
                      className="sf-control has-icon"
                    />
                  </div>

                  <select
                    value={categoryFilter}
                    onChange={(e) => {
                      setCategoryFilter(e.target.value);
                      setPage(0);
                    }}
                    className="sf-control"
                    aria-label="Filter by category"
                  >
                    <option value="ALL">All Categories</option>
                    {MATERIAL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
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
                    aria-label="Filter by status"
                  >
                    {STATUS_FILTER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      color: '#334155',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={onlyLowStock}
                      onChange={(e) => {
                        setOnlyLowStock(e.target.checked);
                        setPage(0);
                      }}
                    />
                    <span>Low stock only</span>
                  </label>

                  {hasActiveFilters ? (
                    <button type="button" onClick={clearFilters} className="sf-icon-btn">
                      <X size={14} />
                      <span>Clear</span>
                    </button>
                  ) : (
                    <div />
                  )}
                </div>

                {loadingItems ? (
                  <div
                    style={{
                      padding: '56px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '10px',
                      color: '#64748B',
                      fontWeight: 600,
                    }}
                  >
                    <Loader2 size={22} color="#1D4ED8" style={{ animation: 'spin 0.85s linear infinite' }} />
                    <span>Loading materials...</span>
                  </div>
                ) : items.length === 0 ? (
                  <div
                    style={{
                      padding: '56px 20px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '8px',
                      textAlign: 'center',
                    }}
                  >
                    <Package size={30} color="#94A3B8" />
                    <div style={{ fontSize: '15px', fontWeight: 700, color: '#0F172A' }}>
                      No materials found
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                      {hasActiveFilters
                        ? 'Try clearing your search or filters.'
                        : 'Add your first furnishing material to start tracking stock.'}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="sf-table-wrap">
                      <table className="sf-table">
                        <thead>
                          <tr>
                            <th>Material / SKU</th>
                            <th>Category</th>
                            <th>On Hand</th>
                            <th>Reserved</th>
                            <th>Available</th>
                            <th>Unit Cost / Value</th>
                            <th>Status</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item) => {
                            const isLow = item.isActive && item.availableQuantity <= item.reorderLevel;
                            const isOut = item.quantity <= 0;
                            return (
                              <tr key={item.id} className={!item.isActive ? 'is-inactive-row' : undefined}>
                                <td>
                                  <div style={{ fontWeight: 800, color: '#0F172A' }}>
                                    {item.itemName}
                                  </div>
                                  <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                                    {item.sku ? (
                                      <span style={{ fontFamily: 'monospace', marginRight: '8px' }}>
                                        {item.sku}
                                      </span>
                                    ) : null}
                                    {item.location ? <span>Loc: {item.location}</span> : null}
                                  </div>
                                </td>
                                <td style={{ color: '#475569', fontSize: '12.5px' }}>
                                  {item.category}
                                </td>
                                <td style={{ fontWeight: 700 }}>
                                  {formatQty(item.quantity, item.unit)}
                                </td>
                                <td style={{ color: '#3730A3', fontWeight: 600 }}>
                                  {formatQty(item.reservedQuantity, item.unit)}
                                </td>
                                <td>
                                  <span
                                    style={{
                                      fontWeight: 800,
                                      color: isOut ? '#B91C1C' : isLow ? '#B45309' : '#047857',
                                    }}
                                  >
                                    {formatQty(item.availableQuantity, item.unit)}
                                  </span>
                                  {isOut ? (
                                    <div style={{ fontSize: '10.5px', color: '#B91C1C', fontWeight: 700 }}>
                                      Out of stock
                                    </div>
                                  ) : isLow ? (
                                    <div style={{ fontSize: '10.5px', color: '#B45309', fontWeight: 700 }}>
                                      Reorder ≤ {item.reorderLevel}
                                    </div>
                                  ) : null}
                                </td>
                                <td>
                                  <div style={{ fontWeight: 700 }}>{formatCurrency(item.unitCost)}</div>
                                  <div style={{ fontSize: '11px', color: '#64748B' }}>
                                    Val: {formatCurrency(item.stockValue)}
                                  </div>
                                </td>
                                <td>
                                  <span
                                    className="sf-badge"
                                    style={
                                      item.isActive
                                        ? { backgroundColor: '#ECFDF5', color: '#047857', borderColor: '#A7F3D0' }
                                        : { backgroundColor: '#FEF2F2', color: '#B91C1C', borderColor: '#FECACA' }
                                    }
                                  >
                                    {item.isActive ? 'ACTIVE' : 'INACTIVE'}
                                  </span>
                                </td>
                                <td>
                                  <div className="sf-act-group">
                                    {can.stock_in && item.isActive && (
                                      <button
                                        type="button"
                                        className="sf-act-btn is-success"
                                        title="Stock In"
                                        onClick={() => openStockOperation('stock-in', item)}
                                      >
                                        <ArrowDownLeft size={14} />
                                      </button>
                                    )}
                                    {can.stock_out && item.isActive && (
                                      <button
                                        type="button"
                                        className="sf-act-btn is-danger"
                                        title="Stock Out"
                                        onClick={() => openStockOperation('stock-out', item)}
                                      >
                                        <ArrowUpRight size={14} />
                                      </button>
                                    )}
                                    {can.stock_in && item.isActive && (
                                      <button
                                        type="button"
                                        className="sf-act-btn"
                                        title="Material Return"
                                        onClick={() => openStockOperation('return', item)}
                                      >
                                        <RotateCcw size={13} />
                                      </button>
                                    )}
                                    {can.adjust && item.isActive && (
                                      <button
                                        type="button"
                                        className="sf-act-btn is-warn"
                                        title="Adjust Stock"
                                        onClick={() => openStockOperation('adjust', item)}
                                      >
                                        <SlidersHorizontal size={13} />
                                      </button>
                                    )}
                                    {can.reserve && item.isActive && (
                                      <button
                                        type="button"
                                        className="sf-act-btn"
                                        title="Reserve Stock"
                                        onClick={() => openStockOperation('reserve', item)}
                                      >
                                        <Bookmark size={13} />
                                      </button>
                                    )}
                                    {can.release && item.isActive && item.reservedQuantity > 0 && (
                                      <button
                                        type="button"
                                        className="sf-act-btn"
                                        title="Release Reserved Stock"
                                        onClick={() => openStockOperation('release', item)}
                                      >
                                        <BookmarkX size={13} />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="sf-act-btn"
                                      title="Material History"
                                      onClick={() => openItemHistory(item)}
                                    >
                                      <History size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      className="sf-act-btn"
                                      title="View Details"
                                      onClick={() => openItemModal(item, 'VIEW')}
                                    >
                                      <Eye size={13} />
                                    </button>
                                    {can.edit && (
                                      <button
                                        type="button"
                                        className="sf-act-btn"
                                        title="Edit Material"
                                        onClick={() => openItemModal(item, 'EDIT')}
                                      >
                                        <Edit3 size={13} />
                                      </button>
                                    )}
                                    {can.edit && (
                                      <button
                                        type="button"
                                        className={`sf-act-btn ${item.isActive ? 'is-danger' : 'is-success'}`}
                                        title={item.isActive ? 'Deactivate Material' : 'Activate Material'}
                                        onClick={() => setStatusConfirmItem(item)}
                                      >
                                        <Power size={13} />
                                      </button>
                                    )}
                                    {can.delete && (
                                      <button
                                        type="button"
                                        className="sf-act-btn is-danger"
                                        title="Delete Stock Material"
                                        onClick={() => setDeleteConfirmItem(item)}
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="sf-pagination">
                      <span>
                        Page {pagination.page + 1} of {pagination.totalPages} · {pagination.total} total materials
                      </span>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="sf-icon-btn"
                          style={{ height: '32px', padding: '0 10px' }}
                          disabled={!pagination.hasPreviousPage && page <= 0}
                          onClick={() => setPage((p) => Math.max(0, p - 1))}
                        >
                          <ChevronLeft size={14} />
                          <span>Prev</span>
                        </button>
                        <button
                          type="button"
                          className="sf-icon-btn"
                          style={{ height: '32px', padding: '0 10px' }}
                          disabled={!pagination.hasNextPage}
                          onClick={() => setPage((p) => p + 1)}
                        >
                          <span>Next</span>
                          <ChevronRight size={14} />
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </>
            )}

            {activeTab === 'LOW_STOCK' && (
              <>
                {loadingLowStock ? (
                  <div
                    style={{
                      padding: '56px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '10px',
                      color: '#64748B',
                      fontWeight: 600,
                    }}
                  >
                    <Loader2 size={22} color="#D97706" style={{ animation: 'spin 0.85s linear infinite' }} />
                    <span>Checking low-stock materials...</span>
                  </div>
                ) : lowStockItems.length === 0 ? (
                  <div
                    style={{
                      padding: '56px 20px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '8px',
                      textAlign: 'center',
                    }}
                  >
                    <CheckCircle2 size={30} color="#059669" />
                    <div style={{ fontSize: '15px', fontWeight: 700, color: '#0F172A' }}>
                      All stocked up
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                      No active materials are currently at or below their reorder level.
                    </div>
                  </div>
                ) : (
                  <div className="sf-table-wrap">
                    <table className="sf-table">
                      <thead>
                        <tr>
                          <th>Material</th>
                          <th>Category</th>
                          <th>On Hand</th>
                          <th>Reserved</th>
                          <th>Available</th>
                          <th>Reorder Level</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lowStockItems.map((item) => (
                          <tr key={item.id}>
                            <td>
                              <div style={{ fontWeight: 800, color: '#0F172A' }}>{item.itemName}</div>
                              <div style={{ fontSize: '11.5px', fontFamily: 'monospace', color: '#64748B' }}>
                                {item.sku || '—'}
                              </div>
                            </td>
                            <td style={{ color: '#475569' }}>{item.category}</td>
                            <td style={{ fontWeight: 600 }}>{formatQty(item.quantity, item.unit)}</td>
                            <td style={{ color: '#3730A3', fontWeight: 600 }}>
                              {formatQty(item.reservedQuantity, item.unit)}
                            </td>
                            <td style={{ fontWeight: 800, color: '#DC2626' }}>
                              {formatQty(item.availableQuantity, item.unit)}
                            </td>
                            <td style={{ fontWeight: 700 }}>
                              {formatQty(item.reorderLevel, item.unit)}
                            </td>
                            <td>
                              {can.stock_in && (
                                <button
                                  type="button"
                                  className="sf-primary-btn"
                                  style={{ height: '32px', padding: '0 12px', fontSize: '12px' }}
                                  onClick={() => openStockOperation('stock-in', item)}
                                >
                                  <ArrowDownLeft size={13} />
                                  <span>Receive Stock</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}

            {activeTab === 'MOVEMENTS' && (
              <>
                <div
                  style={{
                    padding: '14px 20px',
                    borderBottom: '1px solid #F1F5F9',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#334155' }}>
                    Stock Movement History ({movPagination.total})
                  </span>
                  <select
                    value={movementTypeFilter}
                    onChange={(e) => {
                      setMovementTypeFilter(e.target.value);
                      setMovPage(0);
                    }}
                    className="sf-control"
                    style={{ width: '200px', height: '36px' }}
                    aria-label="Filter movement type"
                  >
                    <option value="ALL">All Movement Types</option>
                    <option value="STOCK_IN">STOCK_IN</option>
                    <option value="STOCK_OUT">STOCK_OUT</option>
                    <option value="RETURN">RETURN</option>
                    <option value="ADJUSTMENT">ADJUSTMENT</option>
                    <option value="RESERVATION">RESERVATION</option>
                    <option value="RELEASE">RELEASE</option>
                  </select>
                </div>

                {loadingMovements ? (
                  <div
                    style={{
                      padding: '56px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '10px',
                      color: '#64748B',
                      fontWeight: 600,
                    }}
                  >
                    <Loader2 size={22} color="#1D4ED8" style={{ animation: 'spin 0.85s linear infinite' }} />
                    <span>Loading stock history...</span>
                  </div>
                ) : movements.length === 0 ? (
                  <div
                    style={{
                      padding: '56px 20px',
                      textAlign: 'center',
                      color: '#64748B',
                      fontSize: '13px',
                    }}
                  >
                    No stock movements recorded yet.
                  </div>
                ) : (
                  <>
                    <div className="sf-table-wrap">
                      <table className="sf-table">
                        <thead>
                          <tr>
                            <th>Date & Time</th>
                            <th>Material</th>
                            <th>Type</th>
                            <th>Qty</th>
                            <th>Before → After</th>
                            <th>Reference / Description</th>
                            <th>By</th>
                          </tr>
                        </thead>
                        <tbody>
                          {movements.map((mv) => {
                            const meta = MOVEMENT_TYPE_META[mv.type] || MOVEMENT_TYPE_META.ADJUSTMENT;
                            return (
                              <tr key={mv.id}>
                                <td style={{ whiteSpace: 'nowrap', fontSize: '12px', color: '#475569' }}>
                                  {formatDateTime(mv.createdAt)}
                                </td>
                                <td>
                                  <div style={{ fontWeight: 700, color: '#0F172A' }}>
                                    {mv.itemName || `Item #${mv.itemId}`}
                                  </div>
                                  {mv.sku && (
                                    <div style={{ fontSize: '11px', fontFamily: 'monospace', color: '#64748B' }}>
                                      {mv.sku}
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <span
                                    className="sf-badge"
                                    style={{
                                      backgroundColor: meta.bg,
                                      color: meta.color,
                                      borderColor: meta.border,
                                    }}
                                  >
                                    {meta.label}
                                  </span>
                                </td>
                                <td style={{ fontWeight: 800 }}>
                                  {formatQty(mv.quantity, mv.unit)}
                                </td>
                                <td style={{ fontSize: '12px', color: '#475569' }}>
                                  <div>
                                    Qty:{' '}
                                    {mv.quantityBefore !== null && mv.quantityAfter !== null
                                      ? `${mv.quantityBefore} → ${mv.quantityAfter}`
                                      : '—'}
                                  </div>
                                  {(mv.reservedBefore !== null || mv.reservedAfter !== null) && (
                                    <div style={{ fontSize: '11px', color: '#64748B' }}>
                                      Res: {mv.reservedBefore ?? 0} → {mv.reservedAfter ?? 0}
                                    </div>
                                  )}
                                </td>
                                <td style={{ fontSize: '12px', color: '#475569' }}>
                                  {mv.referenceNumber && (
                                    <div style={{ fontWeight: 700, color: '#0F172A' }}>
                                      Ref: {mv.referenceNumber}
                                    </div>
                                  )}
                                  <div>{mv.description || '—'}</div>
                                </td>
                                <td style={{ fontSize: '12px', color: '#475569' }}>
                                  {mv.createdByName || '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="sf-pagination">
                      <span>
                        Page {movPagination.page + 1} of {movPagination.totalPages} · {movPagination.total} total movements
                      </span>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="sf-icon-btn"
                          style={{ height: '32px', padding: '0 10px' }}
                          disabled={!movPagination.hasPreviousPage && movPage <= 0}
                          onClick={() => setMovPage((p) => Math.max(0, p - 1))}
                        >
                          <ChevronLeft size={14} />
                          <span>Prev</span>
                        </button>
                        <button
                          type="button"
                          className="sf-icon-btn"
                          style={{ height: '32px', padding: '0 10px' }}
                          disabled={!movPagination.hasNextPage}
                          onClick={() => setMovPage((p) => p + 1)}
                        >
                          <span>Next</span>
                          <ChevronRight size={14} />
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </>
            )}
          </section>
        </main>
      </div>

      {can.create && (
        <button type="button" onClick={openCreateItemModal} className="sf-mobile-fab">
          <Plus size={18} />
          <span>Add Material</span>
        </button>
      )}

      {itemModalOpen && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingItem) setItemModalOpen(false);
          }}
        >
          <form className="sf-modal-card" onSubmit={handleSaveItem}>
            <div className="sf-modal-head">
              <div>
                <h2 style={{ margin: 0, fontSize: '16.5px', fontWeight: 800, color: '#0F172A' }}>
                  {itemModalMode === 'CREATE'
                    ? 'Add Material'
                    : itemModalMode === 'EDIT'
                    ? `Edit Material — ${itemForm.itemName}`
                    : `Material Details — ${itemForm.itemName}`}
                </h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748B' }}>
                  {itemModalMode === 'CREATE'
                    ? 'Opening quantity automatically records an opening stock movement.'
                    : 'Updates material metadata without altering stock balances.'}
                </p>
              </div>
              <button
                type="button"
                disabled={submittingItem}
                onClick={() => setItemModalOpen(false)}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              {loadingSingleItem && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: '#1D4ED8', fontWeight: 600 }}>
                  <Loader2 size={15} style={{ animation: 'spin 0.85s linear infinite' }} />
                  <span>Loading latest material details...</span>
                </div>
              )}

              <div className="sf-form-grid">
                <div className="sf-field">
                  <label>Material Name (itemName) *</label>
                  <input
                    type="text"
                    required
                    disabled={itemModalMode === 'VIEW'}
                    value={itemForm.itemName}
                    onChange={(e) => setItemForm((p) => ({ ...p, itemName: e.target.value }))}
                    placeholder="e.g., Premium Velvet Fabric"
                    className="sf-control"
                  />
                </div>
                <div className="sf-field">
                  <label>SKU</label>
                  <input
                    type="text"
                    disabled={itemModalMode === 'VIEW'}
                    value={itemForm.sku}
                    onChange={(e) => setItemForm((p) => ({ ...p, sku: e.target.value }))}
                    placeholder="e.g., FAB-001"
                    className="sf-control"
                  />
                </div>

                <div className="sf-field">
                  <label>Category</label>
                  <select
                    disabled={itemModalMode === 'VIEW'}
                    value={itemForm.category}
                    onChange={(e) => setItemForm((p) => ({ ...p, category: e.target.value }))}
                    className="sf-control"
                  >
                    {itemForm.category && !MATERIAL_CATEGORIES.includes(itemForm.category) && (
                      <option value={itemForm.category}>{itemForm.category}</option>
                    )}
                    {MATERIAL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sf-field">
                  <label>Unit *</label>
                  <select
                    disabled={itemModalMode === 'VIEW'}
                    value={itemForm.unit}
                    onChange={(e) => setItemForm((p) => ({ ...p, unit: e.target.value }))}
                    className="sf-control"
                  >
                    {itemForm.unit && !UNIT_OPTIONS.includes(itemForm.unit) && (
                      <option value={itemForm.unit}>{itemForm.unit}</option>
                    )}
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                {itemModalMode === 'CREATE' && (
                  <div className="sf-field">
                    <label>Opening Quantity</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={itemForm.quantity}
                      onChange={(e) => setItemForm((p) => ({ ...p, quantity: e.target.value }))}
                      className="sf-control"
                    />
                  </div>
                )}

                <div className="sf-field">
                  <label>Reorder Level</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    disabled={itemModalMode === 'VIEW'}
                    value={itemForm.reorderLevel}
                    onChange={(e) => setItemForm((p) => ({ ...p, reorderLevel: e.target.value }))}
                    className="sf-control"
                  />
                </div>

                <div className="sf-field">
                  <label>Unit Cost (INR)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={itemModalMode === 'VIEW'}
                    value={itemForm.unitCost}
                    onChange={(e) => setItemForm((p) => ({ ...p, unitCost: e.target.value }))}
                    className="sf-control"
                  />
                </div>

                <div className="sf-field">
                  <label>Location / Warehouse</label>
                  <input
                    type="text"
                    disabled={itemModalMode === 'VIEW'}
                    value={itemForm.location}
                    onChange={(e) => setItemForm((p) => ({ ...p, location: e.target.value }))}
                    placeholder="e.g., Warehouse A"
                    className="sf-control"
                  />
                </div>
              </div>

              <div className="sf-field">
                <label>Description</label>
                <textarea
                  rows={2}
                  disabled={itemModalMode === 'VIEW'}
                  value={itemForm.description}
                  onChange={(e) => setItemForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Material details, GSM, finish, or handling notes..."
                  className="sf-control"
                />
              </div>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={submittingItem}
                onClick={() => setItemModalOpen(false)}
                className="sf-icon-btn"
              >
                {itemModalMode === 'VIEW' ? 'Close' : 'Cancel'}
              </button>
              {itemModalMode !== 'VIEW' && (
                <button type="submit" disabled={submittingItem} className="sf-primary-btn">
                  {submittingItem ? (
                    <Loader2 size={15} style={{ animation: 'spin 0.85s linear infinite' }} />
                  ) : (
                    <CheckCircle2 size={15} />
                  )}
                  <span>
                    {submittingItem
                      ? 'Saving...'
                      : itemModalMode === 'EDIT'
                      ? 'Save Changes'
                      : 'Add Material'}
                  </span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {stockOpModal && (() => {
        const meta = STOCK_OP_META[stockOpModal.type];
        const Icon = meta.icon;
        const { item } = stockOpModal;
        return (
          <div
            className="sf-modal-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget && !submittingOp) setStockOpModal(null);
            }}
          >
            <form className="sf-modal-card" style={{ maxWidth: '500px' }} onSubmit={handleSubmitStockOp}>
              <div className="sf-modal-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      backgroundColor: '#F1F5F9',
                      color: meta.color,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon size={18} />
                  </span>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                      {meta.title}
                    </h2>
                    <p style={{ margin: '1px 0 0 0', fontSize: '12px', color: '#64748B' }}>
                      {item.itemName}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submittingOp}
                  onClick={() => setStockOpModal(null)}
                  className="sf-act-btn"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="sf-modal-body">
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: '10px',
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '12px',
                    color: '#475569',
                  }}
                >
                  <span>On Hand: <strong>{formatQty(item.quantity, item.unit)}</strong></span>
                  <span>Reserved: <strong>{formatQty(item.reservedQuantity, item.unit)}</strong></span>
                  <span>Available: <strong>{formatQty(item.availableQuantity, item.unit)}</strong></span>
                </div>

                <div className="sf-field">
                  <label>{meta.qtyLabel}</label>
                  <input
                    type="number"
                    required
                    min={stockOpModal.type === 'adjust' ? '0' : '0.001'}
                    step="any"
                    value={stockOpForm.quantity}
                    onChange={(e) => setStockOpForm((p) => ({ ...p, quantity: e.target.value }))}
                    placeholder={`Enter quantity (${item.unit})`}
                    className="sf-control"
                  />
                </div>

                {meta.showUnitCost && (
                  <div className="sf-field">
                    <label>Unit Cost (INR, optional)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={stockOpForm.unitCost}
                      onChange={(e) => setStockOpForm((p) => ({ ...p, unitCost: e.target.value }))}
                      placeholder="Leave blank to keep current cost"
                      className="sf-control"
                    />
                  </div>
                )}

                <div className="sf-field">
                  <label>Reference Number</label>
                  <input
                    type="text"
                    value={stockOpForm.referenceNumber}
                    onChange={(e) => setStockOpForm((p) => ({ ...p, referenceNumber: e.target.value }))}
                    placeholder="e.g., PO-2026-001 / ISSUE-2026-001"
                    className="sf-control"
                  />
                </div>

                <div className="sf-field">
                  <label>Description</label>
                  <textarea
                    rows={2}
                    value={stockOpForm.description}
                    onChange={(e) => setStockOpForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Optional details about this stock movement..."
                    className="sf-control"
                  />
                </div>
              </div>

              <div className="sf-modal-foot">
                <button
                  type="button"
                  disabled={submittingOp}
                  onClick={() => setStockOpModal(null)}
                  className="sf-icon-btn"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submittingOp} className="sf-primary-btn">
                  {submittingOp ? (
                    <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                  ) : (
                    <Icon size={14} />
                  )}
                  <span>{submittingOp ? 'Processing...' : meta.btnLabel}</span>
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {historyItem && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHistoryItem(null);
          }}
        >
          <div className="sf-modal-card" style={{ maxWidth: '720px' }}>
            <div className="sf-modal-head">
              <div>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                  Stock History — {historyItem.itemName}
                </h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748B' }}>
                  {historyItem.sku ? `${historyItem.sku} · ` : ''}Up to the latest 200 movements retained even when deactivated.
                </p>
              </div>
              <button type="button" onClick={() => setHistoryItem(null)} className="sf-act-btn">
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              {loadingItemHistory ? (
                <div style={{ padding: '36px', display: 'flex', justifyContent: 'center', gap: '8px', color: '#64748B', fontWeight: 600 }}>
                  <Loader2 size={20} color="#1D4ED8" style={{ animation: 'spin 0.85s linear infinite' }} />
                  <span>Loading material history...</span>
                </div>
              ) : itemMovements.length === 0 ? (
                <div style={{ padding: '36px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                  No movements recorded for this material yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {itemMovements.map((mv) => {
                    const meta = MOVEMENT_TYPE_META[mv.type] || MOVEMENT_TYPE_META.ADJUSTMENT;
                    return (
                      <div
                        key={mv.id}
                        style={{
                          padding: '12px 14px',
                          borderRadius: '12px',
                          border: '1px solid #E2E8F0',
                          background: '#F8FAFC',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '12px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span
                              className="sf-badge"
                              style={{
                                backgroundColor: meta.bg,
                                color: meta.color,
                                borderColor: meta.border,
                              }}
                            >
                              {meta.label}
                            </span>
                            <strong style={{ fontSize: '13px' }}>
                              {formatQty(mv.quantity, mv.unit || historyItem.unit)}
                            </strong>
                            {mv.quantityBefore !== null && mv.quantityAfter !== null && (
                              <span style={{ fontSize: '12px', color: '#64748B' }}>
                                (Qty: {mv.quantityBefore} → {mv.quantityAfter})
                              </span>
                            )}
                          </div>
                          {(mv.referenceNumber || mv.description) && (
                            <div style={{ fontSize: '12px', color: '#475569' }}>
                              {mv.referenceNumber ? <strong>Ref: {mv.referenceNumber} · </strong> : null}
                              {mv.description}
                            </div>
                          )}
                          {mv.createdByName && (
                            <div style={{ fontSize: '11px', color: '#64748B' }}>
                              By {mv.createdByName}
                            </div>
                          )}
                        </div>
                        <div style={{ fontSize: '11.5px', color: '#64748B', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Clock size={12} />
                          <span>{formatDateTime(mv.createdAt)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="sf-modal-foot">
              <button type="button" onClick={() => setHistoryItem(null)} className="sf-primary-btn">
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {statusConfirmItem && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !updatingStatus) setStatusConfirmItem(null);
          }}
        >
          <div className="sf-modal-card" style={{ maxWidth: '460px' }}>
            <div className="sf-modal-head">
              <h2 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                {statusConfirmItem.isActive ? 'Deactivate Material' : 'Activate Material'}
              </h2>
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => setStatusConfirmItem(null)}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>
            <div className="sf-modal-body">
              <p style={{ margin: 0, fontSize: '13.5px', color: '#334155', lineHeight: 1.55 }}>
                {statusConfirmItem.isActive ? (
                  <>
                    Deactivate <strong>{statusConfirmItem.itemName}</strong>? Its stock movement history will be retained.
                  </>
                ) : (
                  <>
                    Activate <strong>{statusConfirmItem.itemName}</strong> so stock operations can be performed again?
                  </>
                )}
              </p>
            </div>
            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => setStatusConfirmItem(null)}
                className="sf-icon-btn"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingStatus}
                onClick={handleConfirmToggleStatus}
                className={statusConfirmItem.isActive ? 'sf-danger-btn' : 'sf-primary-btn'}
              >
                {updatingStatus ? 'Updating...' : statusConfirmItem.isActive ? 'Deactivate' : 'Activate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteConfirmItem && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingItem) setDeleteConfirmItem(null);
          }}
        >
          <div className="sf-modal-card" style={{ maxWidth: '460px' }}>
            <div className="sf-modal-head">
              <h2 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                Delete Stock Material
              </h2>
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => setDeleteConfirmItem(null)}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>
            <div className="sf-modal-body">
              <p style={{ margin: 0, fontSize: '13.5px', color: '#334155', lineHeight: 1.55 }}>
                Delete <strong>{deleteConfirmItem.itemName}</strong>? This calls{' '}
                <code>DELETE /api/stock/items/:id</code>, which soft-deletes (deactivates) the
                material and retains its stock movement history.
              </p>
            </div>
            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => setDeleteConfirmItem(null)}
                className="sf-icon-btn"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingItem}
                onClick={handleConfirmDeleteItem}
                className="sf-danger-btn"
              >
                {deletingItem ? 'Deleting...' : 'Delete Stock'}
              </button>
            </div>
          </div>
        </div>
      )}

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

export default StockManagementPage;
