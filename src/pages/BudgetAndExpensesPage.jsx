// src/pages/BudgetAndExpensesPage.jsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Search,
  Plus,
  Filter,
  RefreshCw,
  Wallet,
  ReceiptText,
  FolderKanban,
  IndianRupee,
  CheckCircle2,
  XCircle,
  X,
  Loader2,
  Edit3,
  Eye,
  Trash2,
  Download,
  FileSpreadsheet,
  SlidersHorizontal,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const EXPENSE_CATEGORY_OPTIONS = [
  { value: 'MATERIALS', label: 'Materials' },
  { value: 'LABOUR', label: 'Labour' },
  { value: 'TRANSPORTATION', label: 'Transportation' },
  { value: 'INSTALLATION', label: 'Installation' },
  { value: 'EQUIPMENT', label: 'Equipment' },
  { value: 'ELECTRICAL', label: 'Electrical' },
  { value: 'PLUMBING', label: 'Plumbing' },
  { value: 'OTHER', label: 'Other' },
];

const PAYMENT_METHOD_OPTIONS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'CARD', label: 'Card' },
  { value: 'OTHER', label: 'Other' },
];

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function createEmptyBudgetForm(defaultProjectId = '') {
  return {
    projectId: defaultProjectId,
    budgetAmount: '',
    notes: '',
  };
}

function createEmptyExpenseForm(defaultProjectId = '') {
  return {
    projectId: defaultProjectId,
    title: '',
    category: 'MATERIALS',
    vendorName: '',
    expenseDate: todayISO(),
    amount: '',
    taxAmount: '0',
    paymentMethod: 'BANK_TRANSFER',
    description: '',
  };
}

