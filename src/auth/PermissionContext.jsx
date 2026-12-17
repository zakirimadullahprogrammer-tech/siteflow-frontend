import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import api from "../api/axios";

const PermissionContext = createContext(null);

// This order determines the first page a user sees after signing in.
// Keep it aligned with the order you prefer in the SiteFlow sidebar.
export const PAGE_REDIRECT_PRIORITY = [
  ["dashboard", "/dashboard"],
  ["calendar", "/calendar"],
  ["settings", "/company-settings"],
  ["users", "/administration/users"],
  ["roles", "/administration/roles"],
  ["leads", "/leads"],
  ["clients", "/clients"],
  ["quotations", "/quotations"],
  ["projects", "/projects"],
  ["invoices", "/finance/invoices"],
  ["payments", "/finance/payment-receipts"],
  ["refunds", "/finance/refunds"],
  ["budgets", "/finance/budget-and-expenses"],
  ["purchase_orders", "/procurement/purchase-orders"],
  ["vendors", "/procurement/vendors"],
];

export function getFirstAccessiblePath(permissions = {}) {
  for (const [page, path] of PAGE_REDIRECT_PRIORITY) {
    if (permissions?.[page]?.includes("view")) return path;
  }
  return null;
}

function buildPermissionMap(rows) {
  const map = {};

  if (Array.isArray(rows)) {
    rows.forEach((permission) => {
      const page = permission?.page_key;
      const action = permission?.permission_key;
      if (!page || !action) return;

      if (!map[page]) map[page] = [];
      if (!map[page].includes(action)) map[page].push(action);
    });
  } else if (rows?.permissions && typeof rows.permissions === "object") {
    Object.entries(rows.permissions).forEach(([page, actions]) => {
      map[page] = Array.isArray(actions) ? actions : [];
    });
  }

  return map;
}

export function PermissionProvider({ children }) {
  const [permissions, setPermissions] = useState({});
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const refreshPermissions = useCallback(async ({ showLoading = true } = {}) => {
    const token = sessionStorage.getItem("sf_auth_token");

    if (!token) {
      setPermissions({});
      setRole(null);
      setError(null);
      setLoading(false);
      return {};
    }

    // Only show the blocking loader for the initial load or an explicit
    // refresh that asks for it. Background refreshes won't cover the page.
    if (showLoading) setLoading(true);
    setError(null);

    try {
      const response = await api.get("/auth/my-permissions");
      const rows = response?.data?.data;

      if (!Array.isArray(rows) && !rows?.permissions) {
        throw new Error("Invalid permissions response");
      }

      const permissionMap = buildPermissionMap(rows);
      setPermissions(permissionMap);
      setRole(rows?.role || null);
      return permissionMap;
    } catch (err) {
      console.error("Failed to load permissions:", err);
      setError(err);

      // Keep previously loaded permissions during a background refresh
      // failure. On the initial load, there is no trusted cache to retain.
      if (showLoading) {
        setPermissions({});
        setRole(null);
      }

      if (err?.response?.status === 401) {
        sessionStorage.removeItem("sf_auth_token");
        sessionStorage.removeItem("sf_auth_user");
        delete api.defaults.headers.common.Authorization;
        setPermissions({});
        setRole(null);
      }

      return null;
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  // Fetch permissions once when the provider mounts (normally after login).
  useEffect(() => {
    refreshPermissions({ showLoading: true });
  }, [refreshPermissions]);

  // Intentionally no window "focus" listener.
  // Returning to the browser tab must not trigger a full-screen RBAC loader.

  const can = useCallback(
    (page, action = "view") =>
      Array.isArray(permissions?.[page]) && permissions[page].includes(action),
    [permissions]
  );

  const firstAccessiblePath = useMemo(
    () => getFirstAccessiblePath(permissions),
    [permissions]
  );

  const value = useMemo(
    () => ({
      permissions,
      role,
      loading,
      error,
      can,
      refreshPermissions,
      firstAccessiblePath,
    }),
    [permissions, role, loading, error, can, refreshPermissions, firstAccessiblePath]
  );

  return (
    <PermissionContext.Provider value={value}>
      {children}
    </PermissionContext.Provider>
  );
}

export function usePermissions() {
  const context = useContext(PermissionContext);
  if (!context) {
    throw new Error("usePermissions must be used inside PermissionProvider");
  }
  return context;
}

export function PermissionGate({ page, action = "view", children, fallback = null }) {
  const { can, loading } = usePermissions();
  if (loading) return null;
  return can(page, action) ? children : fallback;
}