import React, { useEffect } from "react";
import { Routes, Route, Navigate, useNavigate } from "react-router-dom";
import { ShieldCheck, Mail } from "lucide-react";

import StockManagementPage from "./pages/StockManagementPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import LeadsPage from "./pages/LeadManagementPage.jsx";
import ClientsPage from "./pages/ClientManagementPage.jsx";
import CalendarPage from "./pages/CalendarManagementPage.jsx";
import ProjectManagementPage from "./pages/ProjectManagementPage.jsx";
import InvoicesPage from "./pages/InvoicesPage.jsx";
import PaymentReceiptsPage from "./pages/PaymentReceiptsPage.jsx";
import SettingsPage from "./pages/CompanySettingsPage.jsx";
import RefundsPage from "./pages/RefundsPage.jsx";
import BudgetAndExpensesPage from "./pages/BudgetAndExpensesPage.jsx";
import QuotationsPage from "./pages/QuotationsPage.jsx";
import FinancePage from "./pages/FinancePage.jsx";
import VendorsPage from "./pages/VendorManagementPage.jsx";
import PurchaseOrdersPage from "./pages/PurchaseOrdersPage.jsx";
import CustomerRelationshipPage from "./pages/CustomerRelationshipPage.jsx";
import UserManagementPage from "./pages/UserManagementPage.jsx";
import RoleManagementPage from "./pages/RoleManagementPage.jsx";
import AdministrationPage from "./pages/AdministrationPage.jsx";
import WorkspaceManagementPage from "./pages/WorkspaceManagementPage.jsx";
import ProjectDashboardPage from "./pages/ProjectDashboardPage.jsx";
import ProcurementPage from "./pages/ProcurementPage.jsx";
import { PermissionProvider, usePermissions } from "./auth/PermissionContext.jsx";
import ProtectedPage from "./auth/ProtectedPage.jsx";

function NoWorkspaceAccessPage() {
  const { loading, error, firstAccessiblePath, refreshPermissions } = usePermissions();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && firstAccessiblePath) {
      navigate(firstAccessiblePath, { replace: true });
    }
  }, [loading, firstAccessiblePath, navigate]);

  if (!sessionStorage.getItem("sf_auth_token")) return <Navigate to="/login" replace />;
  if (loading) return null;
  if (firstAccessiblePath) return null;

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#F8FAFC" }}>
      <section style={{ width: "100%", maxWidth: 470, padding: "44px 34px", textAlign: "center", background: "#fff", border: "1px solid #E2E8F0", borderRadius: 22, boxShadow: "0 20px 60px rgba(15,23,42,.07)" }}>
        <div style={{ width: 76, height: 76, borderRadius: 22, background: "#EFF6FF", color: "#2563EB", display: "grid", placeItems: "center", margin: "0 auto 24px" }}>
          <ShieldCheck size={36} />
        </div>
        <h1 style={{ fontSize: 25, fontWeight: 800, color: "#0F172A", margin: "0 0 12px" }}>Your Workspace Isn't Ready Yet</h1>
        <p style={{ color: "#64748B", fontSize: 14, lineHeight: 1.7, marginBottom: 24 }}>
          Your account doesn't currently have access to any pages. Please contact your administrator and request the necessary permissions.
        </p>
        {error && <p style={{ color: "#B91C1C", fontSize: 13 }}>We couldn't verify your permissions. Please retry.</p>}
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 9, color: "#64748B", fontSize: 13 }}>
          <Mail size={17} /> Contact your administrator
        </div>
        <button
          type="button"
          onClick={refreshPermissions}
          style={{ marginTop: 26, padding: "12px 22px", border: 0, borderRadius: 11, background: "#2563EB", color: "#fff", fontWeight: 700, cursor: "pointer" }}
        >
          Refresh Permissions
        </button>
        <button
          type="button"
          onClick={() => {
            sessionStorage.removeItem("sf_auth_token");
            sessionStorage.removeItem("sf_auth_user");
            window.location.assign("/login");
          }}
          style={{ display: "block", margin: "14px auto 0", padding: 8, border: 0, background: "transparent", color: "#64748B", cursor: "pointer" }}
        >
          Sign out
        </button>
      </section>
    </main>
  );
}