function getCategoryLabel(category) {
  return EXPENSE_CATEGORY_OPTIONS.find((c) => c.value === category)?.label || category || 'Other';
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

function normalizeOverviewRow(row) {
  const budgetAmount = Number(row.budgetAmount ?? row.budget_amount ?? 0);
  const netReceived = Number(row.netReceived ?? row.net_received ?? 0);
  const spendingLimit = Number(
    row.spendingLimit ?? row.spending_limit ?? Math.min(budgetAmount, netReceived)
  );
  const totalExpenses = Number(row.totalExpenses ?? row.total_expenses ?? 0);
  const availableAmount = Number(
    row.availableAmount ?? row.available_amount ?? spendingLimit - totalExpenses
  );

  return {
    projectId: row.projectId || row.project_id || row.id,
    projectCode: row.projectCode || row.project_code || '',
    projectName: row.projectName || row.project_name || 'Untitled Project',
    budgetAmount,
    netReceived,
    spendingLimit,
    totalExpenses,
    availableAmount,
    notes: row.notes || '',
  };
}

function normalizeExpenseRow(row) {
  return {
    id: row.id,
    expenseCode: row.expenseCode || row.expense_code || '',
    projectId: row.projectId || row.project_id || '',
    projectName: row.projectName || row.project_name || '',
    projectCode: row.projectCode || row.project_code || '',
    title: row.title || '',
    category: row.category || 'OTHER',
    vendorName: row.vendorName || row.vendor_name || '',
    expenseDate: row.expenseDate || row.expense_date || row.createdAt || '',
    amount: Number(row.amount ?? 0),
    taxAmount: Number(row.taxAmount ?? row.tax_amount ?? 0),
    paymentMethod: row.paymentMethod || row.payment_method || 'BANK_TRANSFER',
    description: row.description || '',
  };
}

export function BudgetAndExpensesPage({
  authBasePath = '/auth',
  financeBasePath = '/finance',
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

  // Active workspace tab: 'expenses' | 'budgets'
  const [activeTab, setActiveTab] = useState('expenses');

  // Projects list for selectors
  const [projects, setProjects] = useState([]);

  // Budget summary & project-wise financial overview
  const [budgetSummary, setBudgetSummary] = useState({
    projectsWithBudgets: 0,
    totalBudget: 0,
    totalExpenses: 0,
    netReceived: 0,
    availableBudget: 0,
  });
  const [projectOverview, setProjectOverview] = useState([]);
  const [selectedProjectSummary, setSelectedProjectSummary] = useState(null);
  const [loadingBudgets, setLoadingBudgets] = useState(false);

  // Expenses list & filters
  const [expenses, setExpenses] = useState([]);
  const [loadingExpenses, setLoadingExpenses] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [projectIdFilter, setProjectIdFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [fromDateFilter, setFromDateFilter] = useState('');
  const [toDateFilter, setToDateFilter] = useState('');

  // Export state
  const [exportingKey, setExportingKey] = useState(null);

  // Toast
  const [toast, setToast] = useState(null);

  // Budget Modal (Create / Edit)
  const [budgetModal, setBudgetModal] = useState({
    open: false,
    mode: 'create',
    data: createEmptyBudgetForm(),
    submitting: false,
  });

  // Expense Modal (Create / Edit)
  const [expenseModal, setExpenseModal] = useState({
    open: false,
    mode: 'create',
    expenseId: null,
    expenseCode: '',
    data: createEmptyExpenseForm(),
    submitting: false,
  });

  // Expense Detail Modal
  const [detailModal, setDetailModal] = useState({
    open: false,
    loading: false,
    expense: null,
  });

  // Expense Delete Modal
  const [deleteModal, setDeleteModal] = useState({
    open: false,
    expense: null,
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

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetch Projects list
  const fetchProjects = useCallback(async () => {
    try {
      const res = await api.get(projectsBasePath, {
        headers: getAuthHeaders(),
        params: { page: 0, size: 200 },
      });
      if (res.data?.success) {
        setProjects(res.data.data || res.data.projects || []);
      }
    } catch {
      // Non-blocking fallback
    }
  }, [projectsBasePath, getAuthHeaders]);

  // Fetch Budget Summary, Project Overview & Selected Project Summary
  const fetchBudgetsData = useCallback(async () => {
    setLoadingBudgets(true);
    try {
      const requests = [
        api.get(`${financeBasePath}/budgets/summary`, { headers: getAuthHeaders() }),
        api.get(`${financeBasePath}/budgets/projects`, { headers: getAuthHeaders() }),
      ];

      if (projectIdFilter) {
        requests.push(
          api
            .get(`${financeBasePath}/expenses/project/${projectIdFilter}/summary`, {
              headers: getAuthHeaders(),
            })
            .catch(() => null)
        );
      }

      const [sumRes, projOverRes, projSumRes] = await Promise.all(requests);

      if (sumRes?.data?.success && sumRes.data.data) {
        const d = sumRes.data.data;
        setBudgetSummary({
          projectsWithBudgets: Number(
            d.projectsWithBudgets ?? d.projects_with_budgets ?? d.totalProjects ?? 0
          ),
          totalBudget: Number(d.totalBudget ?? d.total_budget ?? 0),
          totalExpenses: Number(d.totalExpenses ?? d.total_expenses ?? 0),
          netReceived: Number(d.netReceived ?? d.net_received ?? 0),
          availableBudget: Number(d.availableBudget ?? d.available_budget ?? 0),
        });
      }

      if (projOverRes?.data?.success) {
        const rawRows = Array.isArray(projOverRes.data.data)
          ? projOverRes.data.data
          : projOverRes.data.projects || [];
        setProjectOverview(rawRows.map(normalizeOverviewRow));
      }

      if (projectIdFilter && projSumRes?.data?.success && projSumRes.data.data) {
        setSelectedProjectSummary(projSumRes.data.data);
      } else if (!projectIdFilter) {
        setSelectedProjectSummary(null);
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load budget overview');
      }
    } finally {
      setLoadingBudgets(false);
    }
  }, [financeBasePath, getAuthHeaders, projectIdFilter, handleUnauthorized, showToast]);

  // Fetch Expenses list
  const fetchExpenses = useCallback(async () => {
    setLoadingExpenses(true);
    try {
      const params = {};
      if (projectIdFilter) params.projectId = projectIdFilter;
      if (categoryFilter) params.category = categoryFilter;
      if (debouncedSearch) params.search = debouncedSearch;
      if (fromDateFilter) params.fromDate = fromDateFilter;
      if (toDateFilter) params.toDate = toDateFilter;

      const res = await api.get(`${financeBasePath}/expenses`, {
        headers: getAuthHeaders(),
        params,
      });

      if (res.data?.success) {
        const rawList = Array.isArray(res.data.data)
          ? res.data.data
          : res.data.expenses || [];
        setExpenses(rawList.map(normalizeExpenseRow));
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load expenses');
      }
    } finally {
      setLoadingExpenses(false);
    }
  }, [
    financeBasePath,
    getAuthHeaders,
    projectIdFilter,
    categoryFilter,
    debouncedSearch,
    fromDateFilter,
    toDateFilter,
    handleUnauthorized,
    showToast,
  ]);

  useEffect(() => {
    if (!verifying) {
      fetchProjects();
    }
  }, [verifying, fetchProjects]);

  useEffect(() => {
    if (!verifying) {
      fetchBudgetsData();
      fetchExpenses();
    }
  }, [verifying, fetchBudgetsData, fetchExpenses]);

  const refreshAll = () => {
    fetchProjects();
    fetchBudgetsData();
    fetchExpenses();
  };

  const projectMap = useMemo(() => {
    const map = {};
    projects.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [projects]);

  const filteredOverview = useMemo(() => {
    const q = debouncedSearch.toLowerCase();
    return projectOverview.filter((row) => {
      if (projectIdFilter && row.projectId !== projectIdFilter) return false;
      if (!q) return true;
      return (
        (row.projectName || '').toLowerCase().includes(q) ||
        (row.projectCode || '').toLowerCase().includes(q) ||
        (row.notes || '').toLowerCase().includes(q)
      );
    });
  }, [projectOverview, projectIdFilter, debouncedSearch]);

  const totalFilteredExpenseAmount = useMemo(
    () => expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [expenses]
  );

  // =========================================================
  // BUDGET HANDLERS
  // =========================================================

  const openCreateBudgetModal = (presetProjectId = '') => {
    setBudgetModal({
      open: true,
      mode: 'create',
      data: createEmptyBudgetForm(presetProjectId || projectIdFilter || ''),
      submitting: false,
    });
  };

  const openEditBudgetModal = (row) => {
    setBudgetModal({
      open: true,
      mode: 'edit',
      data: {
        projectId: row.projectId,
        budgetAmount: row.budgetAmount !== undefined ? String(row.budgetAmount) : '',
        notes: row.notes || '',
      },
      submitting: false,
    });
  };

  const handleBudgetSubmit = async (e) => {
    e.preventDefault();
    const { mode, data } = budgetModal;

    if (!data.projectId) {
      showToast('error', 'Please select a project.');
      return;
    }

    const amt = Number(data.budgetAmount);
    if (!Number.isFinite(amt) || amt < 0) {
      showToast('error', 'Budget amount must be zero or greater.');
      return;
    }

    setBudgetModal((prev) => ({ ...prev, submitting: true }));

    const payload = {
      projectId: data.projectId,
      budgetAmount: amt,
      notes: data.notes.trim() || null,
    };

    try {
      if (mode === 'edit') {
        const res = await api.put(
          `${financeBasePath}/budgets/${data.projectId}`,
          { budgetAmount: amt, notes: payload.notes },
          { headers: getAuthHeaders() }
        );
        showToast('success', res.data?.message || 'Project budget updated');
      } else {
        const res = await api.post(`${financeBasePath}/budgets`, payload, {
          headers: getAuthHeaders(),
        });
        showToast('success', res.data?.message || 'Project budget saved');
      }

      setBudgetModal((prev) => ({ ...prev, open: false, submitting: false }));
      fetchBudgetsData();
    } catch (err) {
      setBudgetModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to save project budget');
    }
  };

  // =========================================================
  // EXPENSE HANDLERS
  // =========================================================

  const openCreateExpenseModal = () => {
    setExpenseModal({
      open: true,
      mode: 'create',
      expenseId: null,
      expenseCode: '',
      data: createEmptyExpenseForm(projectIdFilter || ''),
      submitting: false,
    });
  };

  const openEditExpenseModal = async (exp) => {
    setExpenseModal({
      open: true,
      mode: 'edit',
      expenseId: exp.id,
      expenseCode: exp.expenseCode || '',
      data: {
        projectId: exp.projectId || '',
        title: exp.title || '',
        category: exp.category || 'MATERIALS',
        vendorName: exp.vendorName || '',
        expenseDate: exp.expenseDate ? String(exp.expenseDate).slice(0, 10) : todayISO(),
        amount: exp.amount !== undefined ? String(exp.amount) : '',
        taxAmount: exp.taxAmount !== undefined ? String(exp.taxAmount) : '0',
        paymentMethod: exp.paymentMethod || 'BANK_TRANSFER',
        description: exp.description || '',
      },
      submitting: false,
    });

    try {
      const res = await api.get(`${financeBasePath}/expenses/${exp.id}`, {
        headers: getAuthHeaders(),
      });
      const full = res.data?.data || res.data;
      if (full?.id) {
        const norm = normalizeExpenseRow(full);
        setExpenseModal((prev) => ({
          ...prev,
          expenseCode: norm.expenseCode || prev.expenseCode,
          data: {
            projectId: norm.projectId || '',
            title: norm.title || '',
            category: norm.category || 'MATERIALS',
            vendorName: norm.vendorName || '',
            expenseDate: norm.expenseDate ? String(norm.expenseDate).slice(0, 10) : todayISO(),
            amount: String(norm.amount ?? ''),
            taxAmount: String(norm.taxAmount ?? 0),
            paymentMethod: norm.paymentMethod || 'BANK_TRANSFER',
            description: norm.description || '',
          },
        }));
      }
    } catch {
      // Keep row values if detail call fails
    }
  };

  const handleExpenseSubmit = async (e) => {
    e.preventDefault();
    const { mode, expenseId, data } = expenseModal;

    if (!data.projectId) {
      showToast('error', 'Please select a project.');
      return;
    }
    if (!data.title.trim()) {
      showToast('error', 'Expense title is required.');
      return;
    }

    const amt = Number(data.amount);
    const tax = data.taxAmount !== '' ? Number(data.taxAmount) : 0;

    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('error', 'Expense amount must be greater than zero.');
      return;
    }
    if (!Number.isFinite(tax) || tax < 0) {
      showToast('error', 'Tax amount cannot be negative.');
      return;
    }

    setExpenseModal((prev) => ({ ...prev, submitting: true }));

    const payload = {
      projectId: data.projectId,
      title: data.title.trim(),
      category: data.category,
      vendorName: data.vendorName.trim() || null,
      expenseDate: data.expenseDate || todayISO(),
      amount: amt,
      taxAmount: tax,
      paymentMethod: data.paymentMethod,
      description: data.description.trim() || null,
    };

    try {
      if (mode === 'create') {
        const res = await api.post(`${financeBasePath}/expenses`, payload, {
          headers: getAuthHeaders(),
        });
        showToast('success', res.data?.message || 'Expense recorded successfully');
      } else {
        const res = await api.put(`${financeBasePath}/expenses/${expenseId}`, payload, {
          headers: getAuthHeaders(),
        });
        showToast('success', res.data?.message || 'Expense updated successfully');
      }

      setExpenseModal((prev) => ({ ...prev, open: false, submitting: false }));
      fetchExpenses();
      fetchBudgetsData();
    } catch (err) {
      setExpenseModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to save expense');
    }
  };

  const openExpenseDetail = async (exp) => {
    setDetailModal({ open: true, loading: true, expense: exp });
    try {
      const res = await api.get(`${financeBasePath}/expenses/${exp.id}`, {
        headers: getAuthHeaders(),
      });
      const full = res.data?.data || res.data;
      setDetailModal({
        open: true,
        loading: false,
        expense: full?.id ? normalizeExpenseRow(full) : exp,
      });
    } catch {
      setDetailModal({ open: true, loading: false, expense: exp });
    }
  };

  const handleDeleteExpense = async () => {
    const target = deleteModal.expense;
    if (!target) return;

    setDeleteModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await api.delete(`${financeBasePath}/expenses/${target.id}`, {
        headers: getAuthHeaders(),
      });
      showToast('success', res.data?.message || 'Expense deleted successfully');
      setDeleteModal({ open: false, expense: null, submitting: false });
      fetchExpenses();
      fetchBudgetsData();
    } catch (err) {
      setDeleteModal((prev) => ({ ...prev, submitting: false }));
      showToast('error', err?.response?.data?.message || 'Failed to delete expense');
    }
  };

  // =========================================================
  // EXPORT HANDLER
  // =========================================================

  const handleDownloadExport = async (endpointPath, filename, key, params = {}) => {
    setExportingKey(key);
    try {
      const response = await api.get(`${financeBasePath}${endpointPath}`, {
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
    setProjectIdFilter('');
    setCategoryFilter('');
    setFromDateFilter('');
    setToDateFilter('');
  };

  const handleSidebarSelect = (item) => {
    if (item.id === 'budget') return;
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
          Loading Budget &amp; Expenses Workspace...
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

        .sf-tabs-row {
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
          height: 35px;
          padding: 0 14px;
          border-radius: 999px;
          border: 1px solid #E2E8F0;
          background: #FFFFFF;
          font-size: 12.5px;
          font-weight: 700;
          color: #475569;
          display: inline-flex;
          align-items: center;
          gap: 7px;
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
          grid-template-columns: 1.7fr 1.2fr 1fr 0.9fr 0.9fr;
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

        .sf-project-summary-strip {
          margin: 0 22px 16px;
          padding: 12px 16px;
          border-radius: 12px;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 10px;
          font-size: 12px;
        }

        .sf-table-wrap {
          width: 100%;
          overflow-x: auto;
        }

        .sf-table {
          width: 100%;
          border-collapse: collapse;
          text-align: left;
          min-width: 980px;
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

        .sf-badge-pill {
          display: inline-flex;
          align-items: center;
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 700;
          background: #F1F5F9;
          color: #334155;
          border: 1px solid #CBD5E1;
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

        @media (max-width: 1100px) {
          .sf-filters-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .sf-project-summary-strip {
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
        activeId="budget"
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
              <h1 className="sf-page-title">Budget &amp; Expenses</h1>
              <p className="sf-page-sub">
                Allocate project budgets, track spending limits against net client receipts, and
                manage project expenses.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button type="button" onClick={refreshAll} className="sf-icon-btn" title="Refresh">
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateBudgetModal()}
              className="sf-icon-btn"
            >
              <SlidersHorizontal size={15} />
              <span>Set Budget</span>
            </button>
            <button
              type="button"
              onClick={openCreateExpenseModal}
              className="sf-primary-btn"
            >
              <Plus size={16} strokeWidth={2.5} />
              <span>New Expense</span>
            </button>
          </div>
        </header>

        <main className="sf-content-area">
          {/* KPI CARDS */}
          <section className="sf-kpi-grid">
            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Total Budget</span>
                <Wallet size={15} color="#2563EB" />
              </div>
              <div className="sf-kpi-val">{formatINR(budgetSummary.totalBudget)}</div>
              <div className="sf-kpi-sub">
                {budgetSummary.projectsWithBudgets} budgeted projects
              </div>
            </div>

            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Net Client Receipts</span>
                <IndianRupee size={15} color="#0284C7" />
              </div>
              <div className="sf-kpi-val">{formatINR(budgetSummary.netReceived)}</div>
              <div className="sf-kpi-sub">Caps project spending limit</div>
            </div>

            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Total Expenses</span>
                <ReceiptText size={15} color="#DC2626" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#B91C1C' }}>
                {formatINR(budgetSummary.totalExpenses)}
              </div>
              <div className="sf-kpi-sub">
                Filtered list: {formatINR(totalFilteredExpenseAmount)}
              </div>
            </div>

            <div className="sf-kpi-card">
              <div className="sf-kpi-head">
                <span>Available Budget</span>
                <CheckCircle2 size={15} color="#059669" />
              </div>
              <div className="sf-kpi-val" style={{ color: '#047857' }}>
                {formatINR(budgetSummary.availableBudget)}
              </div>
              <div className="sf-kpi-sub">Remaining spendable allocation</div>
            </div>
          </section>

          {/* TABS + EXPORT ACTIONS */}
          <div className="sf-tabs-row">
            <div className="sf-stage-pills">
              <button
                type="button"
                className={`sf-stage-chip ${activeTab === 'expenses' ? 'is-selected' : ''}`}
                onClick={() => setActiveTab('expenses')}
              >
                <ReceiptText size={14} />
                <span>Project Expenses ({expenses.length})</span>
              </button>
              <button
                type="button"
                className={`sf-stage-chip ${activeTab === 'budgets' ? 'is-selected' : ''}`}
                onClick={() => setActiveTab('budgets')}
              >
                <FolderKanban size={14} />
                <span>Project Budgets &amp; Overview ({projectOverview.length})</span>
              </button>
            </div>

            <div className="sf-export-group">
              <button
                type="button"
                disabled={exportingKey !== null}
                onClick={() =>
                  handleDownloadExport(
                    projectIdFilter
                      ? `/expenses/project/${projectIdFilter}/export/pdf`
                      : '/expenses/export/pdf',
                    projectIdFilter
                      ? `Project-${projectIdFilter}-Expenses.pdf`
                      : 'All-Project-Expenses.pdf',
                    'pdf',
                    projectIdFilter
                      ? {}
                      : {
                          category: categoryFilter || undefined,
                          search: debouncedSearch || undefined,
                          fromDate: fromDateFilter || undefined,
                          toDate: toDateFilter || undefined,
                        }
                  )
                }
                className="sf-icon-btn"
              >
                <Download size={14} />
                <span>{exportingKey === 'pdf' ? 'Exporting PDF...' : 'Export PDF'}</span>
              </button>

              <button
                type="button"
                disabled={exportingKey !== null}
                onClick={() =>
                  handleDownloadExport(
                    projectIdFilter
                      ? `/expenses/project/${projectIdFilter}/export/excel`
                      : '/expenses/export/excel',
                    projectIdFilter
                      ? `Project-${projectIdFilter}-Expenses.xlsx`
                      : 'All-Project-Expenses.xlsx',
                    'excel',
                    projectIdFilter
                      ? {}
                      : {
                          category: categoryFilter || undefined,
                          search: debouncedSearch || undefined,
                          fromDate: fromDateFilter || undefined,
                          toDate: toDateFilter || undefined,
                        }
                  )
                }
                className="sf-icon-btn"
              >
                <FileSpreadsheet size={14} />
                <span>{exportingKey === 'excel' ? 'Exporting Excel...' : 'Export Excel'}</span>
              </button>
            </div>
          </div>

          {/* MAIN WORKSPACE PANEL */}
          <section className="sf-panel">
            <div className="sf-panel-top-bar" />

            {/* FILTER TOOLBAR */}
            <div className="sf-toolbar">
              <div className="sf-toolbar-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A' }}>
                    {activeTab === 'expenses'
                      ? 'Expenses Ledger'
                      : 'Project-Wise Budget & Spending Overview'}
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
                    placeholder={
                      activeTab === 'expenses'
                        ? 'Search expense code, title, or vendor...'
                        : 'Search project code or name...'
                    }
                    className="sf-control has-icon"
                  />
                </div>

                <select
                  value={projectIdFilter}
                  onChange={(e) => setProjectIdFilter(e.target.value)}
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
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="sf-control"
                  disabled={activeTab === 'budgets'}
                >
                  <option value="">All Categories</option>
                  {EXPENSE_CATEGORY_OPTIONS.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </select>

                <input
                  type="date"
                  value={fromDateFilter}
                  onChange={(e) => setFromDateFilter(e.target.value)}
                  className="sf-control"
                  title="From expense date"
                  disabled={activeTab === 'budgets'}
                />

                <input
                  type="date"
                  value={toDateFilter}
                  onChange={(e) => setToDateFilter(e.target.value)}
                  className="sf-control"
                  title="To expense date"
                  disabled={activeTab === 'budgets'}
                />
              </div>
            </div>

            {/* SELECTED PROJECT EXPENSE SUMMARY BANNER */}
            {selectedProjectSummary && (
              <div className="sf-project-summary-strip">
                <div>
                  <div style={{ color: '#64748B', fontWeight: 700, fontSize: '11px' }}>
                    PROJECT BUDGET
                  </div>
                  <div style={{ fontWeight: 800, color: '#0F172A', marginTop: '2px' }}>
                    {formatINR(
                      selectedProjectSummary.budgetAmount ?? selectedProjectSummary.projectBudget
                    )}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#64748B', fontWeight: 700, fontSize: '11px' }}>
                    NET RECEIVED
                  </div>
                  <div style={{ fontWeight: 800, color: '#0F172A', marginTop: '2px' }}>
                    {formatINR(
                      selectedProjectSummary.netReceived ?? selectedProjectSummary.netAmountReceived
                    )}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#64748B', fontWeight: 700, fontSize: '11px' }}>
                    SPENDING LIMIT
                  </div>
                  <div style={{ fontWeight: 800, color: '#1E3A8A', marginTop: '2px' }}>
                    {formatINR(selectedProjectSummary.spendingLimit)}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#64748B', fontWeight: 700, fontSize: '11px' }}>
                    TOTAL EXPENSES
                  </div>
                  <div style={{ fontWeight: 800, color: '#B91C1C', marginTop: '2px' }}>
                    {formatINR(selectedProjectSummary.totalExpenses)}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#64748B', fontWeight: 700, fontSize: '11px' }}>
                    AVAILABLE TO SPEND
                  </div>
                  <div style={{ fontWeight: 800, color: '#047857', marginTop: '2px' }}>
                    {formatINR(selectedProjectSummary.availableAmount)}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 1: EXPENSES TABLE */}
            {activeTab === 'expenses' ? (
              <div className="sf-table-wrap">
                <table className="sf-table">
                  <thead>
                    <tr>
                      <th>Expense &amp; Category</th>
                      <th>Project</th>
                      <th>Vendor &amp; Payment</th>
                      <th>Amount</th>
                      <th>Date</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingExpenses ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: '44px 16px' }}>
                          <Loader2
                            size={24}
                            color="#1D4ED8"
                            style={{ animation: 'spin 0.85s linear infinite' }}
                          />
                          <div style={{ marginTop: '8px', color: '#64748B', fontWeight: 600 }}>
                            Loading expenses...
                          </div>
                        </td>
                      </tr>
                    ) : expenses.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: '48px 16px' }}>
                          <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '15px' }}>
                            No expenses found
                          </div>
                          <div style={{ color: '#64748B', fontSize: '13px', marginTop: '4px' }}>
                            Click New Expense to record a project expense within the spending limit.
                          </div>
                        </td>
                      </tr>
                    ) : (
                      expenses.map((exp) => {
                        const proj = exp.projectId ? projectMap[exp.projectId] : null;
                        const displayProject =
                          exp.projectName || proj?.projectName || proj?.projectCode || '—';
                        const grossTotal = Number(exp.amount || 0) + Number(exp.taxAmount || 0);

                        return (
                          <tr key={exp.id}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                                {exp.expenseCode && (
                                  <span className="sf-code-badge">{exp.expenseCode}</span>
                                )}
                                <span style={{ fontWeight: 700, color: '#0F172A' }}>{exp.title}</span>
                              </div>
                              <div style={{ marginTop: '4px' }}>
                                <span className="sf-badge-pill">
                                  {getCategoryLabel(exp.category)}
                                </span>
                              </div>
                            </td>

                            <td>
                              <div style={{ fontWeight: 700, color: '#1E3A8A', fontSize: '13px' }}>
                                {displayProject}
                              </div>
                              {(exp.projectCode || proj?.projectCode) && (
                                <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                                  {exp.projectCode || proj?.projectCode}
                                </div>
                              )}
                            </td>

                            <td>
                              <div style={{ fontWeight: 600, color: '#0F172A', fontSize: '13px' }}>
                                {exp.vendorName || '—'}
                              </div>
                              <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                                {exp.paymentMethod}
                              </div>
                            </td>

                            <td>
                              <div style={{ fontWeight: 800, color: '#0F172A', fontSize: '13.5px' }}>
                                {formatINR(exp.amount)}
                              </div>
                              {Number(exp.taxAmount || 0) > 0 && (
                                <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                                  + Tax {formatINR(exp.taxAmount)} (Total {formatINR(grossTotal)})
                                </div>
                              )}
                            </td>

                            <td style={{ fontSize: '12.5px', color: '#475569' }}>
                              {formatDate(exp.expenseDate)}
                            </td>

                            <td>
                              <div className="sf-row-actions" style={{ justifyContent: 'flex-end' }}>
                                <button
                                  type="button"
                                  onClick={() => openExpenseDetail(exp)}
                                  className="sf-act-btn"
                                  title="View Expense Details"
                                >
                                  <Eye size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditExpenseModal(exp)}
                                  className="sf-act-btn"
                                  title="Edit Expense"
                                >
                                  <Edit3 size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteModal({ open: true, expense: exp, submitting: false })
                                  }
                                  className="sf-act-btn is-danger"
                                  title="Delete Expense"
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
            ) : (
              /* TAB 2: PROJECT BUDGETS & FINANCIAL OVERVIEW TABLE */
              <div className="sf-table-wrap">
                <table className="sf-table">
                  <thead>
                    <tr>
                      <th>Project</th>
                      <th>Budget</th>
                      <th>Net Received</th>
                      <th>Spending Limit</th>
                      <th>Expenses</th>
                      <th>Available</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingBudgets ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', padding: '44px 16px' }}>
                          <Loader2
                            size={24}
                            color="#1D4ED8"
                            style={{ animation: 'spin 0.85s linear infinite' }}
                          />
                          <div style={{ marginTop: '8px', color: '#64748B', fontWeight: 600 }}>
                            Loading project financial overview...
                          </div>
                        </td>
                      </tr>
                    ) : filteredOverview.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', padding: '48px 16px' }}>
                          <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '15px' }}>
                            No project budgets found
                          </div>
                          <div style={{ color: '#64748B', fontSize: '13px', marginTop: '4px' }}>
                            Click Set Budget to allocate a budget to a project.
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredOverview.map((row) => (
                        <tr key={row.projectId}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                              {row.projectCode && (
                                <span className="sf-code-badge">{row.projectCode}</span>
                              )}
                              <span style={{ fontWeight: 700, color: '#0F172A' }}>
                                {row.projectName}
                              </span>
                            </div>
                            {row.notes && (
                              <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '3px' }}>
                                {row.notes}
                              </div>
                            )}
                          </td>

                          <td style={{ fontWeight: 700, color: '#0F172A' }}>
                            {formatINR(row.budgetAmount)}
                          </td>

                          <td style={{ fontWeight: 600, color: '#1E3A8A' }}>
                            {formatINR(row.netReceived)}
                          </td>

                          <td style={{ fontWeight: 700, color: '#1D4ED8' }}>
                            {formatINR(row.spendingLimit)}
                          </td>

                          <td style={{ fontWeight: 700, color: '#B91C1C' }}>
                            {formatINR(row.totalExpenses)}
                          </td>

                          <td style={{ fontWeight: 800, color: '#047857' }}>
                            {formatINR(row.availableAmount)}
                          </td>

                          <td>
                            <div className="sf-row-actions" style={{ justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                onClick={() => openEditBudgetModal(row)}
                                className="sf-act-btn"
                                title="Edit Project Budget"
                              >
                                <Edit3 size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setProjectIdFilter(row.projectId);
                                  setActiveTab('expenses');
                                }}
                                className="sf-act-btn"
                                title="View Project Expenses"
                              >
                                <ReceiptText size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </main>
      </div>

      {/* MOBILE FAB */}
      <button
        type="button"
        onClick={openCreateExpenseModal}
        className="sf-mobile-fab"
        aria-label="Create New Expense"
      >
        <span className="sf-mobile-fab-icon">
          <Plus size={18} strokeWidth={2.75} />
        </span>
        <span>New Expense</span>
      </button>

      {/* =========================================================
          1. SET / EDIT PROJECT BUDGET MODAL
         ========================================================= */}
      {budgetModal.open && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !budgetModal.submitting && setBudgetModal((p) => ({ ...p, open: false }))
          }
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <h3 className="sf-modal-title">
                {budgetModal.mode === 'edit' ? 'Update Project Budget' : 'Set Project Budget'}
              </h3>
              <button
                type="button"
                onClick={() => setBudgetModal((p) => ({ ...p, open: false }))}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleBudgetSubmit} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
                <div className="sf-field">
                  <label>Project *</label>
                  <select
                    required
                    disabled={budgetModal.mode === 'edit'}
                    value={budgetModal.data.projectId}
                    onChange={(e) =>
                      setBudgetModal((p) => ({
                        ...p,
                        data: { ...p.data, projectId: e.target.value },
                      }))
                    }
                    className="sf-control"
                  >
                    <option value="">Select a project...</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.projectCode ? `${p.projectCode} · ` : ''}
                        {p.projectName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sf-field">
                  <label>Budget Amount (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={budgetModal.data.budgetAmount}
                    onChange={(e) =>
                      setBudgetModal((p) => ({
                        ...p,
                        data: { ...p.data, budgetAmount: e.target.value },
                      }))
                    }
                    placeholder="200000"
                    className="sf-control"
                  />
                </div>

                <div className="sf-field">
                  <label>Budget Notes</label>
                  <textarea
                    value={budgetModal.data.notes}
                    onChange={(e) =>
                      setBudgetModal((p) => ({
                        ...p,
                        data: { ...p.data, notes: e.target.value },
                      }))
                    }
                    placeholder="Approved budget for furniture and installation"
                    className="sf-textarea"
                  />
                </div>
              </div>

              <div className="sf-modal-foot">
                <button
                  type="button"
                  disabled={budgetModal.submitting}
                  onClick={() => setBudgetModal((p) => ({ ...p, open: false }))}
                  className="sf-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={budgetModal.submitting} className="sf-primary-btn">
                  {budgetModal.submitting ? 'Saving...' : 'Save Budget'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          2. CREATE / EDIT EXPENSE MODAL
         ========================================================= */}
      {expenseModal.open && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !expenseModal.submitting && setExpenseModal((p) => ({ ...p, open: false }))
          }
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {expenseModal.mode === 'edit' && expenseModal.expenseCode && (
                  <span className="sf-code-badge">{expenseModal.expenseCode}</span>
                )}
                <h3 className="sf-modal-title">
                  {expenseModal.mode === 'create' ? 'Record Project Expense' : 'Edit Expense'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setExpenseModal((p) => ({ ...p, open: false }))}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleExpenseSubmit} style={{ display: 'contents' }}>
              <div className="sf-modal-body">
                <div className="sf-form-grid">
                  <div className="sf-field is-full">
                    <label>Project *</label>
                    <select
                      required
                      value={expenseModal.data.projectId}
                      onChange={(e) =>
                        setExpenseModal((p) => ({
                          ...p,
                          data: { ...p.data, projectId: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      <option value="">Select a project...</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.projectCode ? `${p.projectCode} · ` : ''}
                          {p.projectName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>Expense Title *</label>
                    <input
                      type="text"
                      required
                      value={expenseModal.data.title}
                      onChange={(e) =>
                        setExpenseModal((p) => ({
                          ...p,
                          data: { ...p.data, title: e.target.value },
                        }))
                      }
                      placeholder="Purchase of plywood"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Category *</label>
                    <select
                      value={expenseModal.data.category}
                      onChange={(e) =>
                        setExpenseModal((p) => ({
                          ...p,
                          data: { ...p.data, category: e.target.value },
                        }))
                      }
                      className="sf-control"
                    >
                      {EXPENSE_CATEGORY_OPTIONS.map((cat) => (
                        <option key={cat.value} value={cat.value}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sf-field">
                    <label>Vendor Name</label>
                    <input
                      type="text"
                      value={expenseModal.data.vendorName}
                      onChange={(e) =>
                        setExpenseModal((p) => ({
                          ...p,
                          data: { ...p.data, vendorName: e.target.value },
                        }))
                      }
                      placeholder="ABC Traders"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Expense Date *</label>
                    <input
                      type="date"
                      required
                      value={expenseModal.data.expenseDate}
                      onChange={(e) =>
                        setExpenseModal((p) => ({
                          ...p,
                          data: { ...p.data, expenseDate: e.target.value },
                        }))
                      }
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Amount (₹) *</label>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      required
                      value={expenseModal.data.amount}
                      onChange={(e) =>
                        setExpenseModal((p) => ({
                          ...p,
                          data: { ...p.data, amount: e.target.value },
                        }))
                      }
                      placeholder="25000"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field">
                    <label>Tax Amount (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={expenseModal.data.taxAmount}
                      onChange={(e) =>
                        setExpenseModal((p) => ({
                          ...p,
                          data: { ...p.data, taxAmount: e.target.value },
                        }))
                      }
                      placeholder="4500"
                      className="sf-control"
                    />
                  </div>

                  <div className="sf-field is-full">
                    <label>Payment Method *</label>
                    <select
                      value={expenseModal.data.paymentMethod}
                      onChange={(e) =>
                        setExpenseModal((p) => ({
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

                  <div className="sf-field is-full">
                    <label>Description</label>
                    <textarea
                      value={expenseModal.data.description}
                      onChange={(e) =>
                        setExpenseModal((p) => ({
                          ...p,
                          data: { ...p.data, description: e.target.value },
                        }))
                      }
                      placeholder="Plywood purchased for project"
                      className="sf-textarea"
                    />
                  </div>
                </div>
              </div>

              <div className="sf-modal-foot">
                <button
                  type="button"
                  disabled={expenseModal.submitting}
                  onClick={() => setExpenseModal((p) => ({ ...p, open: false }))}
                  className="sf-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={expenseModal.submitting} className="sf-primary-btn">
                  {expenseModal.submitting
                    ? 'Saving...'
                    : expenseModal.mode === 'create'
                    ? 'Create Expense'
                    : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          3. EXPENSE DETAIL MODAL
         ========================================================= */}
      {detailModal.open && detailModal.expense && (
        <div
          className="sf-modal-backdrop"
          onClick={() => setDetailModal({ open: false, loading: false, expense: null })}
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sf-panel-top-bar" />
            <div className="sf-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {detailModal.expense.expenseCode && (
                  <span className="sf-code-badge">{detailModal.expense.expenseCode}</span>
                )}
                <h3 className="sf-modal-title">{detailModal.expense.title}</h3>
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
                onClick={() => setDetailModal({ open: false, loading: false, expense: null })}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <div className="sf-form-grid">
                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    AMOUNT &amp; TAX
                  </div>
                  <div style={{ fontWeight: 800, fontSize: '15px', marginTop: '3px' }}>
                    {formatINR(detailModal.expense.amount)} (Tax:{' '}
                    {formatINR(detailModal.expense.taxAmount)})
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    CATEGORY &amp; METHOD
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '13px', marginTop: '3px' }}>
                    {getCategoryLabel(detailModal.expense.category)} ·{' '}
                    {detailModal.expense.paymentMethod}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    PROJECT
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '13px', marginTop: '3px', color: '#1D4ED8' }}>
                    {detailModal.expense.projectName ||
                      projectMap[detailModal.expense.projectId]?.projectName ||
                      '—'}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700 }}>
                    VENDOR &amp; DATE
                  </div>
                  <div style={{ fontWeight: 600, fontSize: '13px', marginTop: '3px' }}>
                    {detailModal.expense.vendorName || '—'} ·{' '}
                    {formatDate(detailModal.expense.expenseDate)}
                  </div>
                </div>

                {detailModal.expense.description && (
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
                      {detailModal.expense.description}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                onClick={() => {
                  const target = detailModal.expense;
                  setDetailModal({ open: false, loading: false, expense: null });
                  openEditExpenseModal(target);
                }}
                className="sf-btn-secondary"
              >
                Edit Expense
              </button>
              <button
                type="button"
                onClick={() => setDetailModal({ open: false, loading: false, expense: null })}
                className="sf-primary-btn"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          4. DELETE EXPENSE CONFIRMATION MODAL
         ========================================================= */}
      {deleteModal.open && deleteModal.expense && (
        <div
          className="sf-modal-backdrop"
          onClick={() =>
            !deleteModal.submitting &&
            setDeleteModal({ open: false, expense: null, submitting: false })
          }
        >
          <div className="sf-modal-card is-sm" onClick={(e) => e.stopPropagation()}>
            <div className="sf-modal-head">
              <h3 className="sf-modal-title">Delete Expense?</h3>
              <button
                type="button"
                onClick={() => setDeleteModal({ open: false, expense: null, submitting: false })}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <p style={{ margin: 0, fontSize: '14px', color: '#475569', lineHeight: 1.55 }}>
                Are you sure you want to delete{' '}
                <strong style={{ color: '#0F172A' }}>{deleteModal.expense.title}</strong> (
                {formatINR(deleteModal.expense.amount)})?
              </p>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={deleteModal.submitting}
                onClick={() => setDeleteModal({ open: false, expense: null, submitting: false })}
                className="sf-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteModal.submitting}
                onClick={handleDeleteExpense}
                className="sf-btn-danger"
              >
                {deleteModal.submitting ? 'Deleting...' : 'Delete Expense'}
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

export default BudgetAndExpensesPage;