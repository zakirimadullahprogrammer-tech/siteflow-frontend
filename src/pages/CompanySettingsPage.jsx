// src/pages/CompanySettingsPage.jsx
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  RefreshCw,
  Building2,
  Mail,
  Phone,
  Globe,
  MapPin,
  FileText,
  Receipt,
  CheckCircle2,
  XCircle,
  Loader2,
  Upload,
  Trash2,
  Download,
  Image as ImageIcon,
  Paperclip,
  Save,
  ShieldCheck,
  Hash,
  FileSpreadsheet,
  File,
  AlertCircle,
  PenTool,
  ExternalLink,
} from 'lucide-react';
import Sidebar, { DEFAULT_SIDEBAR_ITEMS } from '../components/Sidebar';
import { logoutSession } from './LoginPage';
import api from '../api/axios';

const TOKEN_STORAGE_KEY = 'sf_auth_token';
const USER_STORAGE_KEY = 'sf_auth_user';
const HEARTBEAT_THROTTLE_MS = 60 * 1000;

const LOGO_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const LOGO_ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024; // 25 MB each
const ATTACHMENT_MAX_COUNT = 10;
const ATTACHMENT_ALLOWED_EXT = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.txt',
  '.csv',
];

const CURRENCY_OPTIONS = [
  { code: 'INR', symbol: '₹', label: 'INR (₹) — Indian Rupee' },
  { code: 'USD', symbol: '$', label: 'USD ($) — US Dollar' },
  { code: 'EUR', symbol: '€', label: 'EUR (€) — Euro' },
  { code: 'GBP', symbol: '£', label: 'GBP (£) — British Pound' },
  { code: 'AED', symbol: 'د.إ', label: 'AED (د.إ) — UAE Dirham' },
  { code: 'SGD', symbol: 'S$', label: 'SGD (S$) — Singapore Dollar' },
];

function createEmptySettingsForm() {
  return {
    companyName: '',
    legalName: '',
    email: '',
    phone: '',
    alternatePhone: '',
    website: '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    state: '',
    pincode: '',
    country: 'India',
    gstNumber: '',
    panNumber: '',
    cinNumber: '',
    currency: 'INR',
    currencySymbol: '₹',
    invoicePrefix: 'INV',
    receiptPrefix: 'REC',
    quotationPrefix: 'QUO',
    termsAndConditions: '',
    invoiceFooter: '',
  };
}

function createEmptySignatoryForm() {
  return {
    authorizedSignatoryName: '',
    authorizedSignatureImage: '',
  };
}

function normalizeSettingsPayload(raw = {}) {
  return {
    companyName: raw.companyName ?? raw.company_name ?? '',
    legalName: raw.legalName ?? raw.legal_name ?? '',
    email: raw.email ?? '',
    phone: raw.phone ?? '',
    alternatePhone: raw.alternatePhone ?? raw.alternate_phone ?? '',
    website: raw.website ?? '',
    addressLine1: raw.addressLine1 ?? raw.address_line1 ?? raw.address_line_1 ?? '',
    addressLine2: raw.addressLine2 ?? raw.address_line2 ?? raw.address_line_2 ?? '',
    city: raw.city ?? '',
    state: raw.state ?? '',
    pincode: raw.pincode ?? raw.pin_code ?? '',
    country: raw.country ?? 'India',
    gstNumber: raw.gstNumber ?? raw.gst_number ?? '',
    panNumber: raw.panNumber ?? raw.pan_number ?? '',
    cinNumber: raw.cinNumber ?? raw.cin_number ?? '',
    currency: raw.currency ?? 'INR',
    currencySymbol: raw.currencySymbol ?? raw.currency_symbol ?? '₹',
    invoicePrefix: raw.invoicePrefix ?? raw.invoice_prefix ?? 'INV',
    receiptPrefix: raw.receiptPrefix ?? raw.receipt_prefix ?? 'REC',
    quotationPrefix: raw.quotationPrefix ?? raw.quotation_prefix ?? 'QUO',
    termsAndConditions: raw.termsAndConditions ?? raw.terms_and_conditions ?? '',
    invoiceFooter: raw.invoiceFooter ?? raw.invoice_footer ?? '',
  };
}

