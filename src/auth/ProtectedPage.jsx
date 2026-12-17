// src/auth/ProtectedPage.jsx
import React from "react";
import { Navigate, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Home,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  FolderKanban,
  Loader2,
  Lock,
} from "lucide-react";
import { usePermissions } from "./PermissionContext";

const USER_STORAGE_KEY = "sf_auth_user";

function getCachedUser() {
  try {
    const raw = sessionStorage.getItem(USER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function AccessRestricted({ firstAccessiblePath }) {
  const navigate = useNavigate();

  return (
    <main style={styles.page}>
      <section style={styles.card}>
        <div style={styles.topAccentBar} />
        <div style={styles.iconWrap}>
          <ShieldAlert size={34} />
        </div>
        <span style={styles.badge}>ACCESS RESTRICTED</span>
        <h1 style={styles.title}>You can't access this page</h1>
        <p style={styles.description}>
          Your account doesn't currently have permission to view this section.
          If you believe this is a mistake, please contact your administrator.
        </p>

        {firstAccessiblePath ? (
          <button
            type="button"
            style={styles.primaryButton}
            onClick={() => navigate(firstAccessiblePath, { replace: true })}
          >
            <Home size={18} />
            Go to My Workspace
            <ArrowRight size={17} />
          </button>
        ) : (
          <div style={styles.notice}>
            <strong>No accessible pages found</strong>
            <p style={{ margin: "6px 0 0" }}>
              Your administrator hasn't assigned any page permissions to your account yet.
            </p>
          </div>
        )}
      </section>
    </main>
  );
}

const styles = {
  page: {
    minHeight: "100dvh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#F4F7FB",
    fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
  },
  card: {
    position: "relative",
    overflow: "hidden",
    width: "100%",
    maxWidth: 480,
    background: "#FFFFFF",
    border: "1px solid #E2E8F0",
    borderRadius: 20,
    padding: "42px 34px 34px",
    textAlign: "center",
    boxShadow: "0 20px 50px -12px rgba(15, 23, 42, 0.12)",
  },
  topAccentBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 4,
    background: "linear-gradient(90deg, #1E3A8A 0%, #2563EB 50%, #38BDF8 100%)",
  },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: 20,
    background: "#FEF2F2",
    border: "1px solid #FECACA",
    color: "#DC2626",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    margin: "0 auto 20px",
  },
  badge: {
    display: "inline-block",
    padding: "5px 11px",
    borderRadius: 999,
    background: "#FEF2F2",
    border: "1px solid #FECACA",
    color: "#B91C1C",
    fontSize: 10,
    fontWeight: 800,
    letterSpacing: ".1em",
    marginBottom: 14,
  },
  title: {
    fontSize: 22,
    fontWeight: 800,
    color: "#0F172A",
    letterSpacing: "-0.02em",
    margin: "0 0 10px",
  },
  description: {
    color: "#64748B",
    fontSize: 14,
    lineHeight: 1.65,
    margin: "0 0 26px",
  },
  primaryButton: {
    width: "100%",
    minHeight: 48,
    border: 0,
    borderRadius: 12,
    background: "linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)",
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: 700,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    cursor: "pointer",
    boxShadow: "0 8px 20px -4px rgba(29, 78, 216, 0.42)",
  },
  notice: {
    padding: 16,
    borderRadius: 13,
    background: "#FFF7ED",
    border: "1px solid #FED7AA",
    color: "#9A3412",
    fontSize: 13,
  },
};

function PermissionLoading() {
  const user = getCachedUser();
  const displayName = user?.name || user?.email || "Team Member";
  const roleLabel = (user?.role || "STAFF").toUpperCase();

  return (
    <div
      className="sf-pp-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sf-pp-modal-title"
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');

        .sf-pp-backdrop {
          position: fixed;
          inset: 0;
          z-index: 99999;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          background-color: #F4F7FB;
          background-image:
            radial-gradient(at 88% 12%, rgba(37, 99, 235, 0.12) 0px, transparent 45%),
            radial-gradient(at 14% 88%, rgba(14, 165, 233, 0.1) 0px, transparent 48%);
          font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
          animation: sfPpFadeIn 0.2s ease-out;
        }

        .sf-pp-backdrop *,
        .sf-pp-backdrop *::before,
        .sf-pp-backdrop *::after {
          box-sizing: border-box;
          font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
        }

        .sf-pp-card {
          width: 100%;
          max-width: 460px;
          background: #FFFFFF;
          border-radius: 20px;
          border: 1px solid #E2E8F0;
          box-shadow:
            0 24px 56px -14px rgba(15, 23, 42, 0.16),
            0 6px 18px -6px rgba(37, 99, 235, 0.09);
          overflow: hidden;
          animation: sfPpCardIn 0.26s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .sf-pp-accent-bar {
          height: 4px;
          width: 100%;
          background: linear-gradient(90deg, #1E3A8A 0%, #2563EB 50%, #38BDF8 100%);
        }

        .sf-pp-header {
          padding: 18px 22px;
          border-bottom: 1px solid #F1F5F9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .sf-pp-header-left {
          display: flex;
          align-items: center;
          gap: 12px;
          min-width: 0;
        }

        .sf-pp-logo-tile {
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

        .sf-pp-logo-img {
          width: 100%;
          height: 100%;
          object-fit: contain;
        }

        .sf-pp-title-row {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .sf-pp-title-row h3 {
          margin: 0;
          font-size: 16px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.02em;
          line-height: 1.2;
        }

        .sf-pp-code-badge {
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

        .sf-pp-subtitle {
          margin: 4px 0 0;
          font-size: 12.5px;
          color: #64748B;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .sf-pp-subtitle strong {
          color: #334155;
          font-weight: 700;
        }

        .sf-pp-body {
          padding: 18px 22px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .sf-pp-progress-box {
          padding: 13px 14px;
          border-radius: 13px;
          background: #F8FAFC;
          border: 1px solid #E2E8F0;
          display: flex;
          flex-direction: column;
          gap: 9px;
        }

        .sf-pp-progress-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }

        .sf-pp-progress-label {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          font-size: 12.5px;
          font-weight: 700;
          color: #1E293B;
        }

        .sf-pp-spin {
          color: #2563EB;
          animation: sfPpSpin 0.85s linear infinite;
          flex-shrink: 0;
        }

        .sf-pp-progress-tag {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 10px;
          font-weight: 800;
          color: #64748B;
        }

        .sf-pp-track {
          width: 100%;
          height: 7px;
          border-radius: 999px;
          background: #E2E8F0;
          overflow: hidden;
        }

        .sf-pp-fill {
          width: 42%;
          height: 100%;
          border-radius: 999px;
          background: linear-gradient(90deg, #1E3A8A 0%, #2563EB 55%, #38BDF8 100%);
          animation: sfPpSlide 1.35s ease-in-out infinite;
        }

        .sf-pp-checklist {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .sf-pp-step {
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

        .sf-pp-step.is-active {
          background: #EFF6FF;
          border-color: #BFDBFE;
          color: #0F172A;
        }

        .sf-pp-step-left {
          display: flex;
          align-items: center;
          gap: 9px;
          min-width: 0;
        }

        .sf-pp-step-icon {
          width: 24px;
          height: 24px;
          border-radius: 7px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .sf-pp-step-icon.is-green {
          background: #ECFDF5;
          color: #059669;
        }

        .sf-pp-step-icon.is-blue {
          background: #DBEAFE;
          color: #1D4ED8;
        }

        .sf-pp-step-icon.is-slate {
          background: #F1F5F9;
          color: #64748B;
        }

        .sf-pp-step-status {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 10px;
          font-weight: 800;
          padding: 2px 7px;
          border-radius: 999px;
          letter-spacing: 0.03em;
          flex-shrink: 0;
        }

        .sf-pp-step-status.is-green {
          background: #ECFDF5;
          color: #047857;
          border: 1px solid #A7F3D0;
        }

        .sf-pp-step-status.is-blue {
          background: #FFFFFF;
          color: #1D4ED8;
          border: 1px solid #93C5FD;
        }

        .sf-pp-step-status.is-slate {
          background: #F8FAFC;
          color: #64748B;
          border: 1px solid #E2E8F0;
        }

        .sf-pp-footer {
          padding: 12px 22px;
          background: #F8FAFC;
          border-top: 1px solid #F1F5F9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }

        .sf-pp-security-note {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 11.5px;
          font-weight: 600;
          color: #64748B;
        }

        .sf-pp-security-note svg {
          color: #1D4ED8;
        }

        .sf-pp-env-tag {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 10.5px;
          font-weight: 700;
          color: #64748B;
        }

        @keyframes sfPpSpin {
          to { transform: rotate(360deg); }
        }

        @keyframes sfPpSlide {
          0% { transform: translateX(-110%); }
          100% { transform: translateX(260%); }
        }

        @keyframes sfPpFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        @keyframes sfPpCardIn {
          from { opacity: 0; transform: translateY(10px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }

        @media (max-width: 480px) {
          .sf-pp-card {
            border-radius: 16px;
          }
          .sf-pp-header,
          .sf-pp-body,
          .sf-pp-footer {
            padding-left: 16px;
            padding-right: 16px;
          }
        }
      `}</style>

      <div className="sf-pp-card">
        <div className="sf-pp-accent-bar" />

        <div className="sf-pp-header">
          <div className="sf-pp-header-left">
            <div className="sf-pp-logo-tile">
              <img
                src="/logo.png"
                alt="Site Flow"
                className="sf-pp-logo-img"
              />
            </div>
            <div>
              <div className="sf-pp-title-row">
                <h3 id="sf-pp-modal-title">Preparing Your Workspace</h3>
                <span className="sf-pp-code-badge">RBAC SYNC</span>
              </div>
              <p className="sf-pp-subtitle">
                Signing in as <strong>{displayName}</strong> · {roleLabel}
              </p>
            </div>
          </div>
        </div>

        <div className="sf-pp-body">
          <div className="sf-pp-progress-box">
            <div className="sf-pp-progress-meta">
              <span className="sf-pp-progress-label">
                <Loader2 size={14} className="sf-pp-spin" />
                <span>Initializing ERP session & module access...</span>
              </span>
              <span className="sf-pp-progress-tag">SITE FLOW</span>
            </div>
            <div className="sf-pp-track">
              <div className="sf-pp-fill" />
            </div>
          </div>

          <div className="sf-pp-checklist">
            <div className="sf-pp-step is-done">
              <div className="sf-pp-step-left">
                <span className="sf-pp-step-icon is-green">
                  <CheckCircle2 size={14} />
                </span>
                <span>Session Token & Identity Verified</span>
              </div>
              <span className="sf-pp-step-status is-green">DONE</span>
            </div>

            <div className="sf-pp-step is-active">
              <div className="sf-pp-step-left">
                <span className="sf-pp-step-icon is-blue">
                  <ShieldCheck size={14} />
                </span>
                <span>Loading Role Permissions & Navigation</span>
              </div>
              <span className="sf-pp-step-status is-blue">SYNCING</span>
            </div>

            <div className="sf-pp-step">
              <div className="sf-pp-step-left">
                <span className="sf-pp-step-icon is-slate">
                  <FolderKanban size={14} />
                </span>
                <span>CRM, Projects, Finance & Procurement</span>
              </div>
              <span className="sf-pp-step-status is-slate">QUEUED</span>
            </div>
          </div>
        </div>

        <div className="sf-pp-footer">
          <div className="sf-pp-security-note">
            <Lock size={12} />
            <span>Encrypted Role-Based Access Control</span>
          </div>
          <span className="sf-pp-env-tag">v2026 ERP</span>
        </div>
      </div>
    </div>
  );
}

export default function ProtectedPage({ page, action = "view", children, anyOf = [] }) {
  const { can, loading, error, firstAccessiblePath, refreshPermissions } = usePermissions();

  if (!sessionStorage.getItem("sf_auth_token")) {
    return <Navigate to="/login" replace />;
  }

  if (loading) return <PermissionLoading />;

  if (error) {
    return (
      <div
        style={{
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: 24,
          backgroundColor: "#F4F7FB",
          fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
          textAlign: "center",
        }}
      >
        <div
          style={{
            position: "relative",
            overflow: "hidden",
            width: "100%",
            maxWidth: 440,
            background: "#FFFFFF",
            border: "1px solid #E2E8F0",
            borderRadius: 20,
            padding: "36px 28px",
            boxShadow: "0 20px 50px -12px rgba(15, 23, 42, 0.12)",
          }}
        >
          <div style={styles.topAccentBar} />
          <h2 style={{ margin: "0 0 8px", fontSize: 19, fontWeight: 800, color: "#0F172A" }}>
            Unable to verify your access
          </h2>
          <p style={{ color: "#64748B", fontSize: 13.5, lineHeight: 1.6, margin: "0 0 22px" }}>
            Please check your connection and try again.
          </p>
          <button
            type="button"
            onClick={refreshPermissions}
            style={{
              padding: "11px 20px",
              border: 0,
              borderRadius: 11,
              background: "linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)",
              color: "#FFFFFF",
              fontSize: 13.5,
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: "0 8px 20px -4px rgba(29, 78, 216, 0.4)",
            }}
          >
            Retry Verification
          </button>
        </div>
      </div>
    );
  }

  const allowed = anyOf.length
    ? anyOf.some(([permissionPage, permissionAction]) => can(permissionPage, permissionAction))
    : can(page, action);

  return allowed ? children : <AccessRestricted firstAccessiblePath={firstAccessiblePath} />;
}
