// src/components/Sidebar.jsx

import React, { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { usePermissions } from "../auth/PermissionContext";

import {
  LayoutDashboard,
  Calendar,
  UserPlus,
  Users,
  FileSpreadsheet,
  FolderKanban,
  FolderOpen,
  Landmark,
  Wallet,
  PackageCheck,
  ShoppingCart,
  Building2,
  Boxes,
  Settings,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  FileText,
  Receipt,
  RotateCcw,
  Briefcase,
  ContactRound,
  ShieldCheck,
  UserCog,
  KeyRound,
  LogOut,
  X,
  CheckCircle2,
  Loader2,
  Lock,
} from "lucide-react";

// ============================================================
// DEFAULT SIDEBAR ITEMS
// ============================================================

export const DEFAULT_SIDEBAR_ITEMS = [
  {
    id: "workspace",
    label: "Workspace",
    path: "/workspace",
    icon: Briefcase,
    children: [
      {
        id: "dashboard",
        label: "Dashboard",
        path: "/dashboard",
        icon: LayoutDashboard,
      },
      {
        id: "calendar",
        label: "Calendar",
        path: "/calendar",
        icon: Calendar,
      },
      {
        id: "settings",
        label: "Settings",
        path: "/company-settings",
        icon: Settings,
      },
    ],
  },
  {
    id: "administration",
    label: "Administration",
    icon: ShieldCheck,
    path: "/administration",
    children: [
      {
        id: "users",
        label: "Users",
        path: "/administration/users",
        icon: UserCog,
      },
      {
        id: "roles",
        label: "Roles",
        path: "/administration/roles",
        icon: KeyRound,
      },
    ],
  },
  {
    id: "crm",
    label: "Customer Relationship Management",
    icon: ContactRound,
    path: "/customer-relationship",
    children: [
      {
        id: "leads",
        label: "Leads",
        path: "/leads",
        icon: UserPlus,
      },
      {
        id: "clients",
        label: "Clients",
        path: "/clients",
        icon: Users,
      },
      {
        id: "quotations",
        label: "Quotations",
        path: "/quotations",
        icon: FileSpreadsheet,
      },
    ],
  },
  {
    id: "project-management",
    label: "Project Management",
    path: "/project-management",
    icon: FolderKanban,
    children: [
      {
        id: "projects",
        label: "Projects",
        path: "/projects",
        icon: FolderOpen,
      },
      {
        id: "finance",
        label: "Finance",
        icon: Landmark,
        path: "/finance",
        children: [
          {
            id: "invoices",
            label: "Invoices",
            path: "/finance/invoices",
            icon: FileText,
          },
          {
            id: "payment-receipts",
            label: "Payment Receipts",
            path: "/finance/payment-receipts",
            icon: Receipt,
          },
          {
            id: "refunds",
            label: "Refunds",
            path: "/finance/refunds",
            icon: RotateCcw,
          },
          {
            id: "budget",
            label: "Budget & Expenses",
            path: "/finance/budget-and-expenses",
            icon: Wallet,
          },
        ],
      },
    ],
  },
  {
    id: "procurement",
    label: "Procurement",
    path: "/procurement",
    icon: PackageCheck,
    children: [
      {
        id: "purchase-orders",
        label: "Purchase Orders",
        path: "/procurement/purchase-orders",
        icon: ShoppingCart,
      },
      {
        id: "vendor-management",
        label: "Vendor Management",
        path: "/procurement/vendors",
        icon: Building2,
      },
      {
        id: "stock-management",
        label: "Stock Management",
        path: "/stock-management",
        icon: Boxes,
      },
    ],
  },
];

// ============================================================
// SIDEBAR ID -> DATABASE PAGE KEY
// ============================================================

const SIDEBAR_PERMISSION_MAP = {
  "payment-receipts": "payments",
  "vendor-management": "vendors",
  "purchase-orders": "purchase_orders",
  "stock-management": "stock",
  budget: "budgets",
};

// ============================================================
// PERMISSION HELPERS
// ============================================================

function hasPagePermission(permissions, pageKey, action = "view") {
  if (!permissions || !pageKey || !action) return false;

  const normalizedAction = String(action).toLowerCase();
  const permissionName = `${pageKey}.${normalizedAction}`;

  // Supports a flat permission list, e.g. ["stock.view", "stock.create"].
  if (Array.isArray(permissions)) {
    return permissions.some(
      (permission) =>
        String(permission).toLowerCase() === permissionName
    );
  }

  // Supports the nested format: { stock: ["view", "create"] }.
  const pagePermissions = permissions[pageKey];

  if (Array.isArray(pagePermissions)) {
    return pagePermissions.some(
      (permission) =>
        String(permission).toLowerCase() === normalizedAction ||
        String(permission).toLowerCase() === permissionName
    );
  }

  // Supports the object format: { stock: { view: true } }.
  if (
    pagePermissions &&
    typeof pagePermissions === "object" &&
    !Array.isArray(pagePermissions)
  ) {
    return Boolean(
      pagePermissions[normalizedAction] ??
      pagePermissions[normalizedAction.toUpperCase()]
    );
  }

  // Supports flattened boolean maps: { "stock.view": true }.
  return Boolean(
    permissions[permissionName] ??
    permissions[`${pageKey}.${normalizedAction.toUpperCase()}`]
  );
}

function filterSidebarItems(items, permissions) {
  return items.reduce((visibleItems, item) => {
    const permissionKey =
      SIDEBAR_PERMISSION_MAP[item.id] || item.id;

    const hasOwnPermission = hasPagePermission(
      permissions,
      permissionKey,
      "view"
    );

    const visibleChildren = item.children?.length
      ? filterSidebarItems(item.children, permissions)
      : [];

    if (item.children?.length) {
      if (visibleChildren.length > 0) {
        visibleItems.push({
          ...item,
          children: visibleChildren,
        });
      }
    } else if (hasOwnPermission) {
      visibleItems.push(item);
    }

    return visibleItems;
  }, []);
}

// ============================================================
// PATH HELPERS
// ============================================================

function normalizePath(path) {
  if (!path) return "";

  const clean = path.split("?")[0].split("#")[0];

  if (clean.length > 1 && clean.endsWith("/")) {
    return clean.slice(0, -1);
  }

  return clean;
}

// ============================================================
// ACTIVE ROUTE RESOLUTION
// ============================================================

function resolveActiveRoute(nodes, currentPath, explicitActiveId) {
  const normalizedCurrent = normalizePath(currentPath);

  let exactMatch = null;
  let bestPrefixMatch = null;
  let explicitIdMatch = null;

  function walk(list, ancestors = []) {
    for (const node of list) {
      if (explicitActiveId && node.id === explicitActiveId) {
        explicitIdMatch = {
          id: node.id,
          ancestors,
        };
      }

      if (node.path) {
        const nodePath = normalizePath(node.path);

        if (normalizedCurrent === nodePath) {
          exactMatch = {
            id: node.id,
            ancestors,
          };
        } else if (
          nodePath !== "/" &&
          normalizedCurrent.startsWith(`${nodePath}/`) &&
          (!bestPrefixMatch ||
            nodePath.length > bestPrefixMatch.pathLength)
        ) {
          bestPrefixMatch = {
            id: node.id,
            ancestors,
            pathLength: nodePath.length,
          };
        }
      }

      if (node.children?.length) {
        walk(node.children, [...ancestors, node.id]);
      }
    }
  }

  walk(nodes, []);

  return (
    exactMatch ||
    bestPrefixMatch ||
    explicitIdMatch || {
      id: null,
      ancestors: [],
    }
  );
}

// ============================================================
// ACTIVE DESCENDANT
// ============================================================

function hasActiveDescendant(node, resolvedActiveId) {
  if (!resolvedActiveId || !node.children?.length) {
    return false;
  }

  return node.children.some(
    (child) =>
      child.id === resolvedActiveId ||
      hasActiveDescendant(child, resolvedActiveId)
  );
}

// ============================================================
// PERMISSION LOADING MODAL (SITE FLOW ERP WORKSPACE CONSOLE)
// ============================================================

function PermissionLoadingModal({ user }) {
  const displayName = user?.name || user?.email || "Team Member";
  const roleLabel = (user?.role || "STAFF").toUpperCase();

  return (
    <div
      className="sf-perm-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sf-perm-modal-title"
    >
      <div className="sf-perm-card">
        {/* Top Royal Blue ERP Gradient Accent */}
        <div className="sf-perm-accent-bar" />

        {/* Header Row matching ERP Modals */}
        <div className="sf-perm-header">
          <div className="sf-perm-header-left">
            <div className="sf-perm-logo-tile">
              <img
                src="/logo.png"
                alt="Site Flow"
                className="sf-perm-logo-img"
              />
            </div>
            <div>
              <div className="sf-perm-title-row">
                <h3 id="sf-perm-modal-title">Preparing Your Workspace</h3>
                <span className="sf-perm-code-badge">RBAC SYNC</span>
              </div>
              <p className="sf-perm-subtitle">
                Signing in as <strong>{displayName}</strong> · {roleLabel}
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="sf-perm-body">
          {/* Progress Bar Box */}
          <div className="sf-perm-progress-box">
            <div className="sf-perm-progress-meta">
              <span className="sf-perm-progress-label">
                <Loader2 size={14} className="sf-perm-spin" />
                <span>Initializing ERP session & module access...</span>
              </span>
              <span className="sf-perm-progress-tag">SITE FLOW</span>
            </div>
            <div className="sf-perm-track">
              <div className="sf-perm-fill" />
            </div>
          </div>

          {/* ERP Module Verification Rows */}
          <div className="sf-perm-checklist">
            <div className="sf-perm-step is-done">
              <div className="sf-perm-step-left">
                <span className="sf-perm-step-icon is-green">
                  <CheckCircle2 size={14} />
                </span>
                <span>Session Token & Identity Verified</span>
              </div>
              <span className="sf-perm-step-status is-green">DONE</span>
            </div>

            <div className="sf-perm-step is-active">
              <div className="sf-perm-step-left">
                <span className="sf-perm-step-icon is-blue">
                  <ShieldCheck size={14} />
                </span>
                <span>Loading Role Permissions & Navigation</span>
              </div>
              <span className="sf-perm-step-status is-blue">SYNCING</span>
            </div>

            <div className="sf-perm-step">
              <div className="sf-perm-step-left">
                <span className="sf-perm-step-icon is-slate">
                  <FolderKanban size={14} />
                </span>
                <span>CRM, Projects, Finance & Procurement</span>
              </div>
              <span className="sf-perm-step-status is-slate">QUEUED</span>
            </div>
          </div>
        </div>

        {/* Footer matching ERP Modals */}
        <div className="sf-perm-footer">
          <div className="sf-perm-security-note">
            <Lock size={12} />
            <span>Encrypted Role-Based Access Control</span>
          </div>
          <span className="sf-perm-env-tag">v2026 ERP</span>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// SIDEBAR COMPONENT
// ============================================================

export default function Sidebar({
  items = DEFAULT_SIDEBAR_ITEMS,
  activeId,
  onSelect,
  onLogout,
  user = null,
  mobileOpen = false,
  onCloseMobile,
}) {
  const [collapsed, setCollapsed] = useState(false);

  const navRef = useRef(null);

  const navigate = useNavigate();
  const location = useLocation();

  const {
    permissions,
    loading: permissionsLoading,
  } = usePermissions();

  // Filter sidebar based on view permissions.
  const visibleItems = useMemo(() => {
    if (permissionsLoading) return [];

    return filterSidebarItems(items, permissions || {});
  }, [items, permissions, permissionsLoading]);

  // Resolve active route using visible navigation.
  const {
    id: resolvedActiveId,
    ancestors: ancestorIds,
  } = useMemo(
    () =>
      resolveActiveRoute(
        visibleItems,
        location.pathname,
        activeId
      ),
    [visibleItems, location.pathname, activeId]
  );

  // ==========================================================
  // EXPANDED GROUPS
  // ==========================================================

  const [expandedGroups, setExpandedGroups] = useState({
    workspace: true,
    administration: true,
    crm: true,
    "project-management": true,
    procurement: true,
    finance: false,
  });

  useEffect(() => {
    if (!ancestorIds.length) return;

    setExpandedGroups((prev) => {
      const next = { ...prev };
      let changed = false;

      for (const id of ancestorIds) {
        if (!next[id]) {
          next[id] = true;
          changed = true;
        }
      }

      return changed ? next : prev;
    });
  }, [ancestorIds]);

  // ==========================================================
  // AUTO SCROLL ACTIVE ROUTE
  // ==========================================================

  useEffect(() => {
    if (!resolvedActiveId || !navRef.current) return;

    const frameId = requestAnimationFrame(() => {
      const container = navRef.current;
      if (!container) return;

      const activeEl = container.querySelector(
        '[aria-current="page"]'
      );

      if (!activeEl) return;

      const containerRect = container.getBoundingClientRect();
      const itemRect = activeEl.getBoundingClientRect();

      const isAbove = itemRect.top < containerRect.top + 12;
      const isBelow = itemRect.bottom > containerRect.bottom - 12;

      if (isAbove || isBelow) {
        const targetScrollTop =
          container.scrollTop +
          (itemRect.top - containerRect.top) -
          container.clientHeight / 2 +
          itemRect.height / 2;

        container.scrollTo({
          top: Math.max(0, targetScrollTop),
          behavior: "smooth",
        });
      }
    });

    return () => cancelAnimationFrame(frameId);
  }, [
    resolvedActiveId,
    expandedGroups,
    collapsed,
    mobileOpen,
  ]);

  // ==========================================================
  // GROUP TOGGLE
  // ==========================================================

  const toggleGroup = (id, e) => {
    e.stopPropagation();

    if (collapsed) {
      setCollapsed(false);

      setExpandedGroups((prev) => ({
        ...prev,
        [id]: true,
      }));

      return;
    }

    setExpandedGroups((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // ==========================================================
  // ITEM CLICK
  // ==========================================================

  const handleItemClick = (item) => {
    if (item.children?.length) {
      if (collapsed) {
        setCollapsed(false);

        setExpandedGroups((prev) => ({
          ...prev,
          [item.id]: true,
        }));
      } else if (!item.path) {
        setExpandedGroups((prev) => ({
          ...prev,
          [item.id]: !prev[item.id],
        }));
      } else {
        setExpandedGroups((prev) => ({
          ...prev,
          [item.id]: true,
        }));
      }
    }

    if (onSelect) {
      onSelect(item);
    }

    if (
      item.path &&
      normalizePath(location.pathname) !== normalizePath(item.path)
    ) {
      navigate(item.path);
    }

    if (item.path && mobileOpen && onCloseMobile) {
      onCloseMobile();
    }
  };

  // ==========================================================
  // RENDER NAVIGATION
  // ==========================================================

  const renderNavItems = (nodes, depth = 0) => {
    return nodes.map((item) => {
      const IconComponent = item.icon;

      const hasChildren = Boolean(item.children?.length);
      const isExpanded = Boolean(expandedGroups[item.id]);

      const isSelfActive = resolvedActiveId === item.id;

      const isBranchActive =
        !isSelfActive &&
        hasActiveDescendant(item, resolvedActiveId);

      return (
        <div key={item.id} className="sf-sb-node">
          <button
            type="button"
            onClick={() => handleItemClick(item)}
            title={collapsed ? item.label : undefined}
            aria-current={isSelfActive ? "page" : undefined}
            className={`sf-sb-item depth-${depth} ${
              isSelfActive ? "is-active" : ""
            } ${
              isBranchActive ? "is-branch-active" : ""
            }`}
          >
            <span className="sf-sb-icon-wrap">
              {IconComponent && (
                <IconComponent
                  size={depth === 0 ? 19 : depth === 1 ? 16 : 14}
                  strokeWidth={isSelfActive ? 2.4 : 2.1}
                />
              )}
            </span>

            {!collapsed && (
              <span className="sf-sb-item-label">
                {item.label}
              </span>
            )}

            {!collapsed && isSelfActive && !hasChildren && (
              <span
                className="sf-sb-active-dot"
                aria-hidden="true"
              />
            )}

            {!collapsed && hasChildren && (
              <span
                role="button"
                tabIndex={-1}
                aria-label={`Toggle ${item.label}`}
                onClick={(e) => toggleGroup(item.id, e)}
                className={`sf-sb-chevron ${
                  isExpanded ? "is-open" : ""
                }`}
              >
                <ChevronDown size={15} strokeWidth={2.2} />
              </span>
            )}
          </button>

          {!collapsed && hasChildren && isExpanded && (
            <div className={`sf-sb-children depth-${depth + 1}`}>
              {renderNavItems(item.children, depth + 1)}
            </div>
          )}
        </div>
      );
    });
  };

  // ============================================================
  // COMPONENT RENDER
  // ============================================================

  return (
    <>
      <style>{`

        /* =====================================================
           PERMISSION LOADING MODAL (SITE FLOW ERP WORKSPACE CONSOLE)
        ===================================================== */

        .sf-perm-backdrop {
          position: fixed;
          inset: 0;
          z-index: 99999;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          background-color: rgba(244, 247, 251, 0.82);
          background-image:
            radial-gradient(at 88% 12%, rgba(37, 99, 235, 0.12) 0px, transparent 45%),
            radial-gradient(at 14% 88%, rgba(14, 165, 233, 0.1) 0px, transparent 48%);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
          animation: sfPermFadeIn 0.2s ease;
        }

        .sf-perm-backdrop *,
        .sf-perm-backdrop *::before,
        .sf-perm-backdrop *::after {
          box-sizing: border-box;
          font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
        }

        .sf-perm-card {
          width: 100%;
          max-width: 460px;
          background: #FFFFFF;
          border-radius: 20px;
          border: 1px solid #E2E8F0;
          box-shadow:
            0 24px 56px -14px rgba(15, 23, 42, 0.18),
            0 6px 18px -6px rgba(37, 99, 235, 0.1);
          overflow: hidden;
          animation: sfPermCardIn 0.26s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .sf-perm-accent-bar {
          height: 4px;
          width: 100%;
          background: linear-gradient(90deg, #1E3A8A 0%, #2563EB 50%, #38BDF8 100%);
        }

        .sf-perm-header {
          padding: 18px 22px;
          border-bottom: 1px solid #F1F5F9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .sf-perm-header-left {
          display: flex;
          align-items: center;
          gap: 12px;
          min-width: 0;
        }

        .sf-perm-logo-tile {
          width: 44px;
          height: 44px;
          border-radius: 12px;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
          padding: 7px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .sf-perm-logo-img {
          width: 100%;
          height: 100%;
          object-fit: contain;
        }

        .sf-perm-title-row {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .sf-perm-title-row h3 {
          margin: 0;
          font-size: 16px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.02em;
          line-height: 1.2;
        }

        .sf-perm-code-badge {
          display: inline-flex;
          align-items: center;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 10.5px;
          font-weight: 800;
          color: #1D4ED8;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
          padding: 2px 7px;
          border-radius: 6px;
          letter-spacing: 0.02em;
        }

        .sf-perm-subtitle {
          margin: 4px 0 0;
          font-size: 12.5px;
          color: #64748B;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .sf-perm-subtitle strong {
          color: #334155;
          font-weight: 700;
        }

        .sf-perm-body {
          padding: 18px 22px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .sf-perm-progress-box {
          padding: 13px 14px;
          border-radius: 13px;
          background: #F8FAFC;
          border: 1px solid #E2E8F0;
          display: flex;
          flex-direction: column;
          gap: 9px;
        }

        .sf-perm-progress-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }

        .sf-perm-progress-label {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          font-size: 12.5px;
          font-weight: 700;
          color: #1E293B;
        }

        .sf-perm-spin {
          color: #2563EB;
          animation: sfPermSpin 0.85s linear infinite;
          flex-shrink: 0;
        }

        .sf-perm-progress-tag {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 10px;
          font-weight: 800;
          color: #64748B;
        }

        .sf-perm-track {
          width: 100%;
          height: 7px;
          border-radius: 999px;
          background: #E2E8F0;
          overflow: hidden;
        }

        .sf-perm-fill {
          width: 42%;
          height: 100%;
          border-radius: 999px;
          background: linear-gradient(90deg, #1E3A8A 0%, #2563EB 55%, #38BDF8 100%);
          animation: sfPermSlide 1.35s ease-in-out infinite;
        }

        .sf-perm-checklist {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .sf-perm-step {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 9px 12px;
          border-radius: 11px;
          background: #FFFFFF;
          border: 1px solid #F1F5F9;
          font-size: 12.5px;
          font-weight: 600;
          color: #475569;
        }

        .sf-perm-step.is-active {
          background: #EFF6FF;
          border-color: #BFDBFE;
          color: #0F172A;
        }

        .sf-perm-step-left {
          display: flex;
          align-items: center;
          gap: 9px;
          min-width: 0;
        }

        .sf-perm-step-icon {
          width: 24px;
          height: 24px;
          border-radius: 7px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .sf-perm-step-icon.is-green {
          background: #ECFDF5;
          color: #059669;
        }

        .sf-perm-step-icon.is-blue {
          background: #DBEAFE;
          color: #1D4ED8;
        }

        .sf-perm-step-icon.is-slate {
          background: #F1F5F9;
          color: #64748B;
        }

        .sf-perm-step-status {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 10px;
          font-weight: 800;
          padding: 2px 7px;
          border-radius: 999px;
          letter-spacing: 0.03em;
          flex-shrink: 0;
        }

        .sf-perm-step-status.is-green {
          background: #ECFDF5;
          color: #047857;
          border: 1px solid #A7F3D0;
        }

        .sf-perm-step-status.is-blue {
          background: #FFFFFF;
          color: #1D4ED8;
          border: 1px solid #93C5FD;
        }

        .sf-perm-step-status.is-slate {
          background: #F8FAFC;
          color: #64748B;
          border: 1px solid #E2E8F0;
        }

        .sf-perm-footer {
          padding: 12px 22px;
          background: #F8FAFC;
          border-top: 1px solid #F1F5F9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }

        .sf-perm-security-note {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 11.5px;
          font-weight: 600;
          color: #64748B;
        }

        .sf-perm-security-note svg {
          color: #1D4ED8;
        }

        .sf-perm-env-tag {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 10.5px;
          font-weight: 700;
          color: #64748B;
        }

        @keyframes sfPermSpin {
          to {
            transform: rotate(360deg);
          }
        }

        @keyframes sfPermSlide {
          0% {
            transform: translateX(-110%);
          }
          100% {
            transform: translateX(260%);
          }
        }

        @keyframes sfPermFadeIn {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }

        @keyframes sfPermCardIn {
          from {
            opacity: 0;
            transform: translateY(10px) scale(0.98);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        /* =====================================================
           SIDEBAR
        ===================================================== */

        .sf-sidebar-backdrop {
          display: none;
        }

        .sf-sidebar {
          width: 268px;
          min-width: 268px;
          height: 100dvh;
          position: sticky;
          top: 0;
          display: flex;
          flex-direction: column;
          background-color: #060B1E;
          background-image:
            radial-gradient(circle at 12% 10%, rgba(37, 99, 235, 0.34) 0%, transparent 45%),
            radial-gradient(circle at 88% 92%, rgba(29, 78, 216, 0.24) 0%, transparent 48%);
          border-right: 1px solid rgba(255, 255, 255, 0.08);
          color: #FFFFFF;
          transition:
            width 0.28s cubic-bezier(0.16, 1, 0.3, 1),
            min-width 0.28s cubic-bezier(0.16, 1, 0.3, 1),
            transform 0.28s cubic-bezier(0.16, 1, 0.3, 1);
          z-index: 40;
          user-select: none;
        }

        .sf-sidebar.is-collapsed {
          width: 82px;
          min-width: 82px;
        }

        .sf-sidebar-grid {
          position: absolute;
          inset: 0;
          pointer-events: none;
          background-size: 36px 36px;
          background-image:
            linear-gradient(to right, rgba(255, 255, 255, 0.025) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(255, 255, 255, 0.025) 1px, transparent 1px);
          mask-image: linear-gradient(to bottom, black 35%, transparent 95%);
          -webkit-mask-image: linear-gradient(to bottom, black 35%, transparent 95%);
        }

        .sf-sb-header {
          position: relative;
          z-index: 2;
          height: 76px;
          padding: 0 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          gap: 10px;
        }

        .sf-sidebar.is-collapsed .sf-sb-header {
          justify-content: center;
          padding: 0 12px;
        }

        .sf-sb-brand {
          display: flex;
          align-items: center;
          gap: 11px;
          overflow: hidden;
        }

        .sf-sb-logo-box {
          width: 40px;
          height: 40px;
          border-radius: 12px;
          background: rgba(255, 255, 255, 0.96);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 5px;
          flex-shrink: 0;
          box-shadow: 0 6px 16px -4px rgba(37, 99, 235, 0.45);
        }

        .sf-sb-logo-img {
          width: 100%;
          height: 100%;
          object-fit: contain;
        }

        .sf-sb-brand-text {
          display: flex;
          flex-direction: column;
          white-space: nowrap;
        }

        .sf-sb-title {
          font-size: 17px;
          font-weight: 800;
          letter-spacing: -0.02em;
          color: #FFFFFF;
          line-height: 1.1;
        }

        .sf-sb-tagline {
          font-size: 10px;
          font-weight: 600;
          color: #93C5FD;
          margin-top: 2px;
          letter-spacing: 0.01em;
        }

        .sf-sb-collapse-btn {
          width: 28px;
          height: 28px;
          border-radius: 8px;
          border: 1px solid rgba(255, 255, 255, 0.12);
          background: rgba(255, 255, 255, 0.05);
          color: #94A3B8;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          flex-shrink: 0;
          transition: all 0.18s ease;
        }

        .sf-sb-collapse-btn:hover {
          background: rgba(59, 130, 246, 0.22);
          border-color: rgba(96, 165, 250, 0.4);
          color: #FFFFFF;
        }

        .sf-sidebar.is-collapsed .sf-sb-collapse-btn {
          position: absolute;
          right: -13px;
          top: 24px;
          background: #0F172A;
          border-color: rgba(96, 165, 250, 0.35);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
        }

        .sf-sb-mobile-close {
          display: none;
          width: 34px;
          height: 34px;
          border-radius: 10px;
          border: 1px solid rgba(255, 255, 255, 0.12);
          background: rgba(255, 255, 255, 0.06);
          color: #CBD5E1;
          align-items: center;
          justify-content: center;
          cursor: pointer;
        }

        .sf-sb-section-label {
          position: relative;
          z-index: 2;
          padding: 18px 20px 8px;
          font-size: 10.5px;
          font-weight: 700;
          letter-spacing: 0.09em;
          text-transform: uppercase;
          color: #64748B;
        }

        .sf-sidebar.is-collapsed .sf-sb-section-label {
          text-align: center;
          padding: 18px 8px 8px;
        }

        .sf-sb-nav {
          position: relative;
          z-index: 2;
          flex: 1;
          overflow-y: auto;
          overscroll-behavior: contain;
          padding: 4px 12px 16px;
          display: flex;
          flex-direction: column;
          gap: 5px;
        }

        .sf-sb-nav::-webkit-scrollbar {
          width: 4px;
        }

        .sf-sb-nav::-webkit-scrollbar-thumb {
          background: rgba(148, 163, 184, 0.2);
          border-radius: 999px;
        }

        .sf-sb-node {
          display: flex;
          flex-direction: column;
        }

        .sf-sb-item {
          position: relative;
          width: 100%;
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 11px 13px;
          border-radius: 12px;
          border: 1px solid transparent;
          background: transparent;
          color: #94A3B8;
          font-size: 13.8px;
          font-weight: 600;
          text-align: left;
          cursor: pointer;
          transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
          white-space: nowrap;
        }

        .sf-sb-item.depth-1 {
          padding: 9px 11px;
          font-size: 13px;
          border-radius: 10px;
          gap: 10px;
        }

        .sf-sb-item.depth-2 {
          padding: 8px 10px;
          font-size: 12.4px;
          border-radius: 9px;
          gap: 9px;
          color: #8494AB;
        }

        .sf-sidebar.is-collapsed .sf-sb-item {
          justify-content: center;
          padding: 12px;
        }

        .sf-sb-item:hover {
          background: rgba(255, 255, 255, 0.055);
          color: #F8FAFC;
        }

        .sf-sb-item.is-branch-active {
          color: #E2E8F0;
          background: rgba(37, 99, 235, 0.1);
          border-color: rgba(96, 165, 250, 0.14);
        }

        .sf-sb-item.is-active {
          background: linear-gradient(
            95deg,
            rgba(37, 99, 235, 0.34) 0%,
            rgba(29, 78, 216, 0.18) 100%
          );
          border-color: rgba(96, 165, 250, 0.38);
          color: #FFFFFF;
          font-weight: 700;
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.12),
            0 6px 18px -6px rgba(37, 99, 235, 0.45);
        }

        .sf-sb-item.is-active::before {
          content: '';
          position: absolute;
          left: 0;
          top: 20%;
          bottom: 20%;
          width: 3.5px;
          border-radius: 0 4px 4px 0;
          background: linear-gradient(180deg, #93C5FD 0%, #3B82F6 100%);
          box-shadow: 0 0 12px #60A5FA;
        }

        .sf-sb-active-dot {
          width: 6px;
          height: 6px;
          border-radius: 999px;
          background: #60A5FA;
          box-shadow: 0 0 8px #60A5FA;
          flex-shrink: 0;
        }

        .sf-sb-item-label {
          flex: 1;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .sf-sb-chevron {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 22px;
          height: 22px;
          border-radius: 6px;
          color: #64748B;
          flex-shrink: 0;
          transition:
            transform 0.2s ease,
            background-color 0.15s ease,
            color 0.15s ease;
        }

        .sf-sb-chevron:hover {
          background: rgba(255, 255, 255, 0.08);
          color: #E2E8F0;
        }

        .sf-sb-chevron.is-open {
          transform: rotate(180deg);
          color: #93C5FD;
        }

        .sf-sb-children {
          display: flex;
          flex-direction: column;
          gap: 3px;
          margin-top: 4px;
          margin-left: 18px;
          padding-left: 10px;
          border-left: 1px solid rgba(148, 163, 184, 0.16);
        }

        .sf-sb-children.depth-2 {
          margin-left: 14px;
          padding-left: 9px;
          border-left-color: rgba(96, 165, 250, 0.22);
        }

        .sf-sb-icon-wrap {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 22px;
          height: 22px;
          flex-shrink: 0;
          color: inherit;
          transition: transform 0.2s ease, color 0.2s ease;
        }

        .sf-sb-item.depth-1 .sf-sb-icon-wrap,
        .sf-sb-item.depth-2 .sf-sb-icon-wrap {
          width: 18px;
          height: 18px;
        }

        .sf-sb-item.is-active .sf-sb-icon-wrap {
          color: #93C5FD;
        }

        .sf-sb-item.is-branch-active .sf-sb-icon-wrap {
          color: #60A5FA;
        }

        .sf-sb-item:hover .sf-sb-icon-wrap {
          transform: translateX(1px);
        }

        .sf-sb-footer {
          position: relative;
          z-index: 2;
          padding: 14px 12px calc(14px + env(safe-area-inset-bottom, 0px));
          border-top: 1px solid rgba(255, 255, 255, 0.08);
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .sf-sb-user-card {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 11px;
          border-radius: 12px;
          background: rgba(255, 255, 255, 0.045);
          border: 1px solid rgba(255, 255, 255, 0.07);
          overflow: hidden;
        }

        .sf-sidebar.is-collapsed .sf-sb-user-card {
          justify-content: center;
          padding: 9px;
        }

        .sf-sb-avatar {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          background: linear-gradient(135deg, #2563EB 0%, #1E3A8A 100%);
          color: #FFFFFF;
          font-size: 13px;
          font-weight: 800;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .sf-sb-user-info {
          min-width: 0;
          flex: 1;
        }

        .sf-sb-user-name {
          font-size: 13px;
          font-weight: 700;
          color: #F8FAFC;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .sf-sb-user-role {
          font-size: 11px;
          font-weight: 500;
          color: #93C5FD;
          text-transform: capitalize;
        }

        .sf-sb-logout-btn {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 9px;
          padding: 10px 12px;
          border-radius: 11px;
          border: 1px solid rgba(239, 68, 68, 0.24);
          background: rgba(239, 68, 68, 0.08);
          color: #FCA5A5;
          font-size: 13.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s ease;
        }

        .sf-sb-logout-btn:hover {
          background: rgba(239, 68, 68, 0.18);
          border-color: rgba(239, 68, 68, 0.42);
          color: #FFFFFF;
        }

        /* =====================================================
           MOBILE DRAWER
        ===================================================== */

        @media (max-width: 960px) {
          .sf-sidebar-backdrop {
            display: block;
            position: fixed;
            inset: 0;
            background: rgba(5, 8, 22, 0.65);
            backdrop-filter: blur(4px);
            -webkit-backdrop-filter: blur(4px);
            z-index: 45;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.25s ease;
          }

          .sf-sidebar-backdrop.is-open {
            opacity: 1;
            pointer-events: auto;
          }

          .sf-sidebar {
            position: fixed;
            top: 0;
            left: 0;
            bottom: 0;
            width: 280px !important;
            min-width: 280px !important;
            transform: translateX(-102%);
            z-index: 50;
            box-shadow: 20px 0 50px rgba(0, 0, 0, 0.45);
          }

          .sf-sidebar.is-mobile-open {
            transform: translateX(0);
          }

          .sf-sb-collapse-btn {
            display: none !important;
          }

          .sf-sb-mobile-close {
            display: flex;
          }
        }

        @media (max-width: 480px) {
          .sf-perm-card {
            border-radius: 16px;
          }
          .sf-perm-header,
          .sf-perm-body,
          .sf-perm-footer {
            padding-left: 16px;
            padding-right: 16px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .sf-perm-backdrop,
          .sf-perm-card,
          .sf-perm-spin,
          .sf-perm-fill {
            animation-duration: 0.01ms !important;
            animation-iteration-count: 1 !important;
          }
        }

      `}</style>

      {/* ======================================================
          MOBILE BACKDROP
      ====================================================== */}

      <div
        className={`sf-sidebar-backdrop ${
          mobileOpen ? "is-open" : ""
        }`}
        onClick={onCloseMobile}
      />

      {/* ======================================================
          SIDEBAR
      ====================================================== */}

      <aside
        className={`sf-sidebar ${
          collapsed ? "is-collapsed" : ""
        } ${
          mobileOpen ? "is-mobile-open" : ""
        }`}
        aria-label="Primary Navigation"
      >
        <div className="sf-sidebar-grid" />

        {/* BRAND HEADER */}

        <div className="sf-sb-header">
          <div className="sf-sb-brand">
            <div className="sf-sb-logo-box">
              <img
                src="/logo.png"
                alt="Site Flow"
                className="sf-sb-logo-img"
              />
            </div>

            {!collapsed && (
              <div className="sf-sb-brand-text">
                <span className="sf-sb-title">
                  SITE FLOW
                </span>

                <span className="sf-sb-tagline">
                  Manage Smarter. Deliver Better.
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="sf-sb-collapse-btn"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <ChevronRight size={15} />
            ) : (
              <ChevronLeft size={15} />
            )}
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            className="sf-sb-mobile-close"
            aria-label="Close navigation menu"
          >
            <X size={18} />
          </button>
        </div>

        {/* NAVIGATION SECTION */}

        <div className="sf-sb-section-label">
          {collapsed ? "MENU" : "MODULES"}
        </div>

        <nav
          ref={navRef}
          className="sf-sb-nav"
          aria-label="Application modules"
        >
          {!permissionsLoading && visibleItems.length > 0 ? (
            renderNavItems(visibleItems, 0)
          ) : !permissionsLoading ? (
            <div
              style={{
                padding: "16px 12px",
                color: "#94A3B8",
                fontSize: "12px",
              }}
            >
              No accessible pages.
            </div>
          ) : null}
        </nav>

        {/* USER PROFILE AND LOGOUT */}

        <div className="sf-sb-footer">
          {user && (
            <div className="sf-sb-user-card">
              <div className="sf-sb-avatar">
                {(user.name || user.email || "U")
                  .charAt(0)
                  .toUpperCase()}
              </div>

              {!collapsed && (
                <div className="sf-sb-user-info">
                  <div className="sf-sb-user-name">
                    {user.name || user.email}
                  </div>

                  <div className="sf-sb-user-role">
                    {user.role || "Staff"}
                  </div>
                </div>
              )}
            </div>
          )}

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title={collapsed ? "Sign Out" : undefined}
              className="sf-sb-logout-btn"
            >
              <LogOut size={17} strokeWidth={2.1} />

              {!collapsed && <span>Sign Out</span>}
            </button>
          )}
        </div>
      </aside>

      {/* ======================================================
          CENTERED PERMISSION LOADING MODAL
      ====================================================== */}

      {permissionsLoading && <PermissionLoadingModal user={user} />}
    </>
  );
}