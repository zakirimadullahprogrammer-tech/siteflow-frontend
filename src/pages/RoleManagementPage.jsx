// src/pages/RoleManagementPage.jsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  RefreshCw,
  ShieldPlus,
  Search,
  ShieldCheck,
  Shield,
  Lock,
  Users,
  Edit3,
  Power,
  Trash2,
  UserPlus,
  CheckCircle2,
  XCircle,
  Loader2,
  X,
  Check,
  AlertTriangle,
  Plus,
  Mail,
  Clock,
  Sliders,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const STANDARD_MODULES = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'leads', label: 'Leads' },
  { key: 'clients', label: 'Clients' },
  { key: 'quotations', label: 'Quotations' },
  { key: 'projects', label: 'Projects' },
  { key: 'invoices', label: 'Invoices' },
  { key: 'payments', label: 'Payment Receipts' },
  { key: 'refunds', label: 'Refunds' },
  { key: 'budgets', label: 'Budgets & Expenses' },
  { key: 'purchase_orders', label: 'Purchase Orders' },
  { key: 'vendors', label: 'Vendors' },
  { key: 'reports', label: 'Reports' },
  { key: 'users', label: 'Users' },
  { key: 'roles', label: 'Roles' },
  { key: 'settings', label: 'Company Settings' },
];

const STANDARD_ACTIONS = ['view', 'create', 'edit', 'delete', 'export'];

const STATUS_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'ACTIVE', label: 'Active Roles' },
  { value: 'INACTIVE', label: 'Inactive Roles' },
];

const TYPE_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All Types' },
  { value: 'SYSTEM', label: 'System Built-in' },
  { value: 'CUSTOM', label: 'Custom Roles' },
];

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

function normalizePermissionsMap(rawPerms) {
  if (!rawPerms || typeof rawPerms !== 'object' || Array.isArray(rawPerms)) {
    return {};
  }
  const clean = {};
  Object.entries(rawPerms).forEach(([modKey, actions]) => {
    const normalizedMod = String(modKey || '').trim().toLowerCase();
    if (!normalizedMod) return;
    if (Array.isArray(actions)) {
      const uniqueActions = Array.from(
        new Set(
          actions
            .map((a) => String(a || '').trim().toLowerCase())
            .filter(Boolean)
        )
      );
      if (uniqueActions.length > 0) {
        clean[normalizedMod] = uniqueActions;
      }
    }
  });
  return clean;
}

function extractPermissionRows(data) {
  const candidates = [data?.permissions, data?.data?.permissions, data?.data, data?.items];
  for (const value of candidates) if (Array.isArray(value)) return value;
  if (Array.isArray(data?.grouped)) return data.grouped.flatMap((g) => g.permissions || []);
  return [];
}
function permissionRowsToMap(rows, assignedOnly = false) {
  const result = {};
  rows.forEach((p) => {
    if (assignedOnly && p.assigned !== true && p.is_assigned !== true) return;
    const page = String(p.page_key ?? p.pageKey ?? '').toLowerCase();
    const action = String(p.permission_key ?? p.permissionKey ?? '').toLowerCase();
    if (!page || !action) return;
    (result[page] ||= []).push(action);
  });
  Object.keys(result).forEach((key) => { result[key] = [...new Set(result[key])]; });
  return result;
}

function normalizeRoleRecord(raw = {}) {
  return {
    id: raw.id ?? raw.roleId ?? raw.role_id,
    name: String(raw.name ?? '').toUpperCase(),
    description: raw.description ?? '',
    permissions: normalizePermissionsMap(raw.permissions),
    isSystem: Boolean(raw.isSystem ?? raw.is_system ?? false),
    isActive:
      raw.isActive !== undefined
        ? Boolean(raw.isActive)
        : raw.is_active !== undefined
        ? Boolean(raw.is_active)
        : true,
    assignedUsers: Number(raw.assignedUsers ?? raw.assigned_users ?? 0),
    createdAt: raw.createdAt ?? raw.created_at ?? '',
    updatedAt: raw.updatedAt ?? raw.updated_at ?? '',
  };
}

function countPermissionGrants(permissions = {}) {
  return Object.values(permissions).reduce(
    (sum, actions) => sum + (Array.isArray(actions) ? actions.length : 0),
    0
  );
}

export function RoleManagementPage({
  authBasePath = '/auth',
  rolesBasePath = '/roles',
  usersBasePath = '/users',
}) {
  const navigate = useNavigate();

  // Auth & Navigation State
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

  // Roles List & Filters -> GET /api/roles
  const [roles, setRoles] = useState([]);
  const [totalRolesCount, setTotalRolesCount] = useState(0);
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [permissionCatalogue, setPermissionCatalogue] = useState([]);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // ALL | ACTIVE | INACTIVE
  const [typeFilter, setTypeFilter] = useState('ALL'); // ALL | SYSTEM | CUSTOM

  // Create / Edit / View Role Modal -> GET /api/roles/:id, POST /api/roles, PUT /api/roles/:id
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [roleModalMode, setRoleModalMode] = useState('CREATE'); // CREATE | EDIT | VIEW
  const [activeRoleId, setActiveRoleId] = useState(null);
  const [loadingSingleRole, setLoadingSingleRole] = useState(false);
  const [roleForm, setRoleForm] = useState({
    name: '',
    description: '',
    permissions: {},
  });
  const [customModuleKey, setCustomModuleKey] = useState('');
  const [customActionInputs, setCustomActionInputs] = useState({});
  const [submittingRole, setSubmittingRole] = useState(false);

  // Activate / Deactivate Confirmation -> PATCH /api/roles/:id/status
  const [statusConfirmRole, setStatusConfirmRole] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Delete Confirmation -> DELETE /api/roles/:id
  const [deleteConfirmRole, setDeleteConfirmRole] = useState(null);
  const [deletingRole, setDeletingRole] = useState(false);

  // Assigned Users & Role Assignment Modal -> GET /api/roles/:id/users & PATCH /api/users/:id/role
  const [assignedUsersRole, setAssignedUsersRole] = useState(null);
  const [assignedUsersList, setAssignedUsersList] = useState([]);
  const [loadingAssignedUsers, setLoadingAssignedUsers] = useState(false);

  const [allUsersDirectory, setAllUsersDirectory] = useState([]);
  const [loadingUsersDirectory, setLoadingUsersDirectory] = useState(false);
  const [selectedUserIdToAssign, setSelectedUserIdToAssign] = useState('');
  const [assigningUserRole, setAssigningUserRole] = useState(false);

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
    }, 300);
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
  // API #1: GET /api/roles?search=...&status=ALL|ACTIVE|INACTIVE
  // =========================================================
  const fetchRoles = useCallback(async () => {
    setLoadingRoles(true);
    try {
      const params = {
        status: statusFilter,
      };
      if (debouncedSearch) {
        params.search = debouncedSearch;
      }

      const res = await api.get(rolesBasePath, {
        headers: getAuthHeaders(),
        params,
      });

      if (res.data?.success !== false) {
        const list = Array.isArray(res.data?.data) ? res.data.data : [];
        const normalized = list.map(normalizeRoleRecord);
        setRoles(normalized);
        setTotalRolesCount(Number(res.data?.total ?? normalized.length));
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load roles');
      }
    } finally {
      setLoadingRoles(false);
    }
  }, [rolesBasePath, statusFilter, debouncedSearch, getAuthHeaders, handleUnauthorized, showToast]);

  useEffect(() => {
    if (!verifying) {
      fetchRoles();
    }
  }, [verifying, fetchRoles]);

  useEffect(() => {
    if (verifying) return;
    let active = true;
    api.get('/permissions', { headers: getAuthHeaders() })
      .then((res) => { if (active) setPermissionCatalogue(extractPermissionRows(res.data)); })
      .catch((err) => {
        if (err?.response?.status === 401) handleUnauthorized();
        else showToast('error', err?.response?.data?.message || 'Failed to load permission catalogue');
      });
    return () => { active = false; };
  }, [verifying, getAuthHeaders, handleUnauthorized, showToast]);

  // Client-side type filter (ALL | SYSTEM | CUSTOM)
  const displayedRoles = useMemo(() => {
    if (typeFilter === 'SYSTEM') return roles.filter((r) => r.isSystem);
    if (typeFilter === 'CUSTOM') return roles.filter((r) => !r.isSystem);
    return roles;
  }, [roles, typeFilter]);

  const kpiStats = useMemo(() => {
    const total = roles.length;
    const systemCount = roles.filter((r) => r.isSystem).length;
    const customCount = roles.filter((r) => !r.isSystem).length;
    const activeCount = roles.filter((r) => r.isActive).length;
    return { total, systemCount, customCount, activeCount };
  }, [roles]);

  // =========================================================
  // Open Create / Edit / View Role Modal (API #2: GET /api/roles/:id)
  // =========================================================
  const openCreateRoleModal = () => {
    setRoleModalMode('CREATE');
    setActiveRoleId(null);
    setRoleForm({
      name: '',
      description: '',
      permissions: {},
    });
    setCustomModuleKey('');
    setCustomActionInputs({});
    setRoleModalOpen(true);
  };

  const openInspectOrEditRoleModal = async (roleRow) => {
    if (!roleRow?.id) return;
    const initial = normalizeRoleRecord(roleRow);
    const mode = initial.isSystem ? 'VIEW' : 'EDIT';

    setRoleModalMode(mode);
    setActiveRoleId(initial.id);
    setRoleForm({
      name: initial.name,
      description: initial.description,
      permissions: initial.permissions,
    });
    setCustomModuleKey('');
    setCustomActionInputs({});
    setRoleModalOpen(true);
    setLoadingSingleRole(true);

    try {
      const [roleRes, permissionsRes] = await Promise.all([
        api.get(`${rolesBasePath}/${initial.id}`, { headers: getAuthHeaders() }),
        api.get(`${rolesBasePath}/${initial.id}/permissions`, { headers: getAuthHeaders() }),
      ]);
      if (roleRes.data?.success && roleRes.data?.data) {
        const fresh = normalizeRoleRecord(roleRes.data.data);
        setRoleModalMode(fresh.isSystem ? 'VIEW' : 'EDIT');
        setRoleForm({
          name: fresh.name,
          description: fresh.description,
          permissions: permissionRowsToMap(extractPermissionRows(permissionsRes.data), true),
        });
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to fetch role details');
      }
    } finally {
      setLoadingSingleRole(false);
    }
  };

  // Permission Matrix Helpers
  const matrixModules = useMemo(() => {
    const keys = new Set([
      ...permissionCatalogue.map((p) => String(p.page_key ?? p.pageKey ?? '').toLowerCase()).filter(Boolean),
      ...Object.keys(roleForm.permissions || {}),
    ]);
    return Array.from(keys).map((key) => {
      const known = STANDARD_MODULES.find((m) => m.key === key);
      return { key, label: known?.label || key.replace(/_/g, ' ').replace(/\\b\\w/g, (ch) => ch.toUpperCase()), isExtra: !known };
    });
  }, [permissionCatalogue, roleForm.permissions]);

  const togglePermissionAction = (moduleKey, action) => {
    if (roleModalMode === 'VIEW') return;
    setRoleForm((prev) => {
      const currentActions = Array.isArray(prev.permissions[moduleKey])
        ? [...prev.permissions[moduleKey]]
        : [];
      const exists = currentActions.includes(action);
      const nextActions = exists
        ? currentActions.filter((a) => a !== action)
        : [...currentActions, action];

      const nextPermissions = { ...prev.permissions };
      if (nextActions.length === 0) {
        delete nextPermissions[moduleKey];
      } else {
        nextPermissions[moduleKey] = nextActions;
      }
      return { ...prev, permissions: nextPermissions };
    });
  };

  const toggleAllModuleActions = (moduleKey) => {
    if (roleModalMode === 'VIEW') return;
    setRoleForm((prev) => {
      const currentActions = prev.permissions[moduleKey] || [];
      const hasAllStandard = STANDARD_ACTIONS.every((a) => currentActions.includes(a));
      const nextPermissions = { ...prev.permissions };

      if (hasAllStandard) {
        delete nextPermissions[moduleKey];
      } else {
        nextPermissions[moduleKey] = Array.from(
          new Set([...currentActions, ...STANDARD_ACTIONS])
        );
      }
      return { ...prev, permissions: nextPermissions };
    });
  };

  const handleAddCustomModule = () => {
    if (roleModalMode === 'VIEW') return;
    const formattedKey = customModuleKey
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_')
      .replace(/[^a-z0-9_-]/g, '');

    if (!formattedKey) {
      showToast('error', 'Enter a valid module key (e.g., reports, inventory).');
      return;
    }

    setRoleForm((prev) => {
      if (prev.permissions[formattedKey]) return prev;
      return {
        ...prev,
        permissions: {
          ...prev.permissions,
          [formattedKey]: ['view'],
        },
      };
    });
    setCustomModuleKey('');
  };

  const handleAddCustomAction = (moduleKey) => {
    if (roleModalMode === 'VIEW') return;
    const rawVal = customActionInputs[moduleKey] || '';
    const formattedAction = rawVal
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_')
      .replace(/[^a-z0-9_-]/g, '');

    if (!formattedAction) return;

    setRoleForm((prev) => {
      const existing = prev.permissions[moduleKey] || [];
      return {
        ...prev,
        permissions: {
          ...prev.permissions,
          [moduleKey]: Array.from(new Set([...existing, formattedAction])),
        },
      };
    });
    setCustomActionInputs((prev) => ({ ...prev, [moduleKey]: '' }));
  };

  // =========================================================
  // API #3 & #4: POST /api/roles & PUT /api/roles/:id
  // =========================================================
  const handleSaveRole = async (e) => {
    e.preventDefault();
    if (submittingRole || roleModalMode === 'VIEW') return;

    const cleanName = roleForm.name.trim().toUpperCase().replace(/\s+/g, '_');
    if (!cleanName) {
      showToast('error', 'Role name is required.');
      return;
    }

    setSubmittingRole(true);
    try {
      const payload = {
        name: cleanName,
        description: roleForm.description.trim(),
        isActive: true,
      };
      let savedRoleId = activeRoleId;
      let successMessage;
      if (roleModalMode === 'EDIT' && activeRoleId) {
        const res = await api.put(`${rolesBasePath}/${activeRoleId}`, payload, {
          headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        });
        savedRoleId = res.data?.data?.id || activeRoleId;
        successMessage = res.data?.message || 'Role updated successfully.';
      } else {
        const res = await api.post(rolesBasePath, payload, {
          headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        });
        savedRoleId = res.data?.data?.id || res.data?.id;
        successMessage = res.data?.message || 'Role created successfully.';
      }
      if (!savedRoleId) throw new Error('Role saved, but the API did not return its ID.');

      const selectedPermissionIds = permissionCatalogue
        .filter((p) => {
          const page = String(p.page_key ?? p.pageKey ?? '').toLowerCase();
          const action = String(p.permission_key ?? p.permissionKey ?? '').toLowerCase();
          return (roleForm.permissions[page] || []).includes(action);
        })
        .map((p) => p.id)
        .filter(Boolean);

      await api.put(`${rolesBasePath}/${savedRoleId}/permissions`, {
        permissionIds: selectedPermissionIds,
      }, {
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      });
      showToast('success', successMessage);

      setRoleModalOpen(false);
      setActiveRoleId(null);
      fetchRoles();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else if (err?.response?.status === 409) {
        showToast(
          'error',
          err?.response?.data?.message || `Role "${cleanName}" already exists.`
        );
      } else {
        showToast(
          'error',
          err?.response?.data?.message || 'Failed to save role configuration'
        );
      }
    } finally {
      setSubmittingRole(false);
    }
  };

  // =========================================================
  // API #5: PATCH /api/roles/:id/status
  // =========================================================
  const handleConfirmToggleRoleStatus = async () => {
    if (!statusConfirmRole?.id || updatingStatus) return;

    const nextIsActive = !statusConfirmRole.isActive;
    setUpdatingStatus(true);

    try {
      const res = await api.patch(
        `${rolesBasePath}/${statusConfirmRole.id}/status`,
        { isActive: nextIsActive },
        {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
        }
      );

      showToast(
        'success',
        res.data?.message ||
          (nextIsActive ? 'Role activated successfully.' : 'Role deactivated successfully.')
      );

      // Keep the open assigned-users dialog in sync after activation/deactivation.
      setAssignedUsersRole((prev) =>
        prev && prev.id === statusConfirmRole.id
          ? { ...prev, isActive: nextIsActive }
          : prev
      );
      setStatusConfirmRole(null);
      fetchRoles();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast(
          'error',
          err?.response?.data?.message ||
            'Cannot update role status. Ensure no users are assigned before deactivating.'
        );
      }
    } finally {
      setUpdatingStatus(false);
    }
  };

  // =========================================================
  // API #6: DELETE /api/roles/:id (Allowed for both Custom & Built-in System roles)
  // =========================================================
  const handleConfirmDeleteRole = async () => {
    if (!deleteConfirmRole?.id || deletingRole) return;

    setDeletingRole(true);
    try {
      const res = await api.delete(`${rolesBasePath}/${deleteConfirmRole.id}`, {
        headers: getAuthHeaders(),
      });

      showToast('success', res.data?.message || 'Role deleted successfully.');
      setDeleteConfirmRole(null);
      fetchRoles();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast(
          'error',
          err?.response?.data?.message ||
            'Cannot delete role. Reassign all assigned users first.'
        );
      }
    } finally {
      setDeletingRole(false);
    }
  };

  // =========================================================
  // API: GET /api/roles/:id/users (returns data.users)
  // =========================================================
  const loadAssignedUsersForRole = useCallback(
    async (roleId) => {
      if (!roleId) return;
      setLoadingAssignedUsers(true);
      try {
        const res = await api.get(`${rolesBasePath}/${roleId}/users`, {
          headers: getAuthHeaders(),
        });
        // RolesAndPermissionsManagement.js returns:
        // { success: true, data: { role, users: [...], total } }
        // Keep support for older APIs that returned data as an array.
        const responseData = res.data?.data;
        const list = Array.isArray(responseData)
          ? responseData
          : Array.isArray(responseData?.users)
          ? responseData.users
          : Array.isArray(res.data?.users)
          ? res.data.users
          : [];

        setAssignedUsersList(
          list.map((u) => ({
            id: u.id,
            name: u.name ?? 'Unnamed User',
            email: u.email ?? '',
            isActive:
              u.isActive !== undefined
                ? Boolean(u.isActive)
                : u.is_active !== undefined
                ? Boolean(u.is_active)
                : true,
            createdAt: u.createdAt ?? u.created_at ?? '',
          }))
        );
      } catch (err) {
        if (err?.response?.status === 401) {
          handleUnauthorized();
        } else {
          showToast('error', err?.response?.data?.message || 'Failed to load assigned users');
        }
      } finally {
        setLoadingAssignedUsers(false);
      }
    },
    [rolesBasePath, getAuthHeaders, handleUnauthorized, showToast]
  );

  const loadAllUsersDirectory = useCallback(async () => {
    setLoadingUsersDirectory(true);
    try {
      const res = await api.get(usersBasePath, {
        headers: getAuthHeaders(),
        params: { page: 0, size: 100, status: 'ACTIVE', role: 'ALL' },
      });
      const list = Array.isArray(res.data?.data) ? res.data.data : [];
      setAllUsersDirectory(
        list.map((u) => ({
          id: u.id,
          name: u.name ?? 'Unnamed User',
          email: u.email ?? '',
          role: String(u.role ?? '').toUpperCase(),
        }))
      );
    } catch {
      // Optional directory enrichment for quick assignment dropdown
    } finally {
      setLoadingUsersDirectory(false);
    }
  }, [usersBasePath, getAuthHeaders]);

  const openAssignedUsersModal = (roleRow) => {
    const normalized = normalizeRoleRecord(roleRow);
    setAssignedUsersRole(normalized);
    setAssignedUsersList([]);
    setSelectedUserIdToAssign('');
    loadAssignedUsersForRole(normalized.id);
    if (normalized.isActive) {
      loadAllUsersDirectory();
    }
  };

  const handleAssignUserToRole = async (e) => {
    e.preventDefault();
    showToast('error', 'Assign users through Users Management; this backend has no PATCH /users/:id/role endpoint.');
  };

  const assignableUsers = useMemo(() => {
    const alreadyIds = new Set(assignedUsersList.map((u) => String(u.id)));
    return allUsersDirectory.filter((u) => !alreadyIds.has(String(u.id)));
  }, [allUsersDirectory, assignedUsersList]);

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('ALL');
    setTypeFilter('ALL');
  };

  const hasActiveFilters = Boolean(
    debouncedSearch || statusFilter !== 'ALL' || typeFilter !== 'ALL'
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
          Loading Roles & Permissions Matrix...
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
          font-size: clamp(1.05rem, 1.8vw, 1.38rem);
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

        .sf-code-badge {
          display: inline-block;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 11px;
          font-weight: 800;
          color: #1D4ED8;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
          padding: 2px 8px;
          border-radius: 6px;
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

        /* KPI GRID (4 CARDS) */
        .sf-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 14px;
        }

        .sf-kpi-card {
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 16px;
          padding: 15px 18px;
          box-shadow: 0 10px 26px -16px rgba(15, 23, 42, 0.08);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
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

        .sf-kpi-label {
          font-size: 11.5px;
          font-weight: 700;
          color: #64748B;
          text-transform: uppercase;
          letter-spacing: 0.03em;
        }

        .sf-kpi-val {
          font-size: 24px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
          margin-top: 3px;
          line-height: 1.1;
        }

        .sf-kpi-icon {
          width: 42px;
          height: 42px;
          border-radius: 12px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        /* MAIN PANEL */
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
          grid-template-columns: minmax(220px, 2fr) repeat(2, minmax(150px, 1fr)) auto;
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
          height: 40px;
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

        .sf-control:disabled {
          opacity: 0.65;
          cursor: not-allowed;
        }

        /* ROLES GRID */
        .sf-roles-grid {
          padding: 20px;
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
        }

        .sf-role-card {
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 18px;
          padding: 18px 20px;
          box-shadow: 0 10px 26px -18px rgba(15, 23, 42, 0.1);
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 14px;
          transition: border-color 0.18s ease, box-shadow 0.18s ease;
        }

        .sf-role-card:hover {
          border-color: #93C5FD;
          box-shadow: 0 16px 32px -18px rgba(29, 78, 216, 0.2);
        }

        .sf-role-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 10px;
        }

        .sf-role-title-row {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .sf-role-name {
          margin: 0;
          font-size: 16px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.015em;
        }

        .sf-badge {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 2.5px 9px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 800;
          letter-spacing: 0.02em;
          border: 1px solid transparent;
          white-space: nowrap;
        }

        .sf-perm-pills {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }

        .sf-perm-chip {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 9px;
          border-radius: 8px;
          background: #F8FAFC;
          border: 1px solid #E2E8F0;
          font-size: 11.5px;
          color: #1E293B;
        }

        .sf-role-foot {
          padding-top: 12px;
          border-top: 1px solid #F1F5F9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }

        .sf-users-trigger {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          height: 32px;
          padding: 0 11px;
          border-radius: 9px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
          font-size: 12px;
          font-weight: 700;
          color: #1E293B;
          cursor: pointer;
          transition: all 0.15s ease;
        }

        .sf-users-trigger:hover {
          background: #EFF6FF;
          border-color: #93C5FD;
          color: #1D4ED8;
        }

        .sf-act-group {
          display: flex;
          align-items: center;
          gap: 6px;
        }

        .sf-act-btn {
          width: 32px;
          height: 32px;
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
          color: #B91C1C;
        }

        .sf-act-btn.is-success:hover:not(:disabled) {
          background: #ECFDF5;
          border-color: #A7F3D0;
          color: #047857;
        }

        .sf-act-btn:disabled {
          opacity: 0.38;
          cursor: not-allowed;
        }

        /* MODAL */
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
          max-width: 780px;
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

        .sf-field {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }

        .sf-field label {
          font-size: 12px;
          font-weight: 700;
          color: #334155;
        }

        /* PERMISSION MATRIX TABLE */
        .sf-matrix-wrap {
          border: 1px solid #E2E8F0;
          border-radius: 14px;
          overflow-x: auto;
        }

        .sf-matrix-table {
          width: 100%;
          border-collapse: collapse;
          min-width: 620px;
        }

        .sf-matrix-table th {
          padding: 10px 12px;
          font-size: 11px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #64748B;
          background: #F8FAFC;
          border-bottom: 1px solid #E2E8F0;
          text-align: center;
        }

        .sf-matrix-table th:first-child {
          text-align: left;
        }

        .sf-matrix-table td {
          padding: 9px 12px;
          font-size: 12.5px;
          border-bottom: 1px solid #F1F5F9;
          text-align: center;
          vertical-align: middle;
        }

        .sf-matrix-table td:first-child {
          text-align: left;
        }

        .sf-matrix-table tbody tr:last-child td {
          border-bottom: none;
        }

        .sf-matrix-table tbody tr:hover {
          background: #F8FAFC;
        }

        .sf-check-box {
          width: 22px;
          height: 22px;
          border-radius: 6px;
          border: 1.5px solid #CBD5E1;
          background: #FFFFFF;
          color: #FFFFFF;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.14s ease;
        }

        .sf-check-box.is-checked {
          background: #2563EB;
          border-color: #2563EB;
        }

        .sf-check-box:disabled {
          cursor: default;
          opacity: 0.85;
        }

        /* ASSIGNED USER ROW */
        .sf-assigned-row {
          padding: 11px 14px;
          border-radius: 12px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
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
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .sf-roles-grid {
            grid-template-columns: 1fr;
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
            grid-template-columns: 1fr;
          }
          .sf-filter-bar {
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
        activeId="roles"
        onLogout={handleLogout}
        user={currentUser}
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
                <h1 className="sf-page-title">Roles & Access Control</h1>
                <span className="sf-code-badge">RBAC MATRIX</span>
              </div>
              <p className="sf-page-sub">
                Define custom roles, configure module-level action permissions, and assign roles to SiteFlow users.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button
              type="button"
              disabled={loadingRoles}
              onClick={fetchRoles}
              className="sf-icon-btn"
              title="Refresh roles"
            >
              <RefreshCw
                size={15}
                style={loadingRoles ? { animation: 'spin 0.85s linear infinite' } : undefined}
              />
              <span>Refresh</span>
            </button>

            <button type="button" onClick={openCreateRoleModal} className="sf-primary-btn">
              <ShieldPlus size={16} />
              <span>Create Role</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {/* KPI SUMMARY CARDS */}
          <section className="sf-kpi-grid">
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setTypeFilter('ALL');
              }}
              className={`sf-kpi-card ${
                statusFilter === 'ALL' && typeFilter === 'ALL' ? 'is-selected' : ''
              }`}
            >
              <div>
                <div className="sf-kpi-label">Total Roles</div>
                <div className="sf-kpi-val">{totalRolesCount || kpiStats.total}</div>
              </div>
              <span
                className="sf-kpi-icon"
                style={{ backgroundColor: '#EFF6FF', color: '#1D4ED8' }}
              >
                <ShieldCheck size={20} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTypeFilter('SYSTEM')}
              className={`sf-kpi-card ${typeFilter === 'SYSTEM' ? 'is-selected' : ''}`}
            >
              <div>
                <div className="sf-kpi-label">System Roles</div>
                <div className="sf-kpi-val" style={{ color: '#3730A3' }}>
                  {kpiStats.systemCount}
                </div>
              </div>
              <span
                className="sf-kpi-icon"
                style={{ backgroundColor: '#EEF2FF', color: '#3730A3' }}
              >
                <Lock size={20} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTypeFilter('CUSTOM')}
              className={`sf-kpi-card ${typeFilter === 'CUSTOM' ? 'is-selected' : ''}`}
            >
              <div>
                <div className="sf-kpi-label">Custom Roles</div>
                <div className="sf-kpi-val" style={{ color: '#0E7490' }}>
                  {kpiStats.customCount}
                </div>
              </div>
              <span
                className="sf-kpi-icon"
                style={{ backgroundColor: '#ECFEFF', color: '#0891B2' }}
              >
                <Sliders size={20} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('ACTIVE')}
              className={`sf-kpi-card ${statusFilter === 'ACTIVE' ? 'is-selected' : ''}`}
            >
              <div>
                <div className="sf-kpi-label">Active Roles</div>
                <div className="sf-kpi-val" style={{ color: '#047857' }}>
                  {kpiStats.activeCount}
                </div>
              </div>
              <span
                className="sf-kpi-icon"
                style={{ backgroundColor: '#ECFDF5', color: '#059669' }}
              >
                <Shield size={20} />
              </span>
            </button>
          </section>

          {/* MAIN ROLES PANEL */}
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
                  placeholder="Search by role name or description..."
                  className="sf-control has-icon"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="sf-control"
                aria-label="Filter by role status"
              >
                {STATUS_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="sf-control"
                aria-label="Filter by role type"
              >
                {TYPE_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="sf-icon-btn"
                  style={{ height: '40px' }}
                >
                  <X size={14} />
                  <span>Clear</span>
                </button>
              ) : (
                <div />
              )}
            </div>

            {/* ROLES CARDS GRID */}
            {loadingRoles ? (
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
                <span>Loading roles and permission definitions...</span>
              </div>
            ) : displayedRoles.length === 0 ? (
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
                <ShieldCheck size={30} color="#94A3B8" />
                <div style={{ fontSize: '15px', fontWeight: 700, color: '#0F172A' }}>
                  No roles found
                </div>
                <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                  {hasActiveFilters
                    ? 'Try clearing your search or status filter.'
                    : 'Create your first custom role to configure granular permissions.'}
                </div>
              </div>
            ) : (
              <div className="sf-roles-grid">
                {displayedRoles.map((role) => {
                  const moduleEntries = Object.entries(role.permissions || {});
                  const grantCount = countPermissionGrants(role.permissions);

                  return (
                    <article key={role.id} className="sf-role-card">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <div className="sf-role-head">
                          <div>
                            <div className="sf-role-title-row">
                              <h3 className="sf-role-name">{role.name}</h3>

                              {role.isSystem ? (
                                <span
                                  className="sf-badge"
                                  style={{
                                    backgroundColor: '#EEF2FF',
                                    color: '#3730A3',
                                    borderColor: '#C7D2FE',
                                  }}
                                >
                                  <Lock size={11} />
                                  <span>SYSTEM</span>
                                </span>
                              ) : (
                                <span
                                  className="sf-badge"
                                  style={{
                                    backgroundColor: '#ECFEFF',
                                    color: '#0E7490',
                                    borderColor: '#A5F3FC',
                                  }}
                                >
                                  <span>CUSTOM</span>
                                </span>
                              )}

                              <span
                                className="sf-badge"
                                style={
                                  role.isActive
                                    ? {
                                        backgroundColor: '#ECFDF5',
                                        color: '#047857',
                                        borderColor: '#A7F3D0',
                                      }
                                    : {
                                        backgroundColor: '#FEF2F2',
                                        color: '#B91C1C',
                                        borderColor: '#FECACA',
                                      }
                                }
                              >
                                {role.isActive ? 'ACTIVE' : 'INACTIVE'}
                              </span>
                            </div>

                            <p
                              style={{
                                margin: '5px 0 0 0',
                                fontSize: '13px',
                                color: '#64748B',
                                lineHeight: 1.45,
                              }}
                            >
                              {role.description || 'No description provided for this role.'}
                            </p>
                          </div>
                        </div>

                        {/* Permissions Summary */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                          <div
                            style={{
                              fontSize: '11px',
                              fontWeight: 800,
                              textTransform: 'uppercase',
                              letterSpacing: '0.04em',
                              color: '#64748B',
                            }}
                          >
                            Module Permissions ({moduleEntries.length} modules · {grantCount} grants)
                          </div>

                          {moduleEntries.length === 0 ? (
                            <div style={{ fontSize: '12px', color: '#94A3B8' }}>
                              No explicit module permissions configured.
                            </div>
                          ) : (
                            <div className="sf-perm-pills">
                              {moduleEntries.slice(0, 6).map(([modKey, actions]) => (
                                <span key={modKey} className="sf-perm-chip">
                                  <strong style={{ color: '#0F172A' }}>{modKey}:</strong>
                                  <span style={{ color: '#475569' }}>
                                    {Array.isArray(actions) ? actions.join(', ') : ''}
                                  </span>
                                </span>
                              ))}
                              {moduleEntries.length > 6 && (
                                <span
                                  className="sf-perm-chip"
                                  style={{
                                    backgroundColor: '#EFF6FF',
                                    borderColor: '#BFDBFE',
                                    color: '#1D4ED8',
                                    fontWeight: 700,
                                  }}
                                >
                                  +{moduleEntries.length - 6} more modules
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Card Footer: Assigned Users & Actions */}
                      <div className="sf-role-foot">
                        <button
                          type="button"
                          onClick={() => openAssignedUsersModal(role)}
                          className="sf-users-trigger"
                          title="View assigned users & assign role"
                        >
                          <Users size={14} color="#2563EB" />
                          <span>
                            {role.assignedUsers}{' '}
                            {role.assignedUsers === 1 ? 'assigned user' : 'assigned users'}
                          </span>
                        </button>

                        <div className="sf-act-group">
                          {/* Assign Users -> GET /api/roles/:id/users & PATCH /api/users/:id/role */}
                          <button
                            type="button"
                            onClick={() => openAssignedUsersModal(role)}
                            className="sf-act-btn"
                            title="Manage assigned users"
                          >
                            <UserPlus size={14} />
                          </button>

                          {/* View / Edit Role -> GET /api/roles/:id & PUT /api/roles/:id */}
                          <button
                            type="button"
                            onClick={() => openInspectOrEditRoleModal(role)}
                            className="sf-act-btn"
                            title={
                              role.isSystem
                                ? 'View system role permissions (Read-only)'
                                : 'Edit role & permissions'
                            }
                          >
                            {role.isSystem ? <Shield size={14} /> : <Edit3 size={14} />}
                          </button>

                          {/* Activate / Deactivate -> PATCH /api/roles/:id/status */}
                          <button
                            type="button"
                            // System roles may be activated, but remain protected from deactivation.
                            disabled={
                              role.isActive && (role.isSystem || role.assignedUsers > 0)
                            }
                            onClick={() => setStatusConfirmRole(role)}
                            className={`sf-act-btn ${
                              role.isActive ? 'is-danger' : 'is-success'
                            }`}
                            title={
                              role.isActive && role.isSystem
                                ? 'System roles cannot be deactivated'
                                : role.isActive && role.assignedUsers > 0
                                ? 'Cannot deactivate while users are assigned'
                                : role.isActive
                                ? 'Deactivate role'
                                : 'Activate role'
                            }
                          >
                            <Power size={14} />
                          </button>

                          {/* Delete Role -> DELETE /api/roles/:id (Allowed for both built-in and custom roles when unassigned) */}
                          <button
                            type="button"
                            disabled={role.assignedUsers > 0}
                            onClick={() => setDeleteConfirmRole(role)}
                            className="sf-act-btn is-danger"
                            title={
                              role.assignedUsers > 0
                                ? 'Reassign users before deleting this role'
                                : role.isSystem
                                ? 'Delete built-in role'
                                : 'Delete custom role'
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* MOBILE FLOATING CREATE BUTTON */}
      <button type="button" onClick={openCreateRoleModal} className="sf-mobile-fab">
        <ShieldPlus size={18} />
        <span>Create Role</span>
      </button>

      {/* =========================================================
          CREATE / EDIT / VIEW ROLE MODAL (POST & PUT /api/roles)
         ========================================================= */}
      {roleModalOpen && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingRole) setRoleModalOpen(false);
          }}
        >
          <form className="sf-modal-card" onSubmit={handleSaveRole}>
            <div className="sf-modal-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h2 style={{ margin: 0, fontSize: '16.5px', fontWeight: 800, color: '#0F172A' }}>
                    {roleModalMode === 'CREATE'
                      ? 'Create Custom Role'
                      : roleModalMode === 'EDIT'
                      ? `Edit Role — ${roleForm.name}`
                      : `System Role — ${roleForm.name}`}
                  </h2>
                  {roleModalMode === 'VIEW' && (
                    <span className="sf-code-badge">READ-ONLY SYSTEM ROLE</span>
                  )}
                </div>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748B' }}>
                  {roleModalMode === 'VIEW'
                    ? 'System roles are protected and cannot be modified.'
                    : 'Role names are automatically normalized to uppercase. Select allowed actions per module.'}
                </p>
              </div>

              <button
                type="button"
                disabled={submittingRole}
                onClick={() => setRoleModalOpen(false)}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              {loadingSingleRole && (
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
                  <span>Loading latest role permissions...</span>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: '12px' }}>
                <div className="sf-field">
                  <label>Role Name * (Auto-Uppercase)</label>
                  <input
                    type="text"
                    required
                    disabled={roleModalMode === 'VIEW'}
                    value={roleForm.name}
                    onChange={(e) =>
                      setRoleForm((p) => ({
                        ...p,
                        name: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="ACCOUNTANT"
                    className="sf-control"
                  />
                </div>

                <div className="sf-field">
                  <label>Description</label>
                  <input
                    type="text"
                    disabled={roleModalMode === 'VIEW'}
                    value={roleForm.description}
                    onChange={(e) =>
                      setRoleForm((p) => ({ ...p, description: e.target.value }))
                    }
                    placeholder="Manages invoices, payments and financial records"
                    className="sf-control"
                  />
                </div>
              </div>

              {/* PERMISSIONS MATRIX */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ fontSize: '12px', fontWeight: 800, color: '#334155' }}>
                    Module Permissions Matrix ({countPermissionGrants(roleForm.permissions)}{' '}
                    selected)
                  </span>

                  {roleModalMode !== 'VIEW' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <input
                        type="text"
                        value={customModuleKey}
                        onChange={(e) => setCustomModuleKey(e.target.value)}
                        placeholder="Add custom module key..."
                        className="sf-control"
                        style={{ height: '32px', width: '185px', fontSize: '12px' }}
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomModule}
                        className="sf-icon-btn"
                        style={{ height: '32px', padding: '0 10px', fontSize: '12px' }}
                      >
                        <Plus size={13} />
                        <span>Module</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="sf-matrix-wrap">
                  <table className="sf-matrix-table">
                    <thead>
                      <tr>
                        <th>Module</th>
                        {STANDARD_ACTIONS.map((act) => (
                          <th key={act}>{act}</th>
                        ))}
                        <th>Custom / Extra Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matrixModules.map((mod) => {
                        const modActions = roleForm.permissions[mod.key] || [];
                        const extraActions = modActions.filter(
                          (a) => !STANDARD_ACTIONS.includes(a)
                        );

                        return (
                          <tr key={mod.key}>
                            <td>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '8px',
                                }}
                              >
                                <div>
                                  <div style={{ fontWeight: 700, color: '#0F172A' }}>
                                    {mod.label}
                                  </div>
                                  <div
                                    style={{
                                      fontSize: '10.5px',
                                      fontFamily: 'monospace',
                                      color: '#64748B',
                                    }}
                                  >
                                    {mod.key}
                                  </div>
                                </div>

                                {roleModalMode !== 'VIEW' && (
                                  <button
                                    type="button"
                                    onClick={() => toggleAllModuleActions(mod.key)}
                                    style={{
                                      background: 'none',
                                      border: 'none',
                                      fontSize: '11px',
                                      fontWeight: 700,
                                      color: '#2563EB',
                                      cursor: 'pointer',
                                      padding: 0,
                                    }}
                                  >
                                    Toggle All
                                  </button>
                                )}
                              </div>
                            </td>

                            {Array.from(new Set([
                              ...permissionCatalogue
                                .filter((p) => String(p.page_key ?? p.pageKey ?? '').toLowerCase() === mod.key)
                                .map((p) => String(p.permission_key ?? p.permissionKey ?? '').toLowerCase()),
                              ...modActions,
                            ])).map((act) => {
                              const checked = modActions.includes(act);
                              return (
                                <td key={act}>
                                  <button
                                    type="button"
                                    disabled={roleModalMode === 'VIEW'}
                                    onClick={() => togglePermissionAction(mod.key, act)}
                                    className={`sf-check-box ${checked ? 'is-checked' : ''}`}
                                    aria-label={`${mod.label} ${act}`}
                                  >
                                    {checked && <Check size={13} strokeWidth={3} />}
                                  </button>
                                </td>
                              );
                            })}

                            <td>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: '4px',
                                  flexWrap: 'wrap',
                                }}
                              >
                                {extraActions.map((ext) => (
                                  <span
                                    key={ext}
                                    className="sf-code-badge"
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                    }}
                                  >
                                    <span>{ext}</span>
                                    {roleModalMode !== 'VIEW' && (
                                      <button
                                        type="button"
                                        onClick={() => togglePermissionAction(mod.key, ext)}
                                        style={{
                                          background: 'none',
                                          border: 'none',
                                          padding: 0,
                                          cursor: 'pointer',
                                          color: '#1D4ED8',
                                          display: 'inline-flex',
                                        }}
                                      >
                                        <X size={11} />
                                      </button>
                                    )}
                                  </span>
                                ))}

                                {roleModalMode !== 'VIEW' && (
                                  <div style={{ display: 'inline-flex', gap: '3px' }}>
                                    <input
                                      type="text"
                                      value={customActionInputs[mod.key] || ''}
                                      onChange={(e) =>
                                        setCustomActionInputs((prev) => ({
                                          ...prev,
                                          [mod.key]: e.target.value,
                                        }))
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleAddCustomAction(mod.key);
                                        }
                                      }}
                                      placeholder="+action"
                                      className="sf-control"
                                      style={{
                                        height: '26px',
                                        width: '74px',
                                        fontSize: '11px',
                                        padding: '0 6px',
                                      }}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleAddCustomAction(mod.key)}
                                      className="sf-act-btn"
                                      style={{ width: '26px', height: '26px' }}
                                      title="Add custom action"
                                    >
                                      <Plus size={12} />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={submittingRole}
                onClick={() => setRoleModalOpen(false)}
                className="sf-icon-btn"
              >
                {roleModalMode === 'VIEW' ? 'Close' : 'Cancel'}
              </button>

              {roleModalMode !== 'VIEW' && (
                <button type="submit" disabled={submittingRole} className="sf-primary-btn">
                  {submittingRole ? (
                    <Loader2 size={15} style={{ animation: 'spin 0.85s linear infinite' }} />
                  ) : (
                    <CheckCircle2 size={15} />
                  )}
                  <span>
                    {submittingRole
                      ? 'Saving...'
                      : roleModalMode === 'EDIT'
                      ? 'Save Role Changes'
                      : 'Create Role'}
                  </span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* =========================================================
          ASSIGNED USERS & ROLE ASSIGNMENT MODAL (GET /roles/:id/users)
         ========================================================= */}
      {assignedUsersRole && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !assigningUserRole) {
              setAssignedUsersRole(null);
            }
          }}
        >
          <div className="sf-modal-card" style={{ maxWidth: '640px' }}>
            <div className="sf-modal-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                    Assigned Users — {assignedUsersRole.name}
                  </h2>
                  <span className="sf-code-badge">{assignedUsersList.length} USERS</span>
                </div>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748B' }}>
                  View users holding this role or assign this role directly to an active user.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setAssignedUsersRole(null)}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              {/* Assign User Form -> PATCH /api/users/:id/role */}
              {assignedUsersRole.isActive ? (
                <form
                  onSubmit={handleAssignUserToRole}
                  style={{
                    padding: '13px 15px',
                    borderRadius: '14px',
                    background: '#EFF6FF',
                    border: '1px solid #BFDBFE',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <select
                    value={selectedUserIdToAssign}
                    onChange={(e) => setSelectedUserIdToAssign(e.target.value)}
                    disabled={loadingUsersDirectory || assigningUserRole}
                    className="sf-control"
                    style={{ flex: 1, minWidth: '220px', backgroundColor: '#FFFFFF' }}
                    aria-label="Select user to assign role"
                  >
                    <option value="">
                      {loadingUsersDirectory
                        ? 'Loading users directory...'
                        : assignableUsers.length === 0
                        ? 'All active users already assigned'
                        : 'Select an active user to assign this role...'}
                    </option>
                    {assignableUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.email}) — Current: {u.role || 'NONE'}
                      </option>
                    ))}
                  </select>

                  <button
                    type="submit"
                    disabled={!selectedUserIdToAssign || assigningUserRole}
                    className="sf-primary-btn"
                  >
                    {assigningUserRole ? (
                      <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                    ) : (
                      <UserPlus size={14} />
                    )}
                    <span>{assigningUserRole ? 'Assigning...' : 'Assign Role'}</span>
                  </button>
                </form>
              ) : (
                <div
                  style={{
                    padding: '13px 14px',
                    borderRadius: '12px',
                    background: '#FFFBEB',
                    border: '1px solid #FDE68A',
                    fontSize: '12.5px',
                    color: '#92400E',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span>
                    This role is currently <strong>INACTIVE</strong>. Activate it before assigning
                    new users.
                  </span>
                  <button
                    type="button"
                    onClick={() => setStatusConfirmRole(assignedUsersRole)}
                    className="sf-primary-btn"
                  >
                    <Power size={14} />
                    <span>Activate Role</span>
                  </button>
                </div>
              )}

              {/* Assigned Users List -> GET /api/roles/:id/users */}
              {loadingAssignedUsers ? (
                <div
                  style={{
                    padding: '32px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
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
                  <span>Loading assigned users...</span>
                </div>
              ) : assignedUsersList.length === 0 ? (
                <div
                  style={{
                    padding: '32px 16px',
                    textAlign: 'center',
                    color: '#64748B',
                    fontSize: '13px',
                  }}
                >
                  No users are currently assigned to <strong>{assignedUsersRole.name}</strong>.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {assignedUsersList.map((u) => (
                    <div key={u.id} className="sf-assigned-row">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
                          {u.name}
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                            flexWrap: 'wrap',
                            fontSize: '12px',
                            color: '#64748B',
                            marginTop: '2px',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Mail size={12} />
                            <span>{u.email}</span>
                          </span>
                          {u.createdAt && (
                            <span
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            >
                              <Clock size={12} />
                              <span>Joined {formatDateTime(u.createdAt)}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        className="sf-badge"
                        style={
                          u.isActive
                            ? {
                                backgroundColor: '#ECFDF5',
                                color: '#047857',
                                borderColor: '#A7F3D0',
                              }
                            : {
                                backgroundColor: '#FEF2F2',
                                color: '#B91C1C',
                                borderColor: '#FECACA',
                              }
                        }
                      >
                        {u.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                onClick={() => setAssignedUsersRole(null)}
                className="sf-primary-btn"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          ACTIVATE / DEACTIVATE ROLE CONFIRMATION (PATCH /api/roles/:id/status)
         ========================================================= */}
      {statusConfirmRole && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !updatingStatus) {
              setStatusConfirmRole(null);
            }
          }}
        >
          <div className="sf-modal-card" style={{ maxWidth: '460px' }}>
            <div className="sf-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '10px',
                    background: statusConfirmRole.isActive ? '#FEF2F2' : '#ECFDF5',
                    color: statusConfirmRole.isActive ? '#DC2626' : '#059669',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AlertTriangle size={18} />
                </span>
                <h2 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                  {statusConfirmRole.isActive ? 'Deactivate Role' : 'Activate Role'}
                </h2>
              </div>

              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => setStatusConfirmRole(null)}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <p style={{ margin: 0, fontSize: '13.5px', color: '#334155', lineHeight: 1.55 }}>
                {statusConfirmRole.isActive ? (
                  <>
                    Deactivate <strong>{statusConfirmRole.name}</strong>? Once deactivated, this
                    role cannot be assigned to any users until reactivated.
                  </>
                ) : (
                  <>
                    Activate <strong>{statusConfirmRole.name}</strong> so administrators can
                    assign it to users?
                  </>
                )}
              </p>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => setStatusConfirmRole(null)}
                className="sf-icon-btn"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingStatus}
                onClick={handleConfirmToggleRoleStatus}
                className={statusConfirmRole.isActive ? 'sf-danger-btn' : 'sf-primary-btn'}
              >
                {updatingStatus ? (
                  <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                ) : (
                  <Power size={14} />
                )}
                <span>
                  {updatingStatus
                    ? 'Updating...'
                    : statusConfirmRole.isActive
                    ? 'Deactivate Role'
                    : 'Activate Role'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          DELETE ROLE CONFIRMATION (DELETE /api/roles/:id)
         ========================================================= */}
      {deleteConfirmRole && (
        <div
          className="sf-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingRole) {
              setDeleteConfirmRole(null);
            }
          }}
        >
          <div className="sf-modal-card" style={{ maxWidth: '460px' }}>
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
                  <Trash2 size={18} />
                </span>
                <h2 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                  {deleteConfirmRole.isSystem ? 'Delete Built-in Role' : 'Delete Custom Role'}
                </h2>
              </div>

              <button
                type="button"
                disabled={deletingRole}
                onClick={() => setDeleteConfirmRole(null)}
                className="sf-act-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sf-modal-body">
              <p style={{ margin: 0, fontSize: '13.5px', color: '#334155', lineHeight: 1.55 }}>
                Permanently delete the {deleteConfirmRole.isSystem ? 'built-in system' : 'custom'}{' '}
                role <strong>{deleteConfirmRole.name}</strong>? This action cannot be undone.
              </p>
            </div>

            <div className="sf-modal-foot">
              <button
                type="button"
                disabled={deletingRole}
                onClick={() => setDeleteConfirmRole(null)}
                className="sf-icon-btn"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingRole}
                onClick={handleConfirmDeleteRole}
                className="sf-danger-btn"
              >
                {deletingRole ? (
                  <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                ) : (
                  <Trash2 size={14} />
                )}
                <span>{deletingRole ? 'Deleting...' : 'Delete Role'}</span>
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

export default RoleManagementPage;