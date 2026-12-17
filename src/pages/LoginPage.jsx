// src/pages/LoginPage.jsx
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  ShieldCheck,
  FolderKanban,
  KeyRound,
  X,
  Loader2,
} from 'lucide-react';
import api from '../api/axios';
import { usePermissions, getFirstAccessiblePath } from '../auth/PermissionContext';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

export default function LoginPage({
  onLoginSuccess,
  authBasePath = '/auth',
  redirectPath = '/dashboard',
}) {
  const navigate = useNavigate();
  const { refreshPermissions } = usePermissions();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Forgot Password Modal State
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);

  // Centered Login Response Modal State
  const [responseModal, setResponseModal] = useState({
    open: false,
    type: 'success',
    title: '',
    message: '',
    payload: null,
  });

  // Dedicated Preparing Your Workspace Modal State (matches Sidebar ERP Console)
  const [workspacePreparing, setWorkspacePreparing] = useState({
    open: false,
    user: null,
    step: 1, // 1 = verifying session, 2 = syncing RBAC permissions, 3 = routing to module
  });

  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  const applyAuthSession = useCallback((token, user) => {
    if (token) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
      if (user) {
        sessionStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
      }
      api.defaults.headers.common.Authorization = `Bearer ${token}`;
    } else {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      sessionStorage.removeItem(USER_STORAGE_KEY);
      delete api.defaults.headers.common.Authorization;
    }
  }, []);

  const redirectAfterLogin = useCallback(
    async (payload) => {
      setWorkspacePreparing({
        open: true,
        user: payload?.user || null,
        step: 1,
      });

      if (onLoginSuccess) await onLoginSuccess(payload);

      setWorkspacePreparing((prev) => ({
        ...prev,
        open: true,
        step: 2,
      }));

      const permissionMap = await refreshPermissions();
      if (!permissionMap) {
        setWorkspacePreparing({ open: false, user: null, step: 1 });
        setResponseModal({
          open: true,
          type: 'error',
          title: 'Unable to load your workspace',
          message:
            'Your login succeeded, but we could not retrieve your page permissions. Please try again.',
          payload: null,
        });
        return;
      }

      setWorkspacePreparing((prev) => ({
        ...prev,
        open: true,
        step: 3,
      }));

      const destination = getFirstAccessiblePath(permissionMap);
      if (destination) {
        navigate(destination, { replace: true });
      } else {
        navigate('/no-access', { replace: true });
      }
    },
    [navigate, onLoginSuccess, refreshPermissions]
  );

  // 1. Validate existing session on mount via GET /auth/validate -> redirect if already valid
  useEffect(() => {
    let isMounted = true;

    const validateExistingSession = async () => {
      const existingToken = sessionStorage.getItem(TOKEN_STORAGE_KEY);
      if (!existingToken) {
        if (isMounted) setCheckingSession(false);
        return;
      }

      try {
        const res = await api.get(`${authBasePath}/validate`, {
          headers: { Authorization: `Bearer ${existingToken}` },
        });

        if (res.data?.success && res.data?.valid && res.data?.user) {
          applyAuthSession(existingToken, res.data.user);
          await redirectAfterLogin({ token: existingToken, user: res.data.user });
          return;
        } else {
          applyAuthSession(null, null);
        }
      } catch {
        applyAuthSession(null, null);
      } finally {
        if (isMounted) setCheckingSession(false);
      }
    };

    validateExistingSession();

    return () => {
      isMounted = false;
    };
  }, [authBasePath, applyAuthSession, redirectAfterLogin]);

  // 2. Keep session alive via POST /auth/heartbeat on genuine user activity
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
          applyAuthSession(null, null);
        }
      }
    };

    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((evt) => window.addEventListener(evt, sendHeartbeat, { passive: true }));

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, sendHeartbeat));
    };
  }, [authBasePath, applyAuthSession]);

  // 3. Auto-transition from login success confirmation into Preparing Your Workspace
  useEffect(() => {
    if (!responseModal.open || responseModal.type !== 'success' || !responseModal.payload) {
      return;
    }

    const timer = setTimeout(() => {
      const payload = responseModal.payload;
      setResponseModal((prev) => ({ ...prev, open: false }));
      redirectAfterLogin(payload);
    }, 950);

    return () => clearTimeout(timer);
  }, [responseModal, redirectAfterLogin]);

  // 4. Submit login via POST /auth/login and display response in centered modal
  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await api.post(`${authBasePath}/login`, {
        email: email.trim().toLowerCase(),
        password,
      });

      const { success, token, user, message } = response.data || {};

      if (!success || !token) {
        throw new Error(message || 'Authentication failed. Please try again.');
      }

      applyAuthSession(token, user);

      setResponseModal({
        open: true,
        type: 'success',
        title: message || 'Login successful',
        message: user?.name
          ? `Welcome back, ${user.name}${user.role ? ` (${user.role})` : ''}. Initializing your Site Flow workspace...`
          : 'Initializing your Site Flow workspace...',
        payload: { token, user },
      });
    } catch (err) {
      applyAuthSession(null, null);
      const status = err?.response?.status;
      const serverMessage =
        err?.response?.data?.message ||
        err?.message ||
        'Unable to sign in. Please check your credentials.';

      setResponseModal({
        open: true,
        type: status === 403 ? 'disabled' : 'error',
        title: status === 403 ? 'Account Disabled' : 'Authentication Failed',
        message: serverMessage,
        payload: null,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCloseResponseModal = async () => {
    const { type, payload } = responseModal;
    setResponseModal((prev) => ({ ...prev, open: false }));

    if (type === 'success' && payload) {
      await redirectAfterLogin(payload);
    }
  };

  const handleResetSubmit = (e) => {
    e.preventDefault();
    setResetSent(true);
  };

  return (
    <div className="sf-page-wrapper">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');

        html, body, #root {
          margin: 0;
          padding: 0;
          width: 100%;
          min-height: 100%;
          background-color: #F4F7FB;
          overflow-x: hidden;
        }

        .sf-page-wrapper {
          width: 100%;
          min-height: 100vh;
          min-height: 100dvh;
          background-color: #F4F7FB;
          overflow-x: hidden;
        }

        .sf-login-root {
          display: flex;
          flex-direction: row;
          width: 100%;
          min-height: 100vh;
          min-height: 100dvh;
        }

        .sf-login-root *,
        .sf-modal-backdrop *,
        .sf-perm-backdrop * {
          box-sizing: border-box;
          font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
        }

        /* =========================================================
           LEFT HERO PANEL
           ========================================================= */
        .sf-left-panel {
          position: relative;
          flex: 0 0 46%;
          width: 46%;
          min-height: 100dvh;
          padding: clamp(32px, 5vw, 68px);
          display: flex;
          flex-direction: column;
          justify-content: center;
          overflow: hidden;
          color: #FFFFFF;
          background-color: #050816;
          background-image:
            radial-gradient(circle at 14% 20%, rgba(37, 99, 235, 0.48) 0%, transparent 48%),
            radial-gradient(circle at 86% 82%, rgba(29, 78, 216, 0.36) 0%, transparent 52%),
            radial-gradient(circle at 50% 45%, rgba(14, 165, 233, 0.14) 0%, transparent 48%);
        }

        .sf-grid-overlay {
          position: absolute;
          inset: 0;
          pointer-events: none;
          background-size: 46px 46px;
          background-image:
            linear-gradient(to right, rgba(255, 255, 255, 0.045) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(255, 255, 255, 0.045) 1px, transparent 1px);
          mask-image: radial-gradient(ellipse at center, black 42%, transparent 88%);
          -webkit-mask-image: radial-gradient(ellipse at center, black 42%, transparent 88%);
        }

        .sf-orb-primary {
          position: absolute;
          width: clamp(220px, 34vw, 480px);
          height: clamp(220px, 34vw, 480px);
          border-radius: 50%;
          background: radial-gradient(circle, rgba(59, 130, 246, 0.34) 0%, rgba(59, 130, 246, 0) 70%);
          bottom: -12%;
          left: -10%;
          filter: blur(22px);
          pointer-events: none;
          animation: sfOrbFloat 8s ease-in-out infinite alternate;
        }

        .sf-orb-secondary {
          position: absolute;
          width: clamp(180px, 26vw, 360px);
          height: clamp(180px, 26vw, 360px);
          border-radius: 50%;
          background: radial-gradient(circle, rgba(56, 189, 248, 0.22) 0%, rgba(56, 189, 248, 0) 70%);
          top: -8%;
          right: -8%;
          filter: blur(20px);
          pointer-events: none;
          animation: sfOrbFloat 10s ease-in-out infinite alternate-reverse;
        }

        @keyframes sfOrbFloat {
          0% { transform: translate(0, 0) scale(1); }
          100% { transform: translate(18px, -18px) scale(1.06); }
        }

        .sf-hero-center {
          position: relative;
          z-index: 2;
          max-width: 490px;
          margin: 0 auto;
          width: 100%;
          animation: sfSlideUpFade 0.65s cubic-bezier(0.16, 1, 0.3, 1) both;
        }

        .sf-hero-accent-line {
          width: 52px;
          height: 4px;
          border-radius: 999px;
          background: linear-gradient(90deg, #3B82F6 0%, #38BDF8 100%);
          margin-bottom: 22px;
          box-shadow: 0 0 20px rgba(59, 130, 246, 0.75);
        }

        .sf-hero-title {
          font-size: clamp(1.85rem, 3.6vw, 3.45rem);
          font-weight: 800;
          line-height: 1.1;
          letter-spacing: -0.035em;
          margin: 0 0 14px 0;
          color: #FFFFFF;
        }

        .sf-hero-accent {
          display: inline-block;
          background: linear-gradient(95deg, #60A5FA 0%, #7DD3FC 50%, #93C5FD 100%);
          background-size: 200% auto;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          animation: sfTextShimmer 6s ease-in-out infinite alternate;
        }

        @keyframes sfTextShimmer {
          0% { background-position: 0% 50%; }
          100% { background-position: 100% 50%; }
        }

        .sf-hero-tagline {
          font-size: clamp(0.95rem, 1.15vw, 1.12rem);
          line-height: 1.6;
          font-weight: 400;
          color: #94A3B8;
          margin: 0;
          max-width: 410px;
        }

        /* =========================================================
           RIGHT FORM PANEL & ELEVATED LOGIN BOX
           ========================================================= */
        .sf-right-panel {
          position: relative;
          flex: 1 1 54%;
          width: 54%;
          min-height: 100dvh;
          padding: clamp(24px, 4vw, 48px);
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          background-color: #F4F7FB;
          background-image:
            radial-gradient(at 88% 12%, rgba(59, 130, 246, 0.14) 0px, transparent 48%),
            radial-gradient(at 12% 88%, rgba(14, 165, 233, 0.12) 0px, transparent 48%),
            radial-gradient(at 50% 50%, rgba(255, 255, 255, 0.8) 0px, transparent 100%);
        }

        .sf-right-dots {
          position: absolute;
          inset: 0;
          pointer-events: none;
          background-image: radial-gradient(rgba(148, 163, 184, 0.28) 1px, transparent 1px);
          background-size: 24px 24px;
          mask-image: radial-gradient(ellipse at center, black 35%, transparent 82%);
          -webkit-mask-image: radial-gradient(ellipse at center, black 35%, transparent 82%);
        }

        .sf-card-aura {
          position: relative;
          width: 100%;
          max-width: 444px;
          z-index: 2;
          animation: sfSlideUpFade 0.6s cubic-bezier(0.16, 1, 0.3, 1) 0.08s both;
        }

        .sf-card-aura::before {
          content: '';
          position: absolute;
          inset: -2px;
          border-radius: 26px;
          background: linear-gradient(135deg, rgba(37, 99, 235, 0.32), rgba(56, 189, 248, 0.12), rgba(255, 255, 255, 0.9));
          z-index: -1;
          filter: blur(1px);
        }

        .sf-card-aura::after {
          content: '';
          position: absolute;
          inset: 14px;
          border-radius: 26px;
          background: radial-gradient(circle, rgba(37, 99, 235, 0.16) 0%, transparent 72%);
          z-index: -2;
          filter: blur(20px);
          pointer-events: none;
        }

        .sf-form-card {
          position: relative;
          width: 100%;
          background: rgba(255, 255, 255, 0.98);
          backdrop-filter: blur(20px);
          -webkit-backdrop-filter: blur(20px);
          padding: 40px 36px;
          border-radius: 24px;
          border: 1px solid rgba(255, 255, 255, 0.95);
          box-shadow:
            0 24px 52px -14px rgba(15, 23, 42, 0.11),
            0 8px 20px -4px rgba(15, 23, 42, 0.04),
            inset 0 1px 0 rgba(255, 255, 255, 1);
          overflow: hidden;
          transition: transform 0.35s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.35s cubic-bezier(0.16, 1, 0.3, 1);
        }

        @media (hover: hover) {
          .sf-form-card:hover {
            transform: translateY(-2px);
            box-shadow:
              0 32px 64px -14px rgba(15, 23, 42, 0.14),
              0 10px 24px -4px rgba(26, 86, 219, 0.06),
              inset 0 1px 0 rgba(255, 255, 255, 1);
          }
        }

        .sf-card-top-bar {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 4px;
          background: linear-gradient(90deg, #1E3A8A 0%, #2563EB 50%, #38BDF8 100%);
        }

        @keyframes sfSlideUpFade {
          from {
            opacity: 0;
            transform: translateY(16px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .sf-stagger-1 { animation: sfSlideUpFade 0.55s cubic-bezier(0.16, 1, 0.3, 1) 0.10s both; }
        .sf-stagger-2 { animation: sfSlideUpFade 0.55s cubic-bezier(0.16, 1, 0.3, 1) 0.16s both; }
        .sf-stagger-3 { animation: sfSlideUpFade 0.55s cubic-bezier(0.16, 1, 0.3, 1) 0.22s both; }
        .sf-stagger-4 { animation: sfSlideUpFade 0.55s cubic-bezier(0.16, 1, 0.3, 1) 0.28s both; }
        .sf-stagger-5 { animation: sfSlideUpFade 0.55s cubic-bezier(0.16, 1, 0.3, 1) 0.34s both; }

        .sf-logo-wrap {
          display: flex;
          justify-content: center;
          margin-bottom: 20px;
        }

        .sf-logo-box {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
        }

        .sf-logo-img {
          height: 46px;
          width: auto;
          object-fit: contain;
          display: block;
          flex-shrink: 0;
        }

        .sf-logo-title {
          font-size: 23px;
          font-weight: 800;
          letter-spacing: -0.03em;
          color: #0F172A;
          line-height: 1.1;
        }

        .sf-logo-sub {
          font-size: 11.5px;
          font-weight: 600;
          color: #64748B;
          margin-top: 3px;
          line-height: 1.2;
        }

        .sf-heading-wrap {
          text-align: center;
          margin-bottom: 26px;
        }

        .sf-welcome-title {
          font-size: clamp(1.4rem, 2.1vw, 1.72rem);
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.025em;
          margin: 0 0 6px 0;
        }

        .sf-welcome-sub {
          font-size: 0.9rem;
          color: #64748B;
          margin: 0;
          line-height: 1.5;
        }

        .sf-form {
          display: flex;
          flex-direction: column;
          gap: 18px;
        }

        .sf-field-group {
          display: flex;
          flex-direction: column;
        }

        .sf-label-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          margin-bottom: 7px;
        }

        .sf-label {
          font-size: 0.84rem;
          font-weight: 700;
          color: #1E293B;
          margin-bottom: 7px;
          transition: color 0.2s ease;
        }

        .sf-label-row .sf-label {
          margin-bottom: 0;
        }

        .sf-field-group:focus-within .sf-label {
          color: #1D4ED8;
        }

        .sf-forgot-btn {
          position: relative;
          background: none;
          border: none;
          color: #1D4ED8;
          font-size: 0.82rem;
          font-weight: 600;
          cursor: pointer;
          padding: 4px 0;
          transition: color 0.2s ease;
          -webkit-tap-highlight-color: transparent;
        }

        .sf-forgot-btn:hover {
          color: #1E3A8A;
          text-decoration: underline;
        }

        .sf-input-wrapper {
          position: relative;
          display: flex;
          align-items: center;
          width: 100%;
        }

        .sf-input-icon {
          position: absolute;
          left: 15px;
          display: flex;
          align-items: center;
          color: #94A3B8;
          pointer-events: none;
          transition: color 0.22s ease, transform 0.22s ease;
        }

        .sf-input-wrapper:focus-within .sf-input-icon {
          color: #1D4ED8;
          transform: scale(1.06);
        }

        .sf-input {
          width: 100%;
          height: 50px;
          padding: 0 16px 0 44px;
          font-size: 16px;
          font-weight: 500;
          color: #0F172A;
          background-color: #F8FAFC;
          border: 1.5px solid #E2E8F0;
          border-radius: 13px;
          appearance: none;
          -webkit-appearance: none;
          transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .sf-input::placeholder {
          color: #94A3B8;
          font-weight: 400;
          font-size: 15px;
        }

        .sf-input:hover {
          border-color: #CBD5E1;
          background-color: #FFFFFF;
        }

        .sf-input:focus {
          outline: none;
          background-color: #FFFFFF;
          border-color: #2563EB;
          box-shadow:
            0 0 0 4px rgba(37, 99, 235, 0.12),
            0 4px 12px -2px rgba(37, 99, 235, 0.08);
        }

        .sf-eye-btn {
          position: absolute;
          right: 10px;
          width: 36px;
          height: 36px;
          background: none;
          border: none;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 9px;
          color: #64748B;
          transition: all 0.18s ease;
          -webkit-tap-highlight-color: transparent;
        }

        .sf-eye-btn:hover {
          background-color: #EFF6FF;
          color: #1D4ED8;
        }

        .sf-submit-btn {
          position: relative;
          overflow: hidden;
          width: 100%;
          height: 52px;
          background: linear-gradient(135deg, #2563EB 0%, #1D4ED8 55%, #1E3A8A 100%);
          color: #FFFFFF;
          font-size: 16px;
          font-weight: 700;
          letter-spacing: 0.015em;
          border: none;
          border-radius: 13px;
          margin-top: 6px;
          box-shadow:
            0 10px 24px -4px rgba(29, 78, 216, 0.44),
            inset 0 1px 0 rgba(255, 255, 255, 0.25);
          transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
          -webkit-tap-highlight-color: transparent;
        }

        .sf-submit-btn::before {
          content: '';
          position: absolute;
          top: 0;
          left: -100%;
          width: 60%;
          height: 100%;
          background: linear-gradient(
            90deg,
            transparent,
            rgba(255, 255, 255, 0.24),
            transparent
          );
          transform: skewX(-20deg);
          transition: left 0.6s ease;
        }

        @media (hover: hover) {
          .sf-submit-btn:hover:not(:disabled)::before {
            left: 160%;
          }

          .sf-submit-btn:hover:not(:disabled) {
            transform: translateY(-2px);
            box-shadow:
              0 16px 32px -4px rgba(29, 78, 216, 0.54),
              inset 0 1px 0 rgba(255, 255, 255, 0.35);
          }
        }

        .sf-submit-btn:active:not(:disabled) {
          transform: scale(0.985);
        }

        .sf-btn-content {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
        }

        .sf-btn-arrow {
          transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
        }

        @media (hover: hover) {
          .sf-submit-btn:hover:not(:disabled) .sf-btn-arrow {
            transform: translateX(4px);
          }
        }

        .sf-spin {
          animation: sfSpin 0.85s linear infinite;
        }

        @keyframes sfSpin {
          to { transform: rotate(360deg); }
        }

        /* =========================================================
           PREPARING YOUR WORKSPACE MODAL (SITE FLOW ERP CONSOLE)
           ========================================================= */
        .sf-perm-backdrop {
          position: fixed;
          inset: 0;
          z-index: 99999;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          background-color: rgba(244, 247, 251, 0.84);
          background-image:
            radial-gradient(at 88% 12%, rgba(37, 99, 235, 0.12) 0px, transparent 45%),
            radial-gradient(at 14% 88%, rgba(14, 165, 233, 0.1) 0px, transparent 48%);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          animation: sfFadeIn 0.2s ease-out;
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
          animation: sfModalPop 0.26s cubic-bezier(0.16, 1, 0.3, 1);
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

        @keyframes sfPermSlide {
          0% { transform: translateX(-110%); }
          100% { transform: translateX(260%); }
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
          transition: all 0.2s ease;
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

        /* =========================================================
           CENTERED MODALS (Response & Forgot Password)
           ========================================================= */
        .sf-modal-backdrop {
          position: fixed;
          inset: 0;
          background-color: rgba(15, 23, 42, 0.54);
          backdrop-filter: blur(7px);
          -webkit-backdrop-filter: blur(7px);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 999;
          padding: 16px;
          overflow-y: auto;
          animation: sfFadeIn 0.2s ease-out;
        }

        @keyframes sfFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        .sf-modal-card {
          position: relative;
          background-color: #FFFFFF;
          border-radius: 22px;
          border: 1px solid #E2E8F0;
          padding: 32px 28px 28px;
          width: 100%;
          max-width: 400px;
          overflow: hidden;
          box-shadow: 0 28px 60px -12px rgba(15, 23, 42, 0.28);
          animation: sfModalPop 0.28s cubic-bezier(0.16, 1, 0.3, 1);
        }

        @keyframes sfModalPop {
          from {
            opacity: 0;
            transform: scale(0.95) translateY(10px);
          }
          to {
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }

        .sf-modal-close-btn {
          position: absolute;
          top: 14px;
          right: 14px;
          width: 34px;
          height: 34px;
          border-radius: 10px;
          border: none;
          background: transparent;
          color: #64748B;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: background-color 0.15s ease, color 0.15s ease;
        }

        .sf-modal-close-btn:hover {
          background-color: #F1F5F9;
          color: #0F172A;
        }

        .sf-response-modal-body {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
        }

        .sf-response-icon-ring {
          width: 64px;
          height: 64px;
          border-radius: 20px;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 18px;
          animation: sfIconBounce 0.42s cubic-bezier(0.16, 1, 0.3, 1);
        }

        @keyframes sfIconBounce {
          0% { transform: scale(0.7); opacity: 0; }
          70% { transform: scale(1.06); }
          100% { transform: scale(1); opacity: 1; }
        }

        .sf-ring-success {
          background-color: #ECFDF5;
          color: #059669;
          box-shadow: 0 0 0 8px rgba(16, 185, 129, 0.08);
        }

        .sf-ring-error {
          background-color: #FEF2F2;
          color: #DC2626;
          box-shadow: 0 0 0 8px rgba(239, 68, 68, 0.08);
        }

        .sf-ring-disabled {
          background-color: #FFFBEB;
          color: #D97706;
          box-shadow: 0 0 0 8px rgba(245, 158, 11, 0.08);
        }

        .sf-response-title {
          font-size: 1.25rem;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -0.02em;
          margin: 0 0 8px 0;
        }

        .sf-response-message {
          font-size: 0.92rem;
          color: #64748B;
          line-height: 1.55;
          margin: 0 0 24px 0;
        }

        .sf-response-btn {
          width: 100%;
          height: 48px;
          border: none;
          border-radius: 13px;
          font-size: 0.95rem;
          font-weight: 700;
          color: #FFFFFF;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          transition: transform 0.18s ease, filter 0.18s ease;
        }

        .sf-response-btn:hover {
          transform: translateY(-1px);
          filter: brightness(1.06);
        }

        .sf-btn-success {
          background: linear-gradient(135deg, #10B981 0%, #059669 100%);
          box-shadow: 0 8px 20px -4px rgba(5, 150, 105, 0.42);
        }

        .sf-btn-error {
          background: linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%);
          box-shadow: 0 8px 20px -4px rgba(29, 78, 216, 0.4);
        }

        .sf-modal-title {
          font-size: 1.22rem;
          font-weight: 800;
          color: #0F172A;
          margin: 4px 0 8px 0;
        }

        .sf-modal-desc {
          font-size: 0.9rem;
          color: #64748B;
          line-height: 1.55;
          margin: 0 0 20px 0;
        }

        .sf-modal-actions {
          display: flex;
          justify-content: flex-end;
          gap: 10px;
        }

        .sf-cancel-btn {
          height: 46px;
          padding: 0 18px;
          background-color: #F1F5F9;
          color: #475569;
          border: none;
          border-radius: 12px;
          font-size: 0.9rem;
          font-weight: 600;
          cursor: pointer;
          transition: background-color 0.18s ease, color 0.18s ease;
        }

        .sf-cancel-btn:hover {
          background-color: #E2E8F0;
          color: #0F172A;
        }

        .sf-modal-submit-btn {
          height: 46px;
          padding: 0 20px;
          background: linear-gradient(135deg, #2563EB 0%, #1E3A8A 100%);
          color: #FFFFFF;
          border: none;
          border-radius: 12px;
          font-size: 0.9rem;
          font-weight: 600;
          cursor: pointer;
          box-shadow: 0 6px 18px -3px rgba(29, 78, 216, 0.4);
        }

        /* =========================================================
           TABLET & MOBILE RESPONSIVE LAYOUT (<= 960px)
           ========================================================= */
        @media (max-width: 960px) {
          .sf-login-root {
            flex-direction: column;
            min-height: 100dvh;
          }

          .sf-left-panel {
            flex: none;
            width: 100%;
            min-height: auto;
            padding: 36px 24px 64px;
            text-align: center;
          }

          .sf-hero-center {
            max-width: 520px;
          }

          .sf-hero-accent-line {
            margin: 0 auto 16px;
          }

          .sf-hero-tagline {
            margin: 0 auto;
            max-width: 440px;
          }

          .sf-right-panel {
            flex: 1 1 auto;
            width: 100%;
            min-height: auto;
            justify-content: flex-start;
            padding: 0 16px calc(36px + env(safe-area-inset-bottom, 0px));
          }

          .sf-card-aura {
            margin-top: -38px;
          }
        }

        @media (max-width: 480px) {
          .sf-left-panel {
            padding: calc(28px + env(safe-area-inset-top, 0px)) 20px 56px;
          }

          .sf-hero-accent-line {
            width: 40px;
            height: 3.5px;
            margin-bottom: 14px;
          }

          .sf-hero-title {
            font-size: 1.72rem;
            margin-bottom: 10px;
          }

          .sf-hero-tagline {
            font-size: 0.88rem;
            line-height: 1.55;
          }

          .sf-right-panel {
            padding: 0 14px calc(28px + env(safe-area-inset-bottom, 0px));
          }

          .sf-card-aura {
            margin-top: -32px;
          }

          .sf-form-card {
            border-radius: 20px;
            padding: 28px 20px 26px;
          }

          .sf-logo-img {
            height: 40px;
          }

          .sf-logo-title {
            font-size: 20px;
          }

          .sf-logo-sub {
            font-size: 10.5px;
          }

          .sf-heading-wrap {
            margin-bottom: 22px;
          }

          .sf-welcome-title {
            font-size: 1.38rem;
          }

          .sf-welcome-sub {
            font-size: 0.84rem;
          }

          .sf-form {
            gap: 16px;
          }

          .sf-modal-actions {
            flex-direction: column-reverse;
          }

          .sf-cancel-btn,
          .sf-modal-submit-btn {
            width: 100%;
          }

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

        @media (max-width: 350px) {
          .sf-form-card {
            padding: 24px 16px;
          }

          .sf-logo-box {
            gap: 8px;
          }

          .sf-logo-img {
            height: 34px;
          }

          .sf-logo-title {
            font-size: 18px;
          }
        }
      `}</style>

      <div className="sf-login-root">
        {/* LEFT PANEL */}
        <div className="sf-left-panel">
          <div className="sf-grid-overlay" />
          <div className="sf-orb-primary" />
          <div className="sf-orb-secondary" />

          <div className="sf-hero-center">
            <div className="sf-hero-accent-line" />
            <h1 className="sf-hero-title">
              Build with clarity.
              <br />
              <span className="sf-hero-accent">Deliver on time.</span>
            </h1>
            <p className="sf-hero-tagline">
              Every site, measurement, and milestone—orchestrated in one seamless flow.
            </p>
          </div>
        </div>

        {/* RIGHT PANEL */}
        <div className="sf-right-panel">
          <div className="sf-right-dots" />

          <div className="sf-card-aura">
            <div className="sf-form-card">
              <div className="sf-card-top-bar" />

              <div className="sf-logo-wrap sf-stagger-1">
                <SiteFlowLogo />
              </div>

              <div className="sf-heading-wrap sf-stagger-2">
                <h2 className="sf-welcome-title">Welcome back</h2>
                <p className="sf-welcome-sub">
                  {checkingSession
                    ? 'Verifying active session...'
                    : 'Enter your credentials to access your workspace.'}
                </p>
              </div>

              <form onSubmit={handleLogin} className="sf-form">
                {/* Email Field */}
                <div className="sf-field-group sf-stagger-3">
                  <label htmlFor="sf-email" className="sf-label">
                    Email Address
                  </label>
                  <div className="sf-input-wrapper">
                    <span className="sf-input-icon">
                      <Mail size={18} strokeWidth={2} />
                    </span>
                    <input
                      id="sf-email"
                      type="email"
                      required
                      autoComplete="email"
                      disabled={loading || checkingSession}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="sf-input"
                    />
                  </div>
                </div>

                {/* Password Field */}
                <div className="sf-field-group sf-stagger-4">
                  <div className="sf-label-row">
                    <label htmlFor="sf-password" className="sf-label">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(email);
                        setResetSent(false);
                        setIsForgotModalOpen(true);
                      }}
                      className="sf-forgot-btn"
                    >
                      Forgot password?
                    </button>
                  </div>

                  <div className="sf-input-wrapper">
                    <span className="sf-input-icon">
                      <Lock size={18} strokeWidth={2} />
                    </span>
                    <input
                      id="sf-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      disabled={loading || checkingSession}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="sf-input"
                      style={{ paddingRight: '48px' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="sf-eye-btn"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={18} strokeWidth={2} /> : <Eye size={18} strokeWidth={2} />}
                    </button>
                  </div>
                </div>

                {/* Submit Button */}
                <div className="sf-stagger-5">
                  <button
                    type="submit"
                    disabled={loading || checkingSession}
                    className="sf-submit-btn"
                    style={{
                      opacity: loading || checkingSession ? 0.85 : 1,
                      cursor: loading || checkingSession ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <span className="sf-btn-content">
                      {loading ? (
                        <>
                          <Loader2 size={18} strokeWidth={2.4} className="sf-spin" />
                          <span>Signing in...</span>
                        </>
                      ) : (
                        <>
                          <span>Sign In</span>
                          <ArrowRight size={18} strokeWidth={2.3} className="sf-btn-arrow" />
                        </>
                      )}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>

      {/* PREPARING YOUR WORKSPACE MODAL (SITE FLOW ERP WORKSPACE CONSOLE) */}
      {workspacePreparing.open && (
        <PreparingWorkspaceModal
          user={workspacePreparing.user}
          step={workspacePreparing.step}
        />
      )}

      {/* CENTERED LOGIN RESPONSE MODAL */}
      {responseModal.open && (
        <div
          className="sf-modal-backdrop"
          onClick={handleCloseResponseModal}
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div
              className="sf-card-top-bar"
              style={{
                background:
                  responseModal.type === 'success'
                    ? 'linear-gradient(90deg, #059669 0%, #10B981 50%, #34D399 100%)'
                    : responseModal.type === 'disabled'
                    ? 'linear-gradient(90deg, #B45309 0%, #F59E0B 100%)'
                    : 'linear-gradient(90deg, #991B1B 0%, #EF4444 100%)',
              }}
            />

            <button
              type="button"
              onClick={handleCloseResponseModal}
              className="sf-modal-close-btn"
              aria-label="Close modal"
            >
              <X size={18} />
            </button>

            <div className="sf-response-modal-body">
              <div
                className={`sf-response-icon-ring ${
                  responseModal.type === 'success'
                    ? 'sf-ring-success'
                    : responseModal.type === 'disabled'
                    ? 'sf-ring-disabled'
                    : 'sf-ring-error'
                }`}
              >
                {responseModal.type === 'success' ? (
                  <CheckCircle2 size={32} strokeWidth={2.2} />
                ) : responseModal.type === 'disabled' ? (
                  <ShieldAlert size={32} strokeWidth={2.2} />
                ) : (
                  <XCircle size={32} strokeWidth={2.2} />
                )}
              </div>

              <h3 className="sf-response-title">{responseModal.title}</h3>
              <p className="sf-response-message">{responseModal.message}</p>

              <button
                type="button"
                onClick={handleCloseResponseModal}
                className={`sf-response-btn ${
                  responseModal.type === 'success' ? 'sf-btn-success' : 'sf-btn-error'
                }`}
              >
                {responseModal.type === 'success' ? (
                  <>
                    <span>Prepare My Workspace</span>
                    <ArrowRight size={18} strokeWidth={2.3} />
                  </>
                ) : (
                  <span>Try Again</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FORGOT PASSWORD MODAL */}
      {isForgotModalOpen && (
        <div
          className="sf-modal-backdrop"
          onClick={() => setIsForgotModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sf-card-top-bar" />
            <button
              type="button"
              onClick={() => setIsForgotModalOpen(false)}
              className="sf-modal-close-btn"
              aria-label="Close modal"
            >
              <X size={18} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  backgroundColor: '#EFF6FF',
                  color: '#1D4ED8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <KeyRound size={18} strokeWidth={2.2} />
              </div>
              <h3 className="sf-modal-title" style={{ margin: 0 }}>
                Reset your password
              </h3>
            </div>

            {!resetSent ? (
              <form onSubmit={handleResetSubmit}>
                <p className="sf-modal-desc">
                  Enter your Site Flow account email and we'll send a secure link
                  to reset your password.
                </p>
                <div className="sf-input-wrapper" style={{ marginBottom: '18px' }}>
                  <span className="sf-input-icon">
                    <Mail size={18} strokeWidth={2} />
                  </span>
                  <input
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="sf-input"
                  />
                </div>
                <div className="sf-modal-actions">
                  <button
                    type="button"
                    onClick={() => setIsForgotModalOpen(false)}
                    className="sf-cancel-btn"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="sf-modal-submit-btn">
                    Send Reset Link
                  </button>
                </div>
              </form>
            ) : (
              <div className="sf-response-modal-body" style={{ paddingTop: '8px' }}>
                <div className="sf-response-icon-ring sf-ring-success">
                  <CheckCircle2 size={30} strokeWidth={2.2} />
                </div>
                <p className="sf-modal-desc">
                  If an account exists for <strong>{resetEmail}</strong>, a password
                  reset link is on its way.
                </p>
                <button
                  type="button"
                  onClick={() => setIsForgotModalOpen(false)}
                  className="sf-submit-btn"
                  style={{ marginTop: '4px' }}
                >
                  Back to Sign In
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Helper utility for other pages/components (e.g., DashboardPage) to log out via POST /auth/logout
 */
export async function logoutSession(authBasePath = '/auth') {
  const token = sessionStorage.getItem(TOKEN_STORAGE_KEY);
  try {
    if (token) {
      await api.post(
        `${authBasePath}/logout`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
    }
  } finally {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(USER_STORAGE_KEY);
    delete api.defaults.headers.common.Authorization;
  }
}

function PreparingWorkspaceModal({ user, step = 2 }) {
  const displayName = user?.name || user?.email || 'Team Member';
  const roleLabel = (user?.role || 'STAFF').toUpperCase();

  return (
    <div
      className="sf-perm-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sf-login-perm-modal-title"
    >
      <div className="sf-perm-card">
        <div className="sf-perm-accent-bar" />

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
                <h3 id="sf-login-perm-modal-title">Preparing Your Workspace</h3>
                <span className="sf-perm-code-badge">RBAC SYNC</span>
              </div>
              <p className="sf-perm-subtitle">
                Signing in as <strong>{displayName}</strong> · {roleLabel}
              </p>
            </div>
          </div>
        </div>

        <div className="sf-perm-body">
          <div className="sf-perm-progress-box">
            <div className="sf-perm-progress-meta">
              <span className="sf-perm-progress-label">
                <Loader2 size={14} className="sf-spin" style={{ color: '#2563EB' }} />
                <span>
                  {step >= 3
                    ? 'Opening your default module...'
                    : 'Initializing ERP session & module access...'}
                </span>
              </span>
              <span className="sf-perm-progress-tag">SITE FLOW</span>
            </div>
            <div className="sf-perm-track">
              <div className="sf-perm-fill" />
            </div>
          </div>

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

            <div className={`sf-perm-step ${step === 2 ? 'is-active' : 'is-done'}`}>
              <div className="sf-perm-step-left">
                <span
                  className={`sf-perm-step-icon ${
                    step >= 3 ? 'is-green' : 'is-blue'
                  }`}
                >
                  {step >= 3 ? <CheckCircle2 size={14} /> : <ShieldCheck size={14} />}
                </span>
                <span>Loading Role Permissions & Navigation</span>
              </div>
              <span
                className={`sf-perm-step-status ${
                  step >= 3 ? 'is-green' : 'is-blue'
                }`}
              >
                {step >= 3 ? 'DONE' : 'SYNCING'}
              </span>
            </div>

            <div className={`sf-perm-step ${step >= 3 ? 'is-active' : ''}`}>
              <div className="sf-perm-step-left">
                <span
                  className={`sf-perm-step-icon ${
                    step >= 3 ? 'is-blue' : 'is-slate'
                  }`}
                >
                  <FolderKanban size={14} />
                </span>
                <span>CRM, Projects, Finance & Procurement</span>
              </div>
              <span
                className={`sf-perm-step-status ${
                  step >= 3 ? 'is-blue' : 'is-slate'
                }`}
              >
                {step >= 3 ? 'READY' : 'QUEUED'}
              </span>
            </div>
          </div>
        </div>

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

function SiteFlowLogo() {
  return (
    <div className="sf-logo-box">
      <img
        src="/logo.png"
        alt="Site Flow Logo"
        className="sf-logo-img"
      />
      <div style={{ textAlign: 'left' }}>
        <div className="sf-logo-title">SITE FLOW</div>
        <div className="sf-logo-sub">Manage Smarter. Deliver Better.</div>
      </div>
    </div>
  );
}