function resolveAssetUrl(pathOrUrl) {
  if (!pathOrUrl) return '';
  if (/^(https?:\/\/|data:|blob:)/i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const base = api.defaults?.baseURL || '';
  if (!base) return pathOrUrl;

  try {
    const parsedBase = new URL(base, window.location.origin);
    const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
    return `${parsedBase.origin}${normalizedPath}`;
  } catch {
    return pathOrUrl;
  }
}

function isProtectedApiDownloadPath(pathOrUrl) {
  if (!pathOrUrl) return false;
  return /\/api\/settings\/attachments\/[^/]+\/download/i.test(pathOrUrl);
}

function formatBytes(bytes) {
  const num = Number(bytes ?? 0);
  if (!num || Number.isNaN(num)) return '0 B';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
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

function getAttachmentBadge(mimeType = '', fileName = '') {
  const lower = `${mimeType} ${fileName}`.toLowerCase();
  if (lower.includes('pdf')) {
    return { label: 'PDF', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA', icon: FileText };
  }
  if (
    lower.includes('sheet') ||
    lower.includes('excel') ||
    lower.includes('.xls') ||
    lower.includes('.csv')
  ) {
    return {
      label: 'SHEET',
      bg: '#ECFDF5',
      color: '#047857',
      border: '#A7F3D0',
      icon: FileSpreadsheet,
    };
  }
  if (
    lower.includes('image') ||
    lower.includes('.png') ||
    lower.includes('.jpg') ||
    lower.includes('.jpeg') ||
    lower.includes('.webp')
  ) {
    return {
      label: 'IMAGE',
      bg: '#F5F3FF',
      color: '#6D28D9',
      border: '#DDD6FE',
      icon: ImageIcon,
    };
  }
  if (lower.includes('word') || lower.includes('.doc')) {
    return { label: 'DOC', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE', icon: FileText };
  }
  return { label: 'FILE', bg: '#F8FAFC', color: '#475569', border: '#CBD5E1', icon: File };
}

export function CompanySettingsPage({
  authBasePath = '/auth',
  settingsBasePath = '/settings',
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

  // Company Settings State -> GET /api/settings & PUT /api/settings
  const [settingsId, setSettingsId] = useState(null);
  const [formData, setFormData] = useState(createEmptySettingsForm);
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // Authorized Signatory State -> GET / PUT / DELETE /api/settings/authorized-signature
  const [signatoryData, setSignatoryData] = useState(createEmptySignatoryForm);
  const [signatureBlobUrl, setSignatureBlobUrl] = useState(null);
  const [loadingSignatory, setLoadingSignatory] = useState(false);
  const [savingSignatory, setSavingSignatory] = useState(false);
  const [clearingSignatory, setClearingSignatory] = useState(false);
  const [uploadingSignature, setUploadingSignature] = useState(false);
  const [signaturePreviewError, setSignaturePreviewError] = useState(false);
  const [confirmClearSignatory, setConfirmClearSignatory] = useState(false);
  const signatureFileInputRef = useRef(null);

  // Company Logo State -> GET / POST / DELETE /api/settings/logo
  const [hasLogo, setHasLogo] = useState(false);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState(null);
  const [loadingLogo, setLoadingLogo] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [deletingLogo, setDeletingLogo] = useState(false);
  const logoInputRef = useRef(null);

  // Attachments State -> GET / POST / DELETE /api/settings/attachments
  const [attachments, setAttachments] = useState([]);
  const [loadingAttachments, setLoadingAttachments] = useState(false);
  const [uploadingAttachments, setUploadingAttachments] = useState(false);
  const [downloadingAttachmentId, setDownloadingAttachmentId] = useState(null);
  const [deletingAttachmentId, setDeletingAttachmentId] = useState(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const attachmentsInputRef = useRef(null);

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

  // Revoke object URLs on unmount or replacement
  useEffect(() => {
    return () => {
      if (logoPreviewUrl && logoPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(logoPreviewUrl);
      }
    };
  }, [logoPreviewUrl]);

  useEffect(() => {
    return () => {
      if (signatureBlobUrl && signatureBlobUrl.startsWith('blob:')) {
        URL.revokeObjectURL(signatureBlobUrl);
      }
    };
  }, [signatureBlobUrl]);

  // Fetch protected signature image via Axios blob when stored path is a protected endpoint
  useEffect(() => {
    const rawPath = signatoryData.authorizedSignatureImage.trim();

    if (!rawPath || !isProtectedApiDownloadPath(rawPath)) {
      setSignatureBlobUrl((prev) => {
        if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    let cancelled = false;
    const relativeEndpoint = rawPath.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/api/i, '');

    (async () => {
      try {
        const res = await api.get(relativeEndpoint, {
          headers: getAuthHeaders(),
          responseType: 'blob',
        });
        if (cancelled) return;
        const contentType = res.headers?.['content-type'] || 'image/png';
        if (contentType.includes('application/json')) {
          setSignaturePreviewError(true);
          return;
        }
        const objectUrl = URL.createObjectURL(new Blob([res.data], { type: contentType }));
        setSignatureBlobUrl((prev) => {
          if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
          return objectUrl;
        });
        setSignaturePreviewError(false);
      } catch {
        if (!cancelled) setSignaturePreviewError(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [signatoryData.authorizedSignatureImage, getAuthHeaders]);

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
  // GET /api/settings/logo (Blob fetch with Bearer token)
  // =========================================================
  const fetchCompanyLogo = useCallback(async () => {
    setLoadingLogo(true);
    try {
      const res = await api.get(`${settingsBasePath}/logo`, {
        headers: getAuthHeaders(),
        responseType: 'blob',
      });

      const contentType = res.headers?.['content-type'] || 'image/png';
      if (contentType.includes('application/json')) {
        setHasLogo(false);
        setLogoPreviewUrl((prev) => {
          if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
          return null;
        });
        return;
      }

      const blob = new Blob([res.data], { type: contentType });
      const objectUrl = URL.createObjectURL(blob);
      setLogoPreviewUrl((prev) => {
        if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
        return objectUrl;
      });
      setHasLogo(true);
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        setHasLogo(false);
        setLogoPreviewUrl((prev) => {
          if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
          return null;
        });
      }
    } finally {
      setLoadingLogo(false);
    }
  }, [settingsBasePath, getAuthHeaders, handleUnauthorized]);

  // =========================================================
  // GET /api/settings/attachments
  // =========================================================
  const fetchAttachmentsList = useCallback(async () => {
    setLoadingAttachments(true);
    try {
      const res = await api.get(`${settingsBasePath}/attachments`, {
        headers: getAuthHeaders(),
      });
      if (res.data?.success) {
        setAttachments(Array.isArray(res.data.data) ? res.data.data : []);
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      }
    } finally {
      setLoadingAttachments(false);
    }
  }, [settingsBasePath, getAuthHeaders, handleUnauthorized]);

  // =========================================================
  // GET /api/settings/authorized-signature
  // =========================================================
  const fetchAuthorizedSignature = useCallback(async () => {
    setLoadingSignatory(true);
    try {
      const res = await api.get(`${settingsBasePath}/authorized-signature`, {
        headers: getAuthHeaders(),
      });
      const data = res.data?.data || res.data || {};
      setSignatoryData({
        authorizedSignatoryName:
          data.authorizedSignatoryName ?? data.authorized_signatory_name ?? '',
        authorizedSignatureImage:
          data.authorizedSignatureImage ?? data.authorized_signature_image ?? '',
      });
      setSignaturePreviewError(false);
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast(
          'error',
          err?.response?.data?.message || 'Failed to load authorized signatory details'
        );
      }
    } finally {
      setLoadingSignatory(false);
    }
  }, [settingsBasePath, getAuthHeaders, handleUnauthorized, showToast]);

  // =========================================================
  // GET /api/settings
  // =========================================================
  const fetchCompanySettings = useCallback(async () => {
    setLoadingSettings(true);
    try {
      const res = await api.get(settingsBasePath, {
        headers: getAuthHeaders(),
      });

      if (res.data?.success && res.data?.data) {
        const d = res.data.data;
        setSettingsId(d.id || null);
        setFormData(normalizeSettingsPayload(d));
        setHasLogo(Boolean(d.hasLogo));

        if (
          d.authorizedSignatoryName !== undefined ||
          d.authorized_signatory_name !== undefined ||
          d.authorizedSignatureImage !== undefined ||
          d.authorized_signature_image !== undefined
        ) {
          setSignatoryData({
            authorizedSignatoryName:
              d.authorizedSignatoryName ?? d.authorized_signatory_name ?? '',
            authorizedSignatureImage:
              d.authorizedSignatureImage ?? d.authorized_signature_image ?? '',
          });
          setSignaturePreviewError(false);
        }

        if (Array.isArray(d.attachments)) {
          setAttachments(d.attachments);
        }

        if (d.hasLogo) {
          fetchCompanyLogo();
        } else {
          setLogoPreviewUrl((prev) => {
            if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
            return null;
          });
        }
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to load company settings');
      }
    } finally {
      setLoadingSettings(false);
    }
  }, [settingsBasePath, getAuthHeaders, handleUnauthorized, fetchCompanyLogo, showToast]);

  useEffect(() => {
    if (!verifying) {
      fetchCompanySettings();
      fetchAuthorizedSignature();
    }
  }, [verifying, fetchCompanySettings, fetchAuthorizedSignature]);

  const refreshAll = () => {
    fetchCompanySettings();
    fetchAuthorizedSignature();
    fetchAttachmentsList();
  };

  // =========================================================
  // PUT /api/settings — Update Company Settings (includes signatory fields)
  // =========================================================
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (savingSettings) return;

    if (!formData.companyName.trim()) {
      showToast('error', 'Company Name is required.');
      return;
    }

    setSavingSettings(true);
    try {
      const payload = {
        companyName: formData.companyName.trim(),
        legalName: formData.legalName.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        alternatePhone: formData.alternatePhone.trim(),
        website: formData.website.trim(),
        addressLine1: formData.addressLine1.trim(),
        addressLine2: formData.addressLine2.trim(),
        city: formData.city.trim(),
        state: formData.state.trim(),
        pincode: formData.pincode.trim(),
        country: formData.country.trim() || 'India',
        gstNumber: formData.gstNumber.trim().toUpperCase(),
        panNumber: formData.panNumber.trim().toUpperCase(),
        cinNumber: formData.cinNumber.trim().toUpperCase(),
        currency: formData.currency || 'INR',
        currencySymbol: formData.currencySymbol || '₹',
        invoicePrefix: formData.invoicePrefix.trim().toUpperCase() || 'INV',
        receiptPrefix: formData.receiptPrefix.trim().toUpperCase() || 'REC',
        quotationPrefix: formData.quotationPrefix.trim().toUpperCase() || 'QUO',
        termsAndConditions: formData.termsAndConditions,
        invoiceFooter: formData.invoiceFooter,
        authorizedSignatoryName: signatoryData.authorizedSignatoryName.trim() || null,
        authorizedSignatureImage: signatoryData.authorizedSignatureImage.trim() || null,
      };

      const res = await api.put(settingsBasePath, payload, {
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
      });

      if (res.data?.success) {
        if (res.data?.data?.id) setSettingsId(res.data.data.id);
        showToast('success', res.data.message || 'Company settings updated successfully');
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to update company settings');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  // =========================================================
  // AUTHORIZED SIGNATORY APIS
  // =========================================================
  const handleSignatureImageUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingSignature) return;

    if (!LOGO_ALLOWED_TYPES.includes(file.type)) {
      showToast('error', 'Unsupported signature format. Allowed: JPG, PNG, WEBP.');
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      showToast('error', 'Signature image exceeds the 5 MB maximum size limit.');
      return;
    }

    const body = new FormData();
    body.append('files', file);

    setUploadingSignature(true);
    try {
      const res = await api.post(`${settingsBasePath}/attachments`, body, {
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'multipart/form-data',
        },
      });

      const uploadedList = Array.isArray(res.data?.data) ? res.data.data : [];
      const firstFile = uploadedList[0] || res.data?.data || {};
      const storedPath =
        firstFile.filePath ||
        firstFile.file_path ||
        firstFile.path ||
        firstFile.url ||
        (firstFile.fileName ? `/uploads/company/${firstFile.fileName}` : '') ||
        (firstFile.id ? `/api/settings/attachments/${firstFile.id}/download` : '');

      if (storedPath) {
        setSignatoryData((prev) => ({
          ...prev,
          authorizedSignatureImage: storedPath,
        }));
        setSignaturePreviewError(false);
        showToast('success', 'Signature image uploaded. Click Save Signatory to persist.');
      } else {
        showToast(
          'error',
          'File uploaded, but path was not returned. Paste the file path manually.'
        );
      }

      await fetchAttachmentsList();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast(
          'error',
          err?.response?.data?.message || 'Failed to upload signature image to storage'
        );
      }
    } finally {
      setUploadingSignature(false);
    }
  };

  // PUT /api/settings/authorized-signature
  const handleSaveAuthorizedSignature = async (e) => {
    e.preventDefault();
    if (savingSignatory) return;

    const nameVal = signatoryData.authorizedSignatoryName.trim();
    const imageVal = signatoryData.authorizedSignatureImage.trim();

    if (!nameVal && !imageVal) {
      showToast('error', 'Enter an authorized signatory name or signature image path.');
      return;
    }

    setSavingSignatory(true);
    try {
      const res = await api.put(
        `${settingsBasePath}/authorized-signature`,
        {
          authorizedSignatoryName: nameVal || null,
          authorizedSignatureImage: imageVal || null,
        },
        {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
        }
      );

      if (res.data?.success) {
        const updated = res.data.data || {};
        setSignatoryData({
          authorizedSignatoryName: updated.authorizedSignatoryName ?? nameVal,
          authorizedSignatureImage: updated.authorizedSignatureImage ?? imageVal,
        });
        setSignaturePreviewError(false);
        showToast(
          'success',
          res.data.message || 'Authorized signatory details updated successfully'
        );
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast(
          'error',
          err?.response?.data?.message || 'Failed to update authorized signatory details'
        );
      }
    } finally {
      setSavingSignatory(false);
    }
  };

  // DELETE /api/settings/authorized-signature
  const handleClearAuthorizedSignature = async () => {
    if (clearingSignatory) return;

    setClearingSignatory(true);
    try {
      const res = await api.delete(`${settingsBasePath}/authorized-signature`, {
        headers: getAuthHeaders(),
      });

      setSignatoryData(createEmptySignatoryForm());
      setSignaturePreviewError(false);
      setConfirmClearSignatory(false);
      showToast(
        'success',
        res.data?.message || 'Authorized signatory details cleared successfully'
      );
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast(
          'error',
          err?.response?.data?.message || 'Failed to clear authorized signatory details'
        );
      }
    } finally {
      setClearingSignatory(false);
    }
  };

  // Authenticated download/preview trigger for stored signature image
  const handleOpenSignatureImage = async () => {
    const rawPath = signatoryData.authorizedSignatureImage.trim();
    if (!rawPath) return;

    if (signatureBlobUrl) {
      window.open(signatureBlobUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    if (isProtectedApiDownloadPath(rawPath)) {
      const relativeEndpoint = rawPath.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/api/i, '');
      try {
        const response = await api.get(relativeEndpoint, {
          headers: getAuthHeaders(),
          responseType: 'blob',
        });
        const contentType = response.headers?.['content-type'] || 'image/png';
        const blobUrl = window.URL.createObjectURL(
          new Blob([response.data], { type: contentType })
        );
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = 'authorized-signature.png';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => window.URL.revokeObjectURL(blobUrl), 2000);
      } catch (err) {
        if (err?.response?.status === 401) {
          handleUnauthorized();
        } else {
          showToast('error', 'Unable to download signature image.');
        }
      }
      return;
    }

    window.open(resolveAssetUrl(rawPath), '_blank', 'noopener,noreferrer');
  };

  // =========================================================
  // POST /api/settings/logo — Upload or Replace Logo
  // =========================================================
  const handleLogoFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!LOGO_ALLOWED_TYPES.includes(file.type)) {
      showToast('error', 'Unsupported logo format. Allowed: JPG, PNG, WEBP.');
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      showToast('error', 'Company logo exceeds the 5 MB maximum size limit.');
      return;
    }

    const body = new FormData();
    body.append('logo', file);

    setUploadingLogo(true);
    try {
      const res = await api.post(`${settingsBasePath}/logo`, body, {
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'multipart/form-data',
        },
      });

      showToast('success', res.data?.message || 'Company logo uploaded successfully');
      setHasLogo(true);
      await fetchCompanyLogo();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to upload company logo');
      }
    } finally {
      setUploadingLogo(false);
    }
  };

  // =========================================================
  // DELETE /api/settings/logo — Remove Company Logo
  // =========================================================
  const handleRemoveLogo = async () => {
    if (deletingLogo || !hasLogo) return;

    setDeletingLogo(true);
    try {
      const res = await api.delete(`${settingsBasePath}/logo`, {
        headers: getAuthHeaders(),
      });

      setHasLogo(false);
      setLogoPreviewUrl((prev) => {
        if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
        return null;
      });
      showToast('success', res.data?.message || 'Company logo removed successfully');
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to remove company logo');
      }
    } finally {
      setDeletingLogo(false);
    }
  };

  // =========================================================
  // POST /api/settings/attachments — Upload Multiple Attachments
  // =========================================================
  const uploadSelectedAttachments = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0 || uploadingAttachments) return;

    if (files.length > ATTACHMENT_MAX_COUNT) {
      showToast('error', `You can upload a maximum of ${ATTACHMENT_MAX_COUNT} files at once.`);
      return;
    }

    for (const f of files) {
      const ext = `.${(f.name.split('.').pop() || '').toLowerCase()}`;
      if (!ATTACHMENT_ALLOWED_EXT.includes(ext)) {
        showToast(
          'error',
          `Unsupported file type (${f.name}). Allowed: JPG, PNG, WEBP, PDF, DOC, DOCX, XLS, XLSX, TXT, CSV.`
        );
        return;
      }
      if (f.size > ATTACHMENT_MAX_BYTES) {
        showToast('error', `"${f.name}" exceeds the 25 MB per-file size limit.`);
        return;
      }
    }

    const body = new FormData();
    files.forEach((f) => {
      body.append('files', f);
    });

    setUploadingAttachments(true);
    try {
      const res = await api.post(`${settingsBasePath}/attachments`, body, {
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'multipart/form-data',
        },
      });

      showToast(
        'success',
        res.data?.message ||
          `${files.length} attachment${files.length > 1 ? 's' : ''} uploaded successfully`
      );
      await fetchAttachmentsList();
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to upload attachments');
      }
    } finally {
      setUploadingAttachments(false);
    }
  };

  const handleAttachmentInputChange = (e) => {
    const files = e.target.files;
    uploadSelectedAttachments(files);
    e.target.value = '';
  };

  // =========================================================
  // GET /api/settings/attachments/:id/download (Authenticated Blob Download)
  // =========================================================
  const handleDownloadAttachment = async (attachment) => {
    if (!attachment?.id || downloadingAttachmentId) return;

    setDownloadingAttachmentId(attachment.id);
    try {
      const res = await api.get(`${settingsBasePath}/attachments/${attachment.id}/download`, {
        headers: getAuthHeaders(),
        responseType: 'blob',
      });

      const contentType =
        res.headers?.['content-type'] || attachment.mimeType || 'application/octet-stream';

      if (contentType.includes('application/json')) {
        const text = await res.data.text();
        let errMsg = 'Attachment not found';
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
        res.headers?.['content-disposition'],
        attachment.originalName || attachment.file_name || `attachment-${attachment.id}`
      );

      const blob = new Blob([res.data], { type: contentType });
      const blobUrl = window.URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => {
        window.URL.revokeObjectURL(blobUrl);
      }, 2000);
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }

      let errMsg = 'Unable to download attachment.';
      if (err?.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const parsed = JSON.parse(text);
          if (parsed?.message) errMsg = parsed.message;
        } catch {
          if (err?.response?.status === 404) errMsg = 'Attachment not found';
        }
      } else if (err?.response?.data?.message) {
        errMsg = err.response.data.message;
      }
      showToast('error', errMsg);
    } finally {
      setDownloadingAttachmentId(null);
    }
  };

  // =========================================================
  // DELETE /api/settings/attachments/:id
  // =========================================================
  const handleDeleteAttachment = async (attachment) => {
    if (!attachment?.id || deletingAttachmentId) return;

    setDeletingAttachmentId(attachment.id);
    try {
      const res = await api.delete(`${settingsBasePath}/attachments/${attachment.id}`, {
        headers: getAuthHeaders(),
      });

      setAttachments((prev) => prev.filter((item) => item.id !== attachment.id));
      showToast('success', res.data?.message || 'Attachment deleted successfully');
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
      } else {
        showToast('error', err?.response?.data?.message || 'Failed to delete attachment');
      }
    } finally {
      setDeletingAttachmentId(null);
    }
  };

  const handleFieldChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleCurrencyChange = (currencyCode) => {
    const matched = CURRENCY_OPTIONS.find((c) => c.code === currencyCode);
    setFormData((prev) => ({
      ...prev,
      currency: currencyCode,
      currencySymbol: matched ? matched.symbol : prev.currencySymbol,
    }));
  };

  const handleSidebarSelect = (item) => {
    if (item.id === 'company-settings' || item.id === 'settings') return;
    if (item.path) {
      navigate(item.path);
    }
  };

  const handleLogout = async () => {
    await logoutSession(authBasePath);
    navigate('/login', { replace: true });
  };

  const resolvedSignaturePreview =
    signatureBlobUrl || resolveAssetUrl(signatoryData.authorizedSignatureImage);
  const hasSignatoryData = Boolean(
    signatoryData.authorizedSignatoryName.trim() || signatoryData.authorizedSignatureImage.trim()
  );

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
          Loading Company Settings Workspace...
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

        .sf-danger-outline-btn {
          height: 36px;
          padding: 0 12px;
          border-radius: 10px;
          border: 1px solid #FECACA;
          background: #FEF2F2;
          color: #B91C1C;
          font-size: 12.5px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
          transition: all 0.15s ease;
          white-space: nowrap;
        }

        .sf-danger-outline-btn:hover:not(:disabled) {
          background: #FEE2E2;
        }

        .sf-danger-outline-btn:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        /* CONTENT LAYOUT */
        .sf-content-area {
          display: flex;
          flex-direction: column;
          width: 100%;
          min-width: 0;
          flex: 1 0 auto;
          padding: clamp(16px, 2.4vw, 26px) clamp(16px, 3vw, 32px);
          gap: 20px;
        }

        .sf-settings-layout {
          display: grid;
          grid-template-columns: minmax(0, 1.55fr) minmax(320px, 1fr);
          gap: 20px;
          align-items: start;
        }

        .sf-col-stack {
          display: flex;
          flex-direction: column;
          gap: 20px;
          min-width: 0;
        }

        /* PANELS */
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

        .sf-panel-top-bar.is-emerald {
          background: linear-gradient(90deg, #047857 0%, #10B981 100%);
        }

        .sf-panel-top-bar.is-indigo {
          background: linear-gradient(90deg, #4338CA 0%, #6366F1 100%);
        }

        .sf-panel-top-bar.is-slate {
          background: linear-gradient(90deg, #0F172A 0%, #1D4ED8 65%, #0EA5E9 100%);
        }

        .sf-panel-head {
          padding: 18px 22px;
          border-bottom: 1px solid #F1F5F9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }

        .sf-panel-title-wrap {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .sf-panel-icon {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          background: #EFF6FF;
          color: #1D4ED8;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .sf-panel-title {
          font-size: 15px;
          font-weight: 800;
          color: #0F172A;
          margin: 0;
        }

        .sf-panel-sub {
          font-size: 12px;
          color: #64748B;
          margin: 2px 0 0 0;
        }

        .sf-panel-body {
          padding: 20px 22px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .sf-panel-foot {
          padding: 14px 22px;
          border-top: 1px solid #F1F5F9;
          background: #F8FAFC;
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 10px;
          flex-wrap: wrap;
        }

        /* FORM CONTROLS */
        .sf-form-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 14px;
        }

        .sf-form-grid-3 {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }

        .sf-field {
          display: flex;
          flex-direction: column;
          gap: 5px;
          min-width: 0;
        }

        .sf-field.is-full {
          grid-column: 1 / -1;
        }

        .sf-field label {
          font-size: 12.5px;
          font-weight: 700;
          color: #334155;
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

        .sf-textarea {
          width: 100%;
          min-height: 82px;
          padding: 10px 12px;
          border-radius: 10px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
          font-size: 13px;
          color: #0F172A;
          resize: vertical;
          transition: all 0.18s ease;
        }

        .sf-textarea:focus {
          outline: none;
          background: #FFFFFF;
          border-color: #2563EB;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
        }

        /* LOGO & SIGNATURE PREVIEW BOX */
        .sf-logo-stage {
          border: 1.5px dashed #CBD5E1;
          border-radius: 16px;
          background: #F8FAFC;
          padding: 20px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          gap: 12px;
          min-height: 190px;
        }

        .sf-logo-preview-frame {
          width: 100%;
          max-width: 240px;
          height: 120px;
          border-radius: 12px;
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          padding: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 6px 16px -8px rgba(15, 23, 42, 0.12);
        }

        .sf-logo-preview-frame img {
          max-width: 100%;
          max-height: 100%;
          object-fit: contain;
        }

        /* ATTACHMENTS DROPZONE & LIST */
        .sf-dropzone {
          border: 1.5px dashed #CBD5E1;
          border-radius: 14px;
          background: #F8FAFC;
          padding: 18px 16px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          gap: 8px;
          cursor: pointer;
          transition: all 0.18s ease;
        }

        .sf-dropzone:hover,
        .sf-dropzone.is-dragging {
          border-color: #2563EB;
          background: #EFF6FF;
        }

        .sf-att-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .sf-att-item {
          padding: 11px 12px;
          border-radius: 12px;
          border: 1px solid #E2E8F0;
          background: #FFFFFF;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          transition: border-color 0.15s ease, background-color 0.15s ease;
        }

        .sf-att-item:hover {
          border-color: #CBD5E1;
          background: #F8FAFC;
        }

        .sf-att-meta {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
          flex: 1;
        }

        .sf-att-name {
          font-size: 13px;
          font-weight: 700;
          color: #0F172A;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .sf-att-sub {
          font-size: 11.5px;
          color: #64748B;
          margin-top: 2px;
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
          flex-shrink: 0;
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

        .sf-act-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }

        .sf-code-badge {
          display: inline-block;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 11px;
          font-weight: 700;
          color: #1D4ED8;
          background: #EFF6FF;
          border: 1px solid #BFDBFE;
          padding: 2px 8px;
          border-radius: 6px;
        }

        /* MOBILE FLOATING SAVE BUTTON */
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

        @media (max-width: 1100px) {
          .sf-settings-layout {
            grid-template-columns: 1fr;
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

          .sf-content-area {
            padding: 14px 14px 104px 14px;
            gap: 16px;
          }

          .sf-form-grid,
          .sf-form-grid-3 {
            grid-template-columns: 1fr;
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
            gap: 9px;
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
        activeId="company-settings"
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
                <h1 className="sf-page-title">Company Settings</h1>
                {settingsId && (
                  <span className="sf-code-badge" title="Settings Record UUID">
                    ORG PROFILE
                  </span>
                )}
              </div>
              <p className="sf-page-sub">
                Manage organization identity, GST/PAN registration, document prefixes, brand logo,
                authorized signatory, and compliance attachments.
              </p>
            </div>
          </div>

          <div className="sf-topbar-right">
            <button
              type="button"
              disabled={loadingSettings || loadingSignatory}
              onClick={refreshAll}
              className="sf-icon-btn"
              title="Reload settings"
            >
              <RefreshCw
                size={15}
                style={
                  loadingSettings || loadingSignatory
                    ? { animation: 'spin 0.85s linear infinite' }
                    : undefined
                }
              />
              <span>Refresh</span>
            </button>

            <button
              type="submit"
              form="sf-company-settings-form"
              disabled={savingSettings || loadingSettings}
              className="sf-primary-btn"
            >
              {savingSettings ? (
                <Loader2 size={16} style={{ animation: 'spin 0.85s linear infinite' }} />
              ) : (
                <Save size={16} />
              )}
              <span>{savingSettings ? 'Saving Changes...' : 'Save Settings'}</span>
            </button>
          </div>
        </header>

        {/* CONTENT */}
        <main className="sf-content-area">
          {loadingSettings ? (
            <div
              className="sf-panel"
              style={{
                padding: '64px 20px',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
              }}
            >
              <Loader2 size={28} color="#1D4ED8" style={{ animation: 'spin 0.85s linear infinite' }} />
              <div style={{ fontSize: '14px', fontWeight: 700, color: '#0F172A' }}>
                Fetching organization settings...
              </div>
            </div>
          ) : (
            <div className="sf-settings-layout">
              {/* LEFT COLUMN: COMPANY PROFILE FORM (GET & PUT /api/settings) */}
              <form
                id="sf-company-settings-form"
                onSubmit={handleSaveSettings}
                className="sf-col-stack"
              >
                {/* 1. ORGANIZATION IDENTITY & CONTACT */}
                <section className="sf-panel">
                  <div className="sf-panel-top-bar" />
                  <div className="sf-panel-head">
                    <div className="sf-panel-title-wrap">
                      <span className="sf-panel-icon">
                        <Building2 size={17} />
                      </span>
                      <div>
                        <h2 className="sf-panel-title">Organization Identity & Contact</h2>
                        <p className="sf-panel-sub">
                          Displayed across quotations, tax invoices, and payment receipts.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="sf-panel-body">
                    <div className="sf-form-grid">
                      <div className="sf-field">
                        <label>Company / Brand Name *</label>
                        <div className="sf-input-wrap">
                          <Building2 size={14} className="sf-input-icon" />
                          <input
                            type="text"
                            required
                            value={formData.companyName}
                            onChange={(e) => handleFieldChange('companyName', e.target.value)}
                            placeholder="Spacedesire Interiors"
                            className="sf-control has-icon"
                          />
                        </div>
                      </div>

                      <div className="sf-field">
                        <label>Registered Legal Name</label>
                        <input
                          type="text"
                          value={formData.legalName}
                          onChange={(e) => handleFieldChange('legalName', e.target.value)}
                          placeholder="Spacedesire Interiors Private Limited"
                          className="sf-control"
                        />
                      </div>

                      <div className="sf-field">
                        <label>Official Email</label>
                        <div className="sf-input-wrap">
                          <Mail size={14} className="sf-input-icon" />
                          <input
                            type="email"
                            value={formData.email}
                            onChange={(e) => handleFieldChange('email', e.target.value)}
                            placeholder="contact@spacedesire.com"
                            className="sf-control has-icon"
                          />
                        </div>
                      </div>

                      <div className="sf-field">
                        <label>Primary Phone</label>
                        <div className="sf-input-wrap">
                          <Phone size={14} className="sf-input-icon" />
                          <input
                            type="text"
                            value={formData.phone}
                            onChange={(e) => handleFieldChange('phone', e.target.value)}
                            placeholder="9876543210"
                            className="sf-control has-icon"
                          />
                        </div>
                      </div>

                      <div className="sf-field">
                        <label>Alternate Phone</label>
                        <div className="sf-input-wrap">
                          <Phone size={14} className="sf-input-icon" />
                          <input
                            type="text"
                            value={formData.alternatePhone}
                            onChange={(e) => handleFieldChange('alternatePhone', e.target.value)}
                            placeholder="9876500000"
                            className="sf-control has-icon"
                          />
                        </div>
                      </div>

                      <div className="sf-field">
                        <label>Website URL</label>
                        <div className="sf-input-wrap">
                          <Globe size={14} className="sf-input-icon" />
                          <input
                            type="url"
                            value={formData.website}
                            onChange={(e) => handleFieldChange('website', e.target.value)}
                            placeholder="https://spacedesire.com"
                            className="sf-control has-icon"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* 2. REGISTERED OFFICE ADDRESS */}
                <section className="sf-panel">
                  <div className="sf-panel-head">
                    <div className="sf-panel-title-wrap">
                      <span className="sf-panel-icon">
                        <MapPin size={17} />
                      </span>
                      <div>
                        <h2 className="sf-panel-title">Registered Office Address</h2>
                        <p className="sf-panel-sub">
                          Used for GST place-of-supply calculations and PDF headers.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="sf-panel-body">
                    <div className="sf-form-grid">
                      <div className="sf-field">
                        <label>Address Line 1</label>
                        <input
                          type="text"
                          value={formData.addressLine1}
                          onChange={(e) => handleFieldChange('addressLine1', e.target.value)}
                          placeholder="Anna Nagar"
                          className="sf-control"
                        />
                      </div>

                      <div className="sf-field">
                        <label>Address Line 2 / Locality</label>
                        <input
                          type="text"
                          value={formData.addressLine2}
                          onChange={(e) => handleFieldChange('addressLine2', e.target.value)}
                          placeholder="2nd Avenue, Chennai"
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
                        <label>Pincode / Postal Code</label>
                        <input
                          type="text"
                          value={formData.pincode}
                          onChange={(e) => handleFieldChange('pincode', e.target.value)}
                          placeholder="600040"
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
                </section>

                {/* 3. TAX REGISTRATION & STATUTORY IDENTIFIERS */}
                <section className="sf-panel">
                  <div className="sf-panel-head">
                    <div className="sf-panel-title-wrap">
                      <span
                        className="sf-panel-icon"
                        style={{ background: '#ECFDF5', color: '#047857' }}
                      >
                        <ShieldCheck size={17} />
                      </span>
                      <div>
                        <h2 className="sf-panel-title">Tax & Statutory Registration</h2>
                        <p className="sf-panel-sub">
                          GSTIN, PAN, and Corporate Identification Number (CIN).
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="sf-panel-body">
                    <div className="sf-form-grid-3">
                      <div className="sf-field">
                        <label>GST Number (GSTIN)</label>
                        <input
                          type="text"
                          maxLength={15}
                          value={formData.gstNumber}
                          onChange={(e) =>
                            handleFieldChange('gstNumber', e.target.value.toUpperCase())
                          }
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
                          onChange={(e) =>
                            handleFieldChange('panNumber', e.target.value.toUpperCase())
                          }
                          placeholder="ABCDE1234F"
                          className="sf-control"
                          style={{ fontFamily: 'ui-monospace, monospace' }}
                        />
                      </div>

                      <div className="sf-field">
                        <label>CIN Number</label>
                        <input
                          type="text"
                          maxLength={21}
                          value={formData.cinNumber}
                          onChange={(e) =>
                            handleFieldChange('cinNumber', e.target.value.toUpperCase())
                          }
                          placeholder="U12345TN2020PTC123456"
                          className="sf-control"
                          style={{ fontFamily: 'ui-monospace, monospace' }}
                        />
                      </div>
                    </div>
                  </div>
                </section>

                {/* 4. CURRENCY, DOCUMENT PREFIXES & DEFAULT TERMS */}
                <section className="sf-panel">
                  <div className="sf-panel-head">
                    <div className="sf-panel-title-wrap">
                      <span
                        className="sf-panel-icon"
                        style={{ background: '#F5F3FF', color: '#6D28D9' }}
                      >
                        <Receipt size={17} />
                      </span>
                      <div>
                        <h2 className="sf-panel-title">Billing Prefixes, Currency & Terms</h2>
                        <p className="sf-panel-sub">
                          Configure currency formatting, numbering prefixes, and invoice footers.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="sf-panel-body">
                    <div className="sf-form-grid">
                      <div className="sf-field">
                        <label>Default Currency</label>
                        <select
                          value={formData.currency}
                          onChange={(e) => handleCurrencyChange(e.target.value)}
                          className="sf-control"
                        >
                          {CURRENCY_OPTIONS.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sf-field">
                        <label>Currency Symbol</label>
                        <input
                          type="text"
                          maxLength={6}
                          value={formData.currencySymbol}
                          onChange={(e) => handleFieldChange('currencySymbol', e.target.value)}
                          placeholder="₹"
                          className="sf-control"
                        />
                      </div>
                    </div>

                    <div className="sf-form-grid-3">
                      <div className="sf-field">
                        <label>Invoice Prefix</label>
                        <div className="sf-input-wrap">
                          <Hash size={13} className="sf-input-icon" />
                          <input
                            type="text"
                            maxLength={12}
                            value={formData.invoicePrefix}
                            onChange={(e) =>
                              handleFieldChange('invoicePrefix', e.target.value.toUpperCase())
                            }
                            placeholder="INV"
                            className="sf-control has-icon"
                          />
                        </div>
                      </div>

                      <div className="sf-field">
                        <label>Receipt Prefix</label>
                        <div className="sf-input-wrap">
                          <Hash size={13} className="sf-input-icon" />
                          <input
                            type="text"
                            maxLength={12}
                            value={formData.receiptPrefix}
                            onChange={(e) =>
                              handleFieldChange('receiptPrefix', e.target.value.toUpperCase())
                            }
                            placeholder="REC"
                            className="sf-control has-icon"
                          />
                        </div>
                      </div>

                      <div className="sf-field">
                        <label>Quotation Prefix</label>
                        <div className="sf-input-wrap">
                          <Hash size={13} className="sf-input-icon" />
                          <input
                            type="text"
                            maxLength={12}
                            value={formData.quotationPrefix}
                            onChange={(e) =>
                              handleFieldChange('quotationPrefix', e.target.value.toUpperCase())
                            }
                            placeholder="QUO"
                            className="sf-control has-icon"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="sf-field">
                      <label>Default Terms & Conditions</label>
                      <textarea
                        value={formData.termsAndConditions}
                        onChange={(e) => handleFieldChange('termsAndConditions', e.target.value)}
                        placeholder="Payment must be made within 15 days."
                        className="sf-textarea"
                      />
                    </div>

                    <div className="sf-field">
                      <label>Invoice / Receipt Footer Note</label>
                      <input
                        type="text"
                        value={formData.invoiceFooter}
                        onChange={(e) => handleFieldChange('invoiceFooter', e.target.value)}
                        placeholder="Thank you for choosing us!"
                        className="sf-control"
                      />
                    </div>
                  </div>

                  <div className="sf-panel-foot">
                    <button
                      type="button"
                      disabled={savingSettings}
                      onClick={fetchCompanySettings}
                      className="sf-icon-btn"
                    >
                      Discard Unsaved
                    </button>
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="sf-primary-btn"
                    >
                      {savingSettings ? (
                        <Loader2 size={16} style={{ animation: 'spin 0.85s linear infinite' }} />
                      ) : (
                        <Save size={16} />
                      )}
                      <span>{savingSettings ? 'Saving Settings...' : 'Save Company Settings'}</span>
                    </button>
                  </div>
                </section>
              </form>

              {/* RIGHT COLUMN: COMPANY LOGO, AUTHORIZED SIGNATORY & COMPLIANCE ATTACHMENTS */}
              <div className="sf-col-stack">
                {/* 1. COMPANY LOGO PANEL -> GET / POST / DELETE /api/settings/logo */}
                <section className="sf-panel">
                  <div className="sf-panel-top-bar is-emerald" />
                  <div className="sf-panel-head">
                    <div className="sf-panel-title-wrap">
                      <span
                        className="sf-panel-icon"
                        style={{ background: '#ECFDF5', color: '#047857' }}
                      >
                        <ImageIcon size={17} />
                      </span>
                      <div>
                        <h2 className="sf-panel-title">Company Logo</h2>
                        <p className="sf-panel-sub">
                          JPG, PNG, or WEBP up to 5 MB. Embedded on PDF exports.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="sf-panel-body">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleLogoFileChange}
                      style={{ display: 'none' }}
                    />

                    <div className="sf-logo-stage">
                      {loadingLogo ? (
                        <>
                          <Loader2
                            size={24}
                            color="#059669"
                            style={{ animation: 'spin 0.85s linear infinite' }}
                          />
                          <span style={{ fontSize: '12.5px', color: '#64748B', fontWeight: 600 }}>
                            Loading logo preview...
                          </span>
                        </>
                      ) : hasLogo && logoPreviewUrl ? (
                        <>
                          <div className="sf-logo-preview-frame">
                            <img src={logoPreviewUrl} alt="Company Logo" />
                          </div>
                          <div style={{ fontSize: '12px', color: '#047857', fontWeight: 700 }}>
                            Active company logo configured
                          </div>
                        </>
                      ) : (
                        <>
                          <div
                            style={{
                              width: '48px',
                              height: '48px',
                              borderRadius: '14px',
                              background: '#E2E8F0',
                              color: '#475569',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <ImageIcon size={22} />
                          </div>
                          <div>
                            <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#0F172A' }}>
                              No company logo uploaded
                            </div>
                            <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                              Upload a transparent PNG or crisp WEBP logo (max 5 MB)
                            </div>
                          </div>
                        </>
                      )}

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '8px',
                          flexWrap: 'wrap',
                          marginTop: '4px',
                        }}
                      >
                        <button
                          type="button"
                          disabled={uploadingLogo || deletingLogo}
                          onClick={() => logoInputRef.current?.click()}
                          className="sf-primary-btn"
                          style={{ height: '36px', fontSize: '12.5px' }}
                        >
                          {uploadingLogo ? (
                            <Loader2
                              size={14}
                              style={{ animation: 'spin 0.85s linear infinite' }}
                            />
                          ) : (
                            <Upload size={14} />
                          )}
                          <span>
                            {uploadingLogo
                              ? 'Uploading...'
                              : hasLogo
                              ? 'Replace Logo'
                              : 'Upload Logo'}
                          </span>
                        </button>

                        {hasLogo && (
                          <button
                            type="button"
                            disabled={uploadingLogo || deletingLogo}
                            onClick={handleRemoveLogo}
                            className="sf-danger-outline-btn"
                          >
                            {deletingLogo ? (
                              <Loader2
                                size={14}
                                style={{ animation: 'spin 0.85s linear infinite' }}
                              />
                            ) : (
                              <Trash2 size={14} />
                            )}
                            <span>{deletingLogo ? 'Removing...' : 'Remove'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </section>

                {/* 2. AUTHORIZED SIGNATORY PANEL -> GET / PUT / DELETE /api/settings/authorized-signature */}
                <form className="sf-panel" onSubmit={handleSaveAuthorizedSignature}>
                  <div className="sf-panel-top-bar is-slate" />
                  <div className="sf-panel-head">
                    <div className="sf-panel-title-wrap">
                      <span className="sf-panel-icon">
                        <PenTool size={17} />
                      </span>
                      <div>
                        <h2 className="sf-panel-title">Authorized Signatory</h2>
                        <p className="sf-panel-sub">
                          Signatory name & signature path printed on PDFs.
                        </p>
                      </div>
                    </div>

                    <span
                      className="sf-code-badge"
                      style={
                        hasSignatoryData
                          ? {
                              background: '#ECFDF5',
                              color: '#047857',
                              borderColor: '#A7F3D0',
                            }
                          : undefined
                      }
                    >
                      {hasSignatoryData ? 'ACTIVE' : 'NOT SET'}
                    </span>
                  </div>

                  <div className="sf-panel-body">
                    {loadingSignatory ? (
                      <div style={{ textAlign: 'center', padding: '20px', color: '#64748B' }}>
                        <Loader2
                          size={20}
                          color="#1D4ED8"
                          style={{ animation: 'spin 0.85s linear infinite' }}
                        />
                      </div>
                    ) : (
                      <>
                        {/* Live Signature Stamp Preview */}
                        <div className="sf-logo-stage" style={{ minHeight: '165px', padding: '16px' }}>
                          <div
                            className="sf-logo-preview-frame"
                            style={{ maxWidth: '230px', height: '90px' }}
                          >
                            {resolvedSignaturePreview && !signaturePreviewError ? (
                              <img
                                src={resolvedSignaturePreview}
                                alt="Authorized Signature"
                                onError={() => setSignaturePreviewError(true)}
                              />
                            ) : (
                              <div
                                style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  gap: '4px',
                                  color: '#94A3B8',
                                }}
                              >
                                <PenTool size={18} />
                                <span style={{ fontSize: '11px', fontWeight: 600 }}>
                                  {signaturePreviewError
                                    ? 'Preview unavailable for path'
                                    : 'No signature image'}
                                </span>
                              </div>
                            )}
                          </div>

                          <div style={{ width: '100%', maxWidth: '230px' }}>
                            <div
                              style={{
                                borderTop: '1px solid #94A3B8',
                                paddingTop: '5px',
                                fontSize: '13px',
                                fontWeight: 800,
                                color: '#0F172A',
                              }}
                            >
                              {signatoryData.authorizedSignatoryName.trim() ||
                                'Authorized Signatory'}
                            </div>
                            <div style={{ fontSize: '11px', color: '#64748B' }}>
                              For {formData.companyName.trim() || 'Company'}
                            </div>
                          </div>

                          {signatoryData.authorizedSignatureImage.trim() && (
                            <button
                              type="button"
                              onClick={handleOpenSignatureImage}
                              style={{
                                fontSize: '11.5px',
                                fontWeight: 700,
                                color: '#1D4ED8',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                padding: 0,
                              }}
                            >
                              <span>Download / View image</span>
                              <ExternalLink size={11} />
                            </button>
                          )}
                        </div>

                        <div className="sf-field">
                          <label htmlFor="authorizedSignatoryName">Authorized Signatory Name</label>
                          <input
                            id="authorizedSignatoryName"
                            type="text"
                            value={signatoryData.authorizedSignatoryName}
                            onChange={(e) =>
                              setSignatoryData((prev) => ({
                                ...prev,
                                authorizedSignatoryName: e.target.value,
                              }))
                            }
                            placeholder="Aarav Sharma"
                            className="sf-control"
                          />
                        </div>

                        <div className="sf-field">
                          <label htmlFor="authorizedSignatureImage">
                            Signature Image Path / URL
                          </label>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                              id="authorizedSignatureImage"
                              type="text"
                              value={signatoryData.authorizedSignatureImage}
                              onChange={(e) => {
                                setSignaturePreviewError(false);
                                setSignatoryData((prev) => ({
                                  ...prev,
                                  authorizedSignatureImage: e.target.value,
                                }));
                              }}
                              placeholder="/uploads/company/signature.png"
                              className="sf-control"
                              style={{ flex: 1, minWidth: 0 }}
                            />

                            <input
                              ref={signatureFileInputRef}
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              onChange={handleSignatureImageUpload}
                              style={{ display: 'none' }}
                            />
                            <button
                              type="button"
                              disabled={uploadingSignature}
                              onClick={() => signatureFileInputRef.current?.click()}
                              className="sf-icon-btn"
                              style={{ padding: '0 11px', flexShrink: 0 }}
                              title="Upload signature image to storage first"
                            >
                              {uploadingSignature ? (
                                <Loader2
                                  size={14}
                                  style={{ animation: 'spin 0.85s linear infinite' }}
                                />
                              ) : (
                                <Upload size={14} />
                              )}
                              <span>{uploadingSignature ? '...' : 'Upload'}</span>
                            </button>
                          </div>
                          <span style={{ fontSize: '11px', color: '#64748B', lineHeight: 1.35 }}>
                            Stores path or URL (e.g.{' '}
                            <code style={{ fontFamily: 'ui-monospace, monospace' }}>
                              /uploads/company/signature.png
                            </code>
                            ).
                          </span>
                        </div>

                        {confirmClearSignatory && (
                          <div
                            style={{
                              padding: '10px 12px',
                              borderRadius: '10px',
                              background: '#FEF2F2',
                              border: '1px solid #FECACA',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '8px',
                            }}
                          >
                            <div
                              style={{
                                fontSize: '12px',
                                fontWeight: 600,
                                color: '#991B1B',
                              }}
                            >
                              Clear both signatory name and signature image path?
                            </div>
                            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                disabled={clearingSignatory}
                                onClick={() => setConfirmClearSignatory(false)}
                                className="sf-icon-btn"
                                style={{ height: '30px', fontSize: '12px', padding: '0 10px' }}
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={clearingSignatory}
                                onClick={handleClearAuthorizedSignature}
                                className="sf-danger-outline-btn"
                                style={{
                                  height: '30px',
                                  fontSize: '12px',
                                  background: '#DC2626',
                                  color: '#FFFFFF',
                                  borderColor: '#DC2626',
                                }}
                              >
                                {clearingSignatory ? 'Clearing...' : 'Yes, Clear'}
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div className="sf-panel-foot" style={{ justifyContent: 'space-between' }}>
                    <div>
                      {hasSignatoryData && !confirmClearSignatory && (
                        <button
                          type="button"
                          disabled={savingSignatory || clearingSignatory}
                          onClick={() => setConfirmClearSignatory(true)}
                          className="sf-danger-outline-btn"
                        >
                          <Trash2 size={14} />
                          <span>Clear</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={savingSignatory || loadingSignatory}
                      className="sf-primary-btn"
                      style={{ height: '36px', fontSize: '12.5px', padding: '0 14px' }}
                    >
                      {savingSignatory ? (
                        <Loader2 size={14} style={{ animation: 'spin 0.85s linear infinite' }} />
                      ) : (
                        <Save size={14} />
                      )}
                      <span>{savingSignatory ? 'Saving...' : 'Save Signatory'}</span>
                    </button>
                  </div>
                </form>

                {/* 3. COMPANY ATTACHMENTS PANEL -> POST / GET / DOWNLOAD / DELETE /api/settings/attachments */}
                <section className="sf-panel">
                  <div className="sf-panel-top-bar is-indigo" />
                  <div className="sf-panel-head">
                    <div className="sf-panel-title-wrap">
                      <span
                        className="sf-panel-icon"
                        style={{ background: '#EEF2FF', color: '#4338CA' }}
                      >
                        <Paperclip size={17} />
                      </span>
                      <div>
                        <h2 className="sf-panel-title">Company Documents & Attachments</h2>
                        <p className="sf-panel-sub">
                          Store GST certificate, PAN card, company profile, or rate cards.
                        </p>
                      </div>
                    </div>

                    <span className="sf-code-badge">{attachments.length} files</span>
                  </div>

                  <div className="sf-panel-body">
                    <input
                      ref={attachmentsInputRef}
                      type="file"
                      multiple
                      accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv"
                      onChange={handleAttachmentInputChange}
                      style={{ display: 'none' }}
                    />

                    {/* MULTI-FILE DROPZONE */}
                    <div
                      className={`sf-dropzone ${isDraggingFiles ? 'is-dragging' : ''}`}
                      onClick={() => !uploadingAttachments && attachmentsInputRef.current?.click()}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingFiles(true);
                      }}
                      onDragLeave={() => setIsDraggingFiles(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingFiles(false);
                        if (e.dataTransfer?.files?.length) {
                          uploadSelectedAttachments(e.dataTransfer.files);
                        }
                      }}
                    >
                      {uploadingAttachments ? (
                        <>
                          <Loader2
                            size={24}
                            color="#2563EB"
                            style={{ animation: 'spin 0.85s linear infinite' }}
                          />
                          <div style={{ fontSize: '13px', fontWeight: 700, color: '#1D4ED8' }}>
                            Uploading attachments...
                          </div>
                        </>
                      ) : (
                        <>
                          <div
                            style={{
                              width: '40px',
                              height: '40px',
                              borderRadius: '12px',
                              background: '#EFF6FF',
                              color: '#1D4ED8',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Upload size={18} />
                          </div>
                          <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
                            Click to upload or drag & drop files
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#64748B', lineHeight: 1.4 }}>
                            Up to 10 files per request · Max 25 MB each
                            <br />
                            PDF, DOC/DOCX, XLS/XLSX, CSV, TXT, JPG, PNG, WEBP
                          </div>
                        </>
                      )}
                    </div>

                    {/* ATTACHMENTS LIST */}
                    {loadingAttachments ? (
                      <div style={{ textAlign: 'center', padding: '18px', color: '#64748B' }}>
                        <Loader2
                          size={20}
                          color="#2563EB"
                          style={{ animation: 'spin 0.85s linear infinite' }}
                        />
                      </div>
                    ) : attachments.length === 0 ? (
                      <div
                        style={{
                          padding: '14px',
                          borderRadius: '12px',
                          background: '#F8FAFC',
                          border: '1px solid #F1F5F9',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          fontSize: '12.5px',
                          color: '#64748B',
                        }}
                      >
                        <AlertCircle size={15} color="#94A3B8" />
                        <span>No company documents uploaded yet.</span>
                      </div>
                    ) : (
                      <div className="sf-att-list">
                        {attachments.map((att) => {
                          const badge = getAttachmentBadge(att.mimeType, att.originalName);
                          const IconComp = badge.icon;
                          const isDownloading = downloadingAttachmentId === att.id;
                          const isDeleting = deletingAttachmentId === att.id;

                          return (
                            <div key={att.id} className="sf-att-item">
                              <div className="sf-att-meta">
                                <span
                                  style={{
                                    width: '36px',
                                    height: '36px',
                                    borderRadius: '10px',
                                    backgroundColor: badge.bg,
                                    color: badge.color,
                                    border: `1px solid ${badge.border}`,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                  }}
                                >
                                  <IconComp size={16} />
                                </span>

                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div className="sf-att-name" title={att.originalName}>
                                    {att.originalName}
                                  </div>
                                  <div className="sf-att-sub">
                                    {formatBytes(att.fileSize)} · {formatDateTime(att.uploadedAt)}
                                  </div>
                                </div>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                {/* GET /api/settings/attachments/:id/download */}
                                <button
                                  type="button"
                                  disabled={Boolean(downloadingAttachmentId || deletingAttachmentId)}
                                  onClick={() => handleDownloadAttachment(att)}
                                  className="sf-act-btn"
                                  title={`Download ${att.originalName}`}
                                >
                                  {isDownloading ? (
                                    <Loader2
                                      size={14}
                                      style={{ animation: 'spin 0.85s linear infinite' }}
                                    />
                                  ) : (
                                    <Download size={14} />
                                  )}
                                </button>

                                {/* DELETE /api/settings/attachments/:id */}
                                <button
                                  type="button"
                                  disabled={Boolean(downloadingAttachmentId || deletingAttachmentId)}
                                  onClick={() => handleDeleteAttachment(att)}
                                  className="sf-act-btn is-danger"
                                  title={`Delete ${att.originalName}`}
                                >
                                  {isDeleting ? (
                                    <Loader2
                                      size={14}
                                      style={{ animation: 'spin 0.85s linear infinite' }}
                                    />
                                  ) : (
                                    <Trash2 size={14} />
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* MOBILE FLOATING SAVE BUTTON */}
      <button
        type="submit"
        form="sf-company-settings-form"
        disabled={savingSettings || loadingSettings}
        className="sf-mobile-fab"
      >
        {savingSettings ? (
          <Loader2 size={17} style={{ animation: 'spin 0.85s linear infinite' }} />
        ) : (
          <Save size={17} />
        )}
        <span>{savingSettings ? 'Saving...' : 'Save Settings'}</span>
      </button>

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

export default CompanySettingsPage;