function WorkspaceRedirect() {
  const { loading, firstAccessiblePath } = usePermissions();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) return;
    if (!sessionStorage.getItem("sf_auth_token")) {
      navigate("/login", { replace: true });
    } else if (firstAccessiblePath) {
      navigate(firstAccessiblePath, { replace: true });
    } else {
      navigate("/no-access", { replace: true });
    }
  }, [loading, firstAccessiblePath, navigate]);

  return null;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/stock-management" element={<StockManagementPage />} />
      <Route path="/no-access" element={<NoWorkspaceAccessPage />} />
      <Route path="/dashboard" element={<ProtectedPage page="dashboard"><DashboardPage /></ProtectedPage>} />
      <Route path="/leads" element={<ProtectedPage page="leads"><LeadsPage /></ProtectedPage>} />
      <Route path="/clients" element={<ProtectedPage page="clients"><ClientsPage /></ProtectedPage>} />
      <Route path="/calendar" element={<ProtectedPage page="calendar"><CalendarPage /></ProtectedPage>} />
      <Route path="/projects" element={<ProtectedPage page="projects"><ProjectManagementPage /></ProtectedPage>} />
      <Route path="/project-management" element={<ProtectedPage page="projects"><ProjectDashboardPage /></ProtectedPage>} />
      <Route path="/finance" element={<ProtectedPage anyOf={[["invoices", "view"], ["payments", "view"], ["refunds", "view"], ["budgets", "view"]]}><FinancePage /></ProtectedPage>} />
      <Route path="/finance/invoices" element={<ProtectedPage page="invoices"><InvoicesPage /></ProtectedPage>} />
      <Route path="/finance/payment-receipts" element={<ProtectedPage page="payments"><PaymentReceiptsPage /></ProtectedPage>} />
      <Route path="/finance/refunds" element={<ProtectedPage page="refunds"><RefundsPage /></ProtectedPage>} />
      <Route path="/finance/budget-and-expenses" element={<ProtectedPage page="budgets"><BudgetAndExpensesPage /></ProtectedPage>} />
      <Route path="/quotations" element={<ProtectedPage page="quotations"><QuotationsPage /></ProtectedPage>} />
      <Route path="/procurement" element={<ProtectedPage anyOf={[["purchase_orders", "view"], ["vendors", "view"]]}><ProcurementPage /></ProtectedPage>} />
      <Route path="/procurement/vendors" element={<ProtectedPage page="vendors"><VendorsPage /></ProtectedPage>} />
      <Route path="/procurement/purchase-orders" element={<ProtectedPage page="purchase_orders"><PurchaseOrdersPage /></ProtectedPage>} />
      <Route path="/customer-relationship" element={<ProtectedPage anyOf={[["leads", "view"], ["clients", "view"], ["quotations", "view"]]}><CustomerRelationshipPage /></ProtectedPage>} />
      <Route path="/administration/roles" element={<ProtectedPage page="roles"><RoleManagementPage /></ProtectedPage>} />
      <Route path="/administration/users" element={<ProtectedPage page="users"><UserManagementPage /></ProtectedPage>} />
      <Route path="/administration/" element={<ProtectedPage page="users"><AdministrationPage /></ProtectedPage>} />
      <Route path="/workspace" element={<ProtectedPage anyOf={[["calendar", "view"], ["settings", "view"], ["dashboard", "view"]]}><WorkspaceManagementPage /></ProtectedPage>} />
      <Route path="/company-settings" element={<ProtectedPage page="settings"><SettingsPage /></ProtectedPage>} />
      <Route path="*" element={<WorkspaceRedirect />} />
    </Routes>
  );
}

export default function App() {
  return (
    <PermissionProvider>
      <AppRoutes />
    </PermissionProvider>
  );
}