import React, { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import api from "../api/axios";

let permissionsCache = null;
let permissionsPromise = null;

export function clearPermissionsCache() {
  permissionsCache = null;
  permissionsPromise = null;
}

function PermissionLoadingScreen() {
  return (
    <div style={styles.overlay}>
      <div style={styles.card}>
        <div style={styles.iconWrapper}>
          <ShieldCheck size={27} />
        </div>

        <LoaderCircle size={30} style={styles.spinner} />

        <h3 style={styles.title}>Preparing Your Workspace</h3>

        <p style={styles.description}>
          Verifying your access and loading your permissions...
        </p>
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    position: "fixed",
    inset: 0,
    zIndex: 99999,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "rgba(15, 23, 42, 0.45)",
    backdropFilter: "blur(5px)",
  },
  card: {
    width: "min(390px, calc(100% - 40px))",
    padding: "38px 30px",
    borderRadius: 18,
    background: "#ffffff",
    boxShadow: "0 20px 60px rgba(0,0,0,0.15)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
  },
  iconWrapper: {
    width: 58,
    height: 58,
    borderRadius: 16,
    background: "#eff6ff",
    color: "#2563eb",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 22,
  },
  spinner: {
    color: "#2563eb",
    animation: "permissionSpin 1s linear infinite",
    marginBottom: 18,
  },
  title: {
    fontSize: 19,
    fontWeight: 700,
    color: "#172033",
    margin: "0 0 9px",
  },
  description: {
    fontSize: 13,
    lineHeight: 1.6,
    color: "#64748b",
    margin: 0,
  },
};

if (typeof document !== "undefined" && !document.getElementById("permission-loading-animation")) {
  const style = document.createElement("style");
  style.id = "permission-loading-animation";
  style.textContent = `
    @keyframes permissionSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
  `;
  document.head.appendChild(style);
}

export default function ProtectedPage({
  children,
  page,
  action = "view",
  anyOf = [],
}) {
  const [permissions, setPermissions] = useState(permissionsCache);
  const [loading, setLoading] = useState(!permissionsCache);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadPermissions() {
      try {
        if (!permissionsPromise) {
          permissionsPromise = api
            .get("/auth/my-permissions", {
              headers: { "Cache-Control": "no-cache" },
            })
            .then((response) => {
              const data = response.data?.data;

              if (!Array.isArray(data)) {
                throw new Error("Invalid permissions response");
              }

              permissionsCache = data;
              return data;
            })
            .catch((err) => {
              permissionsPromise = null;
              throw err;
            });
        }

        const data = await permissionsPromise;

        if (active) {
          setPermissions(data);
          setLoading(false);
        }
      } catch (err) {
        console.error("Permission loading failed:", err);

        if (active) {
          setError(true);
          setLoading(false);
        }
      }
    }

    loadPermissions();

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <PermissionLoadingScreen />;
  }

  if (error) {
    return (
      <div style={{ padding: 30, textAlign: "center" }}>
        <h2>Unable to load permissions</h2>
        <p>Please check your connection and log in again.</p>
      </div>
    );
  }

  const hasPermission = (pageKey, permissionAction = "view") =>
    permissions?.some(
      (permission) =>
        permission.page_key === pageKey &&
        permission.permission_key === permissionAction
    );

  const allowed = page
    ? hasPermission(page, action)
    : anyOf.length > 0 &&
      anyOf.some(([pageKey, permissionAction]) =>
        hasPermission(pageKey, permissionAction)
      );

  if (!allowed) {
    return (
      <div style={{ padding: 40, textAlign: "center" }}>
        <h2>Access Denied</h2>
        <p>You do not have permission to access this page.</p>
      </div>
    );
  }

  return children;
